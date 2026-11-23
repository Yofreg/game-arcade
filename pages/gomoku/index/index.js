const Safe = require('../../../utils/safe.js');
const Gomoku = require('../../../utils/gomoku.js');

const STORAGE_BEST = 'gomoku_best_v1';

const MODES = Gomoku.ALL_ORDER.map(function (key) {
  const m = Gomoku.MODES[key];
  return { key: m.key, name: m.name, badge: m.badge, desc: m.desc, meta: m.meta };
});

// 左侧示意图：5×5 的小盘，斜着一条白子已经连成五子，旁边散两颗黑的
const DEMO_WHITE = [0, 6, 12, 18, 24];
const DEMO_BLACK = [2, 5, 16];
const DEMO = [];
for (let i = 0; i < 25; i++) {
  DEMO.push({
    i: i,
    stone: DEMO_WHITE.indexOf(i) >= 0 ? 2 : DEMO_BLACK.indexOf(i) >= 0 ? 1 : 0,
  });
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
    moves: Math.max(0, Math.round(Number(one && one.moves) || 0)),
    ms: Math.max(0, Math.round(Number(one && one.ms) || 0)),
  };
}

Page({
  data: {
    modes: MODES,
    mode: 'normal',
    modeLabel: '老练',
    bestMoves: '—',
    bestTime: '—',
    duo: false,
    demo: DEMO,
    capRight: 100,
    narrow: false,
  },

  onLoad(query) {
    const cap = Safe.capsule();
    const mode = Gomoku.MODES[query && query.mode] ? query.mode : 'normal';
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
      modeLabel: Gomoku.modeOf(mode).name,
      duo: mode === 'duo',
      bestMoves: best.moves > 0 ? best.moves + ' 手' : '—',
      bestTime: best.ms > 0 ? Gomoku.formatTime(best.ms) : '—',
    });
  },

  pickMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!Gomoku.MODES[mode] || mode === this.data.mode) return;
    this.refresh(mode);
  },

  startGame() {
    wx.navigateTo({ url: '/pages/gomoku/game/game?mode=' + this.data.mode });
  },

  goRank() {
    wx.navigateTo({ url: '/pages/gomoku/rank/rank?mode=' + (this.data.duo ? 'normal' : this.data.mode) });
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
      title: '五子棋：三档 AI，能赢宗师吗？',
      path: '/pages/gomoku/index/index',
    };
  },
});
