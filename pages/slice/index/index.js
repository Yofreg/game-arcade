const Safe = require('../../../utils/safe.js');
const Slice = require('../../../utils/slice.js');

const STORAGE_BEST = 'slice_best_v1';

const MODES = Slice.MODE_ORDER.map(function (key) {
  const m = Slice.MODES[key];
  return { key: m.key, name: m.name, badge: m.badge, desc: m.desc, meta: m.meta };
});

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
    combo: Math.max(0, Math.round(Number(one && one.combo) || 0)),
  };
}

Page({
  data: {
    modes: MODES,
    mode: 'normal',
    modeLabel: '标准',
    bestScore: '—',
    bestCombo: '—',
    hasBest: false,
    capRight: 100,
    narrow: false,
  },

  onLoad(query) {
    const cap = Safe.capsule();
    const mode = Slice.MODES[query && query.mode] ? query.mode : 'normal';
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
      modeLabel: Slice.modeOf(mode).name,
      bestScore: best.score > 0 ? best.score : '—',
      bestCombo: best.combo > 1 ? '×' + best.combo : '—',
      hasBest: best.score > 0,
    });
  },

  pickMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!Slice.MODES[mode] || mode === this.data.mode) return;
    this.refresh(mode);
  },

  startGame() {
    wx.navigateTo({ url: '/pages/slice/game/game?mode=' + this.data.mode });
  },

  goRank() {
    wx.navigateTo({ url: '/pages/slice/rank/rank?mode=' + this.data.mode });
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
      title: '水果切切：一刀连切，别切到炸弹',
      path: '/pages/slice/index/index',
    };
  },
});
