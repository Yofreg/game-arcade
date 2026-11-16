const Z = require('../../../utils/maze.js');
const Safe = require('../../../utils/safe.js');

const MODES = Z.MODE_ORDER.map(function (key) {
  const info = Z.MODES[key];
  const cells = info.size * info.size;
  return {
    key: key,
    name: info.name,
    badge: info.label,
    desc: info.desc,
    cells: cells,
    relics: info.relics,
  };
});

const STORAGE_MODE = 'maze_last_mode';

// 3 × 3 迷你示意：一条 L 形通路，终点在右下
const MINI = [
  { cls: 'mini-path' },
  { cls: 'mini-path' },
  { cls: '' },
  { cls: '' },
  { cls: 'mini-path' },
  { cls: '' },
  { cls: '' },
  { cls: 'mini-path' },
  { cls: 'mini-path mini-goal' },
];

function isMode(mode) {
  return !!Z.MODES[mode];
}

function bestKey(mode) {
  return 'maze_best_v2_' + mode;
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
    modeName: '简单',
    modeLabel: '9 × 9',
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
    const info = Z.modeInfo(mode);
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
    wx.navigateTo({ url: '/pages/maze/game/game?mode=' + this.data.mode });
  },

  goRank() {
    // 迷宫有自己的榜单页与自己的表（maze_rank）
    wx.navigateTo({ url: '/pages/maze/rank/rank?mode=' + this.data.mode });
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
      title: '迷宫：三档尺寸，先找齐符文才能出去，视野只有两格',
      path: '/pages/maze/index/index',
    };
  },
});
