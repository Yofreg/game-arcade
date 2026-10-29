// 贪吃蛇核心逻辑：只算规则，不碰渲染与 wx 接口，方便无头测试
const SIZE = 24; // 24 × 24 棋盘
const PILLAR_COUNT = 15; // 娱乐模式的柱子数量
const FOOD_SCORE = 10; // 每颗食物 10 分
const INIT_LENGTH = 3; // 初始长度

const MODE_NAMES = {
  classic: '经典模式',
  casual: '娱乐模式',
  happy: '快乐模式',
};

const MODE_ORDER = ['classic', 'casual', 'happy'];

const MODE_HINTS = {
  classic: '撞到墙或自己就结束',
  casual: '棋盘里有 15 根柱子，碰到就结束',
  happy: '从一边穿出去，从另一边进来',
};

const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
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

function createState(mode, rng) {
  const m = MODE_NAMES[mode] ? mode : 'classic';
  const cy = Math.floor(SIZE / 2);
  const cx = Math.floor(SIZE / 2);
  const snake = [
    { x: cx, y: cy },
    { x: cx - 1, y: cy },
    { x: cx - 2, y: cy },
  ];
  const state = {
    mode: m,
    size: SIZE,
    board: newBoard(),
    snake: snake,
    dir: 'right',
    food: null,
    score: 0,
    steps: 0,
    alive: true,
    won: false,
  };
  if (m === 'casual') addPillars(state, PILLAR_COUNT, rng);
  state.food = placeFood(state, rng);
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

  const next = cloneState(state, {
    snake: snake,
    dir: wanted,
    score: state.score + (eat ? FOOD_SCORE : 0),
    steps: state.steps + 1,
    alive: true,
  });

  if (eat) {
    const food = placeFood(next, rng);
    if (!food) {
      return { state: cloneState(next, { food: null, won: true }), event: 'win' };
    }
    next.food = food;
    return { state: next, event: 'eat' };
  }
  return { state: next, event: 'move' };
}

// 每走一格需要多少毫秒：1.0× → 1000ms，2.0× → 500ms
function interval(speed) {
  const s = Number(speed) || 1;
  return Math.max(60, Math.round(1000 / s));
}

function dirFromDelta(dx, dy) {
  if (!dx && !dy) return '';
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'down' : 'up';
}

module.exports = {
  SIZE: SIZE,
  PILLAR_COUNT: PILLAR_COUNT,
  FOOD_SCORE: FOOD_SCORE,
  INIT_LENGTH: INIT_LENGTH,
  MODE_NAMES: MODE_NAMES,
  MODE_ORDER: MODE_ORDER,
  MODE_HINTS: MODE_HINTS,
  SPEED_VALUES: SPEED_VALUES,
  DIRS: DIRS,
  newBoard: newBoard,
  addPillars: addPillars,
  placeFood: placeFood,
  createState: createState,
  step: step,
  interval: interval,
  isOpposite: isOpposite,
  dirFromDelta: dirFromDelta,
  countOccupied: countOccupied,
};
