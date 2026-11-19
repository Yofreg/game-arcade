// 跑酷（Endless Runner）的核心逻辑：自动向前跑，点一下跳、再点一下二段跳，下滑键滑铲。
//
// 坐标系用「设计像素」：地面 y = 0，向上为正，所有物体的 y 都表示「底边离地多高」。
// 画布高度 WORLD_H = 300，地面画在 GROUND_Y 那一行，页面按实际容器等比缩放。
//
// 三种障碍：
//   spike 尖刺 h40 —— 跳过去
//   block 木箱 h62 —— 跳过去（起跳要早一点）
//   bar   横杆 底边离地 40、本身高 34 —— 站着会撞头，必须滑铲（滑铲高度 28）
// 金币在空中或地面上方，吃到 +10 分；跑过的距离每 20px 记 1 米。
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
// 一级跳峰值约 132（原来 171，人飘在半空、障碍在脚下一闪而过），二段再补 87。
// 压低后起跳落点更实、节奏更快；过木箱的安全起跳窗口还有 100 来像素，不至于卡手。
const JUMP_V = 860;
const JUMP2_V = 700;
const SLIDE_MS = 620;

// 障碍从多远处生成（比画面宽一截，进画面前就已经在列表里）
const SPAWN_X = 940;
const PX_PER_METER = 20;
const COIN_SCORE = 10;

const OBSTACLES = {
  spike: { w: 34, h: 40, y: 0 },
  block: { w: 42, h: 62, y: 0 },
  bar: { w: 96, h: 34, y: 40 },
};

const OBSTACLE_ORDER = ['spike', 'block', 'bar'];

const MODES = {
  slow: {
    key: 'slow',
    name: '慢跑',
    badge: '0.8×',
    label: '0.8×',
    desc: '起步慢，障碍来得疏，适合先摸清跳跃手感。',
    meta: '速度 300',
    speed: 300,
    ramp: 1.0,
  },
  normal: {
    key: 'normal',
    name: '标准',
    badge: '1.0×',
    label: '1.0×',
    desc: '标准速度，越跑越快，跑到 400 米开始有点紧。',
    meta: '速度 390',
    speed: 390,
    ramp: 1.0,
  },
  fast: {
    key: 'fast',
    name: '极速',
    badge: '1.25×',
    label: '1.25×',
    desc: '一上来就快，障碍更密，反应慢半拍就撞上。',
    meta: '速度 480',
    speed: 480,
    ramp: 1.2,
  },
};

const MODE_ORDER = ['slow', 'normal', 'fast'];

function modeOf(mode) {
  return MODES[mode] || MODES.normal;
}

function playerHeight(state) {
  return state.player.sliding ? SLIDE_H : STAND_H;
}

// 速度随距离缓慢爬升：跑到 9000px（450 米）封顶 1.8 倍
function speedAt(state) {
  const ramp = 1 + Math.min(0.8, (state.dist / 9000) * state.ramp);
  return state.speedBase * ramp;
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
    score: 0,
    time: 0,
    obstacles: [],
    nextSpawnAt: 460,
    nextCoinAt: 320,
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

// ---------- 生成 ----------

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
  // 间距按「当前速度 × 时间」算：横杆后面留更长的缓冲，滑铲完还来得及跳
  let gap = state.speed * (0.68 + random() * 0.5);
  if (type === 'bar') gap *= 1.28;
  state.nextSpawnAt = state.dist + gap;
  state.lastType = type;
}

function spawnCoin(state, rng) {
  const random = typeof rng === 'function' ? rng : state.rng;
  const high = random() < 0.38;
  state.obstacles.push({
    id: 'c' + state.nextCoinAt,
    type: 'coin',
    x: SPAWN_X,
    y: high ? 128 : 62,
    w: 22,
    h: 22,
    scored: false,
  });
  state.nextCoinAt = state.dist + state.speed * (0.55 + random() * 0.6);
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

  // 障碍左移
  const list = state.obstacles;
  for (let i = list.length - 1; i >= 0; i--) {
    const o = list[i];
    o.x -= state.speed * dt;
    if (o.x + o.w < -60) list.splice(i, 1);
  }

  // 生成
  if (state.dist >= state.nextSpawnAt) {
    spawnObstacle(state, pickType(typeof rng === 'function' ? rng : state.rng, state.lastType), rng);
    events.push({ type: 'spawn' });
  }
  if (state.dist >= state.nextCoinAt) {
    spawnCoin(state, rng);
  }

  // 碰撞与吃金币
  const ph = playerHeight(state);
  const px = p.x;
  const py = p.y;
  for (let i = list.length - 1; i >= 0; i--) {
    const o = list[i];
    const overlapX = o.x < px + PLAYER_W && o.x + o.w > px;
    if (!overlapX) continue;
    const overlapY = o.y < py + ph && o.y + o.h > py;
    if (!overlapY) continue;

    if (o.type === 'coin') {
      list.splice(i, 1);
      state.coins++;
      state.score += COIN_SCORE;
      events.push({ type: 'coin', score: COIN_SCORE });
      continue;
    }
    state.over = true;
    state.overReason = o.type;
    state.hitAt = state.dist;
    events.push({ type: 'over', reason: o.type });
    break;
  }

  // 距离分：每 20px 1 米
  const meters = Math.floor(state.dist / PX_PER_METER);
  state.score = meters + state.coins * COIN_SCORE;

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
    if (type && o.type !== type) continue;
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
  OBSTACLES: OBSTACLES,
  OBSTACLE_ORDER: OBSTACLE_ORDER,
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  modeOf: modeOf,
  playerHeight: playerHeight,
  speedAt: speedAt,
  newGame: newGame,
  jump: jump,
  slide: slide,
  pickType: pickType,
  spawnObstacle: spawnObstacle,
  spawnCoin: spawnCoin,
  step: step,
  meters: meters,
  barOverhead: barOverhead,
  nextObstacle: nextObstacle,
  formatTime: formatTime,
};
