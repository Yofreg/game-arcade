// 数字合成（2048 玩法）
//
// 三种模式只差目标数字：
//   简单 1024 · 普通 2048 · 困难 4096
//
// 棋盘固定 4 × 4，一维数组表示，下标 = y * 4 + x，0 表示空格。
// 纯函数模块，不依赖小程序 API：所有函数都返回新数组，不改入参，
// 这样「撤销」和测试都只需要保存一份旧盘面。
//
// 合并规则与标准 2048 一致：同一行（列）先向移动方向压缩，
// 相邻同值合并成两倍，**每块一次移动里只合并一次**（2 2 2 2 → 4 4，不是 8）。

const SIZE = 4;

const MODES = {
  easy: { key: 'easy', name: '简单模式', target: 1024, label: '1024', desc: '合出 1024 通关' },
  normal: { key: 'normal', name: '普通模式', target: 2048, label: '2048', desc: '合出 2048 通关' },
  hard: { key: 'hard', name: '困难模式', target: 4096, label: '4096', desc: '合出 4096 通关' },
};

const MODE_ORDER = ['easy', 'normal', 'hard'];
const DIRS = ['up', 'down', 'left', 'right'];

function modeOf(mode) {
  return MODES[mode] ? mode : 'easy';
}

function modeInfo(mode) {
  return MODES[modeOf(mode)];
}

function modeName(mode) {
  return modeInfo(mode).name;
}

function targetOf(mode) {
  return modeInfo(mode).target;
}

function dirOf(dir) {
  return DIRS.indexOf(dir) >= 0 ? dir : 'left';
}

// ---------- 盘面 ----------

function newBoard() {
  const board = [];
  for (let i = 0; i < SIZE * SIZE; i++) board.push(0);
  return board;
}

function cloneBoard(board) {
  return (board || []).slice();
}

function emptyCells(board) {
  const out = [];
  (board || []).forEach(function (v, i) {
    if (!v) out.push(i);
  });
  return out;
}

function maxTile(board) {
  let max = 0;
  (board || []).forEach(function (v) {
    const n = Number(v) || 0;
    if (n > max) max = n;
  });
  return max;
}

// ---------- 随机落子 ----------

// 在随机空格放一颗 2（90%）或 4（10%），返回新盘面与落点
function spawn(board, rng) {
  const random = typeof rng === 'function' ? rng : Math.random;
  const empties = emptyCells(board);
  const next = cloneBoard(board);
  if (!empties.length) return { board: next, index: -1, value: 0 };
  let pick = Math.floor(random() * empties.length);
  if (!(pick >= 0)) pick = 0;
  if (pick >= empties.length) pick = empties.length - 1;
  const index = empties[pick];
  const value = random() < 0.9 ? 2 : 4;
  next[index] = value;
  return { board: next, index: index, value: value };
}

// 开局：两枚随机块
function create(rng, spawns) {
  const count = Math.max(1, Math.round(Number(spawns) || 2));
  let board = newBoard();
  const spawned = [];
  for (let i = 0; i < count; i++) {
    const res = spawn(board, rng);
    board = res.board;
    if (res.index >= 0) spawned.push({ index: res.index, value: res.value });
  }
  return { board: board, spawned: spawned };
}

// ---------- 滑动与合并 ----------

// 单行（单列）压缩合并：values 已按「移动方向从前往后」排列
// [2,2,4,4] → [4,8,0,0]，得分 12；[2,2,2,2] → [4,4,0,0]，得分 8
function slideLine(values) {
  const src = (values || []).slice();
  const kept = [];
  src.forEach(function (v) {
    const n = Number(v) || 0;
    if (n > 0) kept.push(n);
  });

  const out = [];
  let gained = 0;
  let i = 0;
  while (i < kept.length) {
    if (i + 1 < kept.length && kept[i] === kept[i + 1]) {
      const merged = kept[i] * 2;
      out.push(merged);
      gained += merged;
      i += 2;
    } else {
      out.push(kept[i]);
      i += 1;
    }
  }
  while (out.length < src.length) out.push(0);
  return { values: out, gained: gained };
}

// 每个方向的 4 条线，每条线是按移动方向排好的下标
function buildLines(dir) {
  const lines = [];
  for (let i = 0; i < SIZE; i++) {
    const line = [];
    for (let j = 0; j < SIZE; j++) {
      if (dir === 'left') line.push(i * SIZE + j);
      else if (dir === 'right') line.push(i * SIZE + (SIZE - 1 - j));
      else if (dir === 'up') line.push(j * SIZE + i);
      else line.push((SIZE - 1 - j) * SIZE + i);
    }
    lines.push(line);
  }
  return lines;
}

const LINES = {
  left: buildLines('left'),
  right: buildLines('right'),
  up: buildLines('up'),
  down: buildLines('down'),
};

function linesOf(dir) {
  return LINES[dirOf(dir)];
}

// 只滑动不落子 → { board, gained, moved }
function slide(board, dir) {
  const src = board || newBoard();
  const lines = linesOf(dir);
  const next = cloneBoard(src);
  let gained = 0;

  lines.forEach(function (line) {
    const values = line.map(function (idx) {
      return src[idx];
    });
    const res = slideLine(values);
    gained += res.gained;
    line.forEach(function (idx, k) {
      next[idx] = res.values[k];
    });
  });

  let moved = false;
  for (let i = 0; i < next.length; i++) {
    if (next[i] !== src[i]) {
      moved = true;
      break;
    }
  }
  return { board: next, gained: gained, moved: moved };
}

// 滑动 + 落子：只有真的动了才补一颗新块
function move(board, dir, rng) {
  const res = slide(board, dir);
  if (!res.moved) {
    return { board: res.board, gained: 0, moved: false, spawned: null };
  }
  const sp = spawn(res.board, rng);
  return { board: sp.board, gained: res.gained, moved: true, spawned: { index: sp.index, value: sp.value } };
}

// ---------- 局面判定 ----------

// 还有空格，或者有相邻同值，就还能走
function canMove(board) {
  const src = board || [];
  if (emptyCells(src).length) return true;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const v = src[y * SIZE + x];
      if (x + 1 < SIZE && src[y * SIZE + x + 1] === v) return true;
      if (y + 1 < SIZE && src[(y + 1) * SIZE + x] === v) return true;
    }
  }
  return false;
}

function isDead(board) {
  return !canMove(board);
}

function isWin(board, target) {
  const goal = Number(target) > 0 ? Number(target) : MODES.easy.target;
  return maxTile(board) >= goal;
}

// 进度按「还差几次翻倍」算：2 → 1024 是 1/10，512 → 1024 是 9/10
function progress(board, target) {
  const goal = Number(target) > 0 ? Number(target) : MODES.easy.target;
  const max = maxTile(board);
  if (!max || max < 2) return 0;
  const p = (Math.log(max) / Math.log(goal)) * 100;
  if (!(p > 0)) return 0;
  return Math.min(100, Math.round(p));
}

module.exports = {
  SIZE: SIZE,
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  DIRS: DIRS,
  modeOf: modeOf,
  modeInfo: modeInfo,
  modeName: modeName,
  targetOf: targetOf,
  dirOf: dirOf,
  newBoard: newBoard,
  cloneBoard: cloneBoard,
  emptyCells: emptyCells,
  maxTile: maxTile,
  spawn: spawn,
  create: create,
  slideLine: slideLine,
  buildLines: buildLines,
  linesOf: linesOf,
  slide: slide,
  move: move,
  canMove: canMove,
  isDead: isDead,
  isWin: isWin,
  progress: progress,
};
