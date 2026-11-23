// 三消（Match-3）的核心逻辑：交换相邻两颗宝石，横竖成三就消，掉落后继续连消。
//
// 盘面 8×8，格子里存颜色编号（0 ~ colors-1），-1 表示空。
// ice 是另一张同尺寸的表：格子上盖着几层冰，某格每被消掉一次冰减 1 层，
// 减到 0 那一格 +15 分。冰不挡交换，只要求「同一格多消几次」。
//
// 三种模式（都按分数排行，副维度记「最大连击」）：
//   sprint 冲刺  6 色 · 60 秒      时间到就结算
//   moves  精算  6 色 · 25 步      步数用完结算
//   ice    冰封  7 色 · 75 秒 · 冰  多一层冰，颜色更多
//
// 连消倍率：第 1 次消每颗 10 分，同一次交换里第 2 波 ×2、第 3 波 ×3……
// 交换不产生消除不算一步，会自动换回去。
//
// 所有函数都不碰 wx / DOM，随机来源由调用方传入，方便在 node 里复现测试。

const COLS = 8;
const ROWS = 8;
const CELLS = COLS * ROWS;

const BASE_SCORE = 10;
const ICE_SCORE = 15;

const MODES = {
  sprint: {
    key: 'sprint',
    name: '冲刺',
    badge: '60 秒',
    label: '60 秒',
    desc: '60 秒内能连多少连多少。',
    meta: '6 色 · 60 秒',
    colors: 6,
    timeMs: 60000,
    moves: 0,
    ice: false,
  },
  moves: {
    key: 'moves',
    name: '精算',
    badge: '25 步',
    label: '25 步',
    desc: '只有 25 步，每步都得落到连击上。',
    meta: '6 色 · 25 步',
    colors: 6,
    timeMs: 0,
    moves: 25,
    ice: false,
  },
  ice: {
    key: 'ice',
    name: '冰封',
    badge: '7 色 · 冰',
    label: '75 秒',
    desc: '7 色更难连，冰格要消两次才破。',
    meta: '7 色 · 75 秒 · 冰格',
    colors: 7,
    timeMs: 75000,
    moves: 0,
    ice: true,
  },
};

const MODE_ORDER = ['sprint', 'moves', 'ice'];

function modeOf(mode) {
  return MODES[mode] || MODES.sprint;
}

function idx(r, c) {
  return r * COLS + c;
}

function inBounds(r, c) {
  return r >= 0 && r < ROWS && c >= 0 && c < COLS;
}

function randomColor(state, rng) {
  return Math.floor(rng() * state.colors);
}

// 盘面上所有成三及以上的格子（横竖各扫一遍，用 Set 去重）
function runsOf(grid) {
  const hit = new Set();
  for (let r = 0; r < ROWS; r++) {
    let run = 1;
    for (let c = 1; c <= COLS; c++) {
      const prev = grid[r * COLS + c - 1];
      const cur = c < COLS ? grid[r * COLS + c] : -9;
      if (cur >= 0 && cur === prev) {
        run += 1;
      } else {
        if (run >= 3 && prev >= 0) {
          for (let k = c - run; k < c; k++) hit.add(r * COLS + k);
        }
        run = 1;
      }
    }
  }
  for (let c = 0; c < COLS; c++) {
    let run = 1;
    for (let r = 1; r <= ROWS; r++) {
      const prev = grid[(r - 1) * COLS + c];
      const cur = r < ROWS ? grid[r * COLS + c] : -9;
      if (cur >= 0 && cur === prev) {
        run += 1;
      } else {
        if (run >= 3 && prev >= 0) {
          for (let k = r - run; k < r; k++) hit.add(k * COLS + c);
        }
        run = 1;
      }
    }
  }
  return hit;
}

// 只在测试 / 洗牌时用：临时交换两个格子，看有没有消
function wouldMatch(grid, a, b) {
  const t = grid[a];
  grid[a] = grid[b];
  grid[b] = t;
  const ok = runsOf(grid).size > 0;
  const back = grid[a];
  grid[a] = grid[b];
  grid[b] = back;
  return ok;
}

function hasMove(state) {
  const g = state.grid;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c;
      if (c + 1 < COLS && g[i] !== g[i + 1] && wouldMatch(g, i, i + 1)) return true;
      if (r + 1 < ROWS && g[i] !== g[i + COLS] && wouldMatch(g, i, i + COLS)) return true;
    }
  }
  return false;
}

// 下落 + 从顶部补新，返回被移动过的列（页面动画用，可忽略）
function dropAndFill(state, rng) {
  const grid = state.grid;
  for (let c = 0; c < COLS; c++) {
    let write = ROWS - 1;
    for (let r = ROWS - 1; r >= 0; r--) {
      const v = grid[r * COLS + c];
      if (v >= 0) {
        grid[write * COLS + c] = v;
        if (write !== r) grid[r * COLS + c] = -1;
        write -= 1;
      }
    }
    for (let r = write; r >= 0; r--) grid[r * COLS + c] = randomColor(state, rng);
  }
}

// 全部颜色重新洗一遍，直到「开局没有现成的三连」且「还有得走」
function reshuffle(state, rng) {
  const pool = [];
  for (let i = 0; i < CELLS; i++) {
    if (state.grid[i] >= 0) pool.push(state.grid[i]);
    else pool.push(randomColor(state, rng));
  }
  for (let attempt = 0; attempt < 60; attempt++) {
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = pool[i];
      pool[i] = pool[j];
      pool[j] = t;
    }
    for (let i = 0; i < CELLS; i++) state.grid[i] = pool[i];
    if (!runsOf(state.grid).size && hasMove(state)) return true;
  }
  return false;
}

function makeGrid(state, rng) {
  for (let attempt = 0; attempt < 60; attempt++) {
    for (let i = 0; i < CELLS; i++) state.grid[i] = randomColor(state, rng);
    if (!runsOf(state.grid).size && hasMove(state)) return;
  }
}

// 冰封模式开局：18 个格子盖冰，其中一部分盖两层
function sprinkleIce(state, rng) {
  for (let i = 0; i < CELLS; i++) state.ice[i] = 0;
  if (!state.iceOn) return;
  let placed = 0;
  let guard = 0;
  while (placed < 18 && guard < 400) {
    guard += 1;
    const i = Math.floor(rng() * CELLS);
    if (state.ice[i] > 0) continue;
    state.ice[i] = rng() < 0.34 ? 2 : 1;
    placed += 1;
  }
}

function newGame(mode, rng) {
  const m = modeOf(mode);
  const random = typeof rng === 'function' ? rng : Math.random;
  const state = {
    mode: m.key,
    colors: m.colors,
    iceOn: !!m.ice,
    grid: [],
    ice: [],
    score: 0,
    gems: 0,
    ices: 0,
    bestCombo: 0,
    movesLeft: m.moves,
    timeLeft: m.timeMs,
    timeLimit: m.timeMs,
    swaps: 0,
    shuffles: 0,
    over: false,
    overReason: '',
    rng: random,
  };
  for (let i = 0; i < CELLS; i++) {
    state.grid.push(-1);
    state.ice.push(0);
  }
  makeGrid(state, random);
  sprinkleIce(state, random);
  return state;
}

// 消一整轮：反复「找三连 → 计分 → 掉落补新 → 再找」，直到盘面安静
function resolve(state, rng) {
  const random = typeof rng === 'function' ? rng : state.rng;
  const steps = [];
  let cascade = 0;
  for (let guard = 0; guard < 40; guard++) {
    const hit = runsOf(state.grid);
    if (!hit.size) break;
    cascade += 1;
    const cleared = [];
    let gained = 0;
    let broke = 0;
    hit.forEach(function (i) {
      cleared.push({ i: i, color: state.grid[i], ice: state.ice[i] });
      gained += BASE_SCORE * cascade;
      state.grid[i] = -1;
      if (state.ice[i] > 0) {
        state.ice[i] -= 1;
        if (state.ice[i] === 0) {
          gained += ICE_SCORE;
          broke += 1;
        }
      }
    });
    state.score += gained;
    state.gems += cleared.length;
    state.ices += broke;
    if (cascade > state.bestCombo) state.bestCombo = cascade;
    dropAndFill(state, random);
    steps.push({
      cleared: cleared,
      cascade: cascade,
      gained: gained,
      broke: broke,
      score: state.score,
      grid: state.grid.slice(),
      ice: state.ice.slice(),
    });
  }
  return steps;
}

function isAdjacent(a, b) {
  const ra = Math.floor(a / COLS);
  const ca = a % COLS;
  const rb = Math.floor(b / COLS);
  const cb = b % COLS;
  return Math.abs(ra - rb) + Math.abs(ca - cb) === 1;
}

// 交换 → { ok, steps, gained, shuffled }
// 不产生消除时自动换回去，不算一步
function trySwap(state, a, b, rng) {
  const random = typeof rng === 'function' ? rng : state.rng;
  if (!state || state.over) return { ok: false, steps: [], gained: 0, reason: 'over' };
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a >= CELLS || b >= CELLS) {
    return { ok: false, steps: [], gained: 0, reason: 'range' };
  }
  if (!isAdjacent(a, b)) return { ok: false, steps: [], gained: 0, reason: 'far' };
  if (state.grid[a] < 0 || state.grid[b] < 0) return { ok: false, steps: [], gained: 0, reason: 'empty' };

  const before = state.score;
  const t = state.grid[a];
  state.grid[a] = state.grid[b];
  state.grid[b] = t;

  if (!runsOf(state.grid).size) {
    const back = state.grid[a];
    state.grid[a] = state.grid[b];
    state.grid[b] = back;
    return { ok: false, steps: [], gained: 0, reason: 'nomatch' };
  }

  state.swaps += 1;
  // 交换成功但还没消的盘面：页面先把它画出来，再逐层播消除，才有「交换 → 消」的先后感
  const swappedGrid = state.grid.slice();
  const swappedIce = state.ice.slice();
  const steps = resolve(state, random);
  if (state.movesLeft > 0) state.movesLeft -= 1;

  // 走到死角：自动重洗，别让玩家对着死盘发呆
  let shuffled = false;
  if (!hasMove(state)) {
    shuffled = reshuffle(state, random);
    state.shuffles += 1;
  }
  if (state.movesLeft === 0 && state.timeLimit === 0) {
    state.over = true;
    state.overReason = 'moves';
  }
  return { ok: true, steps: steps, gained: state.score - before, shuffled: shuffled, swappedGrid: swappedGrid, swappedIce: swappedIce };
}

// 时间类模式由页面按帧 / 按秒调用
function tick(state, dtMs) {
  if (!state || state.over) return state ? state.over : false;
  if (state.timeLimit <= 0) return false;
  state.timeLeft -= Math.max(0, Number(dtMs) || 0);
  if (state.timeLeft <= 0) {
    state.timeLeft = 0;
    state.over = true;
    state.overReason = 'time';
  }
  return state.over;
}

function timeText(state) {
  const total = Math.max(0, Math.ceil((state.timeLeft || 0) / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' + s : s);
}

// 把盘面摊平成页面要的数组（颜色 + 冰层 + 标记），i 与逻辑里的下标一一对应
function cellList(state) {
  const list = [];
  for (let i = 0; i < CELLS; i++) {
    list.push({ i: i, r: Math.floor(i / COLS), c: i % COLS, color: state.grid[i], ice: state.ice[i] });
  }
  return list;
}

module.exports = {
  COLS: COLS,
  ROWS: ROWS,
  CELLS: CELLS,
  BASE_SCORE: BASE_SCORE,
  ICE_SCORE: ICE_SCORE,
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  modeOf: modeOf,
  idx: idx,
  inBounds: inBounds,
  runsOf: runsOf,
  hasMove: hasMove,
  wouldMatch: wouldMatch,
  reshuffle: reshuffle,
  newGame: newGame,
  resolve: resolve,
  trySwap: trySwap,
  isAdjacent: isAdjacent,
  tick: tick,
  timeText: timeText,
  cellList: cellList,
  dropAndFill: dropAndFill,
};
