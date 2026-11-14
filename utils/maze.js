// 迷宫：纯逻辑模块，不依赖 wx.*。
//
// 用「深度优先 + 随机回溯」生成完美迷宫：任意两格之间有且只有一条通路，
// 所以一定有解，也不会出现孤岛。墙用位掩码存在格子上：
//   N = 1, E = 2, S = 4, W = 8
// 初始每格四面都是墙（15），打通时同时清掉相邻两格相对的那面墙。
//
// 三个难度只差尺寸：9 × 9 / 13 × 13 / 17 × 17。尺寸越大，唯一路径越长，
// 岔路越多，靠的是探索而不是运气。

const MODES = {
  easy: { key: 'easy', name: '简单', size: 9, label: '9 × 9', desc: '短路径 · 少岔路' },
  normal: { key: 'normal', name: '普通', size: 13, label: '13 × 13', desc: '中等路径 · 多岔路' },
  hard: { key: 'hard', name: '困难', size: 17, label: '17 × 17', desc: '长路径 · 迷宫级' },
};

const MODE_ORDER = ['easy', 'normal', 'hard'];

const N = 1;
const E = 2;
const S = 4;
const W = 8;

const DIRS = [
  { name: 'up', bit: N, opposite: S, dx: 0, dy: -1 },
  { name: 'down', bit: S, opposite: N, dx: 0, dy: 1 },
  { name: 'left', bit: W, opposite: E, dx: -1, dy: 0 },
  { name: 'right', bit: E, opposite: W, dx: 1, dy: 0 },
];

const DIR_MAP = {};
DIRS.forEach(function (d) {
  DIR_MAP[d.name] = d;
});

function randInt(n, rng) {
  const v = Math.floor((rng || Math.random)() * n);
  if (v < 0) return 0;
  return v >= n ? n - 1 : v;
}

function modeOf(mode) {
  return MODES[mode] ? mode : 'easy';
}

function modeInfo(mode) {
  return MODES[modeOf(mode)];
}

// 全部方向的墙都立着
function fullWalls(size) {
  const cells = [];
  const total = size * size;
  for (let i = 0; i < total; i++) cells.push(N | E | S | W);
  return cells;
}

// 迭代式 DFS（显式栈），尺寸再大也不会爆栈
function generate(mode, rng) {
  const info = modeInfo(mode);
  const size = info.size;
  const total = size * size;
  const cells = fullWalls(size);
  const visited = [];
  for (let i = 0; i < total; i++) visited.push(false);

  const stack = [0];
  visited[0] = true;

  while (stack.length) {
    const cur = stack[stack.length - 1];
    const x = cur % size;
    const y = Math.floor(cur / size);
    const options = [];
    DIRS.forEach(function (d) {
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) return;
      const next = ny * size + nx;
      if (visited[next]) return;
      options.push({ dir: d, next: next });
    });

    if (!options.length) {
      stack.pop();
      continue;
    }

    const pick = options[randInt(options.length, rng)];
    cells[cur] &= ~pick.dir.bit;
    cells[pick.next] &= ~pick.dir.opposite;
    visited[pick.next] = true;
    stack.push(pick.next);
  }

  return {
    mode: modeOf(mode),
    size: size,
    cells: cells,
    start: 0,
    goal: total - 1,
    moves: 0,
  };
}

function canMove(state, index, dirName) {
  const dir = DIR_MAP[dirName];
  if (!dir) return false;
  const cell = state.cells[index];
  if (cell == null) return false;
  return (cell & dir.bit) === 0;
}

// 走得动就返回新下标，否则 -1（撞墙）
function move(state, index, dirName) {
  const dir = DIR_MAP[dirName];
  if (!dir) return -1;
  if (!canMove(state, index, dirName)) return -1;
  const size = state.size;
  const x = (index % size) + dir.dx;
  const y = Math.floor(index / size) + dir.dy;
  if (x < 0 || y < 0 || x >= size || y >= size) return -1;
  return y * size + x;
}

function atGoal(state, index) {
  return index === state.goal;
}

function rowOf(index, size) {
  return Math.floor(index / size);
}

function colOf(index, size) {
  return index % size;
}

// 从起点到当前格的最短路步数，用来显示「离出口还有多远」的粗略进度。
// 完美迷宫唯一路径，DFS 得到的就是那条路；这里只在复盘/提示时用，
// 对局中不调用（17 × 17 每次重算没必要）。
function distanceTo(state, index) {
  const size = state.size;
  const dist = [];
  for (let i = 0; i < size * size; i++) dist.push(-1);
  dist[state.start] = 0;
  const queue = [state.start];
  while (queue.length) {
    const cur = queue.shift();
    if (cur === index) return dist[cur];
    DIRS.forEach(function (d) {
      const next = move(state, cur, d.name);
      if (next < 0 || dist[next] >= 0) return;
      dist[next] = dist[cur] + 1;
      queue.push(next);
    });
  }
  return dist[index];
}

module.exports = {
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  N: N,
  E: E,
  S: S,
  W: W,
  DIRS: DIRS,
  modeOf: modeOf,
  modeInfo: modeInfo,
  generate: generate,
  canMove: canMove,
  move: move,
  atGoal: atGoal,
  distanceTo: distanceTo,
  rowOf: rowOf,
  colOf: colOf,
};
