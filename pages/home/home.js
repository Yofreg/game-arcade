const Safe = require('../../utils/safe.js');

const BLOCK = 10; // 预览格子步长（块本身 9px，留 1px 间隙；十张卡时整体要小一号）

// 预览用的小图案：手工摆几个格子，比放图片轻，也不会有加载失败
const TETRIS_SHAPE = [
  { x: 1, y: 0, cls: 'pv-tet' },
  { x: 1, y: 1, cls: 'pv-tet' },
  { x: 2, y: 1, cls: 'pv-tet' },
  { x: 2, y: 2, cls: 'pv-tet' },
];

const SNAKE_SHAPE = [
  { x: 1, y: 1, cls: 'pv-body' },
  { x: 1, y: 2, cls: 'pv-body' },
  { x: 1, y: 3, cls: 'pv-body' },
  { x: 2, y: 3, cls: 'pv-body' },
  { x: 3, y: 3, cls: 'pv-head' },
  { x: 3, y: 1, cls: 'pv-food' },
];

// 黑白棋：先铺 4×4 的盘面，再压上开局那四颗子
const OTHELLO_CELLS = [];
for (let y = 0; y < 4; y++) {
  for (let x = 0; x < 4; x++) {
    OTHELLO_CELLS.push({ x: x, y: y, cls: 'pv-ocell' });
  }
}

const OTHELLO_SHAPE = OTHELLO_CELLS.concat([
  { x: 1, y: 1, cls: 'pv-w' },
  { x: 2, y: 2, cls: 'pv-w' },
  { x: 2, y: 1, cls: 'pv-b' },
  { x: 1, y: 2, cls: 'pv-b' },
]);

// 宝石方块：几颗不同色的宝石凑一团，中间那颗是彩虹（万能色）
const COLUMNS_SHAPE = [
  { x: 1, y: 0, cls: 'pv-g-purple' },
  { x: 0, y: 1, cls: 'pv-g-red' },
  { x: 1, y: 1, cls: 'pv-g-rainbow' },
  { x: 2, y: 1, cls: 'pv-g-cyan' },
  { x: 1, y: 2, cls: 'pv-g-green' },
];

// 数字华容道：3×3 的小盘面，右下角留空就是「空格」，琥珀那块表示刚滑进去的
const HUARONG_SHAPE = [
  { x: 0, y: 0, cls: 'pv-hr', label: '1' },
  { x: 1, y: 0, cls: 'pv-hr', label: '2' },
  { x: 2, y: 0, cls: 'pv-hr', label: '3' },
  { x: 0, y: 1, cls: 'pv-hr', label: '4' },
  { x: 1, y: 1, cls: 'pv-hr pv-hr-hot', label: '5' },
  { x: 2, y: 1, cls: 'pv-hr', label: '6' },
  { x: 0, y: 2, cls: 'pv-hr', label: '7' },
  { x: 1, y: 2, cls: 'pv-hr', label: '8' },
];

// 数字合成：4×4 盘面上摆出几档数字，空着的格子就是空格
const GAME2048_GRID = [
  [2, 4, 8, 0],
  [16, 32, 0, 0],
  [64, 128, 0, 0],
  [256, 512, 1024, 0],
];

function tile2048Cls(v) {
  if (v >= 512) return 'pv-2048-d';
  if (v >= 64) return 'pv-2048-c';
  if (v >= 8) return 'pv-2048-b';
  return 'pv-2048-a';
}

const GAME2048_SHAPE = [];
GAME2048_GRID.forEach(function (row, y) {
  row.forEach(function (v, x) {
    if (v) GAME2048_SHAPE.push({ x: x, y: y, cls: tile2048Cls(v) });
  });
});

// 扫雷：3×3 格，一颗旗、一个数字，其余是未翻开的盖子
const MINES_SHAPE = [];
for (let my = 0; my < 3; my++) {
  for (let mx = 0; mx < 3; mx++) {
    MINES_SHAPE.push({ x: mx, y: my, cls: 'pv-ms' });
  }
}
MINES_SHAPE[1] = { x: 1, y: 0, cls: 'pv-ms pv-ms-flag' };
MINES_SHAPE[3] = { x: 0, y: 1, cls: 'pv-ms pv-ms-num', label: '2' };
MINES_SHAPE[7] = { x: 1, y: 2, cls: 'pv-ms pv-ms-open' };

// 迷宫：一条 L 形通路，终点在右下
const MAZE_SHAPE = [
  { x: 0, y: 0, cls: 'pv-mz' },
  { x: 1, y: 0, cls: 'pv-mz' },
  { x: 2, y: 0, cls: 'pv-mz-wall' },
  { x: 0, y: 1, cls: 'pv-mz-wall' },
  { x: 1, y: 1, cls: 'pv-mz' },
  { x: 2, y: 1, cls: 'pv-mz-wall' },
  { x: 0, y: 2, cls: 'pv-mz-wall' },
  { x: 1, y: 2, cls: 'pv-mz' },
  { x: 2, y: 2, cls: 'pv-mz pv-mz-goal' },
];

// 连连看：同色成对，三种色阶各出现两次
const LINK_SHAPE = [
  { x: 0, y: 0, cls: 'pv-lk pv-lk-a' },
  { x: 1, y: 0, cls: 'pv-lk pv-lk-b' },
  { x: 2, y: 0, cls: 'pv-lk pv-lk-c' },
  { x: 0, y: 1, cls: 'pv-lk pv-lk-b' },
  { x: 1, y: 1, cls: 'pv-lk pv-lk-a' },
  { x: 2, y: 1, cls: 'pv-lk pv-lk-c' },
  { x: 0, y: 2, cls: 'pv-lk pv-lk-d' },
  { x: 1, y: 2, cls: 'pv-lk pv-lk-e' },
  { x: 2, y: 2, cls: 'pv-lk pv-lk-d' },
];

// 跳一跳：两块板 + 半空中的小人
const JUMP_SHAPE = [
  { x: 0, y: 2, cls: 'pv-jp-plat' },
  { x: 2, y: 2, cls: 'pv-jp-plat pv-jp-next' },
  { x: 1, y: 1, cls: 'pv-jp-hero' },
];

// 打砖块：一排骨砖、一颗球、一段挡板
const BREAK_SHAPE = [
  { x: 0, y: 0, cls: 'pv-bk pv-bk-a' },
  { x: 1, y: 0, cls: 'pv-bk pv-bk-b' },
  { x: 2, y: 0, cls: 'pv-bk pv-bk-a' },
  { x: 3, y: 0, cls: 'pv-bk pv-bk-b' },
  { x: 1, y: 1, cls: 'pv-bk-ball' },
  { x: 0, y: 2, cls: 'pv-bk-pad' },
  { x: 1, y: 2, cls: 'pv-bk-pad' },
  { x: 2, y: 2, cls: 'pv-bk-pad' },
];

// 数独：4×4 的盘面，填几个数字，空格留黑
const SUDOKU_DEMO = [1, 0, 0, 4, 0, 4, 1, 0, 4, 1, 0, 0, 0, 0, 4, 1];
const SUDOKU_SHAPE = SUDOKU_DEMO.map(function (v, i) {
  return {
    x: i % 4,
    y: Math.floor(i / 4),
    cls: v ? 'pv-sd pv-sd-on' : 'pv-sd',
    label: v ? String(v) : '',
  };
});

function layout(shape, cols, rows) {
  return {
    blocks: shape.map(function (cell, i) {
      return {
        i: i,
        left: cell.x * BLOCK,
        top: cell.y * BLOCK,
        cls: cell.cls,
        label: cell.label || '',
      };
    }),
    pvW: cols * BLOCK,
    pvH: rows * BLOCK,
  };
}

const TETRIS_PV = layout(TETRIS_SHAPE, 4, 3);
const SNAKE_PV = layout(SNAKE_SHAPE, 5, 4);
const OTHELLO_PV = layout(OTHELLO_SHAPE, 4, 4);
const COLUMNS_PV = layout(COLUMNS_SHAPE, 3, 3);
const HUARONG_PV = layout(HUARONG_SHAPE, 3, 3);
const GAME2048_PV = layout(GAME2048_SHAPE, 4, 4);
const MINES_PV = layout(MINES_SHAPE, 3, 3);
const MAZE_PV = layout(MAZE_SHAPE, 3, 3);
const LINK_PV = layout(LINK_SHAPE, 3, 3);
const JUMP_PV = layout(JUMP_SHAPE, 3, 3);
const BREAK_PV = layout(BREAK_SHAPE, 4, 3);
const SUDOKU_PV = layout(SUDOKU_SHAPE, 4, 4);

const GAMES = [
  {
    key: 'tetris',
    name: '俄罗斯方块',
    badge: '24 × 15',
    desc: '经典、异形、疯狂、上爬四种玩法，各自独立排行。',
    tag: '4 种模式',
    path: '/pages/tetris/index/index',
    chips: ['经典', '娱乐', '疯狂', '搞笑', '倍数分榜'],
    blocks: TETRIS_PV.blocks,
    pvW: TETRIS_PV.pvW,
    pvH: TETRIS_PV.pvH,
  },
  {
    key: 'columns',
    name: '宝石方块',
    badge: '20 × 12',
    desc: '两颗一组下落，横竖三颗同色即消，彩虹可顶任意色。',
    tag: '3 种模式',
    path: '/pages/columns/index/index',
    chips: ['经典', '娱乐 15 颗', '疯狂石头'],
    blocks: COLUMNS_PV.blocks,
    pvW: COLUMNS_PV.pvW,
    pvH: COLUMNS_PV.pvH,
  },
  {
    key: 'huarong',
    name: '数字华容道',
    badge: '3–6 阶',
    desc: '滑动数字把 1、2、3… 归位，比步数也比用时。',
    tag: '4 种难度',
    path: '/pages/huarong/index/index',
    chips: ['3×3', '4×4', '5×5', '6×6', '步数 / 用时'],
    blocks: HUARONG_PV.blocks,
    pvW: HUARONG_PV.pvW,
    pvH: HUARONG_PV.pvH,
  },
  {
    key: 'game2048',
    name: '数字合成',
    badge: '4 × 4',
    desc: '同数相撞合成两倍，合出 1024 / 2048 / 4096。',
    tag: '3 种难度',
    path: '/pages/game2048/index/index',
    chips: ['1024', '2048', '4096', '全服通关统计'],
    blocks: GAME2048_PV.blocks,
    pvW: GAME2048_PV.pvW,
    pvH: GAME2048_PV.pvH,
  },
  {
    key: 'snake',
    name: '贪吃蛇',
    badge: '24 × 24',
    desc: '吃食物越吃越长，穿墙、柱子、加速四种吃法。',
    tag: '4 种模式',
    path: '/pages/snake/index/index',
    chips: ['经典', '娱乐', '快乐', '1/1.2/1.5/2 倍速'],
    blocks: SNAKE_PV.blocks,
    pvW: SNAKE_PV.pvW,
    pvH: SNAKE_PV.pvH,
  },
  {
    key: 'othello',
    name: '黑白棋',
    badge: '8 × 8',
    desc: '夹住就翻面，人机三档，也能和好友联机。',
    tag: 'AI / 联机',
    path: '/pages/othello/index/index',
    chips: ['人机对战', '同屏双人', '联机对战'],
    blocks: OTHELLO_PV.blocks,
    pvW: OTHELLO_PV.pvW,
    pvH: OTHELLO_PV.pvH,
  },
  {
    key: 'minesweeper',
    name: '扫雷',
    badge: '9–16 阶',
    desc: '首点必安全，数字标出周围雷数，长按插旗。',
    tag: '3 种难度',
    path: '/pages/minesweeper/index/index',
    chips: ['9×9', '12×12', '16×16', '用时榜'],
    blocks: MINES_PV.blocks,
    pvW: MINES_PV.pvW,
    pvH: MINES_PV.pvH,
  },
  {
    key: 'maze',
    name: '迷宫',
    badge: '9–17 阶',
    desc: '从左上角走到右下角，每个迷宫只有一条通路。',
    tag: '3 种难度',
    path: '/pages/maze/index/index',
    chips: ['9×9', '13×13', '17×17', '用时 / 步数'],
    blocks: MAZE_PV.blocks,
    pvW: MAZE_PV.pvW,
    pvH: MAZE_PV.pvH,
  },
  {
    key: 'linklink',
    name: '连连看',
    badge: '6–10 列',
    desc: '两个相同图案，拐点不超过两个就能连起来。',
    tag: '3 种难度',
    path: '/pages/linklink/index/index',
    chips: ['6×6', '8×6', '10×8', '自动重排'],
    blocks: LINK_PV.blocks,
    pvW: LINK_PV.pvW,
    pvH: LINK_PV.pvH,
  },
  {
    key: 'jump',
    name: '跳一跳',
    badge: '1–6 秒',
    desc: '按住蓄力，松手起跳，差得越少分越高。',
    tag: '分数榜',
    path: '/pages/jump/index/index',
    chips: ['30 / 20 / 10 分', '全服分数榜'],
    blocks: JUMP_PV.blocks,
    pvW: JUMP_PV.pvW,
    pvH: JUMP_PV.pvH,
  },
  {
    key: 'breakout',
    name: '打砖块',
    badge: '3 档',
    desc: '拖动挡板接住小球，打光一层砖就进下一关。',
    tag: '分数榜',
    path: '/pages/breakout/index/index',
    chips: ['轻松', '标准', '挑战', '分数榜'],
    blocks: BREAK_PV.blocks,
    pvW: BREAK_PV.pvW,
    pvH: BREAK_PV.pvH,
  },
  {
    key: 'sudoku',
    name: '数独',
    badge: '4–9 阶',
    desc: '每行每列每宫都不重复，题目保证唯一解。',
    tag: '用时榜',
    path: '/pages/sudoku/index/index',
    chips: ['4×4', '6×6', '9×9', '用时榜'],
    blocks: SUDOKU_PV.blocks,
    pvW: SUDOKU_PV.pvW,
    pvH: SUDOKU_PV.pvH,
  },
];

Page({
  data: {
    games: GAMES,
    capRight: 100,
    narrow: false,
  },

  onLoad() {
    const cap = Safe.capsule();
    this.setData({
      capRight: cap.padRight,
      narrow: cap.width < 620,
    });
  },

  openGame(event) {
    const url = event.currentTarget.dataset.url;
    if (!url) return;
    wx.navigateTo({
      url: url,
      fail() {
        wx.showToast({ title: '打开失败，请重试', icon: 'none' });
      },
    });
  },

  onShareAppMessage() {
    return {
      title: '游戏厅：十二个小游戏，打砖块、数独、扫雷都上了',
      path: '/pages/home/home',
    };
  },
});
