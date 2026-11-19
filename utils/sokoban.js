// 推箱子（Sokoban）的核心逻辑：小人只能「推」箱子，把每个箱子推到目标点。
//
// 关卡用文本描述，一关一个字符串：
//   # 墙     . 目标点     $ 箱子     * 箱子已在目标点
//   @ 小人   + 小人在目标点  空格 地板
//
// 关卡是离线用「反向拉箱」生成、再用独立 BFS 求解器复核过的（见 tests 里的 v40）：
// 每关都有解，且最少推动次数写在 LEVELS 旁边的注释里。三档各 10 关，只加箱子数和房间尺寸。
//
// 所有函数都不碰 wx / DOM，纯状态进、纯状态出，可以在 node 里直接跑测试。

const WALL = '#';
const GOAL = '.';
const BOX = '$';
const PLAYER = '@';

const PACKS = {
  easy: {
    key: 'easy',
    name: '入门',
    badge: '2 箱',
    label: '2 箱',
    desc: '每关 2 个箱子、房间也小，先熟悉「只能推不能拉」。',
    meta: '10 关 · 最少 7 推',
  },
  normal: {
    key: 'normal',
    name: '标准',
    badge: '3 箱',
    label: '3 箱',
    desc: '3 个箱子 + 内墙，开始要算好推的顺序。',
    meta: '10 关 · 最少 8 推',
  },
  master: {
    key: 'master',
    name: '大师',
    badge: '4 箱',
    label: '4 箱',
    desc: '4 个箱子、更窄的通道，推错一步就得撤销。',
    meta: '10 关 · 最少 11 推',
  },
};

const MODE_ORDER = ['easy', 'normal', 'master'];

// 每档 10 关，按顺序解锁
const LEVELS = {
  easy: [
  // 第 1 关（最少 7 推）
  "#######\n# $  .#\n# @$  #\n#  #  #\n#    .#\n#######",
  // 第 2 关（最少 7 推）
  "#######\n#    .#\n#     #\n#.#$$ #\n#  @  #\n#######",
  // 第 3 关（最少 7 推）
  "#######\n#.  $ #\n#  #  #\n#@$   #\n#    .#\n#######",
  // 第 4 关（最少 7 推）
  "#######\n#.    #\n#  #  #\n#  $  #\n#@$  .#\n#######",
  // 第 5 关（最少 7 推）
  "#######\n#.    #\n#     #\n#  $# #\n#. @$ #\n#######",
  // 第 6 关（最少 7 推）
  "#######\n#.    #\n# $ $@#\n#   # #\n#.    #\n#######",
  // 第 7 关（最少 7 推）
  "#######\n# $  .#\n#   # #\n#@$   #\n#    .#\n#######",
  // 第 8 关（最少 7 推）
  "#######\n#.   .#\n#  #  #\n# $$  #\n# @   #\n#######",
  // 第 9 关（最少 7 推）
  "#######\n#   @ #\n#   $$#\n# #   #\n#.   .#\n#######",
  // 第 10 关（最少 7 推）
  "#######\n# $@ .#\n#  $  #\n# #   #\n#.    #\n#######",
  ],
  normal: [
  // 第 1 关（最少 8 推）
  "########\n#.$   .#\n# ##$  #\n#    $@#\n#     .#\n########",
  // 第 2 关（最少 8 推）
  "########\n#  .  .#\n#  # $ #\n# $ #  #\n# @$  .#\n########",
  // 第 3 关（最少 8 推）
  "########\n#   . .#\n# $## $#\n# @$   #\n#     .#\n########",
  // 第 4 关（最少 8 推）
  "########\n#. .   #\n# $##  #\n# $@ $ #\n#.     #\n########",
  // 第 5 关（最少 8 推）
  "########\n#.  $ .#\n#  #   #\n# $# $ #\n#  . @ #\n########",
  // 第 6 关（最少 8 推）
  "########\n#  .  .#\n#  ##  #\n# $   $#\n#  $  +#\n########",
  // 第 7 关（最少 8 推）
  "########\n#. .   #\n#$## $ #\n#@ $   #\n#     .#\n########",
  // 第 8 关（最少 8 推）
  "########\n#. +$ .#\n# ##   #\n# $ $  #\n#      #\n########",
  // 第 9 关（最少 8 推）
  "########\n#.     #\n#  #   #\n# $#$  #\n#.   $+#\n########",
  // 第 10 关（最少 10 推）
  "########\n#  $@ .#\n#  # $ #\n#  $ # #\n#.   . #\n########",
  ],
  master: [
  // 第 1 关（最少 11 推）
  "#########\n#    .  #\n#$  $##.#\n#       #\n#  #@$  #\n#. . $  #\n#########",
  // 第 2 关（最少 11 推）
  "#########\n#.  $  .#\n#     $@#\n#$$#.#  #\n#  #    #\n#.      #\n#########",
  // 第 3 关（最少 11 推）
  "#########\n#.     .#\n#  $ $  #\n#  #@$  #\n#  # $#.#\n#     . #\n#########",
  // 第 4 关（最少 11 推）
  "#########\n#.  $   #\n#     $@#\n# $.#   #\n# ##    #\n# .  $ .#\n#########",
  // 第 5 关（最少 11 推）
  "#########\n#+$     #\n# $  $  #\n# .#    #\n# ##  $ #\n#.     .#\n#########",
  // 第 6 关（最少 13 推）
  "#########\n#.     .#\n#     $ #\n# $     #\n#  #$##.#\n#  $@ . #\n#########",
  // 第 7 关（最少 13 推）
  "#########\n# .     #\n#.#     #\n# .#$   #\n#$$#  $ #\n#+      #\n#########",
  // 第 8 关（最少 13 推）
  "#########\n#       #\n#   $   #\n# #.    #\n#.##$$$ #\n# .  @ .#\n#########",
  // 第 9 关（最少 15 推）
  "#########\n#       #\n#@$  $$ #\n#.#.    #\n#  # $# #\n#.    . #\n#########",
  // 第 10 关（最少 15 推）
  "#########\n#  .  $ #\n#  # $  #\n#  .  @ #\n# ## $$ #\n#. .    #\n#########",
  ],
};

function packOf(pack) {
  return PACKS[pack] || PACKS.easy;
}

function levelCount(pack) {
  const list = LEVELS[pack] || LEVELS.easy;
  return list.length;
}

function levelText(pack, index) {
  const list = LEVELS[pack] || LEVELS.easy;
  if (!list.length) return '';
  const i = Math.max(0, Math.min(list.length - 1, Math.floor(index) || 0));
  return list[i];
}

// 解析成一关的静态描述：墙、目标点、箱子、小人
function parseLevel(text) {
  const lines = String(text || '').split('\n');
  const h = lines.length;
  let w = 0;
  lines.forEach(function (line) {
    if (line.length > w) w = line.length;
  });

  const walls = [];
  const goals = [];
  const boxes = [];
  let player = { x: 1, y: 1 };

  for (let y = 0; y < h; y++) {
    const wallRow = [];
    const goalRow = [];
    const boxRow = [];
    const line = lines[y];
    for (let x = 0; x < w; x++) {
      const ch = line.charAt(x) || ' ';
      wallRow.push(ch === WALL ? 1 : 0);
      goalRow.push(ch === GOAL || ch === '*' || ch === '+' ? 1 : 0);
      boxRow.push(ch === BOX || ch === '*' ? 1 : 0);
      if (ch === PLAYER || ch === '+') player = { x: x, y: y };
    }
    walls.push(wallRow);
    goals.push(goalRow);
    boxes.push(boxRow);
  }

  return { w: w, h: h, walls: walls, goals: goals, boxes: boxes, player: player, text: text };
}

function newGame(pack, index) {
  const p = PACKS[pack] ? pack : 'easy';
  const i = Math.max(0, Math.min(levelCount(p) - 1, Math.floor(index) || 0));
  const lv = parseLevel(levelText(p, i));
  return {
    pack: p,
    index: i,
    w: lv.w,
    h: lv.h,
    walls: lv.walls,
    goals: lv.goals,
    boxes: lv.boxes.map(function (row) {
      return row.slice();
    }),
    player: { x: lv.player.x, y: lv.player.y },
    start: { boxes: lv.boxes, player: { x: lv.player.x, y: lv.player.y } },
    level: lv,
    moves: 0,
    pushes: 0,
    history: [],
    solved: false,
    goalCount: countGoals(lv.goals),
    boxCount: countBoxes(lv.boxes),
  };
}

function countGoals(goals) {
  let n = 0;
  for (let y = 0; y < goals.length; y++) {
    for (let x = 0; x < goals[y].length; x++) if (goals[y][x]) n++;
  }
  return n;
}

function countBoxes(boxes) {
  let n = 0;
  for (let y = 0; y < boxes.length; y++) {
    for (let x = 0; x < boxes[y].length; x++) if (boxes[y][x]) n++;
  }
  return n;
}

function inside(state, x, y) {
  return x >= 0 && y >= 0 && x < state.w && y < state.h;
}

function isWall(state, x, y) {
  if (!inside(state, x, y)) return true;
  return !!state.walls[y][x];
}

function hasBox(state, x, y) {
  return inside(state, x, y) && !!state.boxes[y][x];
}

function isGoal(state, x, y) {
  return inside(state, x, y) && !!state.goals[y][x];
}

// 走一步：dx / dy 是 -1 / 0 / 1。返回 { moved, push, blocked, solved }
function move(state, dx, dy) {
  if (!state || state.solved) return { moved: false, blocked: 'over' };
  const nx = state.player.x + dx;
  const ny = state.player.y + dy;
  if (isWall(state, nx, ny)) return { moved: false, blocked: 'wall' };

  let push = false;
  if (hasBox(state, nx, ny)) {
    const bx = nx + dx;
    const by = ny + dy;
    if (isWall(state, bx, by) || hasBox(state, bx, by)) {
      return { moved: false, blocked: 'box' };
    }
    state.boxes[ny][nx] = 0;
    state.boxes[by][bx] = 1;
    push = true;
    state.pushes++;
  }

  state.player.x = nx;
  state.player.y = ny;
  state.moves++;
  state.history.push({ dx: dx, dy: dy, push: push });
  state.solved = isSolved(state);

  return { moved: true, push: push, solved: state.solved };
}

function undo(state) {
  if (!state || !state.history.length) return false;
  const last = state.history.pop();
  const px = state.player.x;
  const py = state.player.y;
  if (last.push) {
    // 箱子从「小人现在的位置 + 方向」挪回小人刚才站的位置
    const bx = px + last.dx;
    const by = py + last.dy;
    state.boxes[by][bx] = 0;
    state.boxes[py][px] = 1;
    state.pushes = Math.max(0, state.pushes - 1);
  }
  state.player.x = px - last.dx;
  state.player.y = py - last.dy;
  state.moves = Math.max(0, state.moves - 1);
  state.solved = false;
  return true;
}

function reset(state) {
  if (!state) return state;
  state.boxes = state.start.boxes.map(function (row) {
    return row.slice();
  });
  state.player = { x: state.start.player.x, y: state.start.player.y };
  state.moves = 0;
  state.pushes = 0;
  state.history = [];
  state.solved = false;
  return state;
}

function isSolved(state) {
  if (!state || state.goalCount <= 0) return false;
  for (let y = 0; y < state.h; y++) {
    for (let x = 0; x < state.w; x++) {
      if (!state.goals[y][x]) continue;
      if (!state.boxes[y][x]) return false;
    }
  }
  return true;
}

// 把当前局面导出成和关卡文本一样的格式，测试与调试都用得上
function toText(state) {
  const out = [];
  for (let y = 0; y < state.h; y++) {
    let line = '';
    for (let x = 0; x < state.w; x++) {
      const wall = !!state.walls[y][x];
      const goal = !!state.goals[y][x];
      const box = !!state.boxes[y][x];
      const me = state.player.x === x && state.player.y === y;
      let ch = ' ';
      if (wall) ch = WALL;
      else if (box) ch = goal ? '*' : BOX;
      else if (me) ch = goal ? '+' : PLAYER;
      else if (goal) ch = GOAL;
      line += ch;
    }
    out.push(line);
  }
  return out.join('\n');
}

// 棋盘渲染用的扁平格子表：页面直接 wx:for 一遍就画完（不含小人）
function tiles(state) {
  const out = [];
  for (let y = 0; y < state.h; y++) {
    for (let x = 0; x < state.w; x++) {
      const wall = !!state.walls[y][x];
      const goal = !!state.goals[y][x];
      const box = !!state.boxes[y][x];
      // 小人单独画（页面用一个带过渡的元素），这里只出静态格子
      let cls = 'tile';
      if (wall) cls += ' tile-wall';
      else if (goal) cls += ' tile-goal';
      if (box) cls += goal ? ' tile-box tile-box-on' : ' tile-box';
      out.push({
        i: y * state.w + x,
        x: x,
        y: y,
        cls: cls,
        goal: goal && !box,
      });
    }
  }
  return out;
}

module.exports = {
  WALL: WALL,
  PACKS: PACKS,
  MODE_ORDER: MODE_ORDER,
  LEVELS: LEVELS,
  packOf: packOf,
  levelCount: levelCount,
  levelText: levelText,
  parseLevel: parseLevel,
  newGame: newGame,
  move: move,
  undo: undo,
  reset: reset,
  isSolved: isSolved,
  toText: toText,
  tiles: tiles,
};
