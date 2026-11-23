const Safe = require('../../../utils/safe.js');
const M3 = require('../../../utils/match3.js');

const STORAGE_BEST = 'match3_best_v1';

const MODES = M3.MODE_ORDER.map(function (key) {
  const m = M3.MODES[key];
  return { key: m.key, name: m.name, badge: m.badge, desc: m.desc, meta: m.meta };
});

// 左侧小示意图：4 列里摆一串能连上的宝石（宽 4 × 14 + 间隙）
const DEMO = [
  { l: 0, t: 0, c: 0 },
  { l: 16, t: 0, c: 1 },
  { l: 32, t: 0, c: 2 },
  { l: 32, t: 16, c: 1 },
  { l: 32, t: 32, c: 3 },
  { l: 16, t: 32, c: 4 },
  { l: 0, t: 32, c: 2 },
];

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
    mode: 'sprint',
    modeLabel: '冲刺',
    bestScore: '—',
    bestCombo: '—',
    demo: DEMO,
    capRight: 100,
    narrow: false,
  },

  onLoad(query) {
    const cap = Safe.capsule();
    const mode = M3.MODES[query && query.mode] ? query.mode : 'sprint';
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
      modeLabel: M3.modeOf(mode).name,
      bestScore: best.score > 0 ? best.score : '—',
      bestCombo: best.combo > 1 ? '×' + best.combo : '—',
    });
  },

  pickMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!M3.MODES[mode] || mode === this.data.mode) return;
    this.refresh(mode);
  },

  startGame() {
    wx.navigateTo({ url: '/pages/match3/game/game?mode=' + this.data.mode });
  },

  goRank() {
    wx.navigateTo({ url: '/pages/match3/rank/rank?mode=' + this.data.mode });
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
      title: '三消：一次交换能连几层？',
      path: '/pages/match3/index/index',
    };
  },
});
