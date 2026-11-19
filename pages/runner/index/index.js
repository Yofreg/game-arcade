const Safe = require('../../../utils/safe.js');
const Runner = require('../../../utils/runner.js');

const STORAGE_BEST = 'runner_best_v1';

const MODES = Runner.MODE_ORDER.map(function (key) {
  const m = Runner.MODES[key];
  return { key: m.key, name: m.name, badge: m.badge, desc: m.desc, meta: m.meta };
});

// 左侧示意图：地面线 + 三个障碍 + 一个小人（坐标写死，宽 66、高 42）
const DEMO = {
  spikes: [{ l: 4 }, { l: 40 }, { l: 56 }],
  blocks: [{ l: 20, t: 22 }],
  hero: { l: 30, t: 18 },
};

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
    meters: Math.max(0, Math.round(Number(one && one.meters) || 0)),
  };
}

Page({
  data: {
    modes: MODES,
    mode: 'normal',
    modeLabel: '标准',
    bestScore: '—',
    bestMeters: '—',
    hasBest: false,
    demo: DEMO,
    capRight: 100,
    narrow: false,
  },

  onLoad(query) {
    const cap = Safe.capsule();
    const mode = Runner.MODES[query && query.mode] ? query.mode : 'normal';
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
      modeLabel: Runner.modeOf(mode).name,
      bestScore: best.score > 0 ? best.score : '—',
      bestMeters: best.meters > 0 ? best.meters + ' 米' : '—',
      hasBest: best.score > 0,
    });
  },

  pickMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!Runner.MODES[mode] || mode === this.data.mode) return;
    this.refresh(mode);
  },

  startGame() {
    wx.navigateTo({ url: '/pages/runner/game/game?mode=' + this.data.mode });
  },

  goRank() {
    wx.navigateTo({ url: '/pages/runner/rank/rank?mode=' + this.data.mode });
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
      title: '跑酷：点一下跳、再点一下二段跳，看你能跑多远',
      path: '/pages/runner/index/index',
    };
  },
});
