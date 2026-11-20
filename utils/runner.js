// 跑酷（Endless Runner）的核心逻辑：自动向前跑，点一下跳、再点一下二段跳，下滑键滑铲。
//
// 坐标系用「设计像素」：地面 y = 0，向上为正，所有物体的 y 都表示「底边离地多高」。
// 画布高度 WORLD_H = 300，地面画在 GROUND_Y 那一行，页面按实际容器等比缩放。
//
// 三种障碍（撞上扣 1 格血，血扣光才结束）：
//   spike 尖刺 h40 —— 跳过去
//   block 木箱 h62 —— 跳过去（起跳要早一点）
//   bar   横杆 底边离地 40、本身高 34 —— 站着会撞头，必须滑铲（滑铲高度 28）
//
// 四种拾取物：
//   coin    小金币 +10 分
//   bigcoin 大金币 +30 分
//   heal    回 1 格血；满血时折成 50 分；仙人模式不刷这个
//   shield  拾取后 5 秒无敌
//
// 生成按距离排程（不是按屏幕刷新）：
//   小金币  每 1000 米一个窗口，窗口里随机 1~5 枚
//   大金币  每 2000 米一个窗口，窗口里随机 1~2 枚
//   回血 / 护盾  各自独立，两枚之间隔 2000~5000 米
//
// 所有函数都不碰 wx / DOM，纯状态进、纯状态出，可以在 node 里直接跑测试。

const WORLD_H = 300;
// 地面压到 236：留一层厚土，山丘和障碍落到画面中下部，免得整块画布空成一片天
const GROUND_Y = 236;

const PLAYER_X = 96;
const PLAYER_W = 30;
const STAND_H = 52;
const SLIDE_H = 28;

const GRAVITY = 2800;
// 一级跳峰值约 132，二段再补 87。压低以后起跳落点更实，节奏也更快。
const JUMP_V = 860;
const JUMP2_V = 700;
const SLIDE_MS = 620;

// 障碍 / 道具从多远处生成（比画面宽一截，进画面前就已经在列表里）
const SPAWN_X = 940;
const PX_PER_METER = 20;

const COIN_SCORE = 10;
const BIGCOIN_SCORE = 30;
const HEAL_FULL_SCORE = 50;
const SHIELD_MS = 5000;
// 挨一下之后的无敌时间：不然贴着障碍的那几帧会连着扣光
const HURT_GRACE_MS = 900;

// 道具排程：窗口长度都按米算，生成位置再换算成像素
const COIN_WINDOW_M = 1000;
const BIG_WINDOW_M = 2000;
const RARE_MIN_M = 2000;
const RARE_MAX_M = 5000;

const OBSTACLES = {
  spike: { w: 34, h: 40, y: 0 },
  // 木箱从 42×62 收到 38×54：低速度档一次跳跃只飞 130px 出头，
  // 障碍再宽一点，起跳窗口就窄到 150ms 以下了，新手反而最难跳。
  block: { w: 38, h: 54, y: 0 },
  bar: { w: 96, h: 34, y: 40 },
};

const OBSTACLE_ORDER = ['spike', 'block', 'bar'];

const PICKUPS = {
  coin: { w: 22, h: 22 },
  bigcoin: { w: 30, h: 30 },
  heal: { w: 26, h: 26 },
  shield: { w: 26, h: 26 },
};

const PICKUP_ORDER = ['coin', 'bigcoin', 'heal', 'shield'];

// 道具离地高度：横杆顶在 74，所以最低也放到 80，免得和横杆叠在一起
const PICKUP_Y = { low: 80, mid: 104, high: 128 };

const MODES = {
  novice: {
    key: 'novice',
    name: '新手',
    badge: '240',
    label: '240',
    desc: '四格血，慢慢热身。',
    meta: '速度 240 · 4 格血',
    speed: 240,
    lives: 4,
    ramp: 0.6,
  },
  normal: {
    key: 'normal',
    name: '普通',
    badge: '300',
    label: '300',
    desc: '三格血，标准节奏。',
    meta: '速度 300 · 3 格血',
    speed: 300,
    lives: 3,
    ramp: 0.6,
  },
  master: {
    key: 'master',
    name: '高手',
    badge: '360',
    label: '360',
    desc: '两格血，越跑越快。',
    meta: '速度 360 · 2 格血',
    speed: 360,
    lives: 2,
    ramp: 0.5,
  },
  immortal: {
    key: 'immortal',
    name: '仙人',
    badge: '420',
    label: '420',
    desc: '两格血，不刷回血。',
    meta: '速度 420 · 2 格血 · 无回血',
    speed: 420,
    lives: 2,
    ramp: 0.4,
  },
};

const MODE_ORDER = ['novice', 'normal', 'master', 'immortal'];

function modeOf(mode) {
  return MODES[mode] || MODES.normal;
}

function playerHeight(state) {
  return state.player.sliding ? SLIDE_H : STAND_H;
}

function isObstacle(o) {
  return o.type === 'spike' || o.type === 'block' || o.type === 'bar';
}

function isPickup(o) {
  return !isObstacle(o);
}

// 速度随距离缓慢爬升：跑到 9000px（450 米）封顶 1.5 倍
function speedAt(state) {
  const ramp = 1 + Math.min(0.5, (state.dist / 9000) * state.ramp);
  return state.speedBase * ramp;
}

function shieldLeft(state) {
  const left = state.invincibleUntil - state.time;
  return left > 0 ? left : 0;
}

function isShielded(state) {
  return state.time < state.invincibleUntil;
}

// 挨打之后的一小段无敌，防止同一个障碍连着扣血
function isGrace(state) {
  return state.time < state.graceUntil;
}

function newGame(mode, rng) {
  const m = modeOf(mode);
  const random = typeof rng === 'function' ? rng : Math.random;
  const state = {
    mode: m.key,
    speedBase: m.speed,
    ramp: m.ramp,
    speed: m.speed,
    dist: 0,
    coins: 0,
    bonus: 0,
    score: 0,
    time: 0,
    lives: m.lives,
    maxLives: m.lives,
    invincibleUntil: 0,
    graceUntil: 0,
    hits: 0,
    heals: 0,
    shields: 0,
    obstacles: [],
    coinPlan: [],
    bigPlan: [],
    coinWindowM: 0,
    bigWindowM: 0,
    nextHealAt: 0,
    nextShieldAt: 0,
    nextSpawnAt: 460,
    lastType: '',
    over: false,
    overReason: '',
    hitAt: 0,
    rng: random,
    player: {
      x: PLAYER_X,
      y: 0,
      vy: 0,
      onGround: true,
      jumps: 0,
      sliding: false,
      slideLeft: 0,
    },
  };
  state.speed = speedAt(state);

  // 第一枚回血 / 护盾提前一点，别让玩家跑了半分钟还没见过道具；
  // 之后严格按 2000~5000 米一枚的间隔刷。
  state.nextHealAt = (260 + random() * 340) * PX_PER_METER;
  state.nextShieldAt = (320 + random() * 380) * PX_PER_METER;
  if (m.key === 'immortal') state.nextHealAt = Infinity;

  planCoins(state, random);
  planBig(state, random);
  return state;
}

// ---------- 操作 ----------

function jump(state) {
  if (state.over) return false;
  const p = state.player;
  if (p.onGround) {
    p.vy = JUMP_V;
    p.onGround = false;
    p.jumps = 1;
    p.sliding = false;
    p.slideLeft = 0;
    return true;
  }
  if (p.jumps < 2) {
    p.vy = JUMP2_V;
    p.jumps = 2;
    return true;
  }
  return false;
}

function slide(state) {
  if (state.over) return false;
  const p = state.player;
  if (!p.onGround) {
    // 空中按滑铲：直接往下砸，落地就进入滑铲
    p.vy = Math.min(p.vy, -1400);
    p.sliding = true;
    p.slideLeft = SLIDE_MS;
    return true;
  }
  p.sliding = true;
  p.slideLeft = SLIDE_MS;
  return true;
}

// ---------- 障碍生成 ----------

function pickType(rng, lastType) {
  const roll = rng();
  let type = 'spike';
  if (roll < 0.4) type = 'spike';
  else if (roll < 0.68) type = 'block';
  else type = 'bar';
  // 连着两根横杆会把玩家卡在滑铲里，强制换一种
  if (type === 'bar' && lastType === 'bar') type = 'spike';
  return type;
}

function spawnObstacle(state, type, rng) {
  const def = OBSTACLES[type] || OBSTACLES.spike;
  const random = typeof rng === 'function' ? rng : state.rng;
  state.obstacles.push({
    id: state.nextSpawnAt,
    type: type,
    x: SPAWN_X,
    y: def.y,
    w: def.w,
    h: def.h,
    scored: false,
  });
  // 间距按「当前速度 × 时间」算：慢速档一秒只跑 240px，间距不能再按老口径压，
  // 否则一次跳跃的落点就叠在下一个障碍上。最紧也留 0.95 秒，跳完还站得稳。
  let gap = state.speed * (0.95 + random() * 0.55);
  if (type === 'bar') gap *= 1.22;
  state.nextSpawnAt = state.dist + gap;
  state.lastType = type;
}

// ---------- 道具排程 ----------

// 每 1000 米开一个窗口，窗口里随机 1~5 枚小金币
function planCoins(state, rng) {
  const n = 1 + Math.floor(rng() * 5);
  const from = state.coinWindowM;
  const opening = from === 0;
  const list = [];
  for (let i = 0; i < n; i++) {
    // 开局第一枚压在前四分之一，免得要跑大半分钟才见到第一枚
    const t = opening && i === 0 ? rng() * 0.25 : (i + rng()) / n;
    list.push(Math.round((from + t * COIN_WINDOW_M) * PX_PER_METER));
  }
  list.sort(function (a, b) {
    return a - b;
  });
  for (let i = 0; i < list.length; i++) {
    state.coinPlan.push({ at: list[i], type: 'coin' });
  }
  state.coinWindowM = from + COIN_WINDOW_M;
}

// 每 2000 米开一个窗口，窗口里随机 1~2 枚大金币
function planBig(state, rng) {
  const n = 1 + Math.floor(rng() * 2);
  const from = state.bigWindowM;
  const opening = from === 0;
  const list = [];
  for (let i = 0; i < n; i++) {
    const t = opening && i === 0 ? rng() * 0.2 : (i + rng()) / n;
    list.push(Math.round((from + t * BIG_WINDOW_M) * PX_PER_METER));
  }
  list.sort(function (a, b) {
    return a - b;
  });
  for (let i = 0; i < list.length; i++) {
    state.bigPlan.push({ at: list[i], type: 'bigcoin' });
  }
  state.bigWindowM = from + BIG_WINDOW_M;
}

// 两枚稀有道具之间隔 2000~5000 米（回血和护盾各算各的）
function rareGap(rng) {
  return (RARE_MIN_M + rng() * (RARE_MAX_M - RARE_MIN_M)) * PX_PER_METER;
}

function pickupHeight(type, rng) {
  if (type === 'bigcoin') return rng() < 0.5 ? PICKUP_Y.mid : PICKUP_Y.high;
  if (type === 'coin') return rng() < 0.62 ? PICKUP_Y.low : PICKUP_Y.mid;
  return PICKUP_Y.low;
}

function spawnPickup(state, type, rng) {
  const random = typeof rng === 'function' ? rng : state.rng;
  const def = PICKUPS[type] || PICKUPS.coin;
  state.obstacles.push({
    id: 'p' + type + Math.round(state.dist),
    type: type,
    x: SPAWN_X,
    y: pickupHeight(type, random),
    w: def.w,
    h: def.h,
    scored: false,
  });
}

// 兼容旧接口：等价于刷一枚小金币
function spawnCoin(state, rng) {
  spawnPickup(state, 'coin', rng);
}

// ---------- 主循环 ----------

// 玩家正上方是否压着一根横杆（滑铲要不要继续）
function barOverhead(state) {
  const p = state.player;
  for (let i = 0; i < state.obstacles.length; i++) {
    const o = state.obstacles[i];
    if (o.type !== 'bar') continue;
    if (o.x < p.x + PLAYER_W + 6 && o.x + o.w > p.x - 6) return true;
  }
  return false;
}

function step(state, dtMs, rng) {
  if (!state || state.over) return [];
  const events = [];
  const dt = Math.max(0, Math.min(50, Number(dtMs) || 0)) / 1000;
  if (!dt) return events;
  const random = typeof rng === 'function' ? rng : state.rng;

  const p = state.player;
  state.time += dt;

  // 滑铲计时：时间到了还要看头顶有没有横杆，没过去就继续贴着地滑
  if (p.sliding) {
    p.slideLeft -= dt * 1000;
    if (p.slideLeft <= 0 && p.onGround) {
      if (barOverhead(state)) p.slideLeft = 60;
      else {
        p.sliding = false;
        p.slideLeft = 0;
      }
    }
  }

  // 竖直方向
  p.vy -= GRAVITY * dt;
  p.y += p.vy * dt;
  if (p.y <= 0) {
    p.y = 0;
    p.vy = 0;
    if (!p.onGround) {
      p.onGround = true;
      p.jumps = 0;
      events.push({ type: 'land' });
    }
    if (p.sliding && p.slideLeft <= 0) p.sliding = false;
  }

  // 前进
  state.dist += state.speed * dt;
  state.speed = speedAt(state);

  // 所有实体左移
  const list = state.obstacles;
  for (let i = list.length - 1; i >= 0; i--) {
    const o = list[i];
    o.x -= state.speed * dt;
    if (o.x + o.w < -60) list.splice(i, 1);
  }

  // 障碍：按距离生成
  if (state.dist >= state.nextSpawnAt) {
    spawnObstacle(state, pickType(random, state.lastType), random);
    events.push({ type: 'spawn' });
  }

  // 道具：窗口用完就排下一个窗口
  if (!state.coinPlan.length) planCoins(state, random);
  while (state.coinPlan.length && state.dist >= state.coinPlan[0].at) {
    spawnPickup(state, 'coin', random);
    state.coinPlan.shift();
  }
  if (!state.bigPlan.length) planBig(state, random);
  while (state.bigPlan.length && state.dist >= state.bigPlan[0].at) {
    spawnPickup(state, 'bigcoin', random);
    state.bigPlan.shift();
  }
  if (state.dist >= state.nextHealAt) {
    spawnPickup(state, 'heal', random);
    state.nextHealAt += rareGap(random);
    if (state.mode === 'immortal') state.nextHealAt = Infinity;
  }
  if (state.dist >= state.nextShieldAt) {
    spawnPickup(state, 'shield', random);
    state.nextShieldAt += rareGap(random);
  }

  // 碰撞与拾取
  const ph = playerHeight(state);
  const px = p.x;
  const py = p.y;
  for (let i = list.length - 1; i >= 0; i--) {
    const o = list[i];
    const overlapX = o.x < px + PLAYER_W && o.x + o.w > px;
    if (!overlapX) continue;
    const overlapY = o.y < py + ph && o.y + o.h > py;
    if (!overlapY) continue;

    if (o.type === 'coin' || o.type === 'bigcoin') {
      const add = o.type === 'bigcoin' ? BIGCOIN_SCORE : COIN_SCORE;
      list.splice(i, 1);
      state.coins++;
      state.bonus += add;
      events.push({ type: o.type, score: add });
      continue;
    }

    if (o.type === 'heal') {
      list.splice(i, 1);
      if (state.lives < state.maxLives) {
        state.lives++;
        state.heals++;
        events.push({ type: 'heal', full: false, left: state.lives });
      } else {
        state.bonus += HEAL_FULL_SCORE;
        events.push({ type: 'heal', full: true, score: HEAL_FULL_SCORE });
      }
      continue;
    }

    if (o.type === 'shield') {
      list.splice(i, 1);
      state.invincibleUntil = state.time + SHIELD_MS / 1000;
      state.shields++;
      events.push({ type: 'shield', ms: SHIELD_MS });
      continue;
    }

    // 障碍：护盾期或挨打后的硬直期不扣血
    if (isShielded(state) || isGrace(state)) continue;
    state.lives -= 1;
    state.hits++;
    state.graceUntil = state.time + HURT_GRACE_MS / 1000;
    events.push({ type: 'hurt', left: state.lives, reason: o.type });
    if (state.lives <= 0) {
      state.lives = 0;
      state.over = true;
      state.overReason = o.type;
      state.hitAt = state.dist;
      events.push({ type: 'over', reason: o.type });
      break;
    }
  }

  // 距离分：每 20px 1 米，再加拾取分
  state.score = Math.floor(state.dist / PX_PER_METER) + state.bonus;

  return events;
}

// ---------- 供页面 / 测试用的小工具 ----------

function meters(state) {
  return Math.floor(state.dist / PX_PER_METER);
}

// 最近的、在玩家前方的那一个障碍
function nextObstacle(state, type) {
  let best = null;
  for (let i = 0; i < state.obstacles.length; i++) {
    const o = state.obstacles[i];
    if (o.x + o.w < PLAYER_X) continue;
    if (type) {
      if (o.type !== type) continue;
    } else if (!isObstacle(o)) continue;
    if (!best || o.x < best.x) best = o;
  }
  return best;
}

function formatTime(seconds) {
  const total = Math.floor(seconds || 0);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' + s : s);
}

module.exports = {
  WORLD_H: WORLD_H,
  GROUND_Y: GROUND_Y,
  PLAYER_X: PLAYER_X,
  PLAYER_W: PLAYER_W,
  STAND_H: STAND_H,
  SLIDE_H: SLIDE_H,
  GRAVITY: GRAVITY,
  JUMP_V: JUMP_V,
  JUMP2_V: JUMP2_V,
  SLIDE_MS: SLIDE_MS,
  SPAWN_X: SPAWN_X,
  PX_PER_METER: PX_PER_METER,
  COIN_SCORE: COIN_SCORE,
  BIGCOIN_SCORE: BIGCOIN_SCORE,
  HEAL_FULL_SCORE: HEAL_FULL_SCORE,
  SHIELD_MS: SHIELD_MS,
  HURT_GRACE_MS: HURT_GRACE_MS,
  COIN_WINDOW_M: COIN_WINDOW_M,
  BIG_WINDOW_M: BIG_WINDOW_M,
  RARE_MIN_M: RARE_MIN_M,
  RARE_MAX_M: RARE_MAX_M,
  OBSTACLES: OBSTACLES,
  OBSTACLE_ORDER: OBSTACLE_ORDER,
  PICKUPS: PICKUPS,
  PICKUP_ORDER: PICKUP_ORDER,
  PICKUP_Y: PICKUP_Y,
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  modeOf: modeOf,
  playerHeight: playerHeight,
  isObstacle: isObstacle,
  isPickup: isPickup,
  speedAt: speedAt,
  shieldLeft: shieldLeft,
  isShielded: isShielded,
  isGrace: isGrace,
  newGame: newGame,
  jump: jump,
  slide: slide,
  pickType: pickType,
  spawnObstacle: spawnObstacle,
  planCoins: planCoins,
  planBig: planBig,
  rareGap: rareGap,
  pickupHeight: pickupHeight,
  spawnPickup: spawnPickup,
  spawnCoin: spawnCoin,
  step: step,
  meters: meters,
  barOverhead: barOverhead,
  nextObstacle: nextObstacle,
  formatTime: formatTime,
};
