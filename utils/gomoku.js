// 五子棋（Gomoku）的核心逻辑：15×15，黑先，横竖斜连成五子即胜。
//
// 模式：
//   easy   机灵  AI 一档，会漏防
//   normal 老练  AI 二档，攻守均衡
//   hard   宗师  AI 三档，会算一步回应，专抓双三
//   duo    双人  同一台手机轮流下，不进榜
//
// AI 用「形状打分」：把候选点分别按「我方落子」与「对方落子」打一次分，
// 取 我方分 + 对方分 × 防守权重 最大的点；宗师档再对前 5 个候选各算一次对手的最佳回应。
// 候选点只取已有棋子周围两格内的空点，15×15 全盘扫也不慢。
//
// 所有函数都不碰 wx / DOM，随机来源由调用方传入，方便在 node 里复现测试。

const SIZE = 15;
const WIN = 5;
const EMPTY = 0;
const BLACK = 1;
const WHITE = 2;
const DRAW = 3;

const DIRS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

const MODES = {
  easy: {
    key: 'easy',
    name: '机灵',
    badge: '入门',
    label: '入门',
    desc: '只看眼前一手，会走神。',
    meta: 'AI · 会漏防',
    ai: 1,
  },
  normal: {
    key: 'normal',
    name: '老练',
    badge: '进阶',
    label: '进阶',
    desc: '会堵三、会做四。',
    meta: 'AI · 攻守均衡',
    ai: 2,
  },
  hard: {
    key: 'hard',
    name: '宗师',
    badge: '高手',
    label: '高手',
    desc: '算你一步，专抓双三。',
    meta: 'AI · 一步前瞻',
    ai: 3,
  },
  duo: {
    key: 'duo',
    name: '双人',
    badge: '同屏',
    label: '同屏',
    desc: '一台手机轮流下。',
    meta: '同屏轮换',
    ai: 0,
  },
};

// 榜单只收三档 AI（双人不排名），难度页四张卡用 ALL_ORDER
const MODE_ORDER = ['easy', 'normal', 'hard'];
const ALL_ORDER = ['easy', 'normal', 'hard', 'duo'];

function modeOf(mode) {
  return MODES[mode] || MODES.normal;
}

function idx(r, c) {
  return r * SIZE + c;
}

function rowOf(i) {
  return Math.floor(i / SIZE);
}

function colOf(i) {
  return i % SIZE;
}

function inBoard(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

// 星位（天元 + 四个角星），纯装饰
function starPoints() {
  return [idx(3, 3), idx(3, 11), idx(7, 7), idx(11, 3), idx(11, 11)];
}

function newGame(mode, rng) {
  const m = modeOf(mode);
  const random = typeof rng === 'function' ? rng : Math.random;
  const board = [];
  for (let i = 0; i < SIZE * SIZE; i++) board.push(EMPTY);
  return {
    mode: m.key,
    tier: m.ai,
    board: board,
    moves: [],
    turn: BLACK,
    aiColor: m.ai > 0 ? WHITE : EMPTY,
    humanColor: BLACK,
    winner: EMPTY,
    line: [],
    over: false,
    lastMove: -1,
    rng: random,
  };
}

// 落在 i 之后是否连成五子；返回整条线（可能长于 5）或 null
function winLineAt(board, i) {
  const p = board[i];
  if (!p) return null;
  const r0 = rowOf(i);
  const c0 = colOf(i);
  for (let d = 0; d < DIRS.length; d++) {
    const dr = DIRS[d][0];
    const dc = DIRS[d][1];
    const line = [i];
    for (let s = -1; s <= 1; s += 2) {
      let r = r0 + dr * s;
      let c = c0 + dc * s;
      while (inBoard(r, c) && board[idx(r, c)] === p) {
        line.push(idx(r, c));
        r += dr * s;
        c += dc * s;
      }
    }
    if (line.length >= WIN) {
      line.sort(function (a, b) {
        return a - b;
      });
      return line;
    }
  }
  return null;
}

// 某一手「放下去有多好」：四个方向各数连子数与两端空位，按形状给分
function shapeScore(board, i, player) {
  if (board[i] !== EMPTY) return -1;
  board[i] = player;
  const r0 = rowOf(i);
  const c0 = colOf(i);
  let total = 0;
  for (let d = 0; d < DIRS.length; d++) {
    const dr = DIRS[d][0];
    const dc = DIRS[d][1];
    let count = 1;
    let open = 0;
    for (let s = -1; s <= 1; s += 2) {
      let r = r0 + dr * s;
      let c = c0 + dc * s;
      while (inBoard(r, c) && board[idx(r, c)] === player) {
        count += 1;
        r += dr * s;
        c += dc * s;
      }
      if (inBoard(r, c) && board[idx(r, c)] === EMPTY) open += 1;
    }
    total += shapeValue(count, open);
  }
  board[i] = EMPTY;
  return total;
}

function shapeValue(count, open) {
  if (count >= WIN) return 1000000;
  if (count === 4) return open === 2 ? 120000 : open === 1 ? 15000 : 0;
  if (count === 3) return open === 2 ? 9000 : open === 1 ? 1100 : 0;
  if (count === 2) return open === 2 ? 700 : open === 1 ? 110 : 0;
  if (count === 1) return open === 2 ? 45 : 12;
  return 0;
}

// 候选点：已有棋子周围两格内的空点；空盘就下天元
function candidates(board, radius) {
  const rad = radius || 2;
  let any = false;
  const mark = new Uint8Array(SIZE * SIZE);
  for (let i = 0; i < board.length; i++) {
    if (board[i] === EMPTY) continue;
    any = true;
    const r0 = rowOf(i);
    const c0 = colOf(i);
    for (let r = r0 - rad; r <= r0 + rad; r++) {
      for (let c = c0 - rad; c <= c0 + rad; c++) {
        if (inBoard(r, c) && board[idx(r, c)] === EMPTY) mark[idx(r, c)] = 1;
      }
    }
  }
  if (!any) return [idx(7, 7)];
  const list = [];
  for (let i = 0; i < mark.length; i++) if (mark[i]) list.push(i);
  return list;
}

function findWinMove(board, player, list) {
  for (let k = 0; k < list.length; k++) {
    const i = list[k];
    board[i] = player;
    const line = winLineAt(board, i);
    board[i] = EMPTY;
    if (line) return i;
  }
  return -1;
}

// 对手在这个盘面下的最佳回应值（宗师档用）
function bestReplyValue(board, opp, me, list) {
  let best = 0;
  for (let k = 0; k < list.length; k++) {
    const i = list[k];
    if (board[i] !== EMPTY) continue;
    const v = shapeScore(board, i, opp) + shapeScore(board, i, me) * 0.8;
    if (v > best) best = v;
  }
  return best;
}

// AI 选点
function chooseMove(state, rng) {
  const board = state.board;
  const random = typeof rng === 'function' ? rng : state.rng;
  const tier = state.tier || 2;
  const me = state.aiColor || WHITE;
  const opp = me === BLACK ? WHITE : BLACK;
  const list = candidates(board, tier === 1 ? 1 : 2);

  // 能赢就赢
  const win = findWinMove(board, me, list);
  if (win >= 0) return win;

  // 对手下一手能赢就先堵（机灵档有 18% 会「没看见」这个点，不许它再被评分挑回来）
  const block = findWinMove(board, opp, list);
  let blind = -1;
  if (block >= 0) {
    if (tier === 1 && random() < 0.18) blind = block;
    else return block;
  }
  const pool = blind >= 0
    ? list.filter(function (i) {
        return i !== blind;
      })
    : list;

  const defWeight = tier === 1 ? 0.72 : tier === 2 ? 1.0 : 1.12;
  const noise = tier === 1 ? 900 : 0;
  const scored = pool.map(function (i) {
    const mine = shapeScore(board, i, me);
    const theirs = shapeScore(board, i, opp);
    return { i: i, mine: mine, total: mine + theirs * defWeight + random() * noise };
  });
  scored.sort(function (a, b) {
    return b.total - a.total;
  });
  if (!scored.length) return -1;

  // 宗师：对前 5 个候选各算一次「对手的最佳回应」，挑我赚得最多、他反得最少的那手
  if (tier >= 3 && scored.length > 1) {
    const top = scored.slice(0, 5);
    let best = top[0];
    let bestVal = -Infinity;
    for (let k = 0; k < top.length; k++) {
      const cand = top[k];
      board[cand.i] = me;
      const reply = bestReplyValue(board, opp, me, list);
      board[cand.i] = EMPTY;
      const val = cand.mine - reply * 0.9;
      if (val > bestVal) {
        bestVal = val;
        best = cand;
      }
    }
    return best.i;
  }
  return scored[0].i;
}

// 落子 → { ok, win, line, over, winner }
function place(state, i, player) {
  if (!state || state.over) return { ok: false, reason: 'over' };
  if (!Number.isInteger(i) || i < 0 || i >= SIZE * SIZE) return { ok: false, reason: 'range' };
  if (state.board[i] !== EMPTY) return { ok: false, reason: 'taken' };

  const who = player || state.turn;
  state.board[i] = who;
  state.lastMove = i;
  state.moves.push({ i: i, p: who });

  const line = winLineAt(state.board, i);
  if (line) {
    state.over = true;
    state.winner = who;
    state.line = line;
    return { ok: true, win: true, line: line, over: true, winner: who };
  }
  if (state.moves.length >= SIZE * SIZE) {
    state.over = true;
    state.winner = DRAW;
    state.line = [];
    return { ok: true, win: false, line: [], over: true, winner: DRAW };
  }
  state.turn = who === BLACK ? WHITE : BLACK;
  return { ok: true, win: false, line: [], over: false, winner: EMPTY };
}

// 悔棋：撤掉最后 n 手
function undo(state, n) {
  const count = Math.max(0, Math.min(n || 1, state.moves.length));
  if (!count) return [];
  const back = [];
  for (let k = 0; k < count; k++) {
    const last = state.moves.pop();
    state.board[last.i] = EMPTY;
    back.push(last);
  }
  state.over = false;
  state.winner = EMPTY;
  state.line = [];
  state.lastMove = state.moves.length ? state.moves[state.moves.length - 1].i : -1;
  state.turn = state.moves.length % 2 === 0 ? BLACK : WHITE;
  return back;
}

// 页面要的格子数组：只带石头颜色与「最后一手」标记，摆位交给 flex
function cellList(state) {
  const stars = starPoints();
  const list = [];
  for (let i = 0; i < SIZE * SIZE; i++) {
    list.push({
      i: i,
      stone: state.board[i],
      star: stars.indexOf(i) >= 0,
      last: state.lastMove === i,
      win: state.line.indexOf(i) >= 0,
    });
  }
  return list;
}

function moveCount(state) {
  return state.moves.length;
}

function formatTime(ms) {
  const total = Math.floor((ms || 0) / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' + s : s);
}

module.exports = {
  SIZE: SIZE,
  WIN: WIN,
  EMPTY: EMPTY,
  BLACK: BLACK,
  WHITE: WHITE,
  DRAW: DRAW,
  DIRS: DIRS,
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  ALL_ORDER: ALL_ORDER,
  modeOf: modeOf,
  idx: idx,
  rowOf: rowOf,
  colOf: colOf,
  starPoints: starPoints,
  newGame: newGame,
  winLineAt: winLineAt,
  shapeScore: shapeScore,
  shapeValue: shapeValue,
  candidates: candidates,
  chooseMove: chooseMove,
  place: place,
  undo: undo,
  cellList: cellList,
  moveCount: moveCount,
  formatTime: formatTime,
};
