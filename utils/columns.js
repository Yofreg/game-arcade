// 宝石方块（类俄罗斯）核心逻辑：20 行 × 12 列
//
// 规则：
//   · 每次下落一组「两颗上下相连」的宝石，颜色从 红橙黄绿青蓝紫 里随机
//     （七色各 13%、彩虹 9%），彩虹能顶替任意颜色
//   · 一组两颗里 20% 同色、80% 不同色
//   · ⟳ 旋转：竖 ⇄ 横，同时交换两颗的上下/左右顺序（4 个朝向循环）
//   · ← → 左右移动，按住 ⇓ 加速下落（间隔 ÷3，下限同俄罗斯方块）
//   · 横向或竖向连续 ≥3 颗同色即消除（彩虹可以补位，但一段里至少要有
//     2 颗「同一个真实色」，所以 彩彩红 不消、红红彩 才消），消除后逐列下落补位，可连锁
//   · 落地后两颗仍然「绑」在一起（画面上是一粒胶囊）：
//     一侧被别的宝石托住时，另一侧不会自己往下溜，整组停住
//   · 只有组里被消掉一颗，剩下那颗才解除绑定、单独继续下落
//   · 疯狂模式在底部 10 行随机撒 10 块石头：挡路、不可消、不会被重力推走
//   · 娱乐模式开局就把最下面两行（24 格）铺满随机宝石，直接从中局开打
//   · 每过 3 分钟（和换加倍色同一时刻），底部顶起一行新宝石：
//     整盘上抬一行，顶上那行被挤出屏幕就结束；新行同样保证不会立刻三连
//   · 「开局两行」和「顶起的一行」都只用七种真实颜色，不出彩虹
//   · 计分：一次消 n 颗 = 3 + (n-3)*2 分（3 颗 3 分、4 颗 5 分、5 颗 7 分…），
//     因上一次消除后宝石下坠才凑出的消除，每一段再加 1 分
//   · 下落速度曲线复用 utils/tetris.js，保证两个游戏手感一致
//
// 纯函数模块，不依赖小程序 API，便于测试。

const T = require('./tetris.js');

const ROWS = 20;
const COLS = 12;
const EMPTY = 0;

// 七种普通宝石：红 橙 黄 绿 青 蓝 紫；第 8 种是彩虹（万能色）
//
// 配色要满足「相邻色在 12~16px 的小圆上也分得开」，所以不只拉开色相，
// 还刻意拉开明度：
//   · 橙更亮更红（#ff8c1a）、黄偏柠檬（#ffe94a），不再是一对橙黄糊
//   · 青是亮的 aqua（#26dffa），蓝往「纯蓝」收（#3d7bff），不再偏紫
//   · 紫用更纯的品红紫（#bb44f0），和蓝拉开
// 这七色两两之间 CIE ΔE 都不低于 44（旧配色最小只有 40，橙黄、青蓝这两对
// 正是玩家说「不好区分」的位置）；测试里有一条断言守着这个下限。
const GEMS = [
  { key: 'red', name: '红', color: '#ff5050' },
  { key: 'orange', name: '橙', color: '#ff8c1a' },
  { key: 'yellow', name: '黄', color: '#ffe94a' },
  { key: 'green', name: '绿', color: '#25d97f' },
  { key: 'cyan', name: '青', color: '#26dffa' },
  { key: 'blue', name: '蓝', color: '#3d7bff' },
  { key: 'purple', name: '紫', color: '#bb44f0' },
  // 彩虹不写死单色，绘制时另做渐变；这里给个兜底色，方便任何只认颜色的地方兜住
  { key: 'rainbow', name: '彩', color: '#ff9ee0' },
];

const GEM_COUNT = GEMS.length;
// 真实颜色种类（不含彩虹）：1..COLOR_COUNT
const COLOR_COUNT = GEMS.length - 1;
// 彩虹的值：能顶替 1..COLOR_COUNT 里的任意一种
const RAINBOW = GEMS.length;
const MIN_MATCH = 3;
// 一段里至少要有这么多颗「同一个真实色」才算成段。
// 彩虹只能补位，不能自己撑起一整段，所以：
//   红 红 彩   → 消（两颗真色 + 一颗补位）
//   红 彩 彩   → 不消（只有 1 颗红，剩下两颗都是补位）
//   彩 彩 彩   → 不消（一颗真色都没有）
//   红 彩 彩 红 → 消（两颗红中间夹两颗彩）
const MIN_SAME_COLOR = 2;

// 出场权重：七色各 13 份（各 13%），彩虹 9 份（9%），合计 100
const SPAWN_WEIGHTS = [13, 13, 13, 13, 13, 13, 13, 9];
const SPAWN_TOTAL = 100;

// 一组两颗的配色：20% 同色，80% 不同色
const PAIR_SAME_PERCENT = 20;
const PAIR_TOTAL = 100;

// 娱乐模式：开局铺满最下面两行（12 列 × 2 行 = 24 颗）
const FILL_ROWS = 2;

// 每满一个 3 分钟区间，底部顶起几行新宝石
const RISE_ROWS = 1;

// 石块（疯狂模式）：格子值取宝石之后的下一个整数，永远不会被当成颜色。
// 它不可消、不会被重力推走，只负责挡住宝石。
const WALL = GEMS.length + 1;

// 疯狂模式：底部 10 行（行 ROWS-10 ~ ROWS-1）里随机撒 10 块石头，
// 横竖最多 2 块连着（不许出现三连的石墙）
const CRAZY_COUNT = 10;
const CRAZY_ROWS = 10;
const CRAZY_MAX_RUN = 2;

// ---------- 加倍色 ----------
//
// 每 BONUS_PERIOD_MS（3 分钟，只计游戏中流逝的时间，暂停不算）随机换一种颜色当「加倍色」。
// 某一步消除里只要含这颗颜色的宝石，这一步的「整段得分」×2 ——
// 整段 = 基础分 + 连锁奖励，所以：
//   · 3 颗红（红为加倍色）= 3 × 2 = 6 分
//   · 同一段里 3 红 + 3 绿 = (9) × 2 = 18 分（不是只把 3 颗红翻倍）
//   · 连锁后 3 黄（无红）= 3 + 1 = 4 分
//   · 连锁后 3 红 = (3 + 1) × 2 = 8 分
// 彩虹是万能色，本身不是任何一种颜色，所以只按「真实色」判定。
const BONUS_PERIOD_MS = 3 * 60 * 1000;
const BONUS_FACTOR = 2;

// 彩虹球的渐变停靠点：跟着 GEMS 走，换配色时不用再改绘制层
const RAINBOW_STOPS = GEMS.slice(0, COLOR_COUNT).map(function (g) {
  return g.color;
});

function isWall(value) {
  return Number(value) === WALL;
}

function gemColor(value) {
  const i = Number(value) - 1;
  return i >= 0 && i < GEM_COUNT ? GEMS[i].color : 'transparent';
}

function gemName(value) {
  const i = Number(value) - 1;
  return i >= 0 && i < GEM_COUNT ? GEMS[i].name : '';
}

// 是不是彩虹（万能色）
function isRainbow(value) {
  return Number(value) === RAINBOW;
}

// ---------- 加倍色 ----------

// 玩法时间落在第几个加倍色区间（从 0 开始）
function bonusPeriodIndex(elapsedMs) {
  const ms = Number(elapsedMs);
  if (!(ms > 0)) return 0;
  return Math.floor(ms / BONUS_PERIOD_MS);
}

// 本区间还剩多少毫秒换色（刚开局 = 满 3 分钟）
function bonusRemain(elapsedMs) {
  const ms = Number(elapsedMs);
  if (!(ms > 0)) return BONUS_PERIOD_MS;
  const left = BONUS_PERIOD_MS - (ms % BONUS_PERIOD_MS);
  return left > 0 ? left : BONUS_PERIOD_MS;
}

// 抽一种加倍色：只在 1..COLOR_COUNT 里抽，彩虹不参与；
// avoid 用来「别和上一轮同色」，抽不出来（只剩一种）时退回全色池
function pickBonusColor(rng, avoid) {
  const r = typeof rng === 'function' ? rng : Math.random;
  const skip = Number(avoid) || 0;
  const pool = [];
  for (let c = 1; c <= COLOR_COUNT; c++) {
    if (c === skip) continue;
    pool.push(c);
  }
  const list = pool.length ? pool : [1];
  let i = Math.floor(r() * list.length);
  if (!(i >= 0)) i = 0;
  if (i >= list.length) i = list.length - 1;
  return list[i];
}

// resolve 的第二个参数：数字 / 字符串 = 加倍色本身（0、越界值、空 = 不启用），
// 对象 = { bonusColor }。彩虹（8）不能当加倍色，越界一律当「不启用」
function bonusColorOf(opts) {
  if (opts == null) return 0;
  const raw = typeof opts === 'object' ? opts.bonusColor : opts;
  const c = Number(raw);
  return c >= 1 && c <= COLOR_COUNT ? c : 0;
}

// 这批格子里有多少颗是指定颜色（彩虹不算）
function countColor(board, cells, color) {
  const want = Number(color) || 0;
  if (!want) return 0;
  let n = 0;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const row = board[c.y];
    if (row && row[c.x] === want) n++;
  }
  return n;
}

// ---------- 棋盘 ----------

function newBoard() {
  const board = [];
  for (let y = 0; y < ROWS; y++) board.push(new Array(COLS).fill(EMPTY));
  return board;
}

function cloneBoard(board) {
  const copy = board.map(function (row) {
    return row.slice();
  });
  // 绑定关系也要跟着复制，否则副本里的一组会被拆成两颗
  const L = LINKS.get(board);
  if (L && L.ids) {
    const M = linksOf(copy);
    M.ids = L.ids.map(function (row) {
      return row.slice();
    });
    M.seq = L.seq;
    Object.keys(L.pairs).forEach(function (id) {
      M.pairs[id] = L.pairs[id].map(function (c) {
        return { x: c.x, y: c.y };
      });
    });
  }
  return copy;
}

function inBounds(x, y) {
  return x >= 0 && x < COLS && y >= 0 && y < ROWS;
}

// ---------- 一组的绑定（胶囊） ----------
//
// 一颗宝石落地后不是「自由落体」，而是和它那一组的搭档绑在一起：
// 只要搭档还托着 / 挡着，它就不会自己单独往下溜。
//
// 绑定关系放在 WeakMap 里，棋盘本身依旧是纯数字的二维数组，
// 这样测试里手工摆盘、序列化都不会被这张附加表干扰。
const LINKS = new WeakMap();

function linksOf(board) {
  let L = LINKS.get(board);
  if (!L) {
    L = { ids: null, pairs: {}, seq: 0 };
    LINKS.set(board, L);
  }
  if (!L.ids) {
    L.ids = [];
    for (let y = 0; y < ROWS; y++) L.ids.push(new Array(COLS).fill(0));
  }
  return L;
}

// 把两颗绑成一组（数值 0 表示单颗）
function linkPair(board, c1, c2) {
  if (!inBounds(c1.x, c1.y) || !inBounds(c2.x, c2.y)) return 0;
  const L = linksOf(board);
  const id = ++L.seq;
  L.ids[c1.y][c1.x] = id;
  L.ids[c2.y][c2.x] = id;
  L.pairs[id] = [
    { x: c1.x, y: c1.y },
    { x: c2.x, y: c2.y },
  ];
  return id;
}

// (x, y) 被消掉 / 空了：自己和搭档都恢复成单颗
function unlinkCell(board, x, y) {
  const L = LINKS.get(board);
  if (!L || !L.ids || !inBounds(x, y)) return;
  const id = L.ids[y][x];
  if (!id) return;
  const pair = L.pairs[id];
  if (pair) {
    for (let i = 0; i < pair.length; i++) {
      const c = pair[i];
      if (inBounds(c.x, c.y)) L.ids[c.y][c.x] = 0;
    }
    delete L.pairs[id];
  }
  L.ids[y][x] = 0;
}

// 取出 (x, y) 所在的组：没有绑定就是单颗
// ids 和盘面不一致时（比如测试里直接改了格子）当作单颗处理，顺手把脏数据清掉
function groupAt(board, L, x, y) {
  // cells 里一定要带上颜色值：渲染层（胶囊）直接拿它上色，只给坐标会画成透明
  const alone = [{ x: x, y: y, color: board[y] ? board[y][x] : EMPTY }];
  if (!L || !L.ids) return { id: 0, cells: alone };
  const id = L.ids[y][x];
  if (!id) return { id: 0, cells: alone };
  const pair = L.pairs[id];
  if (!pair || pair.length !== 2) {
    L.ids[y][x] = 0;
    return { id: 0, cells: alone };
  }
  const cells = [];
  for (let i = 0; i < pair.length; i++) {
    const c = pair[i];
    if (!inBounds(c.x, c.y) || !board[c.y][c.x] || board[c.y][c.x] === WALL) {
      unlinkCell(board, x, y);
      return { id: 0, cells: alone };
    }
    cells.push({ x: c.x, y: c.y, color: board[c.y][c.x] });
  }
  cells.sort(function (p, q) {
    return p.y - q.y || p.x - q.x;
  });
  return { id: id, cells: cells };
}

// 对外：这颗宝石和谁绑在一起（没绑定返回 null），渲染时据此画胶囊
// 只有横竖紧挨着的两颗才算「一粒」，脏数据宁可退回两颗单独的圆
function linkGroup(board, x, y) {
  const L = LINKS.get(board);
  if (!L || !L.ids || !inBounds(x, y)) return null;
  const g = groupAt(board, L, x, y);
  if (!g.id || g.cells.length !== 2) return null;
  const p = g.cells[0];
  const q = g.cells[1];
  const adjacent =
    (p.y === q.y && Math.abs(p.x - q.x) === 1) || (p.x === q.x && Math.abs(p.y - q.y) === 1);
  return adjacent ? g.cells : null;
}


// ---------- 一组两颗 ----------

// 一颗宝石的整数颜色值：1..8（8 是彩虹）
// 按权重抽；skip 用来排除某种颜色（一组两颗要求「不同色」时用）
// 同一个 rng 只取一次，方便测试里塞固定序列
function randomGem(rng, skip) {
  const r = typeof rng === 'function' ? rng : Math.random;
  const avoid = Number(skip) || 0;
  let total = 0;
  for (let i = 0; i < SPAWN_WEIGHTS.length; i++) {
    if (i + 1 !== avoid) total += SPAWN_WEIGHTS[i];
  }
  if (total <= 0) total = SPAWN_TOTAL;
  let roll = Math.floor(r() * total);
  if (!(roll >= 0)) roll = 0;
  if (roll >= total) roll = total - 1;
  let acc = 0;
  for (let i = 0; i < SPAWN_WEIGHTS.length; i++) {
    if (i + 1 === avoid) continue;
    acc += SPAWN_WEIGHTS[i];
    if (roll < acc) return i + 1;
  }
  return avoid === 1 ? 2 : 1;
}

// 一组两颗：先按权重抽上面那颗，再掷一次决定同色 / 异色
//   同色（20%）：下面那颗直接复制上面的颜色
//   异色（80%）：从「除上面那颗之外」的权重里再抽一颗
function randomPair(rng) {
  const r = typeof rng === 'function' ? rng : Math.random;
  const a = randomGem(r);
  let roll = Math.floor(r() * PAIR_TOTAL);
  if (!(roll >= 0)) roll = 0;
  if (roll >= PAIR_TOTAL) roll = PAIR_TOTAL - 1;
  if (roll < PAIR_SAME_PERCENT) return { a: a, b: a, orient: 0 };
  return { a: a, b: randomGem(r, a), orient: 0 };
}

// 朝向：0 竖（a 上 b 下）、1 横（a 左 b 右）、2 竖（b 上 a 下）、3 横（b 左 a 右）
function cellsOf(piece, px, py) {
  const o = ((piece.orient % 4) + 4) % 4;
  if (o === 0) {
    return [
      { x: px, y: py, color: piece.a },
      { x: px, y: py + 1, color: piece.b },
    ];
  }
  if (o === 1) {
    return [
      { x: px, y: py, color: piece.a },
      { x: px + 1, y: py, color: piece.b },
    ];
  }
  if (o === 2) {
    return [
      { x: px, y: py, color: piece.b },
      { x: px, y: py + 1, color: piece.a },
    ];
  }
  return [
    { x: px, y: py, color: piece.b },
    { x: px + 1, y: py, color: piece.a },
  ];
}

function pieceWidth(piece) {
  const o = ((piece.orient % 4) + 4) % 4;
  return o === 1 || o === 3 ? 2 : 1;
}

function pieceHeight(piece) {
  return pieceWidth(piece) === 2 ? 1 : 2;
}

// 出生位置：横向居中，贴顶
function spawnX(piece) {
  return Math.floor((COLS - pieceWidth(piece)) / 2);
}

function spawnY() {
  return 0;
}

// 旋转：4 个朝向循环（竖 a上b下 → 横 a左b右 → 竖 b上a下 → 横 b左a右）
function rotatePiece(piece) {
  return { a: piece.a, b: piece.b, orient: (((piece.orient % 4) + 4) % 4 + 1) % 4 };
}

// 撞墙时挪一挪的位置候选（先原地，再左右让位，最后往上抬一点）
const KICKS = [
  [0, 0],
  [-1, 0],
  [1, 0],
  [0, -1],
  [-1, -1],
];

// 是否与墙 / 已有宝石相撞；顶部（y < 0）不算墙，允许露出半截
function collide(board, piece, px, py) {
  const cells = cellsOf(piece, px, py);
  for (let i = 0; i < cells.length; i++) {
    const x = cells[i].x;
    const y = cells[i].y;
    if (x < 0 || x >= COLS || y >= ROWS) return true;
    if (y < 0) continue;
    if (board[y][x]) return true;
  }
  return false;
}

// 落到底还有几格
function dropDistance(board, piece, px, py) {
  let d = 0;
  while (!collide(board, piece, px, py + d + 1)) d++;
  return d;
}

// 写进棋盘；返回是否顶出屏幕（游戏结束）
// 两颗都落进棋盘时把它们绑成一组：之后一侧被托住，另一侧也不许单独下落
function lockPiece(board, piece, px, py) {
  const cells = cellsOf(piece, px, py);
  let overflow = false;
  const placed = [];
  for (let i = 0; i < cells.length; i++) {
    const x = cells[i].x;
    const y = cells[i].y;
    if (!inBounds(x, y)) {
      overflow = true;
      continue;
    }
    board[y][x] = cells[i].color;
    placed.push({ x: x, y: y });
  }
  if (placed.length === 2) linkPair(board, placed[0], placed[1]);
  return { overflow: overflow };
}

// ---------- 消除 / 补位 ----------

// 逐列下落：每列的非空宝石压到底部。返回是否发生过移动。
//
// 两个约束：
//   1. 石块（疯狂模式）是固定障碍：宝石只能堆到它顶上，它下面的空间永久空着。
//      所以不能简单地把整列压到底，否则石块会跟着滚下去。
//   2. 一组两颗是刚体：只要组里有一颗下面被挡住，整组都不动（另一颗宁可悬着），
//      只有组里那颗被消掉、解除绑定后，剩下的才单独继续往下掉。
//
// 做法是「反复整体下移一格」直到稳定：每一轮从下往上扫，
// 能整体下移的单位就下移一格并标记，直到一整轮都没有东西能动。
function canFall(board, cells) {
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const ny = c.y + 1;
    if (ny >= ROWS) return false;
    if (!board[ny][c.x]) continue;
    // 下方正好是同组的另一颗（竖向一组）不算挡路
    let mine = false;
    for (let j = 0; j < cells.length; j++) {
      if (cells[j].x === c.x && cells[j].y === ny) {
        mine = true;
        break;
      }
    }
    if (!mine) return false;
  }
  return true;
}

function gravity(board) {
  const L = linksOf(board);
  let moved = false;
  // 最坏情况最上面那颗要落 ROWS-1 格，每一轮只走一格
  const maxPass = ROWS + 2;

  for (let pass = 0; pass < maxPass; pass++) {
    let any = false;
    const seen = new Uint8Array(ROWS * COLS);

    for (let y = ROWS - 1; y >= 0; y--) {
      for (let x = 0; x < COLS; x++) {
        const v = board[y][x];
        if (!v || v === WALL) continue;
        if (seen[y * COLS + x]) continue;

        const g = groupAt(board, L, x, y);
        for (let i = 0; i < g.cells.length; i++) {
          seen[g.cells[i].y * COLS + g.cells[i].x] = 1;
        }
        if (!canFall(board, g.cells)) continue;

        // 整组下移一格：先取值、再清空、最后写入，竖向一组也不会自己覆盖自己
        const vals = [];
        for (let i = 0; i < g.cells.length; i++) vals.push(board[g.cells[i].y][g.cells[i].x]);
        for (let i = 0; i < g.cells.length; i++) board[g.cells[i].y][g.cells[i].x] = EMPTY;
        for (let i = 0; i < g.cells.length; i++) {
          board[g.cells[i].y + 1][g.cells[i].x] = vals[i];
        }

        if (g.id) {
          // 绑定表按坐标索引，跟着挪
          const old = [];
          for (let i = 0; i < g.cells.length; i++) {
            old.push({ x: g.cells[i].x, y: g.cells[i].y });
            L.ids[g.cells[i].y][g.cells[i].x] = 0;
          }
          for (let i = 0; i < g.cells.length; i++) {
            g.cells[i].y += 1;
            L.ids[g.cells[i].y][g.cells[i].x] = g.id;
          }
          L.pairs[g.id] = g.cells.map(function (c) {
            return { x: c.x, y: c.y };
          });
        }
        any = true;
      }
    }

    if (!any) break;
    moved = true;
  }

  return moved;
}

// 某颗宝石能不能被「color 这条线」连进去：彩虹可以顶替任何颜色
// 石块既不等于任何颜色，也不是彩虹，自然把连线打断
function joinable(value, color) {
  if (!value || value === WALL) return false;
  return value === color || value === RAINBOW;
}

// 找出所有「横向或竖向 ≥3 连」的宝石（同一颗只算一次）
//
// 彩虹是万能色，所以不能只按「相邻同色」扫一遍：以 7 种真实颜色为基准各扫一遍，
// 把彩虹当成该色参与连段，最后取并集。
//
// 但彩虹只能「补位」，一段里必须至少有 MIN_SAME_COLOR（2）颗真色，否则不算：
//   · 红 红 彩   → 消（2 颗红 + 1 颗补位）
//   · 红 彩 彩   → 不消（只有 1 颗红，剩下两颗全是补位）
//   · 彩 彩 彩   → 不消（一颗真色都没有，彩虹不能自己凑一对）
//   · 红 彩 彩 红 → 消（4 颗，2 颗红）
//   · 红 彩 蓝   → 不消（一颗彩没法同时当红又当蓝）
//   · 红 红 彩 蓝 蓝 → 两段都消（两颗各顶一边），合并成 5 颗
function findRuns(board) {
  const mark = new Uint8Array(ROWS * COLS);
  let count = 0;

  function tag(x, y) {
    const k = y * COLS + x;
    if (mark[k]) return;
    mark[k] = 1;
    count++;
  }

  // 一段 [from, to] 是否成立：长度够 + 真色够
  function valid(from, to, exact) {
    return to - from + 1 >= MIN_MATCH && exact >= MIN_SAME_COLOR;
  }

  for (let color = 1; color <= COLOR_COUNT; color++) {
    // 横向
    for (let y = 0; y < ROWS; y++) {
      let x = 0;
      while (x < COLS) {
        if (!joinable(board[y][x], color)) {
          x++;
          continue;
        }
        let end = x;
        let exact = 0;
        while (end < COLS && joinable(board[y][end], color)) {
          if (board[y][end] === color) exact++;
          end++;
        }
        if (valid(x, end - 1, exact)) {
          for (let i = x; i < end; i++) tag(i, y);
        }
        x = end;
      }
    }

    // 纵向
    for (let x = 0; x < COLS; x++) {
      let y = 0;
      while (y < ROWS) {
        if (!joinable(board[y][x], color)) {
          y++;
          continue;
        }
        let end = y;
        let exact = 0;
        while (end < ROWS && joinable(board[end][x], color)) {
          if (board[end][x] === color) exact++;
          end++;
        }
        if (valid(y, end - 1, exact)) {
          for (let i = y; i < end; i++) tag(x, i);
        }
        y = end;
      }
    }
  }

  const cells = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (mark[y * COLS + x]) cells.push({ x: x, y: y });
    }
  }
  return { cells: cells, count: count };
}

function clearCells(board, cells) {
  let n = 0;
  for (let i = 0; i < cells.length; i++) {
    const x = cells[i].x;
    const y = cells[i].y;
    if (!inBounds(x, y)) continue;
    if (!board[y][x]) continue;
    // 双保险：石块不可被消（findRuns 本来就不会把它算进连线）
    if (board[y][x] === WALL) continue;
    // 消掉一颗 = 这一组散伙，剩下的那颗可以单独下落了
    unlinkCell(board, x, y);
    board[y][x] = EMPTY;
    n++;
  }
  return n;
}

// 一次消除得多少分：3 + (n - 3) * 2，即 3/5/7/9……
//   3 颗 = 3 分、4 颗 = 5 分、5 颗 = 7 分……消不满 3 颗（理论上不会发生）按 0 算
function scoreFor(gems) {
  const n = Math.floor(Number(gems) || 0);
  return n >= MIN_MATCH ? 3 + (n - MIN_MATCH) * 2 : 0;
}

// 连锁奖励：因上一次消除后宝石继续下坠才凑出的那一段，额外 +1 分
const CHAIN_BONUS = 1;

// 落子之后的全过程：先补位，再反复「消除 → 补位」直到没有可消的（连锁）
// 就地修改 board，返回这一手的结果
//
// opts 是加倍色（可传数字，也可传 { bonusColor }）：某一步里只要含加倍色宝石，
// 这一步的「基础分 + 连锁奖励」整体 ×2（连锁的 +1 分也一起翻倍）。
function resolve(board, opts) {
  const bonusColor = bonusColorOf(opts);
  const steps = [];
  let chain = 0;
  let gems = 0;
  let score = 0;
  let bonusGems = 0;
  let bonusScore = 0;

  gravity(board);
  for (;;) {
    const runs = findRuns(board);
    if (!runs.count) break;
    chain++;
    // 先数加倍色，再清格（清完棋盘上就查不到了）
    const hit = countColor(board, runs.cells, bonusColor);
    const cleared = clearCells(board, runs.cells);
    const base = scoreFor(cleared);
    // 第 2 段起都是「消完再掉下来」凑出来的，补 1 分
    const chainBonus = chain > 1 ? CHAIN_BONUS : 0;
    // 加倍看的是「整段」：基础分和连锁奖励一起翻，所以 (3+1)*2 = 8 而不是 3*2+1
    const plain = base + chainBonus;
    const gained = hit > 0 ? plain * BONUS_FACTOR : plain;
    const doubled = gained - plain;
    gems += cleared;
    score += gained;
    bonusGems += hit;
    bonusScore += doubled;
    steps.push({
      chain: chain,
      gems: cleared,
      score: gained,
      base: base,
      chainBonus: chainBonus,
      bonusGems: hit,
      doubled: doubled > 0,
    });
    gravity(board);
    if (chain > 64) break; // 安全阀，正常棋局不会到这里
  }

  return {
    chain: chain,
    gems: gems,
    score: score,
    steps: steps,
    bonusColor: bonusColor,
    bonusGems: bonusGems,
    bonusScore: bonusScore,
  };
}

// ---------- 随机铺盘：娱乐模式开局 / 每 3 分钟顶行 ----------

// 从 (x, y) 放下一颗 color 出发，沿 (dx, dy) 方向这一段多长、含几颗真色
// 彩虹和 findRuns 里一样只算补位，所以「彩 彩 红」这种不会被当成一条有效段
function runFrom(board, x, y, color, dx, dy) {
  let len = 1;
  let exact = 1;
  for (let i = x + dx, j = y + dy; inBounds(i, j) && joinable(board[j][i], color); i += dx, j += dy) {
    len++;
    if (board[j][i] === color) exact++;
  }
  for (let i = x - dx, j = y - dy; inBounds(i, j) && joinable(board[j][i], color); i -= dx, j -= dy) {
    len++;
    if (board[j][i] === color) exact++;
  }
  return { len: len, exact: exact };
}

// 在 (x, y) 放 color 会不会立刻形成一条有效连线
//
// 判定口径必须和 findRuns 完全一致（≥3 颗、其中至少 2 颗真色、彩虹只补位），
// 否则会出现「摆的时候觉得没事、一眨眼却三连了」：
// 比如竖着已有 红 彩，再放一颗红，落下去就是 红 彩 红 → 该消；只按纯色判断会漏掉。
function makesMatch(board, x, y, color) {
  const h = runFrom(board, x, y, color, 1, 0);
  if (h.len >= MIN_MATCH && h.exact >= MIN_SAME_COLOR) return true;
  const v = runFrom(board, x, y, color, 0, 1);
  return v.len >= MIN_MATCH && v.exact >= MIN_SAME_COLOR;
}

// 铺盘专用挑色：只从七种真实颜色里挑一颗「不会立刻凑成段」的
//
// 永远不返回彩虹（RAINBOW）：彩虹能顶替任意颜色，随机铺出来等于凭空帮玩家
// 凑一段消除。所以「娱乐模式开局两行」和「每 3 分钟顶起的一行」都只用七色。
// 真的挑不出来时才返回 0，由调用方兜一颗真色。
function pickPlain(board, x, y, rng) {
  const r = typeof rng === 'function' ? rng : Math.random;
  const start = Math.floor(r() * COLOR_COUNT);
  for (let i = 0; i < COLOR_COUNT; i++) {
    const color = 1 + ((start + i) % COLOR_COUNT);
    if (!makesMatch(board, x, y, color)) return color;
  }
  return 0;
}

// 娱乐模式：把最下面 rows 行整行铺满随机宝石
// 逐格用 pickPlain 挑色：只出七色、且横竖都不会一开局就凑出三连
// （所以铺完不用再跑一次消除）
function fillFunRows(board, rng, rows) {
  const r = typeof rng === 'function' ? rng : Math.random;
  const raw = rows == null ? FILL_ROWS : Math.floor(rows);
  const n = Math.max(0, Math.min(ROWS, raw >= 0 ? raw : 0));
  let placed = 0;
  for (let y = ROWS - n; y < ROWS; y++) {
    if (y < 0) continue;
    for (let x = 0; x < COLS; x++) {
      if (board[y][x]) continue;
      // 挑不出「不三连」的颜色时随便给一颗真色（宁可偶尔凑一段，也不留空洞，
      // 更不会塞彩虹——彩虹当万能色会把问题放大）
      let color = pickPlain(board, x, y, r);
      if (!color) color = Math.min(COLOR_COUNT, 1 + Math.floor(r() * COLOR_COUNT));
      board[y][x] = color;
      placed++;
    }
  }
  return placed;
}

// ---------- 每 3 分钟顶起一行 ----------

// 整盘上抬 rows 行，底部补 rows 行新宝石（就地改 board）
//
// 返回 { overflow, added, rows }：
//   · overflow = 顶上那几行原来有东西，被挤出屏幕（页面上按游戏结束处理）
//   · added    = 底部实际补了多少颗
//
// 两个细节：
//   · 上移是「整列一起挪」，横竖相邻关系不变，不会凭空凑出新的消除；
//     只有新补的这一行可能和上方连成段，所以照样用 pickPlain 挑色避开三连
//   · 一组两颗的绑定表存的是坐标，要跟着一起上抬；被挤出屏幕、
//     或者目标格已经不在了的组一律散伙（当成两颗单颗处理）
function riseBoard(board, rng, rows) {
  const r = typeof rng === 'function' ? rng : Math.random;
  const raw = rows == null ? RISE_ROWS : Math.floor(rows);
  const n = Math.max(1, Math.min(ROWS, raw > 0 ? raw : 1));

  let overflow = false;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < COLS; x++) {
      if (board[y][x]) overflow = true;
    }
  }

  const L = linksOf(board);
  const oldPairs = L.pairs;

  // 从上往下搬：源行（y + n）永远在这一轮还没被覆盖的位置
  for (let y = 0; y < ROWS; y++) {
    const dst = board[y];
    const src = y + n;
    if (src < ROWS) {
      const row = board[src];
      for (let x = 0; x < COLS; x++) dst[x] = row[x];
    } else {
      for (let x = 0; x < COLS; x++) dst[x] = EMPTY;
    }
  }
  const added = fillFunRows(board, r, n);

  // 绑定表按新坐标重建
  for (let y = 0; y < ROWS; y++) L.ids[y].fill(0);
  L.pairs = {};
  Object.keys(oldPairs).forEach(function (key) {
    const arr = oldPairs[key];
    if (!arr || arr.length !== 2) return;
    const kept = [];
    for (let i = 0; i < 2; i++) {
      const c = arr[i];
      const ny = c.y - n;
      if (ny < 0) continue;
      if (!inBounds(c.x, ny) || !board[ny][c.x]) continue;
      kept.push({ x: c.x, y: ny });
    }
    if (kept.length !== 2) return;
    L.pairs[key] = kept;
    L.ids[kept[0].y][kept[0].x] = Number(key);
    L.ids[kept[1].y][kept[1].x] = Number(key);
  });

  return { overflow: overflow, added: added, rows: n };
}

// ---------- 疯狂模式的初始盘面 ----------

// 假设 (x, y) 上已经有一块石头，这一行/列连起来会占几格
function wallRun(board, x, y, dx, dy) {
  let n = 1;
  for (let i = x + dx, j = y + dy; inBounds(i, j) && board[j][i] === WALL; i += dx, j += dy) n++;
  for (let i = x - dx, j = y - dy; inBounds(i, j) && board[j][i] === WALL; i -= dx, j -= dy) n++;
  return n;
}

// 疯狂模式：底部 10 行（12 列）里随机撒 10 块石头
//
// 约束：
//   · 只落在底部 10 行
//   · 同一格不重复
//   · 横竖都不许 3 块连着（最多 2 根「石柱」并排 / 相接）
function fillCrazyBoard(board, rng, count) {
  const r = typeof rng === 'function' ? rng : Math.random;
  const want = Math.max(0, Math.floor(count == null ? CRAZY_COUNT : count));
  const rows = Math.max(1, Math.min(CRAZY_ROWS, ROWS));
  const topRow = ROWS - rows;
  let placed = 0;
  let guard = 0;

  while (placed < want && guard < want * 400) {
    guard++;
    const x = Math.floor(r() * COLS);
    let y = topRow + Math.floor(r() * rows);
    if (x < 0 || x >= COLS) continue;
    if (y < 0) y = 0;
    if (y >= ROWS) y = ROWS - 1;
    if (board[y][x]) continue;
    if (wallRun(board, x, y, 1, 0) > CRAZY_MAX_RUN) continue;
    if (wallRun(board, x, y, 0, 1) > CRAZY_MAX_RUN) continue;
    board[y][x] = WALL;
    placed++;
  }
  return placed;
}

module.exports = {
  ROWS: ROWS,
  COLS: COLS,
  EMPTY: EMPTY,
  GEMS: GEMS,
  GEM_COUNT: GEM_COUNT,
  COLOR_COUNT: COLOR_COUNT,
  RAINBOW: RAINBOW,
  SPAWN_WEIGHTS: SPAWN_WEIGHTS,
  SPAWN_TOTAL: SPAWN_TOTAL,
  PAIR_SAME_PERCENT: PAIR_SAME_PERCENT,
  PAIR_TOTAL: PAIR_TOTAL,
  MIN_MATCH: MIN_MATCH,
  MIN_SAME_COLOR: MIN_SAME_COLOR,
  FILL_ROWS: FILL_ROWS,
  RISE_ROWS: RISE_ROWS,
  WALL: WALL,
  CRAZY_COUNT: CRAZY_COUNT,
  CRAZY_ROWS: CRAZY_ROWS,
  CRAZY_MAX_RUN: CRAZY_MAX_RUN,
  isWall: isWall,
  // 速度曲线复用俄罗斯方块，避免两套数值各写一遍（计分表是宝石方块自己的）
  STAGE_MS: T.STAGE_MS,
  STAGE_STEP: T.STAGE_STEP,
  MIN_INTERVAL: T.MIN_INTERVAL,
  BOOST_RATIO: T.BOOST_RATIO,
  MIN_BOOST_INTERVAL: T.MIN_BOOST_INTERVAL,
  CHAIN_BONUS: CHAIN_BONUS,
  BONUS_PERIOD_MS: BONUS_PERIOD_MS,
  BONUS_FACTOR: BONUS_FACTOR,
  RAINBOW_STOPS: RAINBOW_STOPS,
  bonusPeriodIndex: bonusPeriodIndex,
  bonusRemain: bonusRemain,
  pickBonusColor: pickBonusColor,
  bonusColorOf: bonusColorOf,
  countColor: countColor,
  stageTier: T.stageTier,
  stageFactor: T.stageFactor,
  speedFactor: T.speedFactor,
  dropInterval: T.dropInterval,
  gemColor: gemColor,
  gemName: gemName,
  isRainbow: isRainbow,
  newBoard: newBoard,
  cloneBoard: cloneBoard,
  inBounds: inBounds,
  randomGem: randomGem,
  randomPair: randomPair,
  cellsOf: cellsOf,
  pieceWidth: pieceWidth,
  pieceHeight: pieceHeight,
  spawnX: spawnX,
  spawnY: spawnY,
  rotatePiece: rotatePiece,
  KICKS: KICKS,
  collide: collide,
  dropDistance: dropDistance,
  lockPiece: lockPiece,
  linkPair: linkPair,
  linkGroup: linkGroup,
  unlinkCell: unlinkCell,
  gravity: gravity,
  findRuns: findRuns,
  clearCells: clearCells,
  scoreFor: scoreFor,
  resolve: resolve,
  makesMatch: makesMatch,
  pickPlain: pickPlain,
  fillFunRows: fillFunRows,
  riseBoard: riseBoard,
  fillCrazyBoard: fillCrazyBoard,
  wallRun: wallRun,
};
