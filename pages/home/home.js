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

function layout(shape, cols, rows) {
  return {
    blocks: shape.map(function (cell, i) {
      return {
        i: i,
        left: cell.x * BLOCK,
        top: cell.y * BLOCK,
        cls: cell.cls,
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

const GAMES = [
  {
    key: 'tetris',
    name: '俄罗斯方块',
    badge: '24 × 15',
    desc: '经典四格、随机异形、疯狂换形、搞笑上爬，四种玩法各自有榜。',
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
    badge: '24 × 15',
    desc: '两颗一组往下掉，横竖三颗同色就消。彩虹能顶任意色，削掉一颗另一颗接着落。',
    tag: '3 种模式',
    path: '/pages/columns/index/index',
    chips: ['经典', '娱乐 15 颗', '疯狂石头'],
    blocks: COLUMNS_PV.blocks,
    pvW: COLUMNS_PV.pvW,
    pvH: COLUMNS_PV.pvH,
  },
  {
    key: 'snake',
    name: '贪吃蛇',
    badge: '24 × 24',
    desc: '经典撞墙、娱乐柱子、快乐穿墙、疯狂加速掉头，越吃越长。',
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
    desc: '夹住就能翻，人机三档难度，也能建房和好友联机。',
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
      title: '游戏厅：俄罗斯方块 / 宝石方块 / 贪吃蛇 / 黑白棋，来玩一局',
      path: '/pages/home/home',
    };
  },
});
