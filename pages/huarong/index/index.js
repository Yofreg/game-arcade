const C = require('../../../utils/huarong.js');
const Safe = require('../../../utils/safe.js');

const MODES = C.MODE_ORDER.map(function (key) {
  const info = C.MODES[key];
  return {
    key: key,
    name: info.name,
    badge: info.label,
    desc: info.desc,
    max: info.max,
  };
});

const STORAGE_MODE = 'huarong_last_mode';

function isMode(mode) {
  return !!C.MODES[mode];
}

function bestKey(mode) {
  return 'huarong_best_v2_' + mode;
}

function readBest(mode) {
  let raw = null;
  try {
    raw = wx.getStorageSync(bestKey(mode));
  } catch (err) {
    raw = null;
  }
  if (!raw || typeof raw !== 'object') return { steps: 0, timeMs: 0 };
  return {
    steps: Math.max(0, Math.round(Number(raw.steps) || 0)),
    timeMs: Math.max(0, Math.round(Number(raw.timeMs) || 0)),
  };
}

function timeText(ms) {
  if (!ms) return '—';
  const total = Math.floor(ms / 1000);
  const pad = function (n) {
    return n < 10 ? '0' + n : '' + n;
  };
  return pad(Math.floor(total / 60)) + ':' + pad(total % 60);
}

Page({
  data: {
    modes: MODES,
    mode: 'easy',
    modeName: '简单模式',
    modeLabel: '3 × 3',
    modeMax: 8,
    bestSteps: 0,
    bestTime: '—',
    hasBest: false,
    capRight: 100,
    narrow: false,
  },

  onLoad() {
    let mode = 'easy';
    try {
      const saved = wx.getStorageSync(STORAGE_MODE);
      if (isMode(saved)) mode = saved;
    } catch (err) {
      mode = 'easy';
    }
    const cap = Safe.capsule();
    this.setData({ mode: mode, capRight: cap.padRight, narrow: cap.width < 620 });
    this.refreshBest(mode);
  },

  refreshBest(mode) {
    const info = C.modeInfo(mode);
    const best = readBest(mode);
    this.setData({
      modeName: info.name,
      modeLabel: info.label,
      modeMax: info.max,
      bestSteps: best.steps,
      bestTime: timeText(best.timeMs),
      hasBest: best.steps > 0 || best.timeMs > 0,
    });
  },

  pickMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!isMode(mode) || mode === this.data.mode) return;
    this.setData({ mode: mode });
    try {
      wx.setStorageSync(STORAGE_MODE, mode);
    } catch (err) {
      /* 存储失败不影响游戏 */
    }
    this.refreshBest(mode);
  },

  startGame() {
    wx.navigateTo({
      url: '/pages/huarong/game/game?mode=' + this.data.mode,
    });
  },

  goRank() {
    wx.navigateTo({
      url: '/pages/huarong/rank/rank?mode=' + this.data.mode,
    });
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
      title: '数字华容道：3×3 / 4×4 / 5×5 / 6×6 四档，比步数也比用时',
      path: '/pages/huarong/index/index',
    };
  },
});
