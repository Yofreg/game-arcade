const Safe = require('../../../utils/safe.js');
const Break = require('../../../utils/breakout.js');

const STORAGE_BEST = 'breakout_best_v1';

const MODES = Break.MODE_ORDER.map(function (key) {
  const m = Break.MODES[key];
  return { key: m.key, name: m.name, badge: m.badge, desc: m.desc, meta: m.meta };
});

// 左侧的小示意图：两行砖 + 一颗球 + 一块板，坐标写死（宽 66、高 46）
const DEMO_BRICKS = [];
for (let r = 0; r < 2; r++) {
  for (let c = 0; c < 5; c++) {
    DEMO_BRICKS.push({ i: r * 5 + c, l: 1 + c * 13, t: 2 + r * 8, tone: r });
  }
}

function readAll() {
  try {
    const raw = wx.getStorageSync(STORAGE_BEST);
    return raw && typeof raw === 'object' ? raw : {};
  } catch (err) {
    return {};
  }
}

function readBest(mode) {
  const one = readAll()[mode];
  return {
    score: Math.max(0, Math.round(Number(one && one.score) || 0)),
    level: Math.max(0, Math.round(Number(one && one.level) || 0)),
  };
}

Page({
  data: {
    modes: MODES,
    mode: 'normal',
    modeLabel: '标准',
    bestScore: '—',
    bestLevel: '—',
    hasBest: false,
    demoBricks: DEMO_BRICKS,
    capRight: 100,
    narrow: false,
  },

  onLoad(query) {
    const cap = Safe.capsule();
    const mode = Break.MODES[query && query.mode] ? query.mode : 'normal';
    this.setData({ capRight: cap.padRight, narrow: cap.width < 620 });
    this.refresh(mode);
  },

  // 从对局页返回时刷一下成绩
  onShow() {
    this.refresh(this.data.mode);
  },

  refresh(mode) {
    const best = readBest(mode);
    this.setData({
      mode: mode,
      modeLabel: Break.modeOf(mode).name,
      bestScore: best.score > 0 ? best.score : '—',
      bestLevel: best.level > 0 ? '第 ' + best.level + ' 关' : '—',
      hasBest: best.score > 0,
    });
  },

  pickMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!Break.MODES[mode] || mode === this.data.mode) return;
    this.refresh(mode);
  },

  startGame() {
    wx.navigateTo({ url: '/pages/breakout/game/game?mode=' + this.data.mode });
  },

  goRank() {
    wx.navigateTo({ url: '/pages/breakout/rank/rank?mode=' + this.data.mode });
  },

  goHome() {
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/home/home' });
      },
    });
  },

  onShareAppMessage() {
    return {
      title: '打砖块：拖动挡板接住小球，一层砖打完就进下一关',
      path: '/pages/breakout/index/index',
    };
  },
});
