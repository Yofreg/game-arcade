// 俄罗斯方块核心逻辑（24 行 x 15 列）
// 纯函数模块，不依赖小程序 API，便于复用与调试。

const ROWS = 24;
const COLS = 15;

const COLORS = {
  I: '#22d3ee',
  O: '#fbbf24',
  T: '#a855f7',
  S: '#34d399',
  Z: '#f87171',
  J: '#60a5fa',
  L: '#fb923c',
};

// 经典模式：标准 7 种四格方块
const CLASSIC_PIECES = [
  { key: 'I', color: COLORS.I, matrix: [[1, 1, 1, 1]] },
  { key: 'O', color: COLORS.O, matrix: [[1, 1], [1, 1]] },
  { key: 'T', color: COLORS.T, matrix: [[0, 1, 0], [1, 1, 1]] },
  { key: 'S', color: COLORS.S, matrix: [[0, 1, 1], [1, 1, 0]] },
  { key: 'Z', color: COLORS.Z, matrix: [[1, 1, 0], [0, 1, 1]] },
  { key: 'J', color: COLORS.J, matrix: [[1, 0, 0], [1, 1, 1]] },
  { key: 'L', color: COLORS.L, matrix: [[0, 0, 1], [1, 1, 1]] },
];

const CASUAL_PALETTE = [
  '#22d3ee', '#fbbf24', '#a855f7', '#34d399',
  '#f87171', '#60a5fa', '#fb923c', '#f472b6',
];

// 消行得分：一次消 1/2/3/4/5 行分别得 2/5/9/14/20 分（逐行加成 3/4/5/6）
const LINE_SCORE = [0, 2, 5, 9, 14, 20];

function lineScore(cleared) {
  if (!cleared || cleared <= 0) return 0;
  if (cleared < LINE_SCORE.length) return LINE_SCORE[cleared];
  return (cleared * (cleared + 3)) / 2;
}

// ---------- 速度模型 ----------
// 时间倍率是「相加」的：0-3 分钟 1.0、3-6 分钟 1.1、6-9 分钟 1.2 ……
// 玩家选的倍速再乘上去：所选 1.2× 时，0-3 分钟 1.0*1.2、3-6 分钟 1.1*1.2。
// 长按下落键 = 在当前间隔上再快 3 倍（间隔 ÷3），松手立刻恢复。

const STAGE_MS = 3 * 60 * 1000; // 每 3 分钟提升一档
const STAGE_STEP = 0.1; // 每档时间倍率 +0.1（相加，不是相乘）
const MIN_INTERVAL = 120; // 下落间隔下限（毫秒），常态和长按加速都不低于它
const BOOST_RATIO = 3; // 长按加速：速度 ×3（间隔 ÷3）
const MIN_BOOST_INTERVAL = MIN_INTERVAL; // 长按同样托在 120ms，越快越跟手，再快就只剩瞬移了

// 浮点数收口：1 + 0.1*3 会算出 1.3000000000000003
function roundTo(value, digits) {
  const p = Math.pow(10, digits);
  return Math.round(value * p) / p;
}

// 已经过了几个 3 分钟
function stageTier(elapsed) {
  const ms = Number(elapsed);
  if (!(ms > 0)) return 0;
  return Math.floor(ms / STAGE_MS);
}

// 时间倍率：1.0 → 1.1 → 1.2 ……（线性相加）
function stageFactor(tier) {
  const t = Math.max(0, Math.floor(Number(tier) || 0));
  return roundTo(1 + STAGE_STEP * t, 2);
}

// 实际倍率 = 时间倍率 × 所选倍速
function speedFactor(tier, speed) {
  const s = Number(speed) > 0 ? Number(speed) : 1;
  return roundTo(stageFactor(tier) * s, 4);
}

// 下落一格需要多少毫秒；boost 为长按加速态
// 加速只是「在当前间隔上再快 3 倍（÷3）」，撞到下限（120ms）就不再叠加 ——
// 长局后期本来就接近极限，此时按住不放不会再有额外收益
function dropInterval(tier, speed, boost) {
  let factor = speedFactor(tier, speed);
  const floor = MIN_INTERVAL;
  if (boost) {
    factor = factor * BOOST_RATIO;
  }
  return Math.max(floor, 1000 / factor);
}

function newBoard() {
  const board = [];
  for (let y = 0; y < ROWS; y++) {
    board.push(new Array(COLS).fill(null));
  }
  return board;
}

function cloneBoard(board) {
  return board.map((row) => row.slice());
}

// 顺时针旋转矩阵
function rotateCW(matrix) {
  const h = matrix.length;
  const w = matrix[0].length;
  const out = [];
  for (let x = 0; x < w; x++) {
    const row = [];
    for (let y = h - 1; y >= 0; y--) row.push(matrix[y][x]);
    out.push(row);
  }
  return out;
}

function rotateCCW(matrix) {
  const h = matrix.length;
  const w = matrix[0].length;
  const out = [];
  for (let x = w - 1; x >= 0; x--) {
    const row = [];
    for (let y = 0; y < h; y++) row.push(matrix[y][x]);
    out.push(row);
  }
  return out;
}

function shapeSize(matrix) {
  let w = 0;
  const h = matrix.length;
  for (let y = 0; y < h; y++) w = Math.max(w, matrix[y].length);
  return { w, h };
}

function cellCount(matrix) {
  let n = 0;
  for (let y = 0; y < matrix.length; y++) {
    for (let x = 0; x < matrix[y].length; x++) if (matrix[y][x]) n++;
  }
  return n;
}

// 经典模式 7-bag 随机袋，手感更均匀
function createBag() {
  const bag = CLASSIC_PIECES.slice();
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = bag[i];
    bag[i] = bag[j];
    bag[j] = t;
  }
  return bag.map(function (p) {
    return { key: p.key, color: p.color, matrix: p.matrix.map(function (r) { return r.slice(); }) };
  });
}

// 娱乐模式：随机生长出 3~5 格的连通块
function randomPolyomino(size) {
  const cells = [[0, 0]];
  const used = { '0,0': true };
  let guard = 0;
  while (cells.length < size && guard < 400) {
    guard++;
    const base = cells[Math.floor(Math.random() * cells.length)];
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let i = dirs.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = dirs[i];
      dirs[i] = dirs[j];
      dirs[j] = t;
    }
    for (let d = 0; d < dirs.length; d++) {
      const nx = base[0] + dirs[d][0];
      const ny = base[1] + dirs[d][1];
      const key = nx + ',' + ny;
      if (used[key]) continue;
      used[key] = true;
      cells.push([nx, ny]);
      break;
    }
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < cells.length; i++) {
    minX = Math.min(minX, cells[i][0]);
    minY = Math.min(minY, cells[i][1]);
    maxX = Math.max(maxX, cells[i][0]);
    maxY = Math.max(maxY, cells[i][1]);
  }
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const matrix = [];
  for (let y = 0; y < h; y++) matrix.push(new Array(w).fill(0));
  for (let i = 0; i < cells.length; i++) {
    matrix[cells[i][1] - minY][cells[i][0] - minX] = 1;
  }
  return matrix;
}

// 标准五格异形（12 种自由五格骨牌）：疯狂模式的形状池。
// 每种都恰好 5 格，出生时随机转 0~3 次，所以实际出现的朝向远多于 12 种。
const PENTOMINOES = [
  // F：唯一一个「像字母 F」的斜折块
  [[0, 1, 1], [1, 1, 0], [0, 1, 0]],
  // I：长条
  [[1, 1, 1, 1, 1]],
  // L：四长腿加一只脚
  [[1, 0, 0, 0], [1, 1, 1, 1]],
  // P：2×2 加一格
  [[1, 1], [1, 1], [1, 0]],
  // N：两行错开的阶梯（和 Z 只差一格平移）
  [[0, 1], [0, 1], [1, 1], [1, 0]],
  // T
  [[1, 1, 1], [0, 1, 0], [0, 1, 0]],
  // U
  [[1, 0, 1], [1, 1, 1]],
  // V：直角两边
  [[1, 0, 0], [1, 0, 0], [1, 1, 1]],
  // W：三级台阶
  [[1, 0, 0], [1, 1, 0], [0, 1, 1]],
  // X：十字
  [[0, 1, 0], [1, 1, 1], [0, 1, 0]],
  // Y：长腿加一肩
  [[0, 1], [1, 1], [0, 1], [0, 1]],
  // Z
  [[1, 1, 0], [0, 1, 0], [0, 1, 1]],
];

// 娱乐模式的白名单：5 格只放行长条 / 十字 / L / T 这几种好放的形状。
// 疯狂模式走完整的 PENTOMINOES，所以这里单独留一份，别合并 ——
// 娱乐模式的手感（和榜上历史成绩）都依赖这个偏简单的池子。
const CASUAL_PENTOMINOES = [
  [[1, 1, 1, 1, 1]],
  [[0, 1, 0], [1, 1, 1], [0, 1, 0]],
  [[1, 1, 1], [1, 0, 0], [1, 0, 0]],
  [[1, 1, 1, 1], [1, 0, 0, 0]],
  [[1, 1, 1, 1], [0, 0, 0, 1]],
  [[1, 1, 1], [0, 1, 0], [0, 1, 0]],
];

// 从形状池里随机取一个，并随机转到某个朝向
function randomPentomino(pool) {
  const list = pool && pool.length ? pool : PENTOMINOES;
  const base = list[Math.floor(Math.random() * list.length)];
  let matrix = base.map(function (row) {
    return row.slice();
  });
  const turns = Math.floor(Math.random() * 4);
  for (let i = 0; i < turns; i++) matrix = rotateCW(matrix);
  return matrix;
}

// 随机挑一个颜色（娱乐 / 疯狂模式共用）
function randomColor() {
  return CASUAL_PALETTE[Math.floor(Math.random() * CASUAL_PALETTE.length)];
}

// 娱乐模式：随机生成一个 3~5 格形状（5 格只取白名单里的几类）
function randomCasualShape() {
  const size = 3 + Math.floor(Math.random() * 3);
  return size === 5 ? randomPentomino(CASUAL_PENTOMINOES) : randomPolyomino(size);
}

// 疯狂模式：每颗固定 5 格，形状从 12 种标准五格异形里随机取
function makeCrazyPiece() {
  const matrix = randomPentomino(PENTOMINOES);
  return {
    key: 'P' + cellCount(matrix),
    color: randomColor(),
    matrix: matrix,
  };
}

function makePiece(mode) {
  if (mode === 'crazy') return makeCrazyPiece();
  if (mode === 'casual') {
    const matrix = randomCasualShape();
    return {
      key: 'R' + cellCount(matrix),
      color: randomColor(),
      matrix: matrix,
    };
  }
  // 经典模式走 bag，由外部维护
  return createBag()[0];
}

function clampX(x, w) {
  return Math.max(0, Math.min(COLS - w, x));
}

// 把横坐标收进棋盘（形状宽度不同，右边界不同）
function clampX(x, w) {
  return Math.max(0, Math.min(COLS - w, x));
}

function collide(board, matrix, ox, oy) {
  for (let y = 0; y < matrix.length; y++) {
    for (let x = 0; x < matrix[y].length; x++) {
      if (!matrix[y][x]) continue;
      const bx = ox + x;
      const by = oy + y;
      if (bx < 0 || bx >= COLS || by >= ROWS) return true;
      // 顶部之外不算碰撞：方块可以从天花板上探头进入
      if (by < 0) continue;
      if (board[by][bx]) return true;
    }
  }
  return false;
}

// 把方块写进棋盘；返回是否越界到顶部（游戏结束）
function lockPiece(board, matrix, ox, oy, color) {
  let overflow = false;
  for (let y = 0; y < matrix.length; y++) {
    for (let x = 0; x < matrix[y].length; x++) {
      if (!matrix[y][x]) continue;
      const bx = ox + x;
      const by = oy + y;
      if (by < 0) {
        overflow = true;
        continue;
      }
      if (by >= ROWS || bx < 0 || bx >= COLS) {
        overflow = true;
        continue;
      }
      board[by][bx] = color;
    }
  }
  return overflow;
}

// 消行；新空行补在顶部
function clearLines(board) {
  const kept = [];
  for (let y = 0; y < board.length; y++) {
    let full = true;
    for (let x = 0; x < COLS; x++) {
      if (!board[y][x]) {
        full = false;
        break;
      }
    }
    if (!full) kept.push(board[y]);
  }
  const cleared = board.length - kept.length;
  while (kept.length < ROWS) kept.unshift(new Array(COLS).fill(null));
  return { board: kept, cleared: cleared };
}

function dropDistance(board, matrix, ox, oy) {
  let d = 0;
  while (!collide(board, matrix, ox, oy + d + 1)) d++;
  return d;
}

function spawnX(matrix) {
  const size = shapeSize(matrix);
  return Math.floor((COLS - size.w) / 2);
}

// 出生行：贴着顶部第 0 行出，高度由形状自己决定
function spawnY() {
  return 0;
}

module.exports = {
  ROWS: ROWS,
  COLS: COLS,
  COLORS: COLORS,
  LINE_SCORE: LINE_SCORE,
  lineScore: lineScore,
  STAGE_MS: STAGE_MS,
  STAGE_STEP: STAGE_STEP,
  MIN_INTERVAL: MIN_INTERVAL,
  BOOST_RATIO: BOOST_RATIO,
  MIN_BOOST_INTERVAL: MIN_BOOST_INTERVAL,
  stageTier: stageTier,
  stageFactor: stageFactor,
  speedFactor: speedFactor,
  dropInterval: dropInterval,
  newBoard: newBoard,
  cloneBoard: cloneBoard,
  rotateCW: rotateCW,
  rotateCCW: rotateCCW,
  shapeSize: shapeSize,
  cellCount: cellCount,
  createBag: createBag,
  makePiece: makePiece,
  makeCrazyPiece: makeCrazyPiece,
  randomPolyomino: randomPolyomino,
  randomCasualShape: randomCasualShape,
  randomColor: randomColor,
  PENTOMINOES: PENTOMINOES,
  CASUAL_PENTOMINOES: CASUAL_PENTOMINOES,
  randomPentomino: randomPentomino,
  collide: collide,
  lockPiece: lockPiece,
  clearLines: clearLines,
  dropDistance: dropDistance,
  spawnX: spawnX,
  spawnY: spawnY,
};
