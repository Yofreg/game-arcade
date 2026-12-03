// 星港塔防：敌舰沿固定航道冲向星港，玩家在空地建炮塔拦截。
//
// 纯逻辑，不依赖 wx.*。坐标系是「战场」自己的像素空间（左上角 0,0），
// 网格按画布尺寸等比铺开，所以 667×375 和 568×320 上格子大小不同、
// 但每一波的节奏与数值完全一样。
//
// 判定与绘制同源：塔的射程、炮弹的溅射半径、敌舰的碰撞半径都从同一份数值算出来。

const GW = 15; // 横向格数
const GH = 8; // 纵向格数

// 航道（格坐标）：从左下进、绕三道弯、右上出
const PATH = [
  [0, 3],
  [3, 3],
  [3, 1],
  [6, 1],
  [6, 6],
  [9, 6],
  [9, 2],
  [12, 2],
  [12, 5],
  [14, 5],
];

const MODES = {
  easy: {
    key: 'easy',
    name: '巡逻',
    badge: '15 波',
    label: '巡逻',
    meta: '金币多、敌舰脆',
    desc: '起步金币多，敌舰血量九折',
    gold: 200,
    base: 12,
    hp: 0.85,
    speed: 0.9,
    waveMax: 15,
  },
  normal: {
    key: 'normal',
    name: '警戒',
    badge: '15 波',
    label: '警戒',
    meta: '标准数值',
    desc: '标准强度，考验布防取舍',
    gold: 170,
    base: 10,
    hp: 1,
    speed: 1,
    waveMax: 15,
  },
  hard: {
    key: 'hard',
    name: '死守',
    badge: '15 波',
    label: '死守',
    meta: '血厚、金币紧',
    desc: '敌舰血厚、起步金币少',
    gold: 140,
    base: 8,
    hp: 1.45,
    speed: 1.12,
    waveMax: 15,
  },
};

const MODE_ORDER = ['easy', 'normal', 'hard'];

const TOWERS = {
  gun: {
    key: 'gun',
    name: '机枪塔',
    cost: 60,
    color: '#38bdf8',
    deep: '#0369a1',
    range: 2.25,
    dmg: 13,
    rate: 0.3,
    kind: 'gun',
    meta: '单体速射',
    desc: '射速快，专打跑得快的',
  },
  frost: {
    key: 'frost',
    name: '霜冻塔',
    cost: 75,
    color: '#67e8f9',
    deep: '#0e7490',
    range: 2.0,
    dmg: 7,
    rate: 0.55,
    kind: 'frost',
    slow: 0.45,
    slowMs: 900,
    meta: '减速 45%',
    desc: '范围减速，给后排争取时间',
  },
  cannon: {
    key: 'cannon',
    name: '迫击炮',
    cost: 95,
    color: '#fb923c',
    deep: '#9a3412',
    range: 2.55,
    dmg: 30,
    rate: 1.15,
    kind: 'cannon',
    splash: 0.75,
    meta: '范围溅射',
    desc: '一发一片，克制成群小兵',
  },
};

const TOWER_ORDER = ['gun', 'frost', 'cannon'];

const FOES = {
  grunt: { key: 'grunt', name: '侦察机', hp: 40, speed: 0.95, gold: 6, score: 12, color: '#f87171', r: 0.23, armor: 0 },
  swift: { key: 'swift', name: '突袭机', hp: 26, speed: 1.75, gold: 6, score: 14, color: '#fbbf24', r: 0.2, armor: 0 },
  tank: { key: 'tank', name: '装甲舰', hp: 112, speed: 0.58, gold: 13, score: 28, color: '#a78bfa', r: 0.3, armor: 0.2 },
  boss: { key: 'boss', name: '母舰', hp: 620, speed: 0.44, gold: 80, score: 220, color: '#f472b6', r: 0.44, armor: 0.15, boss: true },
};

const MAX_LV = 3;
// 每种塔升一级：伤害 ×1.5、射程 +0.15 格、间隔 ×0.9
const LV_DMG = 1.5;
const LV_RANGE = 0.15;
const LV_RATE = 0.9;
// 升级价 = 造价 × 0.75 × 当前等级；卖出退 60%
const UP_COST = 0.75;
const SELL_RATE = 0.6;
// 提前开波奖励
const EARLY_GOLD = 8;
// 每波之间留 5 秒布防
const PREP_MS = 5;
// 同一波里两只敌舰的间隔
const SPAWN_GAP = 0.55;
// 漏怪：普通 -1，BOSS -3
const LEAK_DMG = 1;
const BOSS_LEAK = 3;

function clamp(v, lo, hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

function modeOf(mode) {
  return MODES[mode] || MODES.normal;
}

function towerDef(key) {
  return TOWERS[key] || TOWERS.gun;
}

function foeDef(key) {
  return FOES[key] || FOES.grunt;
}

// 航道占用的格子：塔不能建在航道上
function pathCells() {
  const set = {};
  for (let i = 1; i < PATH.length; i++) {
    const a = PATH[i - 1];
    const b = PATH[i];
    const dx = Math.sign(b[0] - a[0]);
    const dy = Math.sign(b[1] - a[1]);
    let x = a[0];
    let y = a[1];
    set[x + ',' + y] = true;
    while (x !== b[0] || y !== b[1]) {
      x += dx;
      y += dy;
      set[x + ',' + y] = true;
    }
  }
  return set;
}

const PATH_SET = pathCells();

function isPathCell(gx, gy) {
  return !!PATH_SET[gx + ',' + gy];
}

function newGame(mode, W, H, rng) {
  const info = modeOf(mode);
  const cell = Math.max(16, Math.min((W - 10) / GW, (H - 8) / GH));
  const ox = (W - cell * GW) / 2;
  const oy = (H - cell * GH) / 2;

  // 航道点：起点在左边界外、终点在右边界外，敌舰才是「开进来 / 开出去」
  const pts = [];
  pts.push({ x: ox - cell * 0.7, y: oy + (PATH[0][1] + 0.5) * cell });
  for (let i = 1; i < PATH.length; i++) {
    pts.push({ x: ox + (PATH[i][0] + 0.5) * cell, y: oy + (PATH[i][1] + 0.5) * cell });
  }
  pts.push({ x: ox + (GW + 0.7) * cell, y: oy + (PATH[PATH.length - 1][1] + 0.5) * cell });

  const segs = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x;
    const dy = pts[i].y - pts[i - 1].y;
    const len = Math.sqrt(dx * dx + dy * dy);
    segs.push({ x0: pts[i - 1].x, y0: pts[i - 1].y, x1: pts[i].x, y1: pts[i].y, len: len, acc: total });
    total += len;
  }

  return {
    mode: info.key,
    info: info,
    W: W,
    H: H,
    cell: cell,
    ox: ox,
    oy: oy,
    pts: pts,
    segs: segs,
    pathLen: total,
    rng: typeof rng === 'function' ? rng : Math.random,
    t: 0,
    gold: info.gold,
    baseHp: info.base,
    baseMax: info.base,
    wave: 0,
    waveMax: info.waveMax,
    waveState: 'prep',
    prepUntil: 4,
    queue: [],
    spawnCd: 0,
    left: 0,
    towers: [],
    enemies: [],
    shots: [],
    fx: [],
    kills: 0,
    leaked: 0,
    score: 0,
    spent: 0,
    over: false,
    cleared: false,
    won: false,
    sel: null,
    nextId: 1,
    lastWaveGold: 0,
  };
}

// ---------- 航道 ----------

function pointAt(s, d) {
  const dist = clamp(d, 0, s.pathLen);
  for (let i = 0; i < s.segs.length; i++) {
    const seg = s.segs[i];
    if (dist <= seg.acc + seg.len || i === s.segs.length - 1) {
      const k = seg.len > 0 ? clamp((dist - seg.acc) / seg.len, 0, 1) : 0;
      return {
        x: seg.x0 + (seg.x1 - seg.x0) * k,
        y: seg.y0 + (seg.y1 - seg.y0) * k,
        ang: Math.atan2(seg.y1 - seg.y0, seg.x1 - seg.x0),
      };
    }
  }
  return { x: s.pts[0].x, y: s.pts[0].y, ang: 0 };
}

// ---------- 波次 ----------

function wavePlan(wave) {
  const list = [];
  const n = 6 + Math.ceil(wave * 1.3);
  for (let i = 0; i < n; i++) {
    let key = 'grunt';
    if (wave >= 4 && i % 4 === 3) key = 'swift';
    if (wave >= 6 && i % 5 === 4) key = 'tank';
    if (wave >= 9 && i % 7 === 6) key = 'tank';
    list.push(key);
  }
  if (wave % 5 === 0) {
    list.push('boss');
    if (wave >= 15) list.push('boss');
  }
  return list;
}

function waveHpMul(s, wave) {
  return (1 + 0.5 * (wave - 1)) * s.info.hp;
}

function beginWave(s) {
  if (s.over || s.cleared) return [];
  s.wave += 1;
  s.queue = wavePlan(s.wave);
  s.left = s.queue.length;
  s.waveState = 'run';
  s.spawnCd = 0.25;
  s.prepUntil = 0;
  return [{ type: 'wave', wave: s.wave, total: s.left }];
}

function nextWave(s) {
  if (s.over || s.cleared) return { ok: false, reason: 'over' };
  if (s.waveState !== 'prep') return { ok: false, reason: 'running' };
  // 已经点过一次、只是还没结算到下一帧，不能再领一次奖励
  if (s.prepUntil <= s.t) return { ok: false, reason: 'pending' };
  s.gold += EARLY_GOLD;
  s.prepUntil = s.t;
  return { ok: true, gold: EARLY_GOLD };
}

// ---------- 建造 ----------

function gridOf(s, x, y) {
  const gx = Math.floor((x - s.ox) / s.cell);
  const gy = Math.floor((y - s.oy) / s.cell);
  return { gx: gx, gy: gy };
}

function tileOf(s, gx, gy) {
  return {
    x: s.ox + (gx + 0.5) * s.cell,
    y: s.oy + (gy + 0.5) * s.cell,
  };
}

function towerAt(s, gx, gy) {
  for (let i = 0; i < s.towers.length; i++) {
    if (s.towers[i].gx === gx && s.towers[i].gy === gy) return s.towers[i];
  }
  return null;
}

function towerStat(s, t) {
  const def = towerDef(t.key);
  const lv = t.lv || 1;
  return {
    dmg: def.dmg * Math.pow(LV_DMG, lv - 1),
    range: (def.range + LV_RANGE * (lv - 1)) * s.cell,
    rate: def.rate * Math.pow(LV_RATE, lv - 1),
    splash: (def.splash || 0) * s.cell,
    slow: def.slow || 0,
    slowMs: def.slowMs || 0,
    kind: def.kind,
  };
}

function buildCost(key) {
  return towerDef(key).cost;
}

function canBuild(s, gx, gy, key) {
  if (!TOWERS[key]) return { ok: false, reason: 'kind' };
  if (gx < 0 || gy < 0 || gx >= GW || gy >= GH) return { ok: false, reason: 'out' };
  if (isPathCell(gx, gy)) return { ok: false, reason: 'path' };
  if (towerAt(s, gx, gy)) return { ok: false, reason: 'taken' };
  if (s.gold < buildCost(key)) return { ok: false, reason: 'gold' };
  return { ok: true };
}

function build(s, gx, gy, key) {
  const chk = canBuild(s, gx, gy, key);
  if (!chk.ok) return chk;
  const def = towerDef(key);
  s.gold -= def.cost;
  s.spent += def.cost;
  const p = tileOf(s, gx, gy);
  const t = {
    id: s.nextId++,
    key: key,
    gx: gx,
    gy: gy,
    x: p.x,
    y: p.y,
    lv: 1,
    cd: 0,
    ang: -Math.PI / 2,
    invested: def.cost,
    shots: 0,
  };
  s.towers.push(t);
  return { ok: true, tower: t, cost: def.cost };
}

function upgrade(s, id) {
  const t = s.towers.find(function (x) {
    return x.id === id;
  });
  if (!t) return { ok: false, reason: 'none' };
  if (t.lv >= MAX_LV) return { ok: false, reason: 'max' };
  const cost = Math.round(towerDef(t.key).cost * UP_COST * t.lv);
  if (s.gold < cost) return { ok: false, reason: 'gold', cost: cost };
  s.gold -= cost;
  s.spent += cost;
  t.lv += 1;
  t.invested += cost;
  return { ok: true, cost: cost, lv: t.lv };
}

function sell(s, id) {
  const i = s.towers.findIndex(function (x) {
    return x.id === id;
  });
  if (i < 0) return { ok: false, reason: 'none' };
  const t = s.towers[i];
  const back = Math.floor(t.invested * SELL_RATE);
  s.gold += back;
  s.spent = Math.max(0, s.spent - t.invested);
  s.towers.splice(i, 1);
  if (s.sel && s.sel.id === id) s.sel = null;
  return { ok: true, gold: back };
}

function upgradeCost(s, t) {
  if (!t || t.lv >= MAX_LV) return 0;
  return Math.round(towerDef(t.key).cost * UP_COST * t.lv);
}

function sellValue(s, t) {
  if (!t) return 0;
  return Math.floor(t.invested * SELL_RATE);
}

// ---------- 敌舰 ----------

function spawnFoe(s, key) {
  const def = foeDef(key);
  const p = pointAt(s, 0);
  const hp = def.hp * waveHpMul(s, s.wave);
  const e = {
    id: s.nextId++,
    key: key,
    d: 0,
    x: p.x,
    y: p.y,
    ang: p.ang,
    hp: hp,
    maxHp: hp,
    speed: def.speed * (s.info.speed || 1) * s.cell,
    r: def.r * s.cell,
    slowUntil: 0,
    slowK: 1,
    armor: def.armor || 0,
    boss: !!def.boss,
    hitAt: 0,
  };
  s.enemies.push(e);
  return e;
}

function damageFoe(s, e, dmg, evs) {
  const real = dmg * (1 - (e.armor || 0));
  e.hp -= real;
  e.hitAt = s.t;
  if (e.hp > 0) return false;
  e.dead = true;
  const def = foeDef(e.key);
  s.kills += 1;
  s.gold += def.gold + Math.round(s.wave * 0.25);
  s.score += def.score + Math.round(s.wave * 1.5);
  evs.push({ type: 'kill', key: e.key, x: e.x, y: e.y, gold: def.gold });
  return true;
}

function pickTarget(s, t, range) {
  let best = null;
  for (let i = 0; i < s.enemies.length; i++) {
    const e = s.enemies[i];
    if (e.dead) continue;
    const dx = e.x - t.x;
    const dy = e.y - t.y;
    if (dx * dx + dy * dy > range * range + e.r * e.r) continue;
    if (!best || e.d > best.d) best = e;
  }
  return best;
}

// ---------- 推进 ----------

function step(s, dtMs) {
  const evs = [];
  if (s.over || s.cleared) return evs;
  const dt = clamp(dtMs / 1000, 0, 0.05);
  s.t += dt;

  // 波次调度
  if (s.waveState === 'prep') {
    if (s.t >= s.prepUntil) beginWave(s).forEach(function (e) {
      evs.push(e);
    });
  }
  if (s.waveState === 'run' && s.queue.length) {
    s.spawnCd -= dt;
    if (s.spawnCd <= 0) {
      const key = s.queue.shift();
      spawnFoe(s, key);
      s.spawnCd = key === 'boss' ? SPAWN_GAP * 2.4 : SPAWN_GAP;
    }
  }

  // 敌舰前进
  for (let i = s.enemies.length - 1; i >= 0; i--) {
    const e = s.enemies[i];
    if (e.dead) {
      s.enemies.splice(i, 1);
      continue;
    }
    let k = 1;
    if (s.t < e.slowUntil) k = 1 - e.slowK;
    e.d += e.speed * k * dt;
    const p = pointAt(s, e.d);
    e.x = p.x;
    e.y = p.y;
    e.ang = p.ang;
    if (e.d >= s.pathLen) {
      s.enemies.splice(i, 1);
      s.baseHp = Math.max(0, s.baseHp - (e.boss ? BOSS_LEAK : LEAK_DMG));
      s.leaked += 1;
      s.score = Math.max(0, s.score - 20);
      evs.push({ type: 'leak', boss: e.boss, hp: s.baseHp });
      if (s.baseHp <= 0) {
        s.over = true;
        evs.push({ type: 'over', reason: 'base' });
        return evs;
      }
    }
  }

  // 塔开火
  for (let i = 0; i < s.towers.length; i++) {
    const t = s.towers[i];
    t.cd -= dt;
    if (t.cd > 0) continue;
    const st = towerStat(s, t);
    const target = pickTarget(s, t, st.range);
    if (!target) {
      t.cd = 0;
      continue;
    }
    t.cd = st.rate;
    t.ang = Math.atan2(target.y - t.y, target.x - t.x);
    t.shots += 1;

    if (st.kind === 'gun') {
      s.shots.push({ x0: t.x, y0: t.y, x1: target.x, y1: target.y, t: 0, life: 0.1, color: '#7dd3fc', w: 1.4 });
      damageFoe(s, target, st.dmg, evs);
    } else if (st.kind === 'frost') {
      s.fx.push({ x: t.x, y: t.y, r: st.range, t: 0, life: 0.45, kind: 'frost' });
      for (let j = 0; j < s.enemies.length; j++) {
        const e = s.enemies[j];
        if (e.dead) continue;
        const dx = e.x - t.x;
        const dy = e.y - t.y;
        if (dx * dx + dy * dy > st.range * st.range + e.r * e.r) continue;
        e.slowUntil = s.t + st.slowMs / 1000;
        e.slowK = st.slow;
        damageFoe(s, e, st.dmg, evs);
      }
    } else {
      s.shots.push({ x0: t.x, y0: t.y, x1: target.x, y1: target.y, t: 0, life: 0.16, color: '#fdba74', w: 2.4 });
      s.fx.push({ x: target.x, y: target.y, r: st.splash, t: 0, life: 0.34, kind: 'boom' });
      for (let j = 0; j < s.enemies.length; j++) {
        const e = s.enemies[j];
        if (e.dead) continue;
        const dx = e.x - target.x;
        const dy = e.y - target.y;
        if (dx * dx + dy * dy > st.splash * st.splash + e.r * e.r) continue;
        damageFoe(s, e, st.dmg, evs);
      }
    }
  }

  // 清掉这一帧打死 / 漏掉的
  for (let i = s.enemies.length - 1; i >= 0; i--) {
    if (s.enemies[i].dead) s.enemies.splice(i, 1);
  }

  // 本波结算
  if (s.waveState === 'run' && !s.queue.length && !s.enemies.length && s.left > 0) {
    const bonus = 24 + s.wave * 3;
    s.gold += bonus;
    s.score += 60 + s.wave * 14;
    s.lastWaveGold = bonus;
    s.left = 0;
    evs.push({ type: 'waveClear', wave: s.wave, gold: bonus });
    if (s.wave >= s.waveMax) {
      s.cleared = true;
      s.won = true;
      s.score += 1000 + s.baseHp * 90;
      evs.push({ type: 'clear', wave: s.wave, score: s.score });
      return evs;
    }
    s.waveState = 'prep';
    s.prepUntil = s.t + PREP_MS;
  }

  // 特效衰减
  for (let i = s.shots.length - 1; i >= 0; i--) {
    s.shots[i].t += dt;
    if (s.shots[i].t >= s.shots[i].life) s.shots.splice(i, 1);
  }
  for (let i = s.fx.length - 1; i >= 0; i--) {
    s.fx[i].t += dt;
    if (s.fx[i].t >= s.fx[i].life) s.fx.splice(i, 1);
  }

  return evs;
}

function baseCells(s) {
  const list = [];
  for (let i = 0; i < s.baseMax; i++) list.push(i < s.baseHp);
  return list;
}

function waveLabel(s) {
  if (s.cleared) return '通关';
  if (s.waveState === 'prep') return '第 ' + Math.min(s.wave + 1, s.waveMax) + ' 波准备';
  return '第 ' + s.wave + ' 波 · 剩 ' + (s.queue.length + s.enemies.length) + ' 艘';
}

module.exports = {
  GW: GW,
  GH: GH,
  PATH: PATH,
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  TOWERS: TOWERS,
  TOWER_ORDER: TOWER_ORDER,
  FOES: FOES,
  MAX_LV: MAX_LV,
  SELL_RATE: SELL_RATE,
  EARLY_GOLD: EARLY_GOLD,
  PREP_MS: PREP_MS,
  SPAWN_GAP: SPAWN_GAP,
  modeOf: modeOf,
  towerDef: towerDef,
  foeDef: foeDef,
  isPathCell: isPathCell,
  newGame: newGame,
  pointAt: pointAt,
  wavePlan: wavePlan,
  spawnFoe: spawnFoe,
  beginWave: beginWave,
  nextWave: nextWave,
  gridOf: gridOf,
  tileOf: tileOf,
  towerAt: towerAt,
  towerStat: towerStat,
  buildCost: buildCost,
  canBuild: canBuild,
  build: build,
  upgrade: upgrade,
  sell: sell,
  upgradeCost: upgradeCost,
  sellValue: sellValue,
  step: step,
  baseCells: baseCells,
  waveLabel: waveLabel,
};
