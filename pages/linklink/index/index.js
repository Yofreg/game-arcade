const L = require('../../../utils/linklink.js');
const Safe = require('../../../utils/safe.js');

const MODES = L.MODE_ORDER.map(function (key) {
  const info = L.MODES[key];
  return {
    key: key,
    name: info.name,
    badge: info.label,
    desc: info.desc,
    // 石块占掉的格子不放图案，实际对子数要按空出来的格子算
    pairs: (info.cols * info.rows - (info.blocks || 0)) / 2,
  };
});

const STORAGE_MODE = 'linklink_last_mode';

// 3 × 3 迷你示意：几种图案混排，说明「找相同的两个」
const MINI = [
  { s: '●', k: 'k1' },
  { s: '▲', k: 'k2' },
  { s: '■', k: 'k3' },
  { s: '▲', k: 'k2' },
  { s: '●', k: 'k1' },
  { s: '★', k: 'k4' },
  { s: '★', k: 'k4' },
  { s: '■', k: 'k3' },
  { s: '◆', k: 'k5' },
];

function isMode(mode) {
  return !!L.MODES[mode];
}

function bestKey(mode) {
  return 'linklink_best_v2_' + mode;
}

function readBest(mode) {
  let raw = null;
  try {
    raw = wx.getStorageSync(bestKey(mode));
  } catch (err) {
    raw = null;
  }
  if (!raw || typeof raw !== 'object') return { timeMs: 0, steps: 0 };
  return {
    timeMs: Math.max(0, Math.round(Number(raw.timeMs) || 0)),
    steps: Math.max(0, Math.round(Number(raw.steps) || 0)),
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
    modeName: '轻松',
    modeLabel: '6 × 6',
    mini: MINI,
    bestTime: '—',
    bestSteps: 0,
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
    const info = L.modeInfo(mode);
    const best = readBest(mode);
    this.setData({
      modeName: info.name,
      modeLabel: info.label,
      bestTime: timeText(best.timeMs),
      bestSteps: best.steps,
      hasBest: best.timeMs > 0,
    });
  },

  pickMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!isMode(mode) || mode === this.data.mode) return;
    this.setData({ mode: mode });
    try {
      wx.setStorageSync(STORAGE_MODE, mode);
    } catch (err) {
      /* 存不进去不影响游戏 */
    }
    this.refreshBest(mode);
  },

  startGame() {
    wx.navigateTo({ url: '/pages/linklink/game/game?mode=' + this.data.mode });
  },

  goRank() {
    // 连连看有自己的榜单页与自己的表（linklink_rank）
    wx.navigateTo({ url: '/pages/linklink/rank/rank?mode=' + this.data.mode });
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
      title: '连连看：三档棋盘，石块挡路、冰封要连两次，重排只有 3 次',
      path: '/pages/linklink/index/index',
    };
  },
});
