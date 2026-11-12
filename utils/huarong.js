// 数字华容道（滑动拼图）核心逻辑。
//
// 规则很简单：n × n 的方格里放 1..n²-1，剩一格空着；点空格旁边（上下左右）的
// 数字，它就滑进空格。把所有数字按 1、2、3… 的顺序排好即完成。
//
// 四种模式只差尺寸：
//   简单 3 × 3（1–8）· 普通 4 × 4（1–15）· 困难 5 × 5（1–24）· 地狱 6 × 6（1–35）
//
// 棋盘是一维数字数组，0 表示空格，下标 = y * size + x。纯函数模块，
// 不依赖小程序 API，便于无头测试。随机打乱只走「合法滑动」，天然保证有解。

const MODES = {
  easy: { key: 'easy', name: '简单模式', size: 3, max: 8, label: '3 × 3', desc: '1–8 归位' },
  normal: { key: 'normal', name: '普通模式', size: 4, max: 15, label: '4 × 4', desc: '1–15 归位' },
  hard: { key: 'hard', name: '困难模式', size: 5, max: 24, label: '5 × 5', desc: '1–24 归位' },
  hell: { key: 'hell', name: '地狱模式', size: 6, max: 35, label: '6 × 6', desc: '1–35 归位' },
};

const MODE_ORDER = ['easy', 'normal', 'hard', 'hell'];

// 空格可以往哪走（等价于「某个方块朝反方向滑进来」）
const DIRS = [
  { dx: 0, dy: -1, name: 'up' },
  { dx: 0, dy: 1, name: 'down' },
  { dx: -1, dy: 0, name: 'left' },
  { dx: 1, dy: 0, name: 'right' },
];

const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };

function modeOf(mode) {
  return MODES[mode] ? mode : 'easy';
}

function modeInfo(mode) {
  return MODES[modeOf(mode)];
}

function modeName(mode) {
  return MODES[modeOf(mode)].name;
}

function sizeOf(mode) {
  return MODES[modeOf(mode)].size;
}

// 完整的棋盘：1、2、3 … 最后是空
function newBoard(size) {
  const n = Math.max(2, Math.round(Number(size) || 3));
  const board = [];
  for (let i = 1; i < n * n; i++) board.push(i);
  board.push(0);
  return board;
}

function cloneBoard(board) {
  return board.slice();
}

function indexOf(x, y, size) {
  return y * size + x;
}

function findBlank(board) {
  for (let i = 0; i < board.length; i++) {
    if (!board[i]) return i;
  }
  return -1;
}

// 是否已经归位
function isSolved(board, size) {
  const n = size * size;
  if (!board || board.length !== n) return false;
  for (let i = 0; i < n - 1; i++) {
    if (board[i] !== i + 1) return false;
  }
  return board[n - 1] === 0;
}

// 这一格能不能滑：必须是数字、且与空格上下左右紧邻
function canMove(board, size, index) {
  if (!board || index < 0 || index >= board.length) return false;
  if (!board[index]) return false;
  const blank = findBlank(board);
  if (blank < 0) return false;
  const bx = blank % size;
  const by = (blank - bx) / size;
  const x = index % size;
  const y = (index - x) / size;
  return Math.abs(bx - x) + Math.abs(by - y) === 1;
}

// 把 index 上的数字滑进空格；就地修改，返回 { moved, blank, index }
function move(board, size, index) {
  if (!canMove(board, size, index)) {
    return { moved: false, blank: findBlank(board), index: index };
  }
  const blank = findBlank(board);
  board[blank] = board[index];
  board[index] = 0;
  return { moved: true, blank: index, index: index };
}

// 按方向滑：dir 是「方块移动的方向」，不是空格的方向。
// 例如 dir='left' 表示空格右边那一块向左滑进空格。
function moveDir(board, size, dir) {
  const blank = findBlank(board);
  if (blank < 0) return { moved: false, blank: -1, index: -1 };
  const bx = blank % size;
  const by = (blank - bx) / size;
  let tx = bx;
  let ty = by;
  if (dir === 'left') tx = bx + 1;
  else if (dir === 'right') tx = bx - 1;
  else if (dir === 'up') ty = by + 1;
  else if (dir === 'down') ty = by - 1;
  else return { moved: false, blank: blank, index: -1 };
  if (tx < 0 || tx >= size || ty < 0 || ty >= size) return { moved: false, blank: blank, index: -1 };
  return move(board, size, indexOf(tx, ty, size));
}

// 每个数字离自己的目标位置差几格，加起来。用来判断打乱得够不够彻底
function manhattan(board, size) {
  let sum = 0;
  for (let i = 0; i < board.length; i++) {
    const v = board[i];
    if (!v) continue;
    const x = i % size;
    const y = (i - x) / size;
    const tx = (v - 1) % size;
    const ty = Math.floor((v - 1) / size);
    sum += Math.abs(x - tx) + Math.abs(y - ty);
  }
  return sum;
}

// 逆序数奇偶性判断可解（标准结论）：
//   宽度为奇数 → 逆序数偶数即可解；
//   宽度为偶数 → 逆序数 + 空格「从下往上数的行号」为奇数才可解。
// 打乱只走合法步，所以游戏里永远有解；这个函数主要给测试交叉验证用。
function isSolvable(board, size) {
  if (!board || board.length !== size * size) return false;
  const seq = [];
  let blank = -1;
  for (let i = 0; i < board.length; i++) {
    if (!board[i]) {
      blank = i;
      continue;
    }
    seq.push(board[i]);
  }
  if (blank < 0) return false;
  let inv = 0;
  for (let i = 0; i < seq.length; i++) {
    for (let j = i + 1; j < seq.length; j++) {
      if (seq[i] > seq[j]) inv++;
    }
  }
  if (size % 2 === 1) return inv % 2 === 0;
  const rowFromBottom = size - Math.floor(blank / size);
  return (inv + rowFromBottom) % 2 === 1;
}

function pick(r, len) {
  // r() 理论上 < 1，但测试会塞 1 这种边界值，取模兜一下
  const v = Math.floor(r() * len);
  if (!(v >= 0)) return 0;
  return v % len;
}

// 打乱：从完整盘面出发，随机走若干步合法滑动，并且禁止立刻走回头路。
// 走的步数足够多、且离目标足够远（曼哈顿距离）才算数，避免出现「一步还原」。
function shuffle(size, rng, opts) {
  const r = typeof rng === 'function' ? rng : Math.random;
  const options = opts || {};
  const walks = Math.max(40, Math.round(Number(options.walks) || size * size * 14));
  const minDistance = options.minDistance != null ? options.minDistance : size * size;

  let board = newBoard(size);
  let blank = size * size - 1;
  // 走过的方向（空格的方向）。倒着反向执行就能还原，测试拿这个交叉验证可解性
  let path = [];

  for (let attempt = 0; attempt < 16; attempt++) {
    board = newBoard(size);
    blank = size * size - 1;
    path = [];
    let last = '';
    for (let step = 0; step < walks; step++) {
      const bx = blank % size;
      const by = (blank - bx) / size;
      const cand = [];
      for (let d = 0; d < DIRS.length; d++) {
        const dir = DIRS[d];
        const nx = bx + dir.dx;
        const ny = by + dir.dy;
        if (nx < 0 || nx >= size || ny < 0 || ny >= size) continue;
        if (last && dir.name === OPPOSITE[last]) continue;
        cand.push(dir);
      }
      if (!cand.length) continue;
      const dir = cand[pick(r, cand.length)];
      const target = indexOf(bx + dir.dx, by + dir.dy, size);
      board[blank] = board[target];
      board[target] = 0;
      blank = target;
      last = dir.name;
      path.push(dir.name);
    }
    if (!isSolved(board, size) && manhattan(board, size) >= minDistance) break;
  }

  return { board: board, blank: blank, walks: walks, path: path };
}

function shuffleMode(mode, rng, opts) {
  return shuffle(sizeOf(mode), rng, opts);
}

// 当前盘面的完成度（0~1），给对局页做一个进度条
function progress(board, size) {
  const total = size * size - 1;
  let done = 0;
  for (let i = 0; i < total; i++) {
    if (board[i] === i + 1) done++;
  }
  return total > 0 ? done / total : 1;
}

module.exports = {
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  DIRS: DIRS,
  modeOf: modeOf,
  modeInfo: modeInfo,
  modeName: modeName,
  sizeOf: sizeOf,
  newBoard: newBoard,
  cloneBoard: cloneBoard,
  indexOf: indexOf,
  findBlank: findBlank,
  isSolved: isSolved,
  canMove: canMove,
  move: move,
  moveDir: moveDir,
  manhattan: manhattan,
  isSolvable: isSolvable,
  shuffle: shuffle,
  shuffleMode: shuffleMode,
  progress: progress,
};
