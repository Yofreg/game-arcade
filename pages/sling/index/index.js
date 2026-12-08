const Safe = require('../../../utils/safe.js');
const Sling = require('../../../utils/sling.js');

const STORAGE_BEST = 'sling_best_v1';

const MODES = Sling.MODE_ORDER.map(function (key) {
  const m = Sling.MODES[key];
  return { key: m.key, name: m.name, badge: m.badge, desc: m.desc, meta: m.meta };
});

// 左侧示意图：弹弓 + 一颗球 + 三只箱子 + 一颗水晶（坐标写死，66 × 46）
const DEMO_BLOCKS = [
  { cls: 'wood', style: 'left:38px;top:30px;width:12px;height:8px;' },
  { cls: 'stone', style: 'left:38px;top:22px;width:12px;height:8px;' },
  { cls: 'wood', style: 'left:50px;top:30px;width:12px;height:8px;' },
];
const DEMO_TARGET = 'left:49px;top:14px;width:9px;height:9px;';
const DEMO_BALL = 'left:12px;top:20px;width:7px;height:7px;';
const DEMO_POSTS = [
  { style: 'left:9px;top:24px;height:14px;' },
  { style: 'left:17px;top:24px;height:14px;' },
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
    demoBlocks: DEMO_BLOCKS,
    demoTarget: DEMO_TARGET,
    demoBall: DEMO_BALL,
    demoPosts: DEMO_POSTS,
    capRight: 100,
    narrow: false,
  },

  onLoad(query) {
    const cap = Safe.capsule();
    const mode = Sling.MODES[query && query.mode] ? query.mode : 'normal';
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
      modeLabel: Sling.modeOf(mode).name,
      bestScore: best.score > 0 ? best.score : '—',
      bestLevel: best.level > 0 ? '第 ' + best.level + ' 关' : '—',
      hasBest: best.score > 0,
    });
  },

  pickMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!Sling.MODES[mode] || mode === this.data.mode) return;
    this.refresh(mode);
  },

  startGame() {
    wx.navigateTo({ url: '/pages/sling/game/game?mode=' + this.data.mode });
  },

  goRank() {
    wx.navigateTo({ url: '/pages/sling/rank/rank?mode=' + this.data.mode });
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
      title: '弹弓攻城：一球砸塌一座塔',
      path: '/pages/sling/index/index',
    };
  },
});
