// 连连看：纯逻辑模块，不依赖 wx.*。
//
// 棋盘一维数组，0 表示空格，1..kinds 表示图案种类。判定「能不能连」是
// 这个游戏唯一的难点，规则是：两块之间可以走一条**拐点不超过 2 个**的通路，
// 通路只能走空格，并且允许绕到棋盘外面一圈（外圈永远视为空的）。
//
// 于是判定拆成三种：
//   0 拐：同一行/列，中间全空
//   1 拐：拐点取 (ax, by) 或 (bx, ay)，该点必须空，两段都通
//   2 拐：从 a 沿它所在的行/列走到某个空格 c，再让 c 与 b 满足 0 拐或 1 拐
// 这样枚举完就覆盖了全部合法路径，不需要做一般的图搜索，也就不会漏判。

const MODES = {
  easy: { key: 'easy', name: '轻松', cols: 6, rows: 6, kinds: 6, label: '6 × 6', desc: '18 对 · 6 种图案' },
  normal: { key: 'normal', name: '标准', cols: 8, rows: 6, kinds: 8, label: '8 × 6', desc: '24 对 · 8 种图案' },
  hard: { key: 'hard', name: '挑战', cols: 10, rows: 8, kinds: 10, label: '10 × 8', desc: '40 对 · 10 种图案' },
};

const MODE_ORDER = ['easy', 'normal', 'hard'];

const SYMBOLS = ['●', '▲', '■', '★', '◆', '♥', '♣', '♠', '✦', '✚'];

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

function shuffleArray(list, rng) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = randInt(i + 1, rng);
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

// ---------- 坐标读取 ----------

// 越界一律当作空格，这样「绕外圈」不需要额外分支
function cellAt(state, x, y) {
  if (x < 0 || y < 0 || x >= state.cols || y >= state.rows) return 0;
  return state.cells[y * state.cols + x];
}

function passable(state, x, y) {
  return cellAt(state, x, y) === 0;
}

// 两端点之间（不含端点）是否全空；端点自身由调用方保证
function lineClear(state, x1, y1, x2, y2) {
  if (x1 === x2 && y1 === y2) return true;
  if (x1 === x2) {
    const step = y2 > y1 ? 1 : -1;
    for (let y = y1 + step; y !== y2; y += step) {
      if (!passable(state, x1, y)) return false;
    }
    return true;
  }
  if (y1 === y2) {
    const step = x2 > x1 ? 1 : -1;
    for (let x = x1 + step; x !== x2; x += step) {
      if (!passable(state, x, y1)) return false;
    }
    return true;
  }
  return false;
}

// 一个拐点：c 为空，且 a→c、c→b 两段都通
function oneTurn(state, ax, ay, bx, by, cx, cy) {
  if (!passable(state, cx, cy)) return false;
  return lineClear(state, ax, ay, cx, cy) && lineClear(state, cx, cy, bx, by);
}

function canLink(state, a, b) {
  if (a === b || a < 0 || b < 0) return false;
  const cols = state.cols;
  if (a >= state.cells.length || b >= state.cells.length) return false;
  const va = state.cells[a];
  const vb = state.cells[b];
  if (!va || !vb || va !== vb) return false;

  const ax = a % cols;
  const ay = Math.floor(a / cols);
  const bx = b % cols;
  const by = Math.floor(b / cols);

  // 0 拐
  if ((ax === bx || ay === by) && lineClear(state, ax, ay, bx, by)) return true;

  // 1 拐
  if (oneTurn(state, ax, ay, bx, by, ax, by)) return true;
  if (oneTurn(state, ax, ay, bx, by, bx, ay)) return true;

  // 2 拐：沿 a 的行向左右探
  for (let x = ax - 1; x >= -1; x--) {
    if (!passable(state, x, ay)) break;
    if (oneTurn(state, x, ay, bx, by, x, by)) return true;
    // 注意 oneTurn 的第一个端点 (x, ay) 必须是空，上面已由 passable 保证
    if (passable(state, x, by) && lineClear(state, x, ay, x, by) && lineClear(state, x, by, bx, by)) return true;
  }
  for (let x = ax + 1; x <= cols; x++) {
    if (!passable(state, x, ay)) break;
    if (oneTurn(state, x, ay, bx, by, x, by)) return true;
    if (passable(state, x, by) && lineClear(state, x, ay, x, by) && lineClear(state, x, by, bx, by)) return true;
  }

  // 2 拐：沿 a 的列向上下探
  for (let y = ay - 1; y >= -1; y--) {
    if (!passable(state, ax, y)) break;
    if (oneTurn(state, ax, y, bx, by, bx, y)) return true;
    if (passable(state, bx, y) && lineClear(state, ax, y, bx, y) && lineClear(state, bx, y, bx, by)) return true;
  }
  for (let y = ay + 1; y <= state.rows; y++) {
    if (!passable(state, ax, y)) break;
    if (oneTurn(state, ax, y, bx, by, bx, y)) return true;
    if (passable(state, bx, y) && lineClear(state, ax, y, bx, y) && lineClear(state, bx, y, bx, by)) return true;
  }

  return false;
}

// 找任意一对可以连的，用于「还有没有解」
function findAnyPair(state) {
  const byValue = {};
  for (let i = 0; i < state.cells.length; i++) {
    const v = state.cells[i];
    if (!v) continue;
    if (!byValue[v]) byValue[v] = [];
    byValue[v].push(i);
  }
  const keys = Object.keys(byValue);
  for (let k = 0; k < keys.length; k++) {
    const list = byValue[keys[k]];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        if (canLink(state, list[i], list[j])) {
          return { a: list[i], b: list[j] };
        }
      }
    }
  }
  return null;
}

function hasMove(state) {
  return !!findAnyPair(state);
}

function isCleared(state) {
  for (let i = 0; i < state.cells.length; i++) {
    if (state.cells[i]) return false;
  }
  return true;
}

// 填一副成对的牌（值 1..kinds 循环），保证张数是偶数
function buildDeck(cols, rows, kinds, rng) {
  const total = cols * rows;
  const pairs = Math.floor(total / 2);
  const deck = [];
  for (let i = 0; i < pairs; i++) {
    const v = (i % kinds) + 1;
    deck.push(v, v);
  }
  if (deck.length < total) deck.push(0);
  return shuffleArray(deck, rng);
}

// 开局：随机排布，直到「至少有一对能连」。理论上同值成对、棋盘刚排满时
// 一定能连（相邻同值即可），这里保留重试是为了防止极端随机源。
function newGame(mode, rng) {
  const info = modeInfo(mode);
  let state = null;
  for (let attempt = 0; attempt < 50; attempt++) {
    state = {
      mode: modeOf(mode),
      cols: info.cols,
      rows: info.rows,
      kinds: info.kinds,
      cells: buildDeck(info.cols, info.rows, info.kinds, rng),
      sel: -1,
      cleared: 0,
      total: info.cols * info.rows,
    };
    if (hasMove(state) || isCleared(state)) return state;
  }
  return state;
}

// 点一格：第一次选中，第二次尝试配对
// 返回 { ok, reason, index, a, b }
function pick(state, index) {
  if (index < 0 || index >= state.cells.length) return { ok: false, reason: 'invalid', index: -1 };
  if (!state.cells[index]) return { ok: false, reason: 'empty', index: -1 };

  if (state.sel === index) {
    state.sel = -1;
    return { ok: false, reason: 'cancel', index: -1 };
  }
  if (state.sel < 0) {
    state.sel = index;
    return { ok: false, reason: 'select', index: index };
  }

  const first = state.sel;
  if (state.cells[first] !== state.cells[index]) {
    state.sel = index;
    return { ok: false, reason: 'mismatch', index: index };
  }
  if (!canLink(state, first, index)) {
    state.sel = index;
    return { ok: false, reason: 'blocked', index: index };
  }

  const value = state.cells[first];
  state.cells[first] = 0;
  state.cells[index] = 0;
  state.sel = -1;
  state.cleared += 2;
  return { ok: true, reason: 'clear', a: first, b: index, value: value, index: -1 };
}

// 重排剩余图案，直到至少有一对可连；无解又不能重排的情况实际不会出现
function shuffle(state, rng) {
  const spots = [];
  const values = [];
  for (let i = 0; i < state.cells.length; i++) {
    if (state.cells[i]) {
      spots.push(i);
      values.push(state.cells[i]);
    }
  }
  for (let attempt = 0; attempt < 30; attempt++) {
    shuffleArray(values, rng);
    spots.forEach(function (s, i) {
      state.cells[s] = values[i];
    });
    state.sel = -1;
    if (hasMove(state)) return true;
  }
  state.sel = -1;
  return false;
}

function progress(state) {
  if (!state.total) return 1;
  // 盘面已空就是 100%，不依赖 cleared 计数（重排 / 构造盘面时 cleared 可能没同步）
  if (isCleared(state)) return 1;
  const p = state.cleared / state.total;
  return p > 1 ? 1 : p;
}

function symbolOf(value) {
  if (!value) return '';
  return SYMBOLS[(value - 1) % SYMBOLS.length];
}

module.exports = {
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  SYMBOLS: SYMBOLS,
  modeOf: modeOf,
  modeInfo: modeInfo,
  newGame: newGame,
  pick: pick,
  shuffle: shuffle,
  canLink: canLink,
  lineClear: lineClear,
  findAnyPair: findAnyPair,
  hasMove: hasMove,
  isCleared: isCleared,
  progress: progress,
  symbolOf: symbolOf,
  cellAt: cellAt,
  passable: passable,
};
