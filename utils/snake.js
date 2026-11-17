// 贪吃蛇核心逻辑：只算规则，不碰渲染与 wx 接口，方便无头测试
//
// 计分口径（v2）：
//   通关线 = 1000 分，所有模式一致；「无尽模式」不设上限，直到死为止。
//   种子分五种，每轮必出一颗红色，另外四种各自 20% 概率「额外出」一颗，
//   但一轮最多只额外出一颗 —— 也就是桌面上永远 1~2 颗；
//   吃掉其中一颗，另一颗立刻消失，然后整轮重新生成。
//
// 模式：
//   classic 经典 —— 撞墙从另一边穿出来，1000 分过关
//   casual  娱乐 —— 穿墙 + 盘面上撒 15 根柱子（碰到即死），1000 分过关
//   endless 无尽 —— 同经典，但没有分数上限，比谁撑得久

const SIZE = 20; // 20 × 20 棋盘（400 格）
const PILLAR_COUNT = 15; // 娱乐模式的柱子数量
const INIT_LENGTH = 5; // 初始长度
const WIN_SCORE = 1000; // 1000 分过关（无尽模式不判定）

// ---------- 种子 ----------
const SEED_RED = 'red'; // 普通红色：+10
const SEED_GOLD = 'gold'; // 金色：+30，5 秒内速度 ×2
const SEED_BLUE = 'blue'; // 蓝色：随机 -10 / +10 / +20 / +30 / +50
const SEED_PURPLE = 'purple'; // 紫色：+30 并整条掉头
const SEED_RAINBOW = 'rainbow'; // 彩色：+10，50% 长度 -1 / 50% 长度 +2

const SPECIAL_SEEDS = [SEED_GOLD, SEED_BLUE, SEED_PURPLE, SEED_RAINBOW];
const SEED_EXTRA_CHANCE = 0.2; // 每种特殊种子作为「额外那颗」出现的概率

const SEED_INFO = {
  red: { name: '红', color: '#fb7185', desc: '+10 分' },
  gold: { name: '金', color: '#fbbf24', desc: '+30 分 · 5 秒双倍速' },
  blue: { name: '蓝', color: '#60a5fa', desc: '随机 -10 ~ +50 分' },
  purple: { name: '紫', color: '#c084fc', desc: '+30 分并掉头' },
  rainbow: { name: '彩', color: '#f472b6', desc: '+10 分 · 长度 ±' },
};

const GOLD_BOOST_MS = 5000; // 金种加速持续 5 秒
const GOLD_BOOST_FACTOR = 2; // 速度翻倍
const GOLD_SCORE = 30;
const PURPLE_SCORE = 30;
const RAINBOW_SCORE = 10;
const RAINBOW_SHRINK = 0.5; // 彩色种子：50% 缩短、50% 加长

// 蓝色种子的收益表（累加概率，正好 1.00）
const BLUE_TABLE = [
  { delta: -10, p: 0.25 },
  { delta: 10, p: 0.25 },
  { delta: 20, p: 0.25 },
  { delta: 30, p: 0.15 },
  { delta: 50, p: 0.1 },
];

// ---------- 模式 ----------
const MODE_NAMES = {
  classic: '经典模式',
  casual: '娱乐模式',
  endless: '无尽模式',
};

const MODE_ORDER = ['classic', 'casual', 'endless'];

// 所有模式都穿墙，所以提示里不再有「撞墙结束」
const MODE_HINTS = {
  classic: '撞墙从另一边出来 · 1000 分过关',
  casual: '穿墙 + 15 根柱子 · 1000 分过关',
  endless: '穿墙 · 没有分数上限，比谁撑得久',
};

const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const OPPOSITE = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

const SPEED_VALUES = [1, 1.2, 1.5, 2];

function newBoard() {
  const board = [];
  for (let y = 0; y < SIZE; y++) {
    board.push(new Array(SIZE).fill(0));
  }
  return board;
}

function rand01(rng) {
  const r = typeof rng === 'function' ? rng : Math.random;
  const v = Number(r());
  if (!(v >= 0)) return 0;
  if (v >= 1) return 0.999999;
  return v;
}

function randInt(n, rng) {
  const v = Math.floor(rand01(rng) * n);
  if (v < 0) return 0;
  if (v >= n) return n - 1;
  return v;
}

function key(x, y) {
  return x + ',' + y;
}

function isOpposite(a, b) {
  const va = DIRS[a];
  const vb = DIRS[b];
  if (!va || !vb) return false;
  return va.x + vb.x === 0 && va.y + vb.y === 0;
}

// 随机撒柱子：不压蛇身，也不摆在蛇头正前方 4 格内，避免一开局就贴脸
function addPillars(state, count, rng) {
  const busy = {};
  state.snake.forEach(function (c) {
    busy[key(c.x, c.y)] = 1;
  });
  const head = state.snake[0];
  for (let i = 1; i <= 4; i++) {
    const x = head.x + i;
    if (x < SIZE) busy[key(x, head.y)] = 1;
  }

  let placed = 0;
  let guard = 0;
  const limit = count * 200 + 500;
  while (placed < count && guard < limit) {
    guard++;
    const x = randInt(SIZE, rng);
    const y = randInt(SIZE, rng);
    if (busy[key(x, y)]) continue;
    busy[key(x, y)] = 1;
    state.board[y][x] = 1;
    placed++;
  }
  return placed;
}

function occupiedMap(state) {
  const map = {};
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (state.board[y][x]) map[key(x, y)] = 1;
    }
  }
  state.snake.forEach(function (c) {
    map[key(c.x, c.y)] = 1;
  });
  return map;
}

function countOccupied(state) {
  return Object.keys(occupiedMap(state)).length;
}

// 空格列表（种子只往空格里放）
function freeCells(state) {
  const busy = occupiedMap(state);
  const free = [];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (!busy[key(x, y)]) free.push({ x: x, y: y });
    }
  }
  return free;
}

// 这一轮要不要额外出一颗特殊种子：四种各自 20% 独立判定，
// 命中多种时只取其中一种（「最多一次额外产生其中一颗」）
function rollExtraSeed(rng) {
  const hits = [];
  for (let i = 0; i < SPECIAL_SEEDS.length; i++) {
    if (rand01(rng) < SEED_EXTRA_CHANCE) hits.push(SPECIAL_SEEDS[i]);
  }
  if (!hits.length) return '';
  return hits[randInt(hits.length, rng)];
}

// 生成一轮种子：红必出 + 最多一颗特殊种子；没有空格返回 null（棋盘满了）
// 返回值是数组，调用方直接替换 state.foods —— 上一轮没吃掉的那颗就此消失
function placeSeeds(state, rng) {
  const free = freeCells(state);
  if (!free.length) return null;

  const red = free.splice(randInt(free.length, rng), 1)[0];
  const list = [{ x: red.x, y: red.y, kind: SEED_RED }];

  const extra = rollExtraSeed(rng);
  if (extra && free.length) {
    const cell = free[randInt(free.length, rng)];
    list.push({ x: cell.x, y: cell.y, kind: extra });
  }
  return list;
}

function foodIndexAt(foods, x, y) {
  if (!foods || !foods.length) return -1;
  for (let i = 0; i < foods.length; i++) {
    if (foods[i].x === x && foods[i].y === y) return i;
  }
  return -1;
}

// 蓝色种子的随机收益
function pickBlueDelta(rng) {
  const r = rand01(rng);
  let acc = 0;
  for (let i = 0; i < BLUE_TABLE.length; i++) {
    acc += BLUE_TABLE[i].p;
    if (r < acc) return BLUE_TABLE[i].delta;
  }
  return BLUE_TABLE[BLUE_TABLE.length - 1].delta;
}

function createState(mode, rng) {
  const m = MODE_NAMES[mode] ? mode : 'classic';
  const cy = Math.floor(SIZE / 2);
  // 头在最右端、身体向左铺，起始列保证整条都落在棋盘内
  const cx = Math.max(Math.floor(SIZE / 2), INIT_LENGTH - 1);
  const snake = [];
  for (let i = 0; i < INIT_LENGTH; i++) snake.push({ x: cx - i, y: cy });
  const state = {
    mode: m,
    size: SIZE,
    board: newBoard(),
    snake: snake,
    dir: 'right',
    foods: [],
    boostMs: 0, // 金种加速剩余毫秒
    grow: 0, // 待补的长度（彩色种子 +2 的第二次 +1）
    eaten: 0,
    score: 0,
    steps: 0,
    alive: true,
    won: false,
  };
  if (m === 'casual') addPillars(state, PILLAR_COUNT, rng);
  state.foods = placeSeeds(state, rng) || [];
  return state;
}

function cloneState(state, patch) {
  const next = {
    mode: state.mode,
    size: state.size,
    board: state.board,
    snake: state.snake,
    dir: state.dir,
    foods: state.foods,
    boostMs: state.boostMs,
    grow: state.grow,
    eaten: state.eaten,
    score: state.score,
    steps: state.steps,
    alive: state.alive,
    won: state.won,
  };
  if (patch) {
    Object.keys(patch).forEach(function (k) {
      next[k] = patch[k];
    });
  }
  return next;
}

// 走一步。dir 是玩家当前想走的方向（与当前方向相反时会被忽略，防止 180° 掉头）
// 返回 { state, event, seed, delta, lengthDelta, reversed, boosted }
//   event: move | eat | self | pillar | win
function step(state, dir, rng) {
  const wanted = DIRS[dir] && !isOpposite(dir, state.dir) ? dir : state.dir;
  const v = DIRS[wanted];
  const head = state.snake[0];
  // 所有模式都穿墙：从一边出去，从另一边进来
  const nx = ((head.x + v.x) % SIZE + SIZE) % SIZE;
  const ny = ((head.y + v.y) % SIZE + SIZE) % SIZE;

  if (state.board[ny][nx]) {
    return { state: cloneState(state, { dir: wanted, alive: false }), event: 'pillar' };
  }

  const hit = foodIndexAt(state.foods, nx, ny);
  const eat = hit >= 0;
  const kind = eat ? state.foods[hit].kind : '';

  // 尾巴这一节会不会让位：吃种子 / 有待补长度时不掉尾
  let keep = eat || (Number(state.grow) || 0) > 0 ? state.snake.length : state.snake.length - 1;
  let growLeft = Math.max(0, Number(state.grow) || 0);

  let delta = 0;
  let boostMs = Math.max(0, Number(state.boostMs) || 0);
  let lengthDelta = 0;
  let reversed = false;
  let rainbowUp = false;

  if (eat) {
    delta = 10; // 红色（也是兜底）
    if (kind === SEED_GOLD) {
      delta = GOLD_SCORE;
      boostMs = GOLD_BOOST_MS;
    } else if (kind === SEED_BLUE) {
      delta = pickBlueDelta(rng);
    } else if (kind === SEED_PURPLE) {
      delta = PURPLE_SCORE;
    } else if (kind === SEED_RAINBOW) {
      delta = RAINBOW_SCORE;
      if (rand01(rng) < RAINBOW_SHRINK) {
        // 长度 -1：这一格不但不长，还要多掉一节
        keep = state.snake.length - 2;
        if (keep < 1) keep = 1;
      } else {
        rainbowUp = true; // 长度 +2：这一步 +1，下一步再 +1
      }
    }
  } else if (growLeft > 0) {
    growLeft -= 1; // 欠下的长度这一步补上
  }

  // 撞自己：会让位的尾巴不算障碍（缩短多节时，被丢掉的那几节都算让位）
  const body = keep < state.snake.length ? state.snake.slice(0, keep) : state.snake;
  for (let i = 0; i < body.length; i++) {
    if (body[i].x === nx && body[i].y === ny) {
      return { state: cloneState(state, { dir: wanted, alive: false }), event: 'self' };
    }
  }

  let snake = [{ x: nx, y: ny }];
  for (let i = 0; i < keep; i++) snake.push(state.snake[i]);
  lengthDelta = snake.length - state.snake.length;

  // 紫色种子：整条蛇掉头 —— 头变尾、尾变头，新的车头从原尾位置出发往回走
  let nextDir = wanted;
  if (eat && kind === SEED_PURPLE) {
    snake = snake.slice().reverse();
    nextDir = pickReverseDir(state, snake, OPPOSITE[wanted] || wanted);
    reversed = true;
  }

  if (rainbowUp) growLeft = 1;

  const nextScore = Math.max(0, state.score + delta);
  const next = cloneState(state, {
    snake: snake,
    dir: nextDir,
    foods: eat ? [] : state.foods,
    boostMs: boostMs,
    grow: growLeft,
    score: nextScore,
    steps: state.steps + 1,
    eaten: (Number(state.eaten) || 0) + (eat ? 1 : 0),
    alive: true,
  });

  if (eat) {
    const foods = placeSeeds(next, rng);
    if (!foods) {
      // 棋盘满了，直接按通关处理（无尽模式同样结算）
      return {
        state: cloneState(next, { foods: [], won: true }),
        event: 'win',
        seed: kind,
        delta: delta,
        lengthDelta: lengthDelta,
        reversed: reversed,
        boosted: boostMs > 0,
      };
    }
    next.foods = foods;
    // 分数到线即通关；无尽模式没有上限，继续走
    if (next.mode !== 'endless' && next.score >= WIN_SCORE) {
      return {
        state: cloneState(next, { foods: [], won: true }),
        event: 'win',
        seed: kind,
        delta: delta,
        lengthDelta: lengthDelta,
        reversed: reversed,
        boosted: boostMs > 0,
      };
    }
    return {
      state: next,
      event: 'eat',
      seed: kind,
      delta: delta,
      lengthDelta: lengthDelta,
      reversed: reversed,
      boosted: boostMs > 0,
    };
  }
  return { state: next, event: 'move', grow: growLeft };
}

// 金种加速按真实时间流逝，由页面每帧喂 dt（暂停时页面不喂）
function tick(state, dt) {
  const left = Math.max(0, Number(state.boostMs) || 0);
  if (left <= 0) return state;
  const next = Math.max(0, left - Math.max(0, Number(dt) || 0));
  return cloneState(state, { boostMs: next });
}

function boostFactor(state) {
  return state && Number(state.boostMs) > 0 ? GOLD_BOOST_FACTOR : 1;
}

// 分数是否到通关线（无尽模式恒 false）
function isWinScore(score, mode) {
  if (mode === 'endless') return false;
  return (Number(score) || 0) >= WIN_SCORE;
}

// 每走一格需要多少毫秒：1.0× → 1000ms，2.0× → 500ms；factor 是加速倍率
function interval(speed, factor) {
  const s = Number(speed) || 1;
  const f = Number(factor) || 1;
  return Math.max(60, Math.round(1000 / (s * f)));
}

function dirFromDelta(dx, dy) {
  if (!dx && !dy) return '';
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'down' : 'up';
}

// 掉头后该往哪走：新头是原来的尾，它唯一的出路是「背离身体第二节」的方向，
// 也就是尾巴这一节原先前进方向的反向。
// 不能简单取「原头方向的反向」—— 蛇身是弯的时候，新头会贴着第二节的侧边走，
// 看起来像头从身体中间岔出去，而不是整条蛇调了个头。
function reverseHeading(snake) {
  const head = snake[0];
  const neck = snake[1];
  if (!head || !neck) return '';
  const along = dirFromDelta(neck.x - head.x, neck.y - head.y); // 新头 → 第二节
  if (!along) return '';
  return OPPOSITE[along] || '';
}

// 上面那个方向要是被柱子或者自己挡住，就换一个能走的，别让掉头直接送死
// （现在所有模式都穿墙，所以不用再判边界）
function pickReverseDir(state, snake, fallback) {
  const want = reverseHeading(snake) || fallback;
  const head = snake[0];
  if (!head) return want;
  const blocked = {};
  // 身体最后一节是刚吃下的种子，下一步会给头让位，不算障碍
  for (let i = 1; i < snake.length - 1; i++) {
    blocked[key(snake[i].x, snake[i].y)] = 1;
  }
  const avoid = OPPOSITE[want]; // 朝着第二节走等于自杀
  const order = [want, 'up', 'down', 'left', 'right'];
  for (let i = 0; i < order.length; i++) {
    const d = order[i];
    const v = DIRS[d];
    if (!v || d === avoid) continue;
    const nx = ((head.x + v.x) % SIZE + SIZE) % SIZE;
    const ny = ((head.y + v.y) % SIZE + SIZE) % SIZE;
    if (state.board[ny][nx]) continue;
    if (blocked[key(nx, ny)]) continue;
    return d;
  }
  return want;
}

module.exports = {
  SIZE: SIZE,
  PILLAR_COUNT: PILLAR_COUNT,
  INIT_LENGTH: INIT_LENGTH,
  WIN_SCORE: WIN_SCORE,
  SEED_RED: SEED_RED,
  SEED_GOLD: SEED_GOLD,
  SEED_BLUE: SEED_BLUE,
  SEED_PURPLE: SEED_PURPLE,
  SEED_RAINBOW: SEED_RAINBOW,
  SPECIAL_SEEDS: SPECIAL_SEEDS,
  SEED_EXTRA_CHANCE: SEED_EXTRA_CHANCE,
  SEED_INFO: SEED_INFO,
  GOLD_BOOST_MS: GOLD_BOOST_MS,
  GOLD_BOOST_FACTOR: GOLD_BOOST_FACTOR,
  GOLD_SCORE: GOLD_SCORE,
  PURPLE_SCORE: PURPLE_SCORE,
  RAINBOW_SCORE: RAINBOW_SCORE,
  RAINBOW_SHRINK: RAINBOW_SHRINK,
  BLUE_TABLE: BLUE_TABLE,
  MODE_NAMES: MODE_NAMES,
  MODE_ORDER: MODE_ORDER,
  MODE_HINTS: MODE_HINTS,
  SPEED_VALUES: SPEED_VALUES,
  DIRS: DIRS,
  OPPOSITE: OPPOSITE,
  newBoard: newBoard,
  addPillars: addPillars,
  freeCells: freeCells,
  placeSeeds: placeSeeds,
  rollExtraSeed: rollExtraSeed,
  pickBlueDelta: pickBlueDelta,
  foodIndexAt: foodIndexAt,
  createState: createState,
  step: step,
  tick: tick,
  boostFactor: boostFactor,
  interval: interval,
  isOpposite: isOpposite,
  isWinScore: isWinScore,
  dirFromDelta: dirFromDelta,
  reverseHeading: reverseHeading,
  pickReverseDir: pickReverseDir,
  countOccupied: countOccupied,
};
