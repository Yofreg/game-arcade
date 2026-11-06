// 黑白棋（Reversi / Othello）规则 + AI —— 纯逻辑，不碰 wx，方便无头测试
//
// 棋盘 8×8，用一维数组存（索引 = y*8+x）：0 空 / 1 黑 / 2 白。
// 黑先行，初始四子按标准开局摆：
//   (3,3) 白  (4,4) 白
//   (3,4) 黑  (4,3) 黑
//
// 一手棋 = 落子 + 把八个方向上被夹住的对方棋子翻成自己。
// 无棋可下就跳过（pass），双方都无棋可下就终局，按子数定胜负。

const N = 8;
const SIZE = N * N;
const EMPTY = 0;
const BLACK = 1;
const WHITE = 2;

const DIRS = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
];

// 位置权重：角最好，角旁边的「X 位」和「C 位」最差
const WEIGHTS = [
  [120, -20, 20, 5, 5, 20, -20, 120],
  [-20, -40, -5, -5, -5, -5, -40, -20],
  [20, -5, 15, 3, 3, 15, -5, 20],
  [5, -5, 3, 3, 3, 3, -5, 5],
  [5, -5, 3, 3, 3, 3, -5, 5],
  [20, -5, 15, 3, 3, 15, -5, 20],
  [-20, -40, -5, -5, -5, -5, -40, -20],
  [120, -20, 20, 5, 5, 20, -20, 120],
];

// 三档难度：入门纯随机，普通算 3 层，高手算 5 层（带节点预算）
const LEVELS = {
  easy: { key: 'easy', name: '入门', badge: '随机', desc: '随手就下，适合先熟悉规则。', depth: 0, budget: 0 },
  normal: { key: 'normal', name: '普通', badge: '3 层', desc: '会算三步，抢角也会挡一手。', depth: 3, budget: 40000 },
  hard: { key: 'hard', name: '高手', badge: '5 层', desc: '五层搜索加控角控势，很难翻盘。', depth: 5, budget: 90000 },
};

const LEVEL_ORDER = ['easy', 'normal', 'hard'];

// ---------- 基础工具 ----------

function idx(x, y) {
  return y * N + x;
}

function inBoard(x, y) {
  return x >= 0 && x < N && y >= 0 && y < N;
}

function opponent(player) {
  return player === BLACK ? WHITE : BLACK;
}

function colorName(player) {
  if (player === BLACK) return '黑棋';
  if (player === WHITE) return '白棋';
  return '空';
}

function weightAt(x, y) {
  if (!inBoard(x, y)) return 0;
  return WEIGHTS[y][x];
}

// ---------- 棋盘与状态 ----------

function createBoard() {
  const board = new Array(SIZE);
  for (let i = 0; i < SIZE; i++) board[i] = EMPTY;
  board[idx(3, 3)] = WHITE;
  board[idx(4, 4)] = WHITE;
  board[idx(3, 4)] = BLACK;
  board[idx(4, 3)] = BLACK;
  return board;
}

function createState() {
  return { board: createBoard(), turn: BLACK, moves: 0, last: null, over: false, passed: false };
}

function cloneBoard(board) {
  return board.slice();
}

function cloneState(state) {
  return {
    board: state.board.slice(),
    turn: state.turn,
    moves: state.moves,
    last: state.last ? { x: state.last.x, y: state.last.y } : null,
    over: !!state.over,
    passed: !!state.passed,
  };
}

// ---------- 规则 ----------

// 在 (x,y) 落 player 的棋子后，能被翻掉的棋子索引
function flipsAt(board, x, y, player) {
  const out = [];
  if (!inBoard(x, y)) return out;
  const at = idx(x, y);
  if (board[at] !== EMPTY) return out;

  const foe = opponent(player);
  for (let d = 0; d < DIRS.length; d++) {
    const dx = DIRS[d][0];
    const dy = DIRS[d][1];
    let cx = x + dx;
    let cy = y + dy;
    const line = [];
    while (inBoard(cx, cy) && board[idx(cx, cy)] === foe) {
      line.push(idx(cx, cy));
      cx += dx;
      cy += dy;
    }
    // 必须一头夹着自己的棋子，中间才翻
    if (line.length && inBoard(cx, cy) && board[idx(cx, cy)] === player) {
      for (let i = 0; i < line.length; i++) out.push(line[i]);
    }
  }
  return out;
}

function isLegal(board, x, y, player) {
  return flipsAt(board, x, y, player).length > 0;
}

function legalMoves(board, player) {
  const moves = [];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (board[idx(x, y)] !== EMPTY) continue;
      const flips = flipsAt(board, x, y, player);
      if (flips.length) moves.push({ x: x, y: y, flips: flips, w: weightAt(x, y) });
    }
  }
  return moves;
}

function hasMove(board, player) {
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (board[idx(x, y)] !== EMPTY) continue;
      if (flipsAt(board, x, y, player).length) return true;
    }
  }
  return false;
}

function countDiscs(board) {
  let black = 0;
  let white = 0;
  for (let i = 0; i < SIZE; i++) {
    if (board[i] === BLACK) black += 1;
    else if (board[i] === WHITE) white += 1;
  }
  return { black: black, white: white, empty: SIZE - black - white };
}

// 走完一手之后轮到谁：对方没棋就自己连下（pass），双方都没棋就终局
function nextTurn(board, player) {
  const foe = opponent(player);
  const foeCan = hasMove(board, foe);
  const selfCan = hasMove(board, player);
  if (!foeCan && !selfCan) return { turn: foe, passed: false, over: true };
  if (!foeCan) return { turn: player, passed: true, over: false };
  return { turn: foe, passed: false, over: false };
}

// 落子 → { ok, state, flipped, reason }
function applyMove(state, x, y) {
  if (!state || state.over) return { ok: false, reason: 'over' };
  const flips = flipsAt(state.board, x, y, state.turn);
  if (!flips.length) return { ok: false, reason: 'illegal' };

  const board = state.board.slice();
  board[idx(x, y)] = state.turn;
  for (let i = 0; i < flips.length; i++) board[flips[i]] = state.turn;

  const next = nextTurn(board, state.turn);
  return {
    ok: true,
    flipped: flips,
    state: {
      board: board,
      turn: next.turn,
      moves: state.moves + 1,
      last: { x: x, y: y },
      over: next.over,
      passed: next.passed,
    },
  };
}

// 终局结果 → { winner: 1|2|0, black, white }
function result(state) {
  const c = countDiscs(state.board);
  let winner = 0;
  if (c.black > c.white) winner = BLACK;
  else if (c.white > c.black) winner = WHITE;
  return { winner: winner, black: c.black, white: c.white };
}

// ---------- AI ----------

// 搜到的局面打分：位置权重 + 行动力 + （尾盘才看）子数差
function evaluate(board, player) {
  let pos = 0;
  let mine = 0;
  let foe = 0;
  for (let i = 0; i < SIZE; i++) {
    const v = board[i];
    if (!v) continue;
    const w = WEIGHTS[(i / N) | 0][i % N];
    if (v === player) {
      pos += w;
      mine += 1;
    } else {
      pos -= w;
      foe += 1;
    }
  }
  const mob = legalMoves(board, player).length - legalMoves(board, opponent(player)).length;
  const empty = SIZE - mine - foe;
  // 开局中盘别急着吃子，尾盘（剩 12 格以内）子数才算数
  const discWeight = empty <= 12 ? 14 : 1;
  return pos + mob * 8 + (mine - foe) * discWeight;
}

// 终局按子数差定输赢，权重要压过一切中间评估
function finalScore(board, player) {
  const c = countDiscs(board);
  const diff = player === BLACK ? c.black - c.white : c.white - c.black;
  return diff * 1000;
}

function putOnBoard(board, move, player) {
  const next = board.slice();
  next[idx(move.x, move.y)] = player;
  for (let i = 0; i < move.flips.length; i++) next[move.flips[i]] = player;
  return next;
}

function orderMoves(moves, first) {
  moves.sort(function (a, b) {
    return b.w - a.w;
  });
  if (first) {
    for (let i = 0; i < moves.length; i++) {
      if (moves[i].x === first.x && moves[i].y === first.y) {
        const pick = moves.splice(i, 1)[0];
        moves.unshift(pick);
        break;
      }
    }
  }
  return moves;
}

// negamax + alpha-beta；ctx.nodes 超预算就抛 cut，整层结果作废
function search(board, player, depth, alpha, beta, ctx) {
  ctx.nodes += 1;
  if (ctx.nodes > ctx.budget) {
    ctx.cut = true;
    return evaluate(board, player);
  }

  const moves = legalMoves(board, player);
  if (!moves.length) {
    // 自己没棋：对手也没棋就是终局，否则跳过（深度不减，pass 最多连两次）
    if (!hasMove(board, opponent(player))) return finalScore(board, player);
    return -search(board, opponent(player), depth, -beta, -alpha, ctx);
  }
  if (depth <= 0) return evaluate(board, player);

  orderMoves(moves, null);
  let best = -Infinity;
  for (let i = 0; i < moves.length; i++) {
    const next = putOnBoard(board, moves[i], player);
    const val = -search(next, opponent(player), depth - 1, -beta, -alpha, ctx);
    if (ctx.cut) return best === -Infinity ? evaluate(board, player) : best;
    if (val > best) best = val;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break; // 剪枝
  }
  return best;
}

function searchRoot(board, player, depth, ctx, first) {
  const moves = orderMoves(legalMoves(board, player), first);
  let best = null;
  let bestVal = -Infinity;
  let alpha = -Infinity;

  for (let i = 0; i < moves.length; i++) {
    const next = putOnBoard(board, moves[i], player);
    let val;
    if (!hasMove(next, opponent(player)) && !hasMove(next, player)) {
      val = finalScore(next, player);
    } else {
      val = -search(next, opponent(player), depth - 1, -Infinity, -alpha, ctx);
    }
    if (ctx.cut) return { complete: false, move: null };
    if (val > bestVal) {
      bestVal = val;
      best = moves[i];
    }
    if (val > alpha) alpha = val;
  }
  return { complete: true, move: best, score: bestVal };
}

function pickRandom(list, rng) {
  const r = typeof rng === 'function' ? rng() : Math.random();
  let v = Number(r);
  if (!(v >= 0 && v < 1)) v = 0;
  return list[Math.floor(v * list.length)];
}

// 选一手 → { x, y } | null（无棋可下）
// level: easy / normal / hard；rng 只给测试用，保证可复现
function chooseMove(board, player, level, rng) {
  const moves = legalMoves(board, player);
  if (!moves.length) return null;

  const cfg = LEVELS[level] || LEVELS.normal;
  if (!cfg.depth) return pickRandom(moves, rng);

  // 每次调用独立计数，预算不跨手累计
  const ctx = { nodes: 0, budget: cfg.budget || 40000, cut: false };
  // 尾盘空格不多时多算两层，尽量把棋走完
  const empty = countDiscs(board).empty;
  const maxDepth = empty <= 10 ? Math.max(cfg.depth, empty) : cfg.depth;

  let best = moves[0];
  for (let d = 1; d <= maxDepth; d++) {
    const res = searchRoot(board, player, d, ctx, best);
    if (!res.complete || !res.move) break; // 这一层没搜完，用上一层的结论
    best = res.move;
  }
  return { x: best.x, y: best.y };
}

module.exports = {
  N: N,
  SIZE: SIZE,
  EMPTY: EMPTY,
  BLACK: BLACK,
  WHITE: WHITE,
  DIRS: DIRS,
  WEIGHTS: WEIGHTS,
  LEVELS: LEVELS,
  LEVEL_ORDER: LEVEL_ORDER,
  idx: idx,
  inBoard: inBoard,
  opponent: opponent,
  colorName: colorName,
  weightAt: weightAt,
  createBoard: createBoard,
  createState: createState,
  cloneBoard: cloneBoard,
  cloneState: cloneState,
  flipsAt: flipsAt,
  isLegal: isLegal,
  legalMoves: legalMoves,
  hasMove: hasMove,
  countDiscs: countDiscs,
  nextTurn: nextTurn,
  applyMove: applyMove,
  result: result,
  evaluate: evaluate,
  chooseMove: chooseMove,
};
