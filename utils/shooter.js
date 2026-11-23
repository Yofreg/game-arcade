// 星际射击（Star Shooter）—— 全屏移动 + 五档火力 + 四道具 + 五级敌机 + Boss
//
// 坐标沿用「设计像素」：世界高固定 300，宽度按容器比例算，y 向下为正。
//
// 火力：默认 1 列，每列每 0.25 秒打一发，单发 10 点伤害。
//   1~2 列直线；3 列 ±15°；4 列 ±25°；5 列 ±35°。
//   吃到 P 加一列（上限 5），挨打掉一列（下限 1）。
//
// 道具（击落敌机按概率掉，H / S 拾取后要手动放）：
//   P 火力 +1 列，上限 5 列
//   X 回 1 格血
//   H 护盾，拾取后手动开，10 秒无敌，身上最多存 1 个
//   S 清屏，清掉全部敌弹 + 对所有敌机 100 伤害，最多存 3 个
// 四种道具统一：已经到上限还吃到，一律折成 FULL_SCORE 分（见 addDropScore）。
//
// 敌机 1~5 级见 ENEMY_TYPES；Boss 每 5 分钟来一次，打掉后下一次 +2000 血、
// 高级敌机出现概率更高。
//
// 所有函数都不碰 wx / DOM，随机来源由调用方传入，方便 node 里复现测试。

const WORLD_H = 300;
const SHIP_W = 22;
const SHIP_H = 26;
const SHIP_START_Y = 250;

const BULLET_SPEED = 520;
const BULLET_DMG = 10;
const FIRE_MS = 250; // 每一列的开火间隔
const MAX_COLS = 5;
const COLS_ANGLE = { 1: 0, 2: 0, 3: 15, 4: 25, 5: 35 };

const SHIELD_MS = 10000;
const HURT_INVULN_MS = 1600;
const BOMB_DMG = 100;
const MAX_SHIELD = 1;
const MAX_BOMB = 3;
const FULL_SCORE = 100; // 四道具统一：已经到上限还吃到，折 100 分

const WAVE_MS = 25000; // 每 25 秒抬一档难度
const BOSS_EVERY_MS = 300000; // 每 5 分钟来一架 Boss
const BOSS_BASE_HP = 5000;
const BOSS_HP_STEP = 2000;
const BOSS_SCORE = 1000;

const MODES = {
  cruise: {
    key: 'cruise',
    name: '巡航',
    badge: '4 格血',
    label: '4 格血',
    desc: '敌机慢、弹幕稀，先熟悉手感。',
    meta: '敌机慢 · 弹幕稀',
    hp: 4,
    mul: 1,
    spawn: 1.55,
  },
  assault: {
    key: 'assault',
    name: '突击',
    badge: '3 格血',
    label: '3 格血',
    desc: '标准节奏，三级开始会朝你开火。',
    meta: '标准节奏 · 会开火',
    hp: 3,
    mul: 1.15,
    spawn: 1.2,
  },
  hell: {
    key: 'hell',
    name: '炼狱',
    badge: '2 格血',
    label: '2 格血',
    desc: '两格血，弹幕密到没地方站。',
    meta: '弹幕密 · 硬碰硬',
    hp: 2,
    mul: 1.35,
    spawn: 0.95,
  },
};

const MODE_ORDER = ['cruise', 'assault', 'hell'];

// 掉落表：[道具, 概率]，各自独立判定，所以一次可能掉好几个
const ENEMY_TYPES = {
  1: {
    key: 1,
    name: '侦察机',
    hp: 20,
    w: 20,
    h: 18,
    score: 10,
    speed: 54,
    sway: 26,
    fire: 0,
    shots: 0,
    drops: [['P', 0.15]],
  },
  2: {
    key: 2,
    name: '截击机',
    hp: 40,
    w: 24,
    h: 20,
    score: 40,
    speed: 46,
    sway: 20,
    fire: 2,
    shots: 1,
    drops: [['P', 0.2], ['S', 0.05]],
  },
  3: {
    key: 3,
    name: '重型机',
    hp: 80,
    w: 28,
    h: 24,
    score: 90,
    speed: 38,
    sway: 16,
    fire: 2,
    shots: 3,
    drops: [['P', 0.25], ['S', 0.1], ['H', 0.1], ['X', 0.05]],
  },
  4: {
    key: 4,
    name: '战舰',
    hp: 140,
    w: 32,
    h: 28,
    score: 160,
    speed: 32,
    sway: 12,
    fire: 2,
    shots: 5,
    drops: [['P', 0.2], ['H', 0.15], ['S', 0.15], ['X', 0.1]],
  },
  5: {
    key: 5,
    name: '要塞',
    hp: 220,
    w: 36,
    h: 32,
    score: 250,
    speed: 26,
    sway: 8,
    fire: 1.5,
    shots: 6,
    drops: [['S', 0.2], ['H', 0.2], ['X', 0.2]],
  },
  boss: {
    key: 'boss',
    name: '母舰',
    hp: BOSS_BASE_HP,
    w: 92,
    h: 58,
    score: BOSS_SCORE,
    speed: 16,
    sway: 0,
    fire: 3,
    shots: 0,
    boss: true,
    drops: [['P', 1], ['H', 0.5], ['S', 0.5]],
  },
};

const ENEMY_ORDER = [1, 2, 3, 4, 5];
const DROP_KINDS = ['P', 'X', 'H', 'S'];

// 每一档的敌机等级权重（下标 0 对应 1 级）
const WAVE_TABLE = [
  [1.0, 0.0, 0.0, 0.0, 0.0],
  [0.74, 0.26, 0.0, 0.0, 0.0],
  [0.56, 0.3, 0.14, 0.0, 0.0],
  [0.44, 0.3, 0.18, 0.08, 0.0],
  [0.34, 0.28, 0.22, 0.12, 0.04],
  [0.26, 0.27, 0.24, 0.15, 0.08],
];

function modeOf(mode) {
  return MODES[mode] || MODES.assault;
}

function bossHpFor(bossKills) {
  return BOSS_BASE_HP + BOSS_HP_STEP * Math.max(0, bossKills || 0);
}

// 当前这一档的等级权重；每打掉一架 Boss，权重就往 4、5 级挪一档
function levelWeights(state) {
  const idx = Math.min(WAVE_TABLE.length, Math.max(1, Math.round(state.wave || 1))) - 1;
  const row = WAVE_TABLE[idx].slice();
  const boost = Math.min(3, state.bossKills || 0);
  for (let i = 0; i < boost; i++) {
    const cut = Math.min(0.09, Math.max(0, row[0] - 0.12));
    row[0] -= cut;
    row[3] += cut * 0.55;
    row[4] += cut * 0.45;
  }
  let sum = 0;
  for (let i = 0; i < row.length; i++) sum += row[i];
  if (!sum) sum = 1;
  return row.map(function (v) {
    return v / sum;
  });
}

function pickLevel(state, random) {
  const w = levelWeights(state);
  let roll = random();
  for (let i = 0; i < w.length; i++) {
    if (roll < w[i]) return i + 1;
    roll -= w[i];
  }
  return 1;
}

function newGame(mode, width, rng) {
  const m = modeOf(mode);
  const random = typeof rng === 'function' ? rng : Math.random;
  const W = Math.max(240, Math.round(Number(width) || 480));
  return {
    mode: m.key,
    W: W,
    H: WORLD_H,
    mul: m.mul,
    spawnBase: m.spawn,
    rng: random,
    score: 0,
    kills: 0,
    bossKills: 0,
    time: 0,
    wave: 1,
    nextWaveAt: WAVE_MS / 1000,
    ship: {
      x: W / 2,
      y: SHIP_START_Y,
      w: SHIP_W,
      h: SHIP_H,
      hp: m.hp,
      maxHp: m.hp,
      cols: 1,
      invulnUntil: 0,
      shieldUntil: 0,
      shieldCharges: 0,
      bombCharges: 0,
    },
    bullets: [],
    ebullets: [],
    enemies: [],
    drops: [],
    particles: [],
    fireCd: 0,
    spawnCd: 1.1, // 开局先空一秒，让手指找位置
    nextId: 1,
    bossId: 0,
    nextBossAt: BOSS_EVERY_MS / 1000,
    nextBossHp: BOSS_BASE_HP,
    over: false,
    reason: '',
  };
}

// ---------- 飞行与开火 ----------

function clamp(v, lo, hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

// 全屏移动：x、y 都跟手，留一点边距别让机体被裁掉
function moveTo(state, x, y) {
  if (!state || state.over) return;
  const s = state.ship;
  const nx = Number(x);
  const hasY = typeof y === 'number' && isFinite(y);
  if (isFinite(nx)) s.x = clamp(nx, s.w / 2 + 5, state.W - s.w / 2 - 5);
  if (hasY) s.y = clamp(y, s.h / 2 + 8, state.H - s.h / 2 - 6);
}

function colsOf(state) {
  return state && state.ship ? state.ship.cols : 1;
}

function spreadDegOf(cols) {
  const c = clamp(Math.round(cols || 1), 1, MAX_COLS);
  return COLS_ANGLE[c] || 0;
}

// 一列一发：1 列直打；2 列并排直打；3~5 列左右对称扇形
function shoot(state) {
  const s = state.ship;
  const cols = clamp(s.cols || 1, 1, MAX_COLS);
  const nose = s.y - s.h / 2 + 2;
  if (cols === 1) {
    addShipBullet(state, s.x, nose, 0);
    return;
  }
  if (cols === 2) {
    addShipBullet(state, s.x - 7, nose, 0);
    addShipBullet(state, s.x + 7, nose, 0);
    return;
  }
  const deg = spreadDegOf(cols);
  for (let i = 0; i < cols; i++) {
    const a = -deg + (2 * deg * i) / (cols - 1);
    addShipBullet(state, s.x, nose, (a * Math.PI) / 180);
  }
}

function addShipBullet(state, x, y, rad) {
  state.bullets.push({
    x: x,
    y: y,
    vx: Math.sin(rad) * BULLET_SPEED,
    vy: -Math.cos(rad) * BULLET_SPEED,
    r: 2.6,
    dmg: BULLET_DMG,
  });
}

// 四道具共用：已经到上限还吃到，统一折分
function addDropScore(state, kind, events) {
  state.score += FULL_SCORE;
  events.push({ type: 'drop', kind: kind, full: true, score: FULL_SCORE });
}

function addPower(state, events) {
  const s = state.ship;
  if (s.cols >= MAX_COLS) {
    addDropScore(state, 'P', events);
    return;
  }
  s.cols += 1;
  events.push({ type: 'drop', kind: 'P', full: false, cols: s.cols });
}

function useShield(state) {
  if (!state || state.over) return null;
  const s = state.ship;
  if (s.shieldCharges <= 0) return null;
  s.shieldCharges -= 1;
  s.shieldUntil = state.time + SHIELD_MS / 1000;
  return { type: 'shield', ms: SHIELD_MS };
}

// 清屏：敌弹全清，敌机（含 Boss）各吃 100 伤害
function useBomb(state) {
  if (!state || state.over) return null;
  const s = state.ship;
  if (s.bombCharges <= 0) return null;
  s.bombCharges -= 1;
  const events = [{ type: 'bomb', cleared: state.ebullets.length, dmg: BOMB_DMG }];
  state.ebullets.length = 0;
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    if (damageEnemy(state, e, BOMB_DMG, events)) state.enemies.splice(i, 1);
  }
  return events;
}

function shipAlive(state) {
  return !!state && state.ship.hp > 0;
}

function isInvuln(state) {
  return !state || state.time < state.ship.invulnUntil || state.time < state.ship.shieldUntil;
}

function shieldLeft(state) {
  if (!state) return 0;
  const left = state.ship.shieldUntil - state.time;
  return left > 0 ? left : 0;
}

// ---------- 生成 ----------

function spawnEnemy(state, type, x) {
  const def = ENEMY_TYPES[type] || ENEMY_TYPES[1];
  const random = state.rng;
  const e = {
    id: state.nextId++,
    type: def.key,
    level: def.boss ? 6 : def.key,
    boss: !!def.boss,
    x: x,
    baseX: x,
    y: -def.h / 2 - 8,
    w: def.w,
    h: def.h,
    hp: def.hp,
    maxHp: def.hp,
    vy: def.speed * state.mul,
    sway: def.sway,
    phase: random() * Math.PI * 2,
    fireAt: def.fire ? def.fire * (0.6 + random() * 0.6) : 0,
    plan: null,
    hitAt: 0,
  };
  state.enemies.push(e);
  return e;
}

function spawnWave(state) {
  const random = state.rng;
  const count = state.wave >= 4 && random() < 0.45 ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const pad = 28;
    const x = pad + random() * Math.max(1, state.W - pad * 2);
    spawnEnemy(state, pickLevel(state, random), x);
  }
  const base = state.spawnBase / (1 + (state.wave - 1) * 0.09);
  state.spawnCd = clamp(base * (0.85 + random() * 0.3), 0.5, 2.4);
}

function spawnBoss(state, events) {
  const boss = spawnEnemy(state, 'boss', state.W / 2);
  boss.hp = boss.maxHp = state.nextBossHp;
  boss.y = -boss.h / 2 - 10;
  boss.targetY = 64;
  boss.phase = 0;
  boss.fireAt = 1.6;
  state.bossId = boss.id;
  events.push({ type: 'boss', hp: boss.hp, kills: state.bossKills });
  return boss;
}

// 敌弹：以「指向玩家」为中线做扇形
function enemyShootFan(state, e, count, spreadDeg, opts) {
  const o = opts || {};
  const s = state.ship;
  const base = Math.atan2(s.y - e.y, s.x - e.x);
  const speed = (o.speed || 108) * state.mul;
  const total = Math.max(1, Math.round(count));
  for (let i = 0; i < total; i++) {
    const off = total === 1 ? 0 : ((-spreadDeg + (2 * spreadDeg * i) / (total - 1)) * Math.PI) / 180;
    const a = base + off;
    state.ebullets.push({
      x: e.x,
      y: e.y + e.h / 2 - 4,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      r: o.r || 3.6,
      big: !!o.big,
    });
  }
}

// Boss 每 3 秒起一轮，三种随机弹幕
function startBossPlan(state, e) {
  const roll = state.rng();
  if (roll < 0.34) {
    // 连续三波、每波 5 颗，共 15 颗
    e.plan = { kind: 'waves', left: 3, gap: 0.34, cd: 0, per: 5, spread: 34 };
  } else if (roll < 0.67) {
    // 快速连发 12 颗
    e.plan = { kind: 'burst', left: 12, gap: 0.08, cd: 0, per: 1, spread: 0 };
  } else {
    // 三轮、每轮 3 颗大型弹，共 9 颗
    e.plan = { kind: 'heavy', left: 3, gap: 0.42, cd: 0, per: 3, spread: 22, big: true };
  }
}

function tickBossPlan(state, e, dt) {
  const plan = e.plan;
  if (!plan) return;
  plan.cd -= dt;
  if (plan.cd > 0) return;
  if (plan.left <= 0) {
    e.plan = null;
    return;
  }
  enemyShootFan(state, e, plan.per, plan.spread, {
    big: plan.big,
    r: plan.big ? 7 : 3.6,
    speed: plan.big ? 88 : 116,
  });
  plan.left -= 1;
  plan.cd = plan.gap;
  if (plan.left <= 0) e.plan = null;
}

// ---------- 伤害与掉落 ----------

function explode(state, x, y, color, count) {
  const random = state.rng;
  for (let i = 0; i < count; i++) {
    const ang = random() * Math.PI * 2;
    const sp = 40 + random() * 140;
    state.particles.push({
      x: x,
      y: y,
      vx: Math.cos(ang) * sp,
      vy: Math.sin(ang) * sp,
      life: 0.35 + random() * 0.35,
      max: 0.7,
      color: color,
      r: 1.4 + random() * 1.8,
    });
  }
}

function dropAt(state, x, y, kind) {
  state.drops.push({ x: x, y: y, vy: 58, kind: kind, r: 9, t: 0 });
}

function rollDrops(state, e, events) {
  const def = ENEMY_TYPES[e.boss ? 'boss' : e.type] || ENEMY_TYPES[1];
  const list = def.drops || [];
  let n = 0;
  for (let i = 0; i < list.length; i++) {
    if (state.rng() < list[i][1]) {
      const offset = n === 0 ? 0 : (n % 2 ? 1 : -1) * 10 * Math.ceil(n / 2);
      dropAt(state, e.x + offset, e.y, list[i][0]);
      n += 1;
    }
  }
  return n;
}

// 返回 true 表示这架被打掉了
function damageEnemy(state, e, amount, events) {
  e.hp -= amount;
  e.hitAt = state.time;
  if (e.hp > 0) return false;
  const def = ENEMY_TYPES[e.boss ? 'boss' : e.type] || ENEMY_TYPES[1];
  state.score += def.score;
  state.kills += 1;
  if (e.boss) {
    state.bossKills += 1;
    state.bossId = 0;
    state.nextBossHp = bossHpFor(state.bossKills);
    state.nextBossAt = state.time + BOSS_EVERY_MS / 1000;
    events.push({ type: 'bossKill', score: def.score, nextHp: state.nextBossHp });
    explode(state, e.x, e.y, 'rgba(251,191,36,', 34);
  } else {
    explode(state, e.x, e.y, 'rgba(251,191,36,', 10);
  }
  events.push({ type: 'kill', kind: e.boss ? 'boss' : e.type, score: def.score });
  rollDrops(state, e, events);
  return true;
}

function applyDrop(state, kind, events) {
  const s = state.ship;
  if (kind === 'P') {
    addPower(state, events);
  } else if (kind === 'X') {
    if (s.hp < s.maxHp) {
      s.hp += 1;
      events.push({ type: 'drop', kind: 'X', left: s.hp });
    } else {
      addDropScore(state, 'X', events);
    }
  } else if (kind === 'H') {
    if (s.shieldCharges >= MAX_SHIELD) {
      addDropScore(state, 'H', events);
    } else {
      s.shieldCharges += 1;
      events.push({ type: 'drop', kind: 'H', left: s.shieldCharges });
    }
  } else if (kind === 'S') {
    if (s.bombCharges >= MAX_BOMB) {
      addDropScore(state, 'S', events);
    } else {
      s.bombCharges += 1;
      events.push({ type: 'drop', kind: 'S', left: s.bombCharges });
    }
  }
}

function hurt(state, events) {
  const s = state.ship;
  s.hp -= 1;
  s.invulnUntil = state.time + HURT_INVULN_MS / 1000;
  if (s.cols > 1) s.cols -= 1; // 受伤同步掉一列火力
  events.push({ type: 'hurt', left: s.hp, cols: s.cols });
  explode(state, s.x, s.y, 'rgba(248,113,113,', 14);
  if (s.hp <= 0) {
    s.hp = 0;
    state.over = true;
    state.reason = 'down';
    events.push({ type: 'over' });
  }
}

function overlapsShip(state, e) {
  const s = state.ship;
  return Math.abs(e.x - s.x) < (e.w + s.w) / 2 - 3 && Math.abs(e.y - s.y) < (e.h + s.h) / 2 - 3;
}

// ---------- 主循环 ----------

function step(state, dtMs) {
  if (!state || state.over) return [];
  const events = [];
  const dt = Math.max(0, Math.min(50, Number(dtMs) || 0)) / 1000;
  if (!dt) return events;
  const random = state.rng;
  state.time += dt;

  // 难度台阶
  while (state.time >= state.nextWaveAt) {
    state.wave += 1;
    state.nextWaveAt += WAVE_MS / 1000;
    events.push({ type: 'wave', wave: state.wave });
  }

  // Boss 到场
  if (!state.bossId && state.time >= state.nextBossAt) spawnBoss(state, events);

  // 自动开火：每列 0.25 秒一发，一起打出去
  state.fireCd -= dt;
  // 留一点容差：0.25 减若干次浮点 dt 不一定正好落到 0
  if (state.fireCd <= 1e-6) {
    shoot(state);
    state.fireCd = FIRE_MS / 1000;
  }

  // 刷敌
  state.spawnCd -= dt;
  if (state.spawnCd <= 0) spawnWave(state);

  // 我方子弹
  for (let i = state.bullets.length - 1; i >= 0; i--) {
    const b = state.bullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.y < -14 || b.x < -14 || b.x > state.W + 14) state.bullets.splice(i, 1);
  }

  // 敌机移动与开火
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    if (e.boss) {
      if (e.y < e.targetY) {
        e.y += e.vy * dt;
        if (e.y > e.targetY) e.y = e.targetY;
      } else {
        e.phase += dt * 0.55;
        e.x = state.W / 2 + Math.sin(e.phase) * Math.max(10, state.W / 2 - e.w / 2 - 12);
        e.y = e.targetY + Math.sin(e.phase * 1.7) * 8;
      }
      if (e.plan) tickBossPlan(state, e, dt);
      else {
        e.fireAt -= dt;
        if (e.fireAt <= 0 && e.y > 8) {
          startBossPlan(state, e);
          e.fireAt = 3;
        }
      }
    } else {
      e.y += e.vy * dt;
      if (e.sway) {
        e.phase += dt * 2.2;
        e.x = e.baseX + Math.sin(e.phase) * e.sway;
        if (e.x < e.w / 2 + 4) e.x = e.w / 2 + 4;
        if (e.x > state.W - e.w / 2 - 4) e.x = state.W - e.w / 2 - 4;
      }
      const def = ENEMY_TYPES[e.type];
      if (def && def.fire) {
        e.fireAt -= dt;
        if (e.fireAt <= 0 && e.y > 0) {
          enemyShootFan(state, e, def.shots, def.shots <= 1 ? 0 : 10 + def.shots * 4);
          e.fireAt = def.fire * (0.85 + random() * 0.3);
        }
      }
    }

    if (e.y - e.h / 2 > state.H + 24 && !e.boss) {
      state.enemies.splice(i, 1);
      continue;
    }

    // 撞机：扣一血；普通敌机一起炸掉，Boss 撞不动
    if (!isInvuln(state) && overlapsShip(state, e)) {
      hurt(state, events);
      if (!e.boss) {
        explode(state, e.x, e.y, 'rgba(248,113,113,', 12);
        state.enemies.splice(i, 1);
      }
      if (state.over) return events;
    }
  }

  // 敌弹
  for (let i = state.ebullets.length - 1; i >= 0; i--) {
    const b = state.ebullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.y > state.H + 16 || b.y < -24 || b.x < -24 || b.x > state.W + 24) {
      state.ebullets.splice(i, 1);
      continue;
    }
    const s = state.ship;
    if (Math.abs(b.x - s.x) < s.w / 2 + b.r && Math.abs(b.y - s.y) < s.h / 2 + b.r) {
      state.ebullets.splice(i, 1);
      if (!isInvuln(state)) {
        hurt(state, events);
        if (state.over) return events;
      }
    }
  }

  // 我方子弹打敌机
  for (let i = state.bullets.length - 1; i >= 0; i--) {
    const b = state.bullets[i];
    for (let k = state.enemies.length - 1; k >= 0; k--) {
      const e = state.enemies[k];
      if (Math.abs(b.x - e.x) > e.w / 2 + b.r) continue;
      if (Math.abs(b.y - e.y) > e.h / 2 + b.r) continue;
      state.bullets.splice(i, 1);
      if (damageEnemy(state, e, b.dmg || BULLET_DMG, events)) state.enemies.splice(k, 1);
      break;
    }
  }

  // 掉落
  for (let i = state.drops.length - 1; i >= 0; i--) {
    const d = state.drops[i];
    d.y += d.vy * dt;
    d.t += dt;
    if (d.y > state.H + 16) {
      state.drops.splice(i, 1);
      continue;
    }
    const s = state.ship;
    if (Math.abs(d.x - s.x) < s.w / 2 + d.r && Math.abs(d.y - s.y) < s.h / 2 + d.r) {
      applyDrop(state, d.kind, events);
      state.drops.splice(i, 1);
    }
  }

  // 粒子
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.96;
    p.vy *= 0.96;
  }

  return events;
}

function bossOf(state) {
  if (!state || !state.bossId) return null;
  for (let i = 0; i < state.enemies.length; i++) {
    if (state.enemies[i].id === state.bossId) return state.enemies[i];
  }
  return null;
}

function formatTime(seconds) {
  const total = Math.floor(seconds || 0);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' + s : s);
}

module.exports = {
  WORLD_H: WORLD_H,
  SHIP_W: SHIP_W,
  SHIP_H: SHIP_H,
  SHIP_START_Y: SHIP_START_Y,
  BULLET_SPEED: BULLET_SPEED,
  BULLET_DMG: BULLET_DMG,
  FIRE_MS: FIRE_MS,
  FIRE_PER_SEC: 1000 / FIRE_MS,
  MAX_COLS: MAX_COLS,
  COLS_ANGLE: COLS_ANGLE,
  SHIELD_MS: SHIELD_MS,
  HURT_INVULN_MS: HURT_INVULN_MS,
  BOMB_DMG: BOMB_DMG,
  MAX_SHIELD: MAX_SHIELD,
  MAX_BOMB: MAX_BOMB,
  FULL_SCORE: FULL_SCORE,
  WAVE_MS: WAVE_MS,
  BOSS_EVERY_MS: BOSS_EVERY_MS,
  BOSS_BASE_HP: BOSS_BASE_HP,
  BOSS_HP_STEP: BOSS_HP_STEP,
  BOSS_SCORE: BOSS_SCORE,
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  ENEMY_TYPES: ENEMY_TYPES,
  ENEMY_ORDER: ENEMY_ORDER,
  DROP_KINDS: DROP_KINDS,
  WAVE_TABLE: WAVE_TABLE,
  modeOf: modeOf,
  bossHpFor: bossHpFor,
  levelWeights: levelWeights,
  pickLevel: pickLevel,
  newGame: newGame,
  moveTo: moveTo,
  step: step,
  shoot: shoot,
  spawnEnemy: spawnEnemy,
  spawnWave: spawnWave,
  spawnBoss: spawnBoss,
  useShield: useShield,
  useBomb: useBomb,
  applyDrop: applyDrop,
  damageEnemy: damageEnemy,
  colsOf: colsOf,
  spreadDegOf: spreadDegOf,
  isInvuln: isInvuln,
  shieldLeft: shieldLeft,
  bossOf: bossOf,
  shipAlive: shipAlive,
  formatTime: formatTime,
};
