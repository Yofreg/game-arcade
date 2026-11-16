// 宝石方块（类俄罗斯）核心逻辑：20 行 × 12 列
//
// 规则：
//   · 每次下落一组「两颗上下相连」的宝石，颜色从 红橙黄绿青蓝紫 里随机
//     （七色各 13%、彩虹 9%），彩虹能顶替任意颜色
//   · 一组两颗里 20% 同色、80% 不同色
//   · ⟳ 旋转：竖 ⇄ 横，同时交换两颗的上下/左右顺序（4 个朝向循环）
//   · ← → 左右移动，按住 ⇓ 加速下落（间隔 ÷3，下限同俄罗斯方块）
//   · 横向或竖向连续 ≥3 颗同色即消除，消除后逐列下落补位，可连锁
//   · 落地后两颗仍然「绑」在一起（画面上是一粒胶囊）：
//     一侧被别的宝石托住时，另一侧不会自己往下溜，整组停住
//   · 只有组里被消掉一颗，剩下那颗才解除绑定、单独继续下落
//   · 疯狂模式在底部 10 行随机撒 10 块石头：挡路、不可消、不会被重力推走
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
const GEMS = [
  { key: 'red', name: '红', color: '#f87171' },
  { key: 'orange', name: '橙', color: '#fb923c' },
  { key: 'yellow', name: '黄', color: '#facc15' },
  { key: 'green', name: '绿', color: '#34d399' },
  { key: 'cyan', name: '青', color: '#22d3ee' },
  { key: 'blue', name: '蓝', color: '#60a5fa' },
  { key: 'purple', name: '紫', color: '#a855f7' },
  // 彩虹不写死单色，绘制时另做渐变；这里给个兜底色，方便任何只认颜色的地方兜住
  { key: 'rainbow', name: '彩', color: '#ff8ad4' },
];

const GEM_COUNT = GEMS.length;
// 真实颜色种类（不含彩虹）：1..COLOR_COUNT
const COLOR_COUNT = GEMS.length - 1;
// 彩虹的值：能顶替 1..COLOR_COUNT 里的任意一种
const RAINBOW = GEMS.length;
const MIN_MATCH = 3;

// 出场权重：七色各 13 份（各 13%），彩虹 9 份（9%），合计 100
const SPAWN_WEIGHTS = [13, 13, 13, 13, 13, 13, 13, 9];
const SPAWN_TOTAL = 100;

// 一组两颗的配色：20% 同色，80% 不同色
const PAIR_SAME_PERCENT = 20;
const PAIR_TOTAL = 100;

// 娱乐模式：棋盘下方 16 行里预先撒 15 颗宝石
const FILL_COUNT = 15;
const FILL_ROWS = 16;

// 石块（疯狂模式）：格子值取宝石之后的下一个整数，永远不会被当成颜色。
// 它不可消、不会被重力推走，只负责挡住宝石。
const WALL = GEMS.length + 1;

// 疯狂模式：底部 10 行（行 ROWS-10 ~ ROWS-1）里随机撒 10 块石头，
// 横竖最多 2 块连着（不许出现三连的石墙）
const CRAZY_COUNT = 10;
const CRAZY_ROWS = 10;
const CRAZY_MAX_RUN = 2;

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
// 把彩虹当成该色参与连段，最后取并集。于是：
//   · 红 彩 蓝   → 不消（一颗彩没法同时当红又当蓝）
//   · 红 彩 彩   → 消（两颗彩都当红）
//   · 红 红 彩 蓝 蓝 → 两段都消（两颗各顶一边），合并成 5 颗
//   · 彩 彩 彩   → 消（彩当任意一色都是三连）
function findRuns(board) {
  const mark = new Uint8Array(ROWS * COLS);
  let count = 0;

  function tag(x, y) {
    const k = y * COLS + x;
    if (mark[k]) return;
    mark[k] = 1;
    count++;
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
        let end = x + 1;
        while (end < COLS && joinable(board[y][end], color)) end++;
        if (end - x >= MIN_MATCH) {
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
        let end = y + 1;
        while (end < ROWS && joinable(board[end][x], color)) end++;
        if (end - y >= MIN_MATCH) {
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
function resolve(board) {
  const steps = [];
  let chain = 0;
  let gems = 0;
  let score = 0;

  gravity(board);
  for (;;) {
    const runs = findRuns(board);
    if (!runs.count) break;
    chain++;
    const cleared = clearCells(board, runs.cells);
    // 第 2 段起都是「消完再掉下来」凑出来的，补 1 分
    const gained = scoreFor(cleared) + (chain > 1 ? CHAIN_BONUS : 0);
    gems += cleared;
    score += gained;
    steps.push({ chain: chain, gems: cleared, score: gained });
    gravity(board);
    if (chain > 64) break; // 安全阀，正常棋局不会到这里
  }

  return { chain: chain, gems: gems, score: score, steps: steps };
}

// ---------- 娱乐模式的初始盘面 ----------

// 在 (x, y) 放 color 会不会立刻形成 3 连
function makesMatch(board, x, y, color) {
  // 横向：左右各数一段
  let run = 1;
  for (let i = x - 1; i >= 0 && board[y][i] === color; i--) run++;
  for (let i = x + 1; i < COLS && board[y][i] === color; i++) run++;
  if (run >= MIN_MATCH) return true;

  // 纵向
  run = 1;
  for (let i = y - 1; i >= 0 && board[i][x] === color; i--) run++;
  for (let i = y + 1; i < ROWS && board[i][x] === color; i++) run++;
  return run >= MIN_MATCH;
}

// 在指定格子放一颗「不会马上三连」的随机宝石，挑不出来返回 0
// 开局铺盘只用 7 种普通色，不放彩虹——否则开局就可能凑出神仙盘面
function pickQuiet(board, x, y, rng) {
  const r = typeof rng === 'function' ? rng : Math.random;
  const start = Math.floor(r() * COLOR_COUNT);
  for (let i = 0; i < COLOR_COUNT; i++) {
    const color = 1 + ((start + i) % COLOR_COUNT);
    if (!makesMatch(board, x, y, color)) return color;
  }
  return 0;
}

// 娱乐模式：棋盘下方 16 行（12 列）的范围里预先落 15 颗宝石
// 做法是随机挑一列「从空中丢下去」——自然堆成高低不平的一堆，
// 且每颗都有支撑、开局不会立刻消除。
function fillFunBoard(board, rng, count) {
  const r = typeof rng === 'function' ? rng : Math.random;
  const want = Math.max(0, Math.floor(count == null ? FILL_COUNT : count));
  const topRow = ROWS - FILL_ROWS;
  let placed = 0;
  let guard = 0;

  while (placed < want && guard < want * 60) {
    guard++;
    const x = Math.floor(r() * COLS);
    if (x < 0 || x >= COLS) continue;
    // 从底往上找这一列第一个空格
    let y = ROWS - 1;
    while (y >= 0 && board[y][x]) y--;
    if (y < topRow) continue; // 超出下方 16 行的范围就换一列
    const color = pickQuiet(board, x, y, r);
    if (!color) continue;
    board[y][x] = color;
    placed++;
  }
  return placed;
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
  FILL_COUNT: FILL_COUNT,
  FILL_ROWS: FILL_ROWS,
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
  pickQuiet: pickQuiet,
  fillFunBoard: fillFunBoard,
  fillCrazyBoard: fillCrazyBoard,
  wallRun: wallRun,
};
