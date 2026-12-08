const Safe = require('../../../utils/safe.js');
const Rune = require('../../../utils/rune.js');

const STORAGE_BEST = 'rune_best_v1';

const MODES = Rune.MODE_ORDER.map(function (key) {
  const m = Rune.MODES[key];
  return { key: m.key, name: m.name, badge: m.badge, desc: m.desc, meta: m.meta };
});

// 左侧示意图：敌人血条 + 意图 + 三张手牌（纯静态，只为让人一眼看出「回合制出牌」）
const DEMO_HAND = [
  { cost: 1, name: '打击', kind: 'atk' },
  { cost: 1, name: '格挡', kind: 'blk' },
  { cost: 2, name: '重击', kind: 'atk' },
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
    floor: Math.max(0, Math.round(Number(one && one.floor) || 0)),
  };
}

Page({
  data: {
    modes: MODES,
    mode: 'normal',
    modeLabel: '老练',
    bestScore: '—',
    bestFloor: '—',
    hasBest: false,
    demoHand: DEMO_HAND,
    capRight: 100,
    narrow: false,
  },

  onLoad(query) {
    const cap = Safe.capsule();
    const mode = Rune.MODES[query && query.mode] ? query.mode : 'normal';
    this.setData({ capRight: cap.padRight, narrow: cap.width < 620 });
    this.refresh(mode);
  },

  onShow() {
    this.refresh(this.data.mode);
  },

  refresh(mode) {
    const best = readBest(mode);
    const info = Rune.modeOf(mode);
    this.setData({
      mode: mode,
      modeLabel: info.name,
      bestScore: best.score > 0 ? best.score : '—',
      bestFloor: best.floor > 0 ? best.floor + ' / ' + info.floors : '—',
      hasBest: best.score > 0,
    });
  },

  pickMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!Rune.MODES[mode] || mode === this.data.mode) return;
    this.refresh(mode);
  },

  startGame() {
    wx.navigateTo({ url: '/pages/rune/game/game?mode=' + this.data.mode });
  },

  goRank() {
    wx.navigateTo({ url: '/pages/rune/rank/rank?mode=' + this.data.mode });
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
      title: '符文对决：三张牌一回合，你能爬到塔顶吗？',
      path: '/pages/rune/index/index',
    };
  },
});
