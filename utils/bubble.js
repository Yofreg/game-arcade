// 泡泡龙（Bubble Shooter）的核心逻辑：六边形网格 + 瞄准发射 + 同色三连消除。
//
// 坐标单位是「一颗泡泡的直径」（格 = 1），画布宽 10.5、高 14.6：
//   · 偶数行 10 颗，中心 x = 0.5 / 1.5 / … / 9.5
//   · 奇数行 10 颗，中心 x = 1.0 / 2.0 / … / 10.0（整体右移半格，形成六边形排布）
//   两行中心 y 相差 ROW_H = √3/2，所以斜向相邻的两颗圆心距离正好也是 1。
// 发射口在底部正中，泡泡沿直线飞、碰到左右墙反弹，撞到别的泡泡就吸附到最近的空格。
//
// 规则：
//   · 吸附后与它同色相连的一整团 ≥ 3 颗就一起消掉，每颗 10 分
//   · 消掉之后与顶部断开（悬空）的泡泡整片掉落，每颗 20 分
//   · 每落 N 颗，顶部顶下来一整行新泡泡；有泡泡被顶到死亡线以下（第 13 行起）就结束
//   · 整盘清空 +300 分，进入下一关，初始行数加一（最多 10 行）
//
// 所有函数都不碰 wx / DOM，纯状态进、纯状态出，可以在 node 里直接跑测试。

const COLS = 10;
const ROWS_MAX = 16;
// 死亡线：第 13 行（含）以下的泡泡就算压线，游戏结束
const DEATH_ROW = 13;
const ROW_H = Math.sqrt(3) / 2;
// 泡泡圆心可活动的左右边界（半径 0.5，贴墙时圆心正好在 0.5 / 10）
const X_MIN = 0.5;
const X_MAX = COLS + 0.5 - 0.5;
const LAUNCH_X = (COLS + 0.5) / 2;
const LAUNCH_Y = 13.9;
// 画布尺寸（格）：宽度多留半格，右侧奇数行能排到 10.0
const BOARD_W = COLS + 0.5;
const BOARD_H = 14.6;

// 发射速度（格/秒）
const SPEED = 30;
// 最小发射角（离水平线多少弧度以内不许瞄），避免水平打墙打不出结果
const MIN_ANGLE = 0.32;

const POP_SCORE = 10;
const DROP_SCORE = 20;
const CLEAR_BONUS = 300;
const BIG_GROUP = 5;
const BIG_BONUS = 20;
const HUGE_GROUP = 7;
const HUGE_BONUS = 50;

const MODES = {
  easy: {
    key: 'easy',
    name: '轻松',
    badge: '5 色',
    label: '5 色',
    desc: '5 种颜色，每 10 发才顶一行，先熟悉手感。',
    meta: '开局 5 行',
    colors: 5,
    startRows: 5,
    descendEvery: 10,
  },
  normal: {
    key: 'normal',
    name: '标准',
    badge: '6 色',
    label: '6 色',
    desc: '6 种颜色，每 8 发顶一行，节奏不快不慢。',
    meta: '开局 6 行',
    colors: 6,
    startRows: 6,
    descendEvery: 8,
  },
  hard: {
    key: 'hard',
    name: '疯狂',
    badge: '7 色',
    label: '7 色',
    desc: '7 种颜色，每 6 发顶一行，错一步就压线。',
    meta: '开局 7 行',
    colors: 7,
    startRows: 7,
    descendEvery: 6,
  },
};

const MODE_ORDER = ['easy', 'normal', 'hard'];

const COLORS = [
  { key: 'red', name: '红', hex: '#ff5b6e', dark: '#c31837' },
  { key: 'orange', name: '橙', hex: '#ff9f2e', dark: '#c26a00' },
  { key: 'yellow', name: '黄', hex: '#ffe14a', dark: '#c9a800' },
  { key: 'green', name: '绿', hex: '#33db8a', dark: '#0b9457' },
  { key: 'cyan', name: '青', hex: '#2fd8f5', dark: '#0891ad' },
  { key: 'blue', name: '蓝', hex: '#4d7dff', dark: '#1d3fb8' },
  { key: 'purple', name: '紫', hex: '#b862f5', dark: '#7b1fc4' },
];

function modeOf(mode) {
  return MODES[mode] || MODES.normal;
}

function cellsInRow() {
  return COLS;
}

function cellX(row, col) {
  return col + (row % 2 ? 1 : 0.5);
}

function cellY(row) {
  return row * ROW_H + ROW_H / 2;
}

// 给定横坐标在哪一列（取整到最近的格心）
function colAt(row, x) {
  return Math.round(x - (row % 2 ? 1 : 0.5));
}

function inBoard(row, col) {
  return row >= 0 && row < ROWS_MAX && col >= 0 && col < COLS;
}

function newBoard() {
  const grid = [];
  for (let r = 0; r < ROWS_MAX; r++) {
    const row = [];
    for (let c = 0; c < COLS; c++) row.push(0);
    grid.push(row);
  }
  return grid;
}

// 六边形相邻：按圆心距离 1 判定，比手写奇偶偏移表更不容易写错
function neighbors(row, col) {
  const out = [];
  const x = cellX(row, col);
  for (let dr = -1; dr <= 1; dr++) {
    const r = row + dr;
    if (r < 0 || r >= ROWS_MAX) continue;
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const c = col + dc;
      if (!inBoard(r, c)) continue;
      const dx = cellX(r, c) - x;
      const dy = (r - row) * ROW_H;
      // 容差放宽到 1.05：圆心距离 1 才是相邻，√3 那几对自然被排除
      if (Math.sqrt(dx * dx + dy * dy) <= 1.05) out.push({ r: r, c: c });
    }
  }
  return out;
}

function pickColor(rng, colors) {
  const n = Math.max(1, Math.min(COLORS.length, colors | 0));
  return 1 + Math.floor(rng() * n);
}

function isFilled(state, row, col) {
  return !!state.grid[row][col];
}

function isAttached(state, row, col) {
  if (row === 0) return true;
  const list = neighbors(row, col);
  for (let i = 0; i < list.length; i++) {
    if (state.grid[list[i].r][list[i].c]) return true;
  }
  return false;
}

// 铺一批行：横向不允许出现三连同色（只跟左边两颗比），
// 纵向也不让「左上一颗 + 右上一颗」同色后被中间这颗补齐
function fillRows(state, count, rng) {
  const rows = Math.max(0, Math.min(ROWS_MAX, count | 0));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < COLS; c++) {
      let color = 0;
      for (let tries = 0; tries < 8; tries++) {
        const v = pickColor(rng, state.colors);
        if (c >= 2 && state.grid[r][c - 1] === v && state.grid[r][c - 2] === v) continue;
        if (
          r > 0 &&
          state.grid[r - 1][c] === v &&
          c + 1 < COLS &&
          state.grid[r - 1][c + 1] === v &&
          state.grid[r][c + 1] === 0
        ) {
          continue;
        }
        color = v;
        break;
      }
      state.grid[r][c] = color || pickColor(rng, state.colors);
    }
  }
}

// 开局：铺满 startRows 行，再随机削掉半行，看起来像被撕开的顶棚
function fillOpening(state, rng) {
  fillRows(state, state.startRows, rng);
  const r = state.startRows;
  if (r >= ROWS_MAX) return;
  for (let c = 0; c < COLS; c++) {
    if (rng() < 0.45) continue;
    state.grid[r][c] = pickColor(rng, state.colors);
  }
}

function newGame(mode, rng) {
  const m = modeOf(mode);
  const random = typeof rng === 'function' ? rng : Math.random;
  const state = {
    mode: m.key,
    colors: m.colors,
    startRows: m.startRows,
    descendEvery: m.descendEvery,
    grid: newBoard(),
    score: 0,
    level: 1,
    placed: 0,
    pops: 0,
    drops: 0,
    shots: 0,
    angle: Math.PI / 2,
    current: 0,
    next: 0,
    shot: null,
    over: false,
    overReason: '',
    rng: random,
  };
  fillOpening(state, random);
  state.current = pickColor(random, state.colors);
  state.next = pickColor(random, state.colors);
  return state;
}

// ---------- 瞄准与发射 ----------

function setAim(state, x, y) {
  const dx = x - LAUNCH_X;
  const dy = LAUNCH_Y - y;
  let angle = Math.atan2(dy, dx);
  if (angle < MIN_ANGLE) angle = MIN_ANGLE;
  if (angle > Math.PI - MIN_ANGLE) angle = Math.PI - MIN_ANGLE;
  state.angle = angle;
  return angle;
}

function canShoot(state) {
  return !state.over && !state.shot && !state.current;
}

// 上一颗还没落地时不许再发
function ready(state) {
  return !state.over && !state.shot;
}

function clampAngle(angle) {
  let a = Number(angle);
  if (!isFinite(a)) a = Math.PI / 2;
  if (a < MIN_ANGLE) a = MIN_ANGLE;
  if (a > Math.PI - MIN_ANGLE) a = Math.PI - MIN_ANGLE;
  return a;
}

function shoot(state, angle) {
  if (!ready(state) || !state.current) return false;
  let a = state.angle;
  if (typeof angle === 'number') {
    a = clampAngle(angle);
    state.angle = a;
  }
  state.shot = {
    x: LAUNCH_X,
    y: LAUNCH_Y,
    vx: Math.cos(a) * SPEED,
    vy: -Math.sin(a) * SPEED,
    color: state.current,
  };
  state.current = state.next || pickColor(state.rng, state.colors);
  state.next = pickColor(state.rng, state.colors);
  state.shots++;
  return true;
}

// 把发射口到第一处碰撞的轨迹算出来，给页面画虚线辅助线（含一次反弹）
function trace(state, angle, step) {
  if (!ready(state)) return [];
  const a = typeof angle === 'number' ? angle : state.angle;
  const unit = step || 0.35;
  let x = LAUNCH_X;
  let y = LAUNCH_Y;
  let vx = Math.cos(a);
  let vy = -Math.sin(a);
  const points = [{ x: x, y: y }];
  for (let i = 0; i < 160; i++) {
    x += vx * unit;
    y += vy * unit;
    if (x < X_MIN) {
      x = X_MIN + (X_MIN - x);
      vx = -vx;
    } else if (x > X_MAX) {
      x = X_MAX - (x - X_MAX);
      vx = -vx;
    }
    points.push({ x: x, y: y });
    if (y <= 0.5) break;
    if (hitAt(state, x, y)) break;
  }
  return points;
}

// 飞行中的点与已有泡泡是否相撞（圆心距 < 0.95 就算贴上）
function hitAt(state, x, y) {
  const row = Math.round(y / ROW_H - 0.5);
  for (let r = row - 1; r <= row + 1; r++) {
    if (r < 0 || r >= ROWS_MAX) continue;
    for (let c = 0; c < COLS; c++) {
      if (!state.grid[r][c]) continue;
      const dx = cellX(r, c) - x;
      const dy = cellY(r) - y;
      if (dx * dx + dy * dy < 0.95 * 0.95) return { r: r, c: c };
    }
  }
  return null;
}

// ---------- 落点与消除 ----------

// 找一个「空着、并且贴着已有泡泡（或顶）」的格子，取离落点最近的那个
function snapCell(state, x, y) {
  const base = Math.round(y / ROW_H - 0.5);
  let best = null;
  let bestD = Infinity;
  for (let r = base - 2; r <= base + 2; r++) {
    if (r < 0 || r >= ROWS_MAX) continue;
    const c0 = colAt(r, x);
    for (let c = c0 - 1; c <= c0 + 1; c++) {
      if (!inBoard(r, c) || state.grid[r][c]) continue;
      if (!isAttached(state, r, c)) continue;
      const dx = cellX(r, c) - x;
      const dy = cellY(r) - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = { r: r, c: c };
      }
    }
  }
  if (best) return best;
  // 兜底一：缩小「必须贴着已有泡泡」这条要求，把范围放大到 ±3 行 ±2 列再找一次。
  // （顶行塞满时，落点可能被挤到旁边几格，直接判负太粗暴）
  for (let r = base - 3; r <= base + 3; r++) {
    if (r < 0 || r >= ROWS_MAX) continue;
    const c0 = colAt(r, x);
    for (let c = c0 - 2; c <= c0 + 2; c++) {
      if (!inBoard(r, c) || state.grid[r][c]) continue;
      const dx = cellX(r, c) - x;
      const dy = cellY(r) - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = { r: r, c: c };
      }
    }
  }
  if (best) return best;
  // 兜底二：整块棋盘都找不出空格，才算真的没地方放
  for (let r = 0; r < ROWS_MAX; r++) {
    for (let c = 0; c < COLS; c++) {
      if (!state.grid[r][c]) return { r: r, c: c };
    }
  }
  return null;
}

function collectGroup(state, row, col, color) {
  const seen = {};
  const out = [];
  const stack = [{ r: row, c: col }];
  seen[row + ',' + col] = 1;
  while (stack.length) {
    const cur = stack.pop();
    out.push(cur);
    const list = neighbors(cur.r, cur.c);
    for (let i = 0; i < list.length; i++) {
      const k = list[i].r + ',' + list[i].c;
      if (seen[k]) continue;
      if (state.grid[list[i].r][list[i].c] !== color) continue;
      seen[k] = 1;
      stack.push(list[i]);
    }
  }
  return out;
}

// 从顶行往下 flood，没被走到的泡泡就是悬空的
function floatingCells(state) {
  const seen = {};
  const stack = [];
  for (let c = 0; c < COLS; c++) {
    if (state.grid[0][c]) {
      seen['0,' + c] = 1;
      stack.push({ r: 0, c: c });
    }
  }
  while (stack.length) {
    const cur = stack.pop();
    const list = neighbors(cur.r, cur.c);
    for (let i = 0; i < list.length; i++) {
      const k = list[i].r + ',' + list[i].c;
      if (seen[k]) continue;
      if (!state.grid[list[i].r][list[i].c]) continue;
      seen[k] = 1;
      stack.push(list[i]);
    }
  }
  const out = [];
  for (let r = 0; r < ROWS_MAX; r++) {
    for (let c = 0; c < COLS; c++) {
      if (state.grid[r][c] && !seen[r + ',' + c]) out.push({ r: r, c: c });
    }
  }
  return out;
}

function lowestRow(state) {
  for (let r = ROWS_MAX - 1; r >= 0; r--) {
    for (let c = 0; c < COLS; c++) if (state.grid[r][c]) return r;
  }
  return -1;
}

function countGems(state) {
  let n = 0;
  for (let r = 0; r < ROWS_MAX; r++) {
    for (let c = 0; c < COLS; c++) if (state.grid[r][c]) n++;
  }
  return n;
}

function descend(state, rng) {
  const random = typeof rng === 'function' ? rng : state.rng;
  const bottom = state.grid[ROWS_MAX - 1].slice();
  for (let r = ROWS_MAX - 1; r > 0; r--) state.grid[r] = state.grid[r - 1];
  state.grid[0] = newBoard()[0];
  // 新一行同样避开横向三连，免得一顶下来就白送一段
  for (let c = 0; c < COLS; c++) {
    let v = 0;
    for (let tries = 0; tries < 8; tries++) {
      const cand = pickColor(random, state.colors);
      if (c >= 2 && state.grid[0][c - 1] === cand && state.grid[0][c - 2] === cand) continue;
      v = cand;
      break;
    }
    state.grid[0][c] = v || pickColor(random, state.colors);
  }
  // 最底下那行还有泡泡：说明整盘被顶出棋盘，直接结束
  const pushed = bottom.some(function (v) {
    return v > 0;
  });
  if (pushed) {
    state.over = true;
    state.overReason = 'topped';
  }
  return { pushed: pushed };
}

// 落地：吸附 → 三连判定 → 悬空掉落 → 顶行 → 结束判定
function land(state, x, y, rng) {
  const events = [];
  const hit = snapCell(state, x, y);
  if (!hit) {
    state.over = true;
    state.overReason = 'topped';
    events.push({ type: 'over', reason: 'topped' });
    return events;
  }
  const color = state.shot.color;
  state.grid[hit.r][hit.c] = color;
  state.placed++;
  state.shot = null;
  events.push({ type: 'land', row: hit.r, col: hit.c });

  const group = collectGroup(state, hit.r, hit.c, color);
  if (group.length >= 3) {
    let gained = group.length * POP_SCORE;
    if (group.length >= HUGE_GROUP) gained += HUGE_BONUS;
    else if (group.length >= BIG_GROUP) gained += BIG_BONUS;
    for (let i = 0; i < group.length; i++) state.grid[group[i].r][group[i].c] = 0;
    state.score += gained;
    state.pops += group.length;
    events.push({ type: 'pop', count: group.length, score: gained, cells: group });

    const loose = floatingCells(state);
    if (loose.length) {
      for (let i = 0; i < loose.length; i++) state.grid[loose[i].r][loose[i].c] = 0;
      const bonus = loose.length * DROP_SCORE;
      state.score += bonus;
      state.drops += loose.length;
      events.push({ type: 'drop', count: loose.length, score: bonus, cells: loose });
    }
  }

  // 整盘清空：加分、进下一关、重新铺顶
  if (countGems(state) === 0) {
    state.score += CLEAR_BONUS;
    state.level++;
    events.push({ type: 'clear', level: state.level, score: CLEAR_BONUS });
    const rows = Math.min(state.startRows + state.level - 1, ROWS_MAX - 4);
    fillRows(state, rows, typeof rng === 'function' ? rng : state.rng);
    const extra = Math.min(rows, ROWS_MAX - 1);
    if (extra < ROWS_MAX) {
      for (let c = 0; c < COLS; c++) {
        if ((typeof rng === 'function' ? rng : state.rng)() < 0.5) continue;
        state.grid[extra][c] = pickColor(typeof rng === 'function' ? rng : state.rng, state.colors);
      }
    }
  }

  // 每落 N 颗顶一行
  if (state.placed % state.descendEvery === 0) {
    const res = descend(state, typeof rng === 'function' ? rng : state.rng);
    events.push({ type: 'descend', pushed: res.pushed });
  }

  if (lowestRow(state) >= DEATH_ROW) {
    state.over = true;
    state.overReason = 'topped';
    events.push({ type: 'over', reason: 'topped' });
  }
  return events;
}

// ---------- 主循环 ----------

// dtMs：这一帧的毫秒数。内部按 8ms 细分成小步，防止高速穿模
function step(state, dtMs, rng) {
  if (!state || state.over || !state.shot) return [];
  const total = Math.max(0, Math.min(80, Number(dtMs) || 0));
  const events = [];
  let left = total;
  while (left > 0 && state.shot) {
    const slice = Math.min(left, 8);
    left -= slice;
    const t = slice / 1000;
    const shot = state.shot;
    shot.x += shot.vx * t;
    shot.y += shot.vy * t;

    if (shot.x < X_MIN) {
      shot.x = X_MIN + (X_MIN - shot.x);
      shot.vx = -shot.vx;
    } else if (shot.x > X_MAX) {
      shot.x = X_MAX - (shot.x - X_MAX);
      shot.vx = -shot.vx;
    }

    if (shot.y <= 0.5) {
      const list = land(state, shot.x, 0.5, rng);
      for (let i = 0; i < list.length; i++) events.push(list[i]);
      break;
    }
    if (hitAt(state, shot.x, shot.y)) {
      const list = land(state, shot.x, shot.y, rng);
      for (let i = 0; i < list.length; i++) events.push(list[i]);
      break;
    }
  }
  return events;
}

// HUD 用：距离下一次顶行还剩几发
function untilDescend(state) {
  const used = state.placed % state.descendEvery;
  return used === 0 ? state.descendEvery : state.descendEvery - used;
}

function formatTime(ms) {
  const total = Math.floor((ms || 0) / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' + s : s);
}

function colorOf(value) {
  return COLORS[(value - 1) % COLORS.length] || COLORS[0];
}

module.exports = {
  COLS: COLS,
  ROWS_MAX: ROWS_MAX,
  DEATH_ROW: DEATH_ROW,
  ROW_H: ROW_H,
  BOARD_W: BOARD_W,
  BOARD_H: BOARD_H,
  LAUNCH_X: LAUNCH_X,
  LAUNCH_Y: LAUNCH_Y,
  X_MIN: X_MIN,
  X_MAX: X_MAX,
  SPEED: SPEED,
  MIN_ANGLE: MIN_ANGLE,
  POP_SCORE: POP_SCORE,
  DROP_SCORE: DROP_SCORE,
  CLEAR_BONUS: CLEAR_BONUS,
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  COLORS: COLORS,
  modeOf: modeOf,
  cellX: cellX,
  cellY: cellY,
  colAt: colAt,
  neighbors: neighbors,
  newBoard: newBoard,
  newGame: newGame,
  setAim: setAim,
  clampAngle: clampAngle,
  ready: ready,
  shoot: shoot,
  trace: trace,
  hitAt: hitAt,
  snapCell: snapCell,
  collectGroup: collectGroup,
  floatingCells: floatingCells,
  lowestRow: lowestRow,
  countGems: countGems,
  fillRows: fillRows,
  descend: descend,
  land: land,
  step: step,
  untilDescend: untilDescend,
  colorOf: colorOf,
  formatTime: formatTime,
};
