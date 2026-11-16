// 迷宫：纯逻辑模块，不依赖 wx.*。
//
// 用「深度优先 + 随机回溯」生成完美迷宫：任意两格之间有且只有一条通路，
// 所以一定有解，也不会出现孤岛。墙用位掩码存在格子上：
//   N = 1, E = 2, S = 4, W = 8
// 初始每格四面都是墙（15），打通时同时清掉相邻两格相对的那面墙。
//
// 三个难度只差尺寸：9 × 9 / 13 × 13 / 17 × 17。尺寸越大，唯一路径越长，
// 岔路越多，靠的是探索而不是运气。
//
// ---------- 玩法：符文 + 迷雾 ----------
// 只走到终点太单调（完美迷宫贴着右手边一直走总能到），所以：
//   · 出口上锁，先把散落的「符文」全部捡起才打开；
//   · 符文一定放在死胡同里 —— 死胡同不在起点到终点的唯一路径上，
//     必须专门绕进去再退出来，逼着玩家真的探索岔路；
//   · 视野只有 2 格（沿通道算距离，不会被墙「透视」），走过的格子会留在记忆里，
//     但看不见的地方是黑的。所以路线要记，绕远路代价很直接。
// 难度越高，符文越多、迷宫越大：2 / 3 / 4 枚。

const MODES = {
  easy: { key: 'easy', name: '简单', size: 9, label: '9 × 9', relics: 2, fog: 2, desc: '2 符文 · 视野 2 格' },
  normal: { key: 'normal', name: '普通', size: 13, label: '13 × 13', relics: 3, fog: 2, desc: '3 符文 · 多岔路' },
  hard: { key: 'hard', name: '困难', size: 17, label: '17 × 17', relics: 4, fog: 2, desc: '4 符文 · 17 阶' },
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

function shuffleList(list, rng) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = randInt(i + 1, rng);
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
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
    relics: pickRelics({ size: size, cells: cells, start: 0, goal: total - 1 }, info.relics, rng),
    taken: [],
    fog: info.fog,
  };
}

// 死胡同：三面是墙的格子。完美迷宫里死胡同一定不在起点→终点的唯一通路上，
// 所以把符文放这儿，玩家必然要绕进去再退回来。
function deadEnds(state) {
  const out = [];
  const total = state.size * state.size;
  for (let i = 0; i < total; i++) {
    if (i === state.start || i === state.goal) continue;
    const c = state.cells[i];
    let walls = 0;
    if (c & N) walls++;
    if (c & E) walls++;
    if (c & S) walls++;
    if (c & W) walls++;
    if (walls === 3) out.push(i);
  }
  return out;
}

// 先塞死胡同；万一死胡同不够（极小尺寸可能出现），再补离起点远的通道格
function pickRelics(state, count, rng) {
  const want = Math.max(0, Math.floor(Number(count) || 0));
  const picked = shuffleList(deadEnds(state), rng).slice(0, want);
  if (picked.length < want) {
    const total = state.size * state.size;
    const rest = [];
    for (let i = 0; i < total; i++) {
      if (i === state.start || i === state.goal) continue;
      if (picked.indexOf(i) >= 0) continue;
      rest.push(i);
    }
    shuffleList(rest, rng);
    for (let k = 0; picked.length < want && k < rest.length; k++) picked.push(rest[k]);
  }
  return picked.sort(function (a, b) {
    return a - b;
  });
}

// 出口是否已解锁（符文全捡完）
function exitOpen(state) {
  return relicsLeft(state) === 0;
}

function relicsLeft(state) {
  const list = state.relics || [];
  let left = 0;
  for (let i = 0; i < list.length; i++) {
    if (!state.taken[list[i]]) left++;
  }
  return left;
}

function relicCount(state) {
  return (state.relics || []).length;
}

// 当前格有没有还没捡的符文
function atRelic(state, index) {
  const list = state.relics || [];
  if (state.taken[index]) return false;
  return list.indexOf(index) >= 0;
}

// 捡起符文 → true 表示这一格确实有没捡的
function collectRelic(state, index) {
  if (!atRelic(state, index)) return false;
  state.taken[index] = true;
  return true;
}

// 视野：从 index 沿通道 BFS，最多走 radius 步。
// 不用「曼哈顿距离」是因为那样会隔墙看到隔壁通道，迷雾就没意义了。
function visibleMap(state, index, radius) {
  const total = state.size * state.size;
  const vis = [];
  for (let i = 0; i < total; i++) vis.push(false);
  if (!(index >= 0) || index >= total) return vis;

  const stepLimit = Number(radius) > 0 ? Number(radius) : 0;
  const dist = [];
  for (let i = 0; i < total; i++) dist.push(-1);
  dist[index] = 0;
  vis[index] = true;
  const queue = [index];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    if (dist[cur] >= stepLimit) continue;
    for (let d = 0; d < DIRS.length; d++) {
      const next = move(state, cur, DIRS[d].name);
      if (next < 0 || dist[next] >= 0) continue;
      dist[next] = dist[cur] + 1;
      vis[next] = true;
      queue.push(next);
    }
  }
  return vis;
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
  deadEnds: deadEnds,
  exitOpen: exitOpen,
  relicsLeft: relicsLeft,
  relicCount: relicCount,
  atRelic: atRelic,
  collectRelic: collectRelic,
  visibleMap: visibleMap,
};
