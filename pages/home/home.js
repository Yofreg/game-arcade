const Safe = require('../../utils/safe.js');

const BLOCK = 12; // 预览方块边长（含 1px 间隙）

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
      title: '游戏厅：俄罗斯方块 / 宝石方块 / 数字华容道 / 数字合成 / 贪吃蛇 / 黑白棋，来玩一局',
      path: '/pages/home/home',
    };
  },
});
