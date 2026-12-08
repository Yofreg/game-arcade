const Safe = require('../../../utils/safe.js');
const Pipes = require('../../../utils/pipes.js');

const STORAGE_BEST = 'pipes_best_v1';

const MODES = Pipes.MODE_ORDER.map(function (key) {
  const m = Pipes.MODES[key];
  return { key: m.key, name: m.name, badge: m.badge, desc: m.desc, meta: m.meta };
});

// 左侧示意图：一段 Z 字形的管子，中间一段已经通水
const DEMO_BARS = [
  { style: 'left:6px;top:12px;width:22px;height:5px;', wet: true },
  { style: 'left:23px;top:12px;width:5px;height:20px;', wet: true },
  { style: 'left:23px;top:27px;width:22px;height:5px;', wet: false },
  { style: 'left:40px;top:27px;width:5px;height:14px;', wet: false },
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
    timeMs: Math.max(0, Math.round(Number(one && one.timeMs) || 0)),
    steps: Math.max(0, Math.round(Number(one && one.steps) || 0)),
  };
}

Page({
  data: {
    modes: MODES,
    mode: 'normal',
    modeLabel: '熟练',
    bestTime: '—',
    bestSteps: '—',
    hasBest: false,
    demoBars: DEMO_BARS,
    capRight: 100,
    narrow: false,
  },

  onLoad(query) {
    const cap = Safe.capsule();
    const mode = Pipes.MODES[query && query.mode] ? query.mode : 'normal';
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
      modeLabel: Pipes.modeOf(mode).name,
      bestTime: best.timeMs > 0 ? Pipes.formatTime(best.timeMs) : '—',
      bestSteps: best.steps > 0 ? best.steps + ' 转' : '—',
      hasBest: best.timeMs > 0,
    });
  },

  pickMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!Pipes.MODES[mode] || mode === this.data.mode) return;
    this.refresh(mode);
  },

  startGame() {
    wx.navigateTo({ url: '/pages/pipes/game/game?mode=' + this.data.mode });
  },

  goRank() {
    wx.navigateTo({ url: '/pages/pipes/rank/rank?mode=' + this.data.mode });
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
      title: '管道工：转几下能把水接到出口？',
      path: '/pages/pipes/index/index',
    };
  },
});
