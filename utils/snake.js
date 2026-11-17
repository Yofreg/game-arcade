// 贪吃蛇核心逻辑：只算规则，不碰渲染与 wx 接口，方便无头测试
const SIZE = 20; // 20 × 20 棋盘（400 格）
const PILLAR_COUNT = 15; // 娱乐模式的柱子数量
const FOOD_SCORE = 10; // 每颗食物 10 分
const INIT_LENGTH = 5; // 初始长度
const WIN_LENGTH = 120; // 蛇长到 120 即通关（400 格里占 120 格，不要求填满）

// 疯狂模式：每吃 12 颗提速 0.1×，最高 2.0×；1/4 概率刷出异常种子（掉头）
const CRAZY_EVERY = 12;
const CRAZY_STEP = 0.1;
const CRAZY_MAX_FACTOR = 2;
const ABNORMAL_CHANCE = 0.25; // 正常 : 异常 = 3 : 1
const FOOD_NORMAL = 'normal';
const FOOD_ABNORMAL = 'abnormal';

const MODE_NAMES = {
  classic: '经典模式',
  casual: '娱乐模式',
  happy: '快乐模式',
  crazy: '疯狂模式',
};

const MODE_ORDER = ['classic', 'casual', 'happy', 'crazy'];

const MODE_HINTS = {
  classic: '撞到墙或自己就结束',
  casual: '棋盘里有 15 根柱子，碰到就结束',
  happy: '从一边穿出去，从另一边进来',
  crazy: '12 颗加速一档，吃紫种会整条掉头',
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

function randInt(n, rng) {
  const r = typeof rng === 'function' ? rng : Math.random;
  const v = Math.floor(r() * n);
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

// 在空格里随机放一颗食物；棋盘满了返回 null（视为通关）
function placeFood(state, rng) {
  const busy = occupiedMap(state);
  const free = [];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (!busy[key(x, y)]) free.push({ x: x, y: y });
    }
  }
  if (!free.length) return null;
  return free[randInt(free.length, rng)];
}

function countOccupied(state) {
  return Object.keys(occupiedMap(state)).length;
}

// 刷种子时决定种类：只有疯狂模式会出异常种子，正常 : 异常 = 3 : 1
function rollFoodKind(mode, rng) {
  if (mode !== 'crazy') return FOOD_NORMAL;
  const r = typeof rng === 'function' ? rng : Math.random;
  return r() < ABNORMAL_CHANCE ? FOOD_ABNORMAL : FOOD_NORMAL;
}

// 速率倍率：疯狂模式每吃 CRAZY_EVERY 颗 +0.1×，封顶 2.0×；其他模式恒为 1
function speedFactor(mode, eaten) {
  if (mode !== 'crazy') return 1;
  const n = Math.max(0, Number(eaten) || 0);
  const stage = Math.floor(n / CRAZY_EVERY);
  const raw = 1 + stage * CRAZY_STEP;
  // 0.1 是二进制不精确值，1 + 3 * 0.1 = 1.3000000000000003，收一下
  return Math.min(CRAZY_MAX_FACTOR, Math.round(raw * 10) / 10);
}

// 已经升了几档（0 起步），用于界面显示
function stageOf(eaten) {
  return Math.floor(Math.max(0, Number(eaten) || 0) / CRAZY_EVERY);
}

// 还差几颗升档；已封顶返回 0
function toNextStage(eaten) {
  const n = Math.max(0, Number(eaten) || 0);
  if (speedFactor('crazy', n) >= CRAZY_MAX_FACTOR) return 0;
  return CRAZY_EVERY - (n % CRAZY_EVERY);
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
    food: null,
    foodKind: FOOD_NORMAL,
    eaten: 0,
    score: 0,
    steps: 0,
    alive: true,
    won: false,
  };
  if (m === 'casual') addPillars(state, PILLAR_COUNT, rng);
  state.food = placeFood(state, rng);
  state.foodKind = rollFoodKind(m, rng);
  return state;
}

function cloneState(state, patch) {
  const next = {
    mode: state.mode,
    size: state.size,
    board: state.board,
    snake: state.snake,
    dir: state.dir,
    food: state.food,
    foodKind: state.foodKind,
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
// 返回 { state, event }，event: move | eat | wall | self | pillar | win
function step(state, dir, rng) {
  const wanted = DIRS[dir] && !isOpposite(dir, state.dir) ? dir : state.dir;
  const v = DIRS[wanted];
  const head = state.snake[0];
  let nx = head.x + v.x;
  let ny = head.y + v.y;

  if (state.mode === 'happy') {
    nx = (nx + SIZE) % SIZE;
    ny = (ny + SIZE) % SIZE;
  } else if (nx < 0 || nx >= SIZE || ny < 0 || ny >= SIZE) {
    return { state: cloneState(state, { dir: wanted, alive: false }), event: 'wall' };
  }

  if (state.board[ny][nx]) {
    return { state: cloneState(state, { dir: wanted, alive: false }), event: 'pillar' };
  }

  const eat = !!state.food && state.food.x === nx && state.food.y === ny;
  // 不吃食物时尾巴会让位，所以最后一节不算撞
  const body = eat ? state.snake : state.snake.slice(0, state.snake.length - 1);
  for (let i = 0; i < body.length; i++) {
    if (body[i].x === nx && body[i].y === ny) {
      return { state: cloneState(state, { dir: wanted, alive: false }), event: 'self' };
    }
  }

  const snake = [{ x: nx, y: ny }];
  const keep = eat ? state.snake.length : state.snake.length - 1;
  for (let i = 0; i < keep; i++) snake.push(state.snake[i]);

  // 异常种子：整条蛇掉头 —— 头变尾、尾变头，新的车头从原尾位置出发往回走
  let nextSnake = snake;
  let nextDir = wanted;
  let reversed = false;
  if (eat && state.foodKind === FOOD_ABNORMAL) {
    const rev = snake.slice().reverse();
    nextSnake = rev;
    nextDir = pickReverseDir(state, rev, OPPOSITE[wanted] || wanted);
    reversed = true;
  }

  const next = cloneState(state, {
    snake: nextSnake,
    dir: nextDir,
    score: state.score + (eat ? FOOD_SCORE : 0),
    steps: state.steps + 1,
    eaten: (Number(state.eaten) || 0) + (eat ? 1 : 0),
    alive: true,
  });

  if (eat) {
    // 长度到 120 直接通关，不用把整个棋盘填满
    const food = nextSnake.length >= WIN_LENGTH ? null : placeFood(next, rng);
    if (!food) {
      return { state: cloneState(next, { food: null, won: true }), event: 'win', reversed: reversed };
    }
    next.food = food;
    next.foodKind = rollFoodKind(next.mode, rng);
    return { state: next, event: 'eat', reversed: reversed };
  }
  return { state: next, event: 'move' };
}

// 长度是否已达成通关
function isWinLength(len) {
  return (Number(len) || 0) >= WIN_LENGTH;
}

// 每走一格需要多少毫秒：1.0× → 1000ms，2.0× → 500ms；factor 是阶段加速倍率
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

// 上面那个方向要是被墙、柱子或者自己挡住，就换一个能走的，别让掉头直接送死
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
    let nx = head.x + v.x;
    let ny = head.y + v.y;
    if (state.mode === 'happy') {
      nx = (nx + SIZE) % SIZE;
      ny = (ny + SIZE) % SIZE;
    } else if (nx < 0 || nx >= SIZE || ny < 0 || ny >= SIZE) {
      continue;
    }
    if (state.board[ny][nx]) continue;
    if (blocked[key(nx, ny)]) continue;
    return d;
  }
  return want;
}

module.exports = {
  SIZE: SIZE,
  PILLAR_COUNT: PILLAR_COUNT,
  FOOD_SCORE: FOOD_SCORE,
  INIT_LENGTH: INIT_LENGTH,
  WIN_LENGTH: WIN_LENGTH,
  CRAZY_EVERY: CRAZY_EVERY,
  CRAZY_STEP: CRAZY_STEP,
  CRAZY_MAX_FACTOR: CRAZY_MAX_FACTOR,
  ABNORMAL_CHANCE: ABNORMAL_CHANCE,
  FOOD_NORMAL: FOOD_NORMAL,
  FOOD_ABNORMAL: FOOD_ABNORMAL,
  MODE_NAMES: MODE_NAMES,
  MODE_ORDER: MODE_ORDER,
  MODE_HINTS: MODE_HINTS,
  SPEED_VALUES: SPEED_VALUES,
  DIRS: DIRS,
  OPPOSITE: OPPOSITE,
  newBoard: newBoard,
  addPillars: addPillars,
  placeFood: placeFood,
  rollFoodKind: rollFoodKind,
  speedFactor: speedFactor,
  stageOf: stageOf,
  toNextStage: toNextStage,
  createState: createState,
  step: step,
  interval: interval,
  isOpposite: isOpposite,
  isWinLength: isWinLength,
  dirFromDelta: dirFromDelta,
  reverseHeading: reverseHeading,
  pickReverseDir: pickReverseDir,
  countOccupied: countOccupied,
};
