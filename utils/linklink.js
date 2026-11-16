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
//
// ---------- 除了「找相同」之外的三层压力 ----------
//   · 石块：占格、不可消、连线不能穿过它。等于往盘面上钉了几个路障，
//     本来一条直线能连的两块，被石块一挡就得绕两次弯；
//   · 冰封：这格图案要连两次才消失 —— 第一次只把冰敲掉（图案留下），
//     第二次才真消掉。所以要提前规划「同图案的另一颗」留给谁；
//   · 限次重排：每局只能手动重排 3 次（每次 +2 步），用完就只能靠自动重排
//     救死局，重排不再是无脑刷新盘面的手段。
// 三档难度靠「石块 / 冰封」的数量拉开，而不只是加大棋盘。

const MODES = {
  easy: { key: 'easy', name: '轻松', cols: 6, rows: 6, kinds: 6, blocks: 0, ice: 2, label: '6 × 6', desc: '石块 0 · 冰 2' },
  normal: { key: 'normal', name: '标准', cols: 8, rows: 6, kinds: 8, blocks: 2, ice: 4, label: '8 × 6', desc: '石块 2 · 冰 4' },
  hard: { key: 'hard', name: '挑战', cols: 10, rows: 8, kinds: 10, blocks: 4, ice: 6, label: '10 × 8', desc: '石块 4 · 冰 6' },
};

// 石块在格子里的内部标记：cells 里保持 0（避免被当成图案），另用 block 数组记
const BLOCK = -1;
const SHUFFLE_LIMIT = 3;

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

// 石块挡路：连线不能穿过，但它本身不是图案，永远消不掉
function isBlock(state, x, y) {
  if (!state.block) return false;
  if (x < 0 || y < 0 || x >= state.cols || y >= state.rows) return false;
  return !!state.block[y * state.cols + x];
}

function passable(state, x, y) {
  if (isBlock(state, x, y)) return false;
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

// 冰封层只能和冰封层配对：否则一颗破了冰、另一颗被消掉，
// 这个图案的张数会变成奇数，盘面最后会剩一颗永远配不上的（实测过）。
function sameLayer(state, a, b) {
  const ia = state.ice && state.ice[a] > 0 ? 1 : 0;
  const ib = state.ice && state.ice[b] > 0 ? 1 : 0;
  return ia === ib;
}

// 真正能消的一对：图案相同 + 同一层 + 连得上
function canPair(state, a, b) {
  if (a === b) return false;
  if (!state.cells[a] || state.cells[a] !== state.cells[b]) return false;
  if (!sameLayer(state, a, b)) return false;
  return canLink(state, a, b);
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
        if (canPair(state, list[i], list[j])) {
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

// 铺一局：先钉石块（只钉内圈，别把最外圈的绕行路堵死），
// 再给剩下的空位填成对图案，最后挑若干张盖冰。
// 图案张数由「空格数」决定，石块是奇数时多出一格留空，进度按实际张数算。
function buildBoard(info, rng) {
  const total = info.cols * info.rows;
  const block = [];
  const ice = [];
  const cells = [];
  for (let i = 0; i < total; i++) {
    block.push(false);
    ice.push(0);
    cells.push(0);
  }

  const inner = [];
  for (let y = 1; y < info.rows - 1; y++) {
    for (let x = 1; x < info.cols - 1; x++) inner.push(y * info.cols + x);
  }
  shuffleArray(inner, rng);
  for (let k = 0; k < info.blocks && k < inner.length; k++) block[inner[k]] = true;

  const free = [];
  for (let i = 0; i < total; i++) {
    if (!block[i]) free.push(i);
  }

  const pairs = Math.floor(free.length / 2);
  const deck = [];
  for (let i = 0; i < pairs; i++) {
    const v = (i % info.kinds) + 1;
    deck.push(v, v);
  }
  shuffleArray(deck, rng);
  free.forEach(function (idx, k) {
    cells[idx] = k < deck.length ? deck[k] : 0;
  });

  // 冰必须「成对」盖：同一图案的两颗一起冻。
  // 只冻一颗的话，配对时另一颗直接消掉、这颗只破冰留下，
  // 这个图案的张数就落单了，盘面再也清不干净（实测会卡在剩 2 格互相连不上）。
  const byValue = {};
  free.forEach(function (idx) {
    const v = cells[idx];
    if (!v) return;
    if (!byValue[v]) byValue[v] = [];
    byValue[v].push(idx);
  });
  const samePairs = [];
  Object.keys(byValue).forEach(function (k) {
    const arr = byValue[k];
    for (let i = 0; i + 1 < arr.length; i += 2) samePairs.push([arr[i], arr[i + 1]]);
  });
  shuffleArray(samePairs, rng);
  let iced = 0;
  for (let k = 0; k < samePairs.length && iced + 2 <= info.ice; k++) {
    ice[samePairs[k][0]] = 1;
    ice[samePairs[k][1]] = 1;
    iced += 2;
  }

  return { cells: cells, block: block, ice: ice };
}

// 开局：随机排布，直到「至少有一对能连」。理论上同值成对、棋盘刚排满时
// 一定能连（相邻同值即可），这里保留重试是为了防止极端随机源。
function newGame(mode, rng) {
  const info = modeInfo(mode);
  let state = null;
  for (let attempt = 0; attempt < 50; attempt++) {
    const board = buildBoard(info, rng);
    let tiles = 0;
    board.cells.forEach(function (v) {
      if (v) tiles++;
    });
    state = {
      mode: modeOf(mode),
      cols: info.cols,
      rows: info.rows,
      kinds: info.kinds,
      cells: board.cells,
      block: board.block,
      ice: board.ice,
      sel: -1,
      cleared: 0,
      total: tiles,
      shuffles: SHUFFLE_LIMIT,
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
  if (!sameLayer(state, first, index)) {
    state.sel = index;
    return { ok: false, reason: 'icy', index: index };
  }
  if (!canLink(state, first, index)) {
    state.sel = index;
    return { ok: false, reason: 'blocked', index: index };
  }

  const value = state.cells[first];
  // 结冰的格子第一次只是破冰（图案留下），第二次才真消掉
  const cleared = [];
  const cracked = [];
  [first, index].forEach(function (i) {
    if (state.ice[i] > 0) {
      state.ice[i] -= 1;
      cracked.push(i);
      return;
    }
    state.cells[i] = 0;
    state.ice[i] = 0;
    cleared.push(i);
  });
  state.sel = -1;
  state.cleared += cleared.length;
  return {
    ok: true,
    reason: 'clear',
    a: first,
    b: index,
    value: value,
    cleared: cleared,
    cracked: cracked,
    index: -1,
  };
}

// 重排剩余图案，直到至少有一对可连；无解又不能重排的情况实际不会出现。
// 注意要「按层分组」洗：冰封格和普通格各自洗各自的，
// 否则冰层里某个图案会被洗成奇数张，整盘就再也清不完了。
function shuffle(state, rng) {
  const groups = {};
  for (let i = 0; i < state.cells.length; i++) {
    const v = state.cells[i];
    if (!v) continue;
    const layer = state.ice[i] > 0 ? 'ice' : 'plain';
    if (!groups[layer]) groups[layer] = { spots: [], values: [] };
    groups[layer].spots.push(i);
    groups[layer].values.push(v);
  }

  for (let attempt = 0; attempt < 30; attempt++) {
    Object.keys(groups).forEach(function (k) {
      const g = groups[k];
      shuffleArray(g.values, rng);
      g.spots.forEach(function (s, i) {
        state.cells[s] = g.values[i];
      });
    });
    state.sel = -1;
    if (hasMove(state)) return true;
  }

  // 原地换值救不回来（常见于只剩两三张牌、且被石块卡成死角），
  // 再退一步：把剩下的牌连冰一起收起来，随机撒到空位上。
  for (let attempt = 0; attempt < 30; attempt++) {
    if (relocate(state, rng) && hasMove(state)) return true;
  }
  state.sel = -1;
  return false;
}

// 收起所有图案（冰跟着牌走），随机铺回空格
function relocate(state, rng) {
  const tiles = [];
  for (let i = 0; i < state.cells.length; i++) {
    if (!state.cells[i]) continue;
    tiles.push({ v: state.cells[i], ice: state.ice[i] });
    state.cells[i] = 0;
    state.ice[i] = 0;
  }
  const free = [];
  for (let i = 0; i < state.cells.length; i++) {
    if (!state.block[i]) free.push(i);
  }
  if (free.length < tiles.length) return false;
  shuffleArray(free, rng);
  shuffleArray(tiles, rng);
  tiles.forEach(function (t, k) {
    const p = free[k];
    state.cells[p] = t.v;
    state.ice[p] = t.ice;
  });
  state.sel = -1;
  return true;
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
  BLOCK: BLOCK,
  SHUFFLE_LIMIT: SHUFFLE_LIMIT,
  buildBoard: buildBoard,
  modeOf: modeOf,
  modeInfo: modeInfo,
  newGame: newGame,
  pick: pick,
  shuffle: shuffle,
  canLink: canLink,
  lineClear: lineClear,
  findAnyPair: findAnyPair,
  canPair: canPair,
  sameLayer: sameLayer,
  hasMove: hasMove,
  isCleared: isCleared,
  progress: progress,
  symbolOf: symbolOf,
  cellAt: cellAt,
  passable: passable,
  isBlock: isBlock,
  relocate: relocate,
};
