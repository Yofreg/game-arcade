// 数独的纯逻辑：出题、判冲突、判完成，不依赖 wx.*。
//
// 三档难度按阶数区分：4×4（2×2 宫）、6×6（3×2 宫）、9×9（3×3 宫）。
// 宫不是正方形的（6×6 是 3 宽 2 高），所以宫格一律用 boxW / boxH 两个参数算，
// 不写死「3×3」——否则 6×6 会出一堆无解的题。
//
// 出题分两步：
//   1. 随机回溯填出一个完整解；
//   2. 随机顺序逐格尝试挖空，每挖一格都用求解器数一次解，**只保留唯一解的挖法**。
// 第 2 步保证了玩家看到的题一定有且只有一个答案，不会出现「我填的也合法却被判错」。
// 9×9 挖 48 空时要数几十次解，所以带时间预算，超时就停下（宁可少挖两格，也不卡死）。

const MODES = {
  mini: {
    key: 'mini',
    name: '入门',
    badge: '4 × 4',
    meta: '挖 8 空',
    desc: '2 × 2 宫，十六格，先把规则认全',
    size: 4,
    boxW: 2,
    boxH: 2,
    blanks: 8,
  },
  mid: {
    key: 'mid',
    name: '进阶',
    badge: '6 × 6',
    meta: '挖 20 空',
    desc: '3 × 2 宫，宫不是正方形，开始费脑',
    size: 6,
    boxW: 3,
    boxH: 2,
    blanks: 20,
  },
  hard: {
    key: 'hard',
    name: '经典',
    badge: '9 × 9',
    meta: '挖 48 空',
    desc: '3 × 3 宫，标准九宫格，最耗时间',
    size: 9,
    boxW: 3,
    boxH: 3,
    blanks: 48,
  },
};

const MODE_ORDER = ['mini', 'mid', 'hard'];

// 单次出题的时间预算：超过就停止挖空，保证点进来不会卡住
const DEFAULT_BUDGET_MS = 700;
// 求解器的搜索节点上限：超了当作「多解」，保守地把这一格填回去
const NODE_CAP = 200000;

function clamp(v, lo, hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

function rand(rng) {
  const fn = typeof rng === 'function' ? rng : Math.random;
  return fn();
}

function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand(rng) * (i + 1)) % (i + 1);
    const t = list[i];
    list[i] = list[j];
    list[j] = t;
  }
  return list;
}

function modeOf(mode) {
  return MODES[mode] || MODES.hard;
}

// 宫序号：宫按「先横后竖」编号，6×6 时是 2 列 × 3 行共 6 个宫
function boxIndex(mode, r, c) {
  return Math.floor(r / mode.boxH) * (mode.size / mode.boxW) + Math.floor(c / mode.boxW);
}

function rowOf(mode, index) {
  return Math.floor(index / mode.size);
}

function colOf(mode, index) {
  return index % mode.size;
}

// ---------- 出题 ----------

function fillFull(mode, rng) {
  const n = mode.size;
  const total = n * n;
  const grid = new Array(total).fill(0);
  const rows = new Array(n).fill(0);
  const cols = new Array(n).fill(0);
  const boxes = new Array(n).fill(0);

  function fill(idx) {
    if (idx >= total) return true;
    const r = Math.floor(idx / n);
    const c = idx % n;
    const b = boxIndex(mode, r, c);
    const used = rows[r] | cols[c] | boxes[b];
    const cand = [];
    for (let v = 1; v <= n; v++) {
      if (!(used & (1 << v))) cand.push(v);
    }
    shuffle(cand, rng);
    for (let k = 0; k < cand.length; k++) {
      const v = cand[k];
      const bit = 1 << v;
      grid[idx] = v;
      rows[r] |= bit;
      cols[c] |= bit;
      boxes[b] |= bit;
      if (fill(idx + 1)) return true;
      grid[idx] = 0;
      rows[r] &= ~bit;
      cols[c] &= ~bit;
      boxes[b] &= ~bit;
    }
    return false;
  }

  fill(0);
  return grid;
}

// 数解：最多数到 limit 个就停（判断「是否唯一」时 limit = 2 就够）
function countSolutions(gridIn, mode, limit) {
  const n = mode.size;
  const total = n * n;
  const want = limit || 2;
  const grid = gridIn.slice();
  const rows = new Array(n).fill(0);
  const cols = new Array(n).fill(0);
  const boxes = new Array(n).fill(0);

  for (let i = 0; i < total; i++) {
    const v = grid[i];
    if (!v) continue;
    const r = Math.floor(i / n);
    const c = i % n;
    const b = boxIndex(mode, r, c);
    if (rows[r] & (1 << v)) return 0;
    if (cols[c] & (1 << v)) return 0;
    if (boxes[b] & (1 << v)) return 0;
    rows[r] |= 1 << v;
    cols[c] |= 1 << v;
    boxes[b] |= 1 << v;
  }

  const full = (1 << (n + 1)) - 2; // 位 1..n
  let count = 0;
  let nodes = 0;

  function dfs() {
    if (count >= want) return;
    if (nodes > NODE_CAP) {
      // 搜索量爆炸：当作多解，让调用方把那一格填回去
      count = want;
      return;
    }

    // 选候选最少的格子先试（MRV），9×9 靠这一步把搜索量压到可接受
    let best = -1;
    let bestAvail = 0;
    let bestCount = n + 1;
    for (let i = 0; i < total; i++) {
      if (grid[i]) continue;
      const r = Math.floor(i / n);
      const c = i % n;
      const b = boxIndex(mode, r, c);
      const avail = full & ~(rows[r] | cols[c] | boxes[b]);
      let cnt = 0;
      for (let v = 1; v <= n; v++) {
        if (avail & (1 << v)) cnt++;
      }
      if (cnt === 0) return;
      if (cnt < bestCount) {
        bestCount = cnt;
        best = i;
        bestAvail = avail;
        if (cnt === 1) break;
      }
    }

    if (best < 0) {
      count++;
      return;
    }

    nodes++;
    const r = Math.floor(best / n);
    const c = best % n;
    const b = boxIndex(mode, r, c);
    for (let v = 1; v <= n; v++) {
      if (!(bestAvail & (1 << v))) continue;
      const bit = 1 << v;
      grid[best] = v;
      rows[r] |= bit;
      cols[c] |= bit;
      boxes[b] |= bit;
      dfs();
      grid[best] = 0;
      rows[r] &= ~bit;
      cols[c] &= ~bit;
      boxes[b] &= ~bit;
      if (count >= want) return;
    }
  }

  dfs();
  return count;
}

function isSolvable(grid, mode) {
  return countSolutions(grid, mode, 1) >= 1;
}

// 出题 → { size, boxW, boxH, puzzle, solution, blanks }
function generate(modeKey, rng, budgetMs) {
  const key = MODES[modeKey] ? modeKey : 'hard';
  const mode = MODES[key];
  const budget = budgetMs == null ? DEFAULT_BUDGET_MS : budgetMs;
  const clock = function () {
    return Date.now();
  };

  const solution = fillFull(mode, rng);
  const puzzle = solution.slice();

  const order = [];
  for (let i = 0; i < puzzle.length; i++) order.push(i);
  shuffle(order, rng);

  const t0 = clock();
  let blanks = 0;
  for (let k = 0; k < order.length; k++) {
    if (blanks >= mode.blanks) break;
    // 用 >= 而不是 >：预算 0 时第一轮就该收手，否则机器够快会一直挖到满
    if (clock() - t0 >= budget) break;
    const i = order[k];
    const keep = puzzle[i];
    if (!keep) continue;
    puzzle[i] = 0;
    // 只有一个解才认这一挖，否则填回去
    if (countSolutions(puzzle, mode, 2) === 1) {
      blanks++;
    } else {
      puzzle[i] = keep;
    }
  }

  return {
    mode: key,
    size: mode.size,
    boxW: mode.boxW,
    boxH: mode.boxH,
    puzzle: puzzle,
    solution: solution,
    blanks: blanks,
  };
}

// ---------- 对局状态 ----------

function createState(gen) {
  const cells = gen.puzzle.map(function (v) {
    return { v: v, given: v > 0 };
  });
  return {
    mode: gen.mode,
    size: gen.size,
    boxW: gen.boxW,
    boxH: gen.boxH,
    cells: cells,
    sel: -1,
    mistakes: 0,
    hints: 0,
    solved: false,
  };
}

// 行 / 列 / 宫三组下标，判冲突与判完成都靠它
function groupsOf(state) {
  const n = state.size;
  const mode = { size: n, boxW: state.boxW, boxH: state.boxH };
  const boxCount = (n / state.boxH) * (n / state.boxW);
  const rows = [];
  const cols = [];
  const boxes = [];
  for (let i = 0; i < n; i++) {
    rows.push([]);
    cols.push([]);
  }
  for (let i = 0; i < boxCount; i++) boxes.push([]);
  for (let i = 0; i < n * n; i++) {
    const r = rowOf(mode, i);
    const c = colOf(mode, i);
    rows[r].push(i);
    cols[c].push(i);
    boxes[boxIndex(mode, r, c)].push(i);
  }
  return rows.concat(cols, boxes);
}

// 每个格子的「冲突」标记：同一行 / 列 / 宫里出现了两个相同的非零值，两个都算冲突
function conflictMask(state) {
  const cells = state.cells;
  const bad = new Array(cells.length).fill(false);
  const groups = groupsOf(state);
  for (let gi = 0; gi < groups.length; gi++) {
    const list = groups[gi];
    const byValue = {};
    for (let k = 0; k < list.length; k++) {
      const i = list[k];
      const v = cells[i].v;
      if (!v) continue;
      if (!byValue[v]) byValue[v] = [];
      byValue[v].push(i);
    }
    const keys = Object.keys(byValue);
    for (let k = 0; k < keys.length; k++) {
      const hits = byValue[keys[k]];
      if (hits.length > 1) {
        for (let h = 0; h < hits.length; h++) bad[hits[h]] = true;
      }
    }
  }
  return bad;
}

function filledCount(state) {
  let n = 0;
  for (let i = 0; i < state.cells.length; i++) {
    if (state.cells[i].v > 0) n++;
  }
  return n;
}

function isSolved(state) {
  const cells = state.cells;
  for (let i = 0; i < cells.length; i++) {
    if (!cells[i].v) return false;
  }
  const bad = conflictMask(state);
  for (let i = 0; i < bad.length; i++) {
    if (bad[i]) return false;
  }
  return true;
}

// 填 / 擦一格 → { ok, conflict, solved, mistakes }
// 不比对标准答案：唯一解的题里，「填满且无冲突」本身就是唯一答案；
// 这样玩家即使手滑先试错，也能靠纯逻辑走出来。
function setValue(state, index, value) {
  const n = state.cells.length;
  const i = Math.round(Number(index));
  if (!(i >= 0 && i < n)) return { ok: false, reason: 'range', conflict: false, solved: false };
  const cell = state.cells[i];
  if (cell.given) return { ok: false, reason: 'given', conflict: false, solved: false };

  const v = Math.round(Number(value) || 0);
  if (v < 0 || v > state.size) return { ok: false, reason: 'value', conflict: false, solved: false };

  cell.v = v;
  const bad = conflictMask(state);
  const conflict = !!bad[i];
  if (v > 0 && conflict) state.mistakes += 1;

  const solved = isSolved(state);
  if (solved) state.solved = true;

  return { ok: true, conflict: conflict, solved: solved, mistakes: state.mistakes };
}

function erase(state, index) {
  return setValue(state, index, 0);
}

module.exports = {
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  DEFAULT_BUDGET_MS: DEFAULT_BUDGET_MS,
  modeOf: modeOf,
  boxIndex: boxIndex,
  rowOf: rowOf,
  colOf: colOf,
  generate: generate,
  fillFull: fillFull,
  countSolutions: countSolutions,
  isSolvable: isSolvable,
  createState: createState,
  groupsOf: groupsOf,
  conflictMask: conflictMask,
  filledCount: filledCount,
  isSolved: isSolved,
  setValue: setValue,
  erase: erase,
};
