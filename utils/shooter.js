// 星际射击（Star Shooter）的核心逻辑：左右拖动飞船，自动开火，躲弹幕、打敌机。
//
// 坐标系和跑酷一样用「设计像素」：世界高固定 300，宽度按容器比例算出来，
// y 轴向下为正（和画布一致），所以敌机是从 y = -30 往 y = 300 飞。
//
// 三种难度：
//   cruise  巡航  4 格血，敌人慢、弹幕稀
//   assault 突击  3 格血，标准节奏
//   hell    炼狱  2 格血，敌人快、弹幕密
//
// 三种敌机：
//   grunt 小兵  1 血，慢慢降、左右摆，10 分
//   dart  冲刺  1 血，直冲下来，20 分
//   tank  重装  4 血，会朝你打子弹，40 分
//
// 三种掉落（击杀后小概率）：
//   power  散射 10 秒（三发）
//   shield 护盾 5 秒（无敌）
//   heal   补 1 格血（满血时折 50 分）
//
// 每 18 秒进一波，波数越高敌机越快、刷得越密。被击中掉 1 格血，血扣光结束。
//
// 所有函数都不碰 wx / DOM，随机来源由调用方传入，方便在 node 里复现测试。

const WORLD_H = 300;
const SHIP_W = 22;
const SHIP_H = 26;
const SHIP_Y = 254;

const FIRE_MS = 150;
const BULLET_SPEED = 520;
const BULLET_DMG = 1;
const SPREAD_MS = 10000;
const SHIELD_MS = 5000;
const HURT_INVULN_MS = 1600;
const WAVE_BONUS = 60; // 进新一波的奖励：60 × 波数
const HEAL_FULL_SCORE = 50;

const WAVE_MS = 18000;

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
    spawn: 1.6,
  },
  assault: {
    key: 'assault',
    name: '突击',
    badge: '3 格血',
    label: '3 格血',
    desc: '标准节奏，重装敌机会追着你打。',
    meta: '标准节奏 · 会追人',
    hp: 3,
    mul: 1.25,
    spawn: 1.25,
  },
  hell: {
    key: 'hell',
    name: '炼狱',
    badge: '2 格血',
    label: '2 格血',
    desc: '两格血，弹幕密到没地方站。',
    meta: '弹幕密 · 硬碰硬',
    hp: 2,
    mul: 1.55,
    spawn: 0.92,
  },
};

const MODE_ORDER = ['cruise', 'assault', 'hell'];

const ENEMY_TYPES = {
  grunt: { hp: 1, w: 22, h: 20, score: 10, vy: 46, sway: 26 },
  dart: { hp: 1, w: 18, h: 18, score: 20, vy: 118, sway: 0 },
  tank: { hp: 3, w: 30, h: 26, score: 50, vy: 26, sway: 12 },
};

const ENEMY_ORDER = ['grunt', 'dart', 'tank'];

function modeOf(mode) {
  return MODES[mode] || MODES.assault;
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
    time: 0,
    wave: 1,
    nextWaveAt: WAVE_MS / 1000,
    ship: {
      x: W / 2,
      y: SHIP_Y,
      w: SHIP_W,
      h: SHIP_H,
      hp: m.hp,
      maxHp: m.hp,
      invulnUntil: 0,
      shieldUntil: 0,
      spreadUntil: 0,
    },
    bullets: [],
    ebullets: [],
    enemies: [],
    drops: [],
    particles: [],
    fireCd: 0,
    // 开局给两秒空场，先把手指放上来
    spawnCd: 2.0,
    over: false,
    reason: '',
    nextId: 1,
  };
}

// 手指（或触摸点）横坐标换到世界坐标，交给页面按缩放换算
function moveTo(state, x) {
  if (!state || state.over) return;
  const half = state.ship.w / 2;
  const min = half + 6;
  const max = state.W - half - 6;
  let nx = Number(x) || 0;
  if (nx < min) nx = min;
  if (nx > max) nx = max;
  state.ship.x = nx;
}

function shipAlive(state) {
  return state.ship.hp > 0;
}

function isInvuln(state) {
  return state.time < state.ship.invulnUntil || state.time < state.ship.shieldUntil;
}

function fireRate(state) {
  return FIRE_MS / 1000;
}


// ---------- 生成 ----------

function spawnEnemy(state, type, x) {
  const def = ENEMY_TYPES[type] || ENEMY_TYPES.grunt;
  const random = state.rng;
  const boost = 1 + (state.wave - 1) * 0.07;
  const e = {
    id: state.nextId++,
    type: type,
    x: x,
    baseX: x,
    y: -def.h - 6,
    w: def.w,
    h: def.h,
    hp: def.hp,
    maxHp: def.hp,
    vy: def.vy * state.mul * boost,
    sway: def.sway,
    phase: random() * Math.PI * 2,
    fireAt: 1.8 + random() * 1.6,
    hitAt: 0,
  };
  state.enemies.push(e);
  return e;
}

function spawnWave(state) {
  const random = state.rng;
  const wave = state.wave;
  const count = 1 + Math.floor(random() * (wave >= 4 ? 3 : 2));
  for (let i = 0; i < count; i++) {
    const roll = random();
    let type = 'grunt';
    if (roll > 0.82 && wave >= 2) type = 'tank';
    else if (roll > 0.5) type = 'dart';
    const pad = 40;
    const x = pad + random() * Math.max(1, state.W - pad * 2);
    spawnEnemy(state, type, x);
  }
  const interval = (state.spawnBase / (1 + (wave - 1) * 0.11)) * (0.85 + random() * 0.3);
  state.spawnCd = Math.max(0.42, interval);
}

function addBullet(state, x, y, vx, vy, from) {
  state[from === 'enemy' ? 'ebullets' : 'bullets'].push({
    x: x,
    y: y,
    vx: vx,
    vy: vy,
    r: from === 'enemy' ? 4 : 2.6,
  });
}

function shoot(state) {
  const s = state.ship;
  const spread = state.time < s.spreadUntil;
  const nose = s.y - s.h / 2;
  if (spread) {
    addBullet(state, s.x, nose, -120, -BULLET_SPEED, 'ship');
    addBullet(state, s.x, nose, 0, -BULLET_SPEED * 1.05, 'ship');
    addBullet(state, s.x, nose, 120, -BULLET_SPEED, 'ship');
  } else {
    addBullet(state, s.x - 5, nose, 0, -BULLET_SPEED, 'ship');
    addBullet(state, s.x + 5, nose, 0, -BULLET_SPEED, 'ship');
  }
}

function enemyShoot(state, e) {
  const s = state.ship;
  const dx = s.x - e.x;
  const dy = s.y - e.y;
  const len = Math.sqrt(dx * dx + dy * dy) || 1;
  const speed = 120 * state.mul;
  addBullet(state, e.x, e.y + e.h / 2, (dx / len) * speed, Math.max(40, (dy / len) * speed), 'enemy');
}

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

function dropAt(state, x, y) {
  const random = state.rng;
  const roll = random();
  let kind = 'power';
  if (roll > 0.62) kind = 'heal';
  else if (roll > 0.3) kind = 'shield';
  state.drops.push({ x: x, y: y, vy: 60, kind: kind, r: 9, t: 0 });
}

// 击杀掉落概率：普通 12%，重装 40%
function maybeDrop(state, e) {
  const chance = e.type === 'tank' ? 0.4 : 0.12;
  if (state.rng() < chance) dropAt(state, e.x, e.y);
}

// ---------- 主循环 ----------

function step(state, dtMs) {
  if (!state || state.over) return [];
  const events = [];
  let dt = Math.max(0, Math.min(50, Number(dtMs) || 0)) / 1000;
  if (!dt) return events;
  const random = state.rng;
  state.time += dt;

  // 波次：时间到就进下一波
  if (state.time >= state.nextWaveAt) {
    state.wave += 1;
    state.nextWaveAt += WAVE_MS / 1000;
    const bonus = WAVE_BONUS * state.wave;
    state.score += bonus;
    events.push({ type: 'wave', wave: state.wave, bonus: bonus });
    explode(state, state.W / 2, 12, 'rgba(125,211,252,', 10);
  }

  // 自动开火
  state.fireCd -= dt;
  if (state.fireCd <= 0) {
    shoot(state);
    state.fireCd = fireRate(state);
  }

  // 刷敌
  state.spawnCd -= dt;
  if (state.spawnCd <= 0) spawnWave(state);

  // 我方子弹
  for (let i = state.bullets.length - 1; i >= 0; i--) {
    const b = state.bullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.y < -12 || b.x < -12 || b.x > state.W + 12) state.bullets.splice(i, 1);
  }

  // 敌机
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    e.y += e.vy * dt;
    if (e.sway) {
      e.phase += dt * 2.2;
      e.x = e.baseX + Math.sin(e.phase) * e.sway;
      if (e.x < e.w / 2 + 4) e.x = e.w / 2 + 4;
      if (e.x > state.W - e.w / 2 - 4) e.x = state.W - e.w / 2 - 4;
    }
    if (e.type === 'tank') {
      e.fireAt -= dt;
      if (e.fireAt <= 0 && e.y > 0) {
        enemyShoot(state, e);
        e.fireAt = 2.1 + random() * 1.0;
      }
    }
    if (e.y - e.h / 2 > state.H + 20) {
      state.enemies.splice(i, 1);
      continue;
    }
    // 撞机：直接掉血 + 敌机炸掉
    if (!isInvuln(state) && overlapsShip(state, e)) {
      hurt(state, events);
      explode(state, e.x, e.y, 'rgba(248,113,113,', 12);
      state.enemies.splice(i, 1);
      if (state.over) return events;
    }
  }

  // 敌方子弹
  for (let i = state.ebullets.length - 1; i >= 0; i--) {
    const b = state.ebullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.y > state.H + 14 || b.y < -20 || b.x < -20 || b.x > state.W + 20) {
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
    let hit = false;
    for (let k = state.enemies.length - 1; k >= 0; k--) {
      const e = state.enemies[k];
      if (Math.abs(b.x - e.x) > e.w / 2 + b.r) continue;
      if (Math.abs(b.y - e.y) > e.h / 2 + b.r) continue;
      hit = true;
      e.hp -= BULLET_DMG;
      e.hitAt = state.time;
      state.bullets.splice(i, 1);
      if (e.hp <= 0) {
        const def = ENEMY_TYPES[e.type];
        state.score += def.score;
        state.kills += 1;
        events.push({ type: 'kill', kind: e.type, score: def.score });
        explode(state, e.x, e.y, 'rgba(251,191,36,', 10);
        maybeDrop(state, e);
        state.enemies.splice(k, 1);
      }
      break;
    }
    if (hit) continue;
  }

  // 掉落物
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

function overlapsShip(state, e) {
  const s = state.ship;
  return Math.abs(e.x - s.x) < (e.w + s.w) / 2 - 2 && Math.abs(e.y - s.y) < (e.h + s.h) / 2 - 2;
}

function hurt(state, events) {
  const s = state.ship;
  s.hp -= 1;
  s.invulnUntil = state.time + HURT_INVULN_MS / 1000;
  events.push({ type: 'hurt', left: s.hp });
  explode(state, s.x, s.y, 'rgba(248,113,113,', 14);
  if (s.hp <= 0) {
    s.hp = 0;
    state.over = true;
    state.reason = 'down';
    events.push({ type: 'over' });
  }
}

function applyDrop(state, kind, events) {
  const s = state.ship;
  if (kind === 'power') {
    s.spreadUntil = state.time + SPREAD_MS / 1000;
    events.push({ type: 'drop', kind: 'power', ms: SPREAD_MS });
  } else if (kind === 'shield') {
    s.shieldUntil = state.time + SHIELD_MS / 1000;
    events.push({ type: 'drop', kind: 'shield', ms: SHIELD_MS });
  } else {
    if (s.hp < s.maxHp) {
      s.hp += 1;
      events.push({ type: 'drop', kind: 'heal', full: false, left: s.hp });
    } else {
      state.score += HEAL_FULL_SCORE;
      events.push({ type: 'drop', kind: 'heal', full: true, score: HEAL_FULL_SCORE });
    }
  }
}

function spreadLeft(state) {
  const left = state.ship.spreadUntil - state.time;
  return left > 0 ? left : 0;
}

function shieldLeft(state) {
  const left = state.ship.shieldUntil - state.time;
  return left > 0 ? left : 0;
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
  SHIP_Y: SHIP_Y,
  FIRE_MS: FIRE_MS,
  BULLET_SPEED: BULLET_SPEED,
  SPREAD_MS: SPREAD_MS,
  SHIELD_MS: SHIELD_MS,
  HURT_INVULN_MS: HURT_INVULN_MS,
  HEAL_FULL_SCORE: HEAL_FULL_SCORE,
  WAVE_MS: WAVE_MS,
  WAVE_BONUS: WAVE_BONUS,
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  ENEMY_TYPES: ENEMY_TYPES,
  ENEMY_ORDER: ENEMY_ORDER,
  modeOf: modeOf,
  newGame: newGame,
  moveTo: moveTo,
  step: step,
  shoot: shoot,
  spawnWave: spawnWave,
  spawnEnemy: spawnEnemy,
  isInvuln: isInvuln,
  spreadLeft: spreadLeft,
  shieldLeft: shieldLeft,
  shipAlive: shipAlive,
  formatTime: formatTime,
};
