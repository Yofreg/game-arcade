// 扫雷：纯逻辑模块，不依赖 wx.*，可无头测试。
//
// 棋盘一维数组，下标 = y * size + x，每个格子是
//   { mine, adj, open, flag }
//   mine 是否布雷 / adj 周围雷数 / open 是否已翻开 / flag 是否插旗
//
// 关键规则：**第一次点击必定安全**。布雷不在开局时做，而是等玩家第一次
// 点开格子时才布，并排除该格及其 8 邻域。否则「第一步就炸」这种体验
// 在 16 × 16 45 雷下会频繁出现（约 17% 概率）。
//
// 难度表刻意做得「雷密度随尺寸上升」：
//   9×9 10 雷 = 12.3% · 12×12 24 雷 = 16.7% · 16×16 45 雷 = 17.6%

const MODES = {
  easy: { key: 'easy', name: '初级', size: 9, mines: 10, label: '9 × 9', desc: '10 颗雷 · 12% 密度' },
  normal: { key: 'normal', name: '中级', size: 12, mines: 24, label: '12 × 12', desc: '24 颗雷 · 17% 密度' },
  hard: { key: 'hard', name: '高级', size: 16, mines: 45, label: '16 × 16', desc: '45 颗雷 · 18% 密度' },
};

const MODE_ORDER = ['easy', 'normal', 'hard'];

function randInt(n, rng) {
  const r = (rng || Math.random)();
  const v = Math.floor(r * n);
  if (v < 0) return 0;
  if (v >= n) return n - 1;
  return v;
}

function modeOf(mode) {
  return MODES[mode] ? mode : 'easy';
}

function modeInfo(mode) {
  return MODES[modeOf(mode)];
}

// 8 邻域（不含自身）
function neighbors(index, size) {
  const x = index % size;
  const y = Math.floor(index / size);
  const list = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      list.push(ny * size + nx);
    }
  }
  return list;
}

function newCell() {
  return { mine: 0, adj: 0, open: 0, flag: 0 };
}

// 开局只建空盘，雷等第一次点击后再布（保证首点安全）
function newGame(mode, rng) {
  const info = modeInfo(mode);
  const total = info.size * info.size;
  const cells = [];
  for (let i = 0; i < total; i++) cells.push(newCell());
  return {
    mode: modeOf(mode),
    size: info.size,
    mines: info.mines,
    cells: cells,
    opened: 0,
    flags: 0,
    started: false,
    dead: false,
    won: false,
    rng: rng || null,
  };
}

function plant(state, safeIndex) {
  const size = state.size;
  const total = size * size;
  const banned = {};
  banned[safeIndex] = 1;
  neighbors(safeIndex, size).forEach(function (i) {
    banned[i] = 1;
  });

  let pool = [];
  for (let i = 0; i < total; i++) {
    if (!banned[i]) pool.push(i);
  }
  // 雷多到 3×3 安全区都放不下时，退化成只保护首点
  if (pool.length < state.mines) {
    pool = [];
    for (let i = 0; i < total; i++) {
      if (i !== safeIndex) pool.push(i);
    }
  }

  // 部分洗牌：只保证前 mines 个是随机的，不必全排
  const need = Math.min(state.mines, pool.length);
  for (let i = 0; i < need; i++) {
    const j = i + randInt(pool.length - i, state.rng);
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
    state.cells[pool[i]].mine = 1;
  }

  // 预计算周围雷数
  for (let i = 0; i < total; i++) {
    if (state.cells[i].mine) continue;
    let n = 0;
    neighbors(i, size).forEach(function (j) {
      if (state.cells[j].mine) n++;
    });
    state.cells[i].adj = n;
  }
}

// 翻开一格；adj 为 0 时向四周扩散（BFS，不用递归，16 × 16 也不会爆栈）
function dig(state, index) {
  if (state.dead || state.won) return { ok: false, reason: 'over' };
  const cell = state.cells[index];
  if (!cell) return { ok: false, reason: 'invalid' };
  if (cell.open) return { ok: false, reason: 'open' };
  if (cell.flag) return { ok: false, reason: 'flag' };

  if (!state.started) {
    plant(state, index);
    state.started = true;
  }

  if (cell.mine) {
    cell.open = 1;
    state.dead = true;
    // 踩雷后把剩下的雷也翻开，界面一次看全，不用玩家猜
    state.cells.forEach(function (c) {
      if (c.mine) c.open = 1;
    });
    return { ok: true, boom: true, opened: 1 };
  }

  let count = 0;
  const queue = [index];
  const seen = {};
  seen[index] = 1;
  while (queue.length) {
    const cur = queue.shift();
    const c = state.cells[cur];
    if (c.open || c.flag || c.mine) continue;
    c.open = 1;
    state.opened++;
    count++;
    if (c.adj === 0) {
      neighbors(cur, state.size).forEach(function (j) {
        if (!seen[j] && !state.cells[j].open) {
          seen[j] = 1;
          queue.push(j);
        }
      });
    }
  }

  if (state.opened === state.size * state.size - state.mines) {
    state.won = true;
  }
  return { ok: true, boom: false, opened: count };
}

// 插旗：只为「可能是雷」的格子做标记，上限就是雷数，避免无限插旗
function toggleFlag(state, index) {
  if (state.dead || state.won) return { ok: false, reason: 'over' };
  const cell = state.cells[index];
  if (!cell) return { ok: false, reason: 'invalid' };
  if (cell.open) return { ok: false, reason: 'open' };
  if (cell.flag) {
    cell.flag = 0;
    state.flags--;
    return { ok: true, flag: false };
  }
  if (state.flags >= state.mines) return { ok: false, reason: 'full' };
  cell.flag = 1;
  state.flags++;
  return { ok: true, flag: true };
}

// 剩余雷数（可能为负的极端情况不存在，插旗有上限）
function remaining(state) {
  return state.mines - state.flags;
}

// 进度：已翻开 / 需要翻开的总数
function progress(state) {
  const need = state.size * state.size - state.mines;
  if (need <= 0) return 1;
  const p = state.opened / need;
  return p > 1 ? 1 : p;
}

function rowOf(index, size) {
  return Math.floor(index / size);
}

function colOf(index, size) {
  return index % size;
}

module.exports = {
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  modeOf: modeOf,
  modeInfo: modeInfo,
  newGame: newGame,
  dig: dig,
  toggleFlag: toggleFlag,
  neighbors: neighbors,
  remaining: remaining,
  progress: progress,
  rowOf: rowOf,
  colOf: colOf,
};
