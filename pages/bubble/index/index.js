const Safe = require('../../../utils/safe.js');
const Bubble = require('../../../utils/bubble.js');

const STORAGE_BEST = 'bubble_best_v1';

const MODES = Bubble.MODE_ORDER.map(function (key) {
  const m = Bubble.MODES[key];
  return { key: m.key, name: m.name, badge: m.badge, desc: m.desc, meta: m.meta };
});

// 左侧示意图：三行六边形排布的泡泡（坐标写死，宽 60、高 46）
const DEMO = [];
const DEMO_COLORS = [1, 4, 2, 5, 3, 6, 1, 4, 2, 3, 5, 1];
for (let r = 0; r < 3; r++) {
  for (let c = 0; c < 4; c++) {
    DEMO.push({
      i: r * 4 + c,
      l: 2 + c * 14 + (r % 2 ? 7 : 0),
      t: 2 + r * 12,
      hex: Bubble.colorOf(DEMO_COLORS[r * 4 + c]).hex,
    });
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
    demo: DEMO,
    capRight: 100,
    narrow: false,
  },

  onLoad(query) {
    const cap = Safe.capsule();
    const mode = Bubble.MODES[query && query.mode] ? query.mode : 'normal';
    this.setData({ capRight: cap.padRight, narrow: cap.width < 620 });
    this.refresh(mode);
  },

  onShow() {
    this.refresh(this.data.mode);
  },

  refresh(mode) {
    const best = readBest(mode);
    this.setData({
      mode: mode,
      modeLabel: Bubble.modeOf(mode).name,
      bestScore: best.score > 0 ? best.score : '—',
      bestLevel: best.level > 0 ? '第 ' + best.level + ' 关' : '—',
      hasBest: best.score > 0,
    });
  },

  pickMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!Bubble.MODES[mode] || mode === this.data.mode) return;
    this.refresh(mode);
  },

  startGame() {
    wx.navigateTo({ url: '/pages/bubble/game/game?mode=' + this.data.mode });
  },

  goRank() {
    wx.navigateTo({ url: '/pages/bubble/rank/rank?mode=' + this.data.mode });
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
      title: '泡泡龙：三颗同色就能消，看你能顶到第几关',
      path: '/pages/bubble/index/index',
    };
  },
});
