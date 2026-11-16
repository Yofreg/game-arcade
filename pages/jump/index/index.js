const Jump = require('../../../utils/jump.js');
const Safe = require('../../../utils/safe.js');

const STORAGE_MODE = 'jump_last_mode';
const BEST_PREFIX = 'jump_best_v2_';

// 三种模式：只影响命数 / 进度条 / 板长收窄，计分口径完全一样
const MODES = Jump.MODE_ORDER.map(function (key) {
  const info = Jump.MODES[key];
  return {
    key: key,
    name: info.name,
    short: info.short,
    badge: info.badge,
    desc: info.desc,
  };
});

// 四条得分线（同一套口径，三个模式共用）
const CHIPS = [
  { key: 'perfect', v: '50', k: '≤0.01s', cls: 'chip-p' },
  { key: 'great', v: '30', k: '≤0.10s', cls: 'chip-g' },
  { key: 'good', v: '20', k: '≤0.25s', cls: 'chip-o' },
  { key: 'ok', v: '10', k: '其余没掉', cls: 'chip-o2' },
];

function bestKey(mode) {
  return BEST_PREFIX + Jump.modeOf(mode);
}

function readBest(mode) {
  let raw = null;
  try {
    raw = wx.getStorageSync(bestKey(mode));
  } catch (err) {
    raw = null;
  }
  if (!raw || typeof raw !== 'object') return { score: 0, jumps: 0 };
  return {
    score: Math.max(0, Math.round(Number(raw.score) || 0)),
    jumps: Math.max(0, Math.round(Number(raw.jumps) || 0)),
  };
}

Page({
  data: {
    modes: MODES,
    mode: 'classic',
    modeName: '经典模式',
    modeBadge: '一命',
    modeDesc: '一命制，一次踩空就结束',
    chips: CHIPS,
    modeBest: [],
    bestScore: 0,
    bestJumps: 0,
    hasBest: false,
    holdMin: '1.00',
    holdMax: '5.00',
    plateMin: '0.60',
    plateMax: '1.20',
    capRight: 100,
    narrow: false,
  },

  onLoad() {
    const cap = Safe.capsule();
    let mode = 'classic';
    try {
      const saved = wx.getStorageSync(STORAGE_MODE);
      if (Jump.MODES[saved]) mode = saved;
    } catch (err) {
      mode = 'classic';
    }
    this.setData({ mode: mode, capRight: cap.padRight, narrow: cap.width < 620 });
    this.refreshBest(mode);
  },

  // 从对局页返回时刷新一下当前模式的最佳成绩
  onShow() {
    this.refreshBest(this.data.mode);
  },

  refreshBest(mode) {
    const info = Jump.modeInfo(mode);
    const best = readBest(mode);
    // 三个模式的纪录一起摆出来：不用来回切模式才看得到自己哪档更强
    const modeBest = Jump.MODE_ORDER.map(function (key) {
      const each = Jump.MODES[key];
      const b = readBest(key);
      return {
        key: key,
        short: each.short,
        badge: each.badge,
        score: b.score,
        jumps: b.jumps,
        has: b.score > 0,
      };
    });
    this.setData({
      mode: mode,
      modeName: info.name,
      modeBadge: info.badge,
      modeDesc: info.desc,
      modeBest: modeBest,
      bestScore: best.score,
      bestJumps: best.jumps,
      hasBest: best.score > 0,
    });
  },

  pickMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!Jump.MODES[mode] || mode === this.data.mode) return;
    try {
      wx.setStorageSync(STORAGE_MODE, mode);
    } catch (err) {
      /* 存不进去不影响游戏 */
    }
    this.refreshBest(mode);
  },

  startGame() {
    wx.navigateTo({ url: '/pages/jump/game/game?mode=' + this.data.mode });
  },

  goRank() {
    wx.navigateTo({ url: '/pages/jump/rank/rank?mode=' + this.data.mode });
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
      title: '跳一跳：按住 1~5 秒再松手，差 0.01 秒内拿 50 分',
      path: '/pages/jump/index/index',
    };
  },
});
