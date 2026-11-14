const M = require('../../../utils/minesweeper.js');
const Safe = require('../../../utils/safe.js');

const MODES = M.MODE_ORDER.map(function (key) {
  const info = M.MODES[key];
  return {
    key: key,
    name: info.name,
    badge: info.label,
    desc: info.desc,
    mines: info.mines,
    cells: info.size * info.size,
  };
});

const STORAGE_MODE = 'minesweeper_last_mode';

function isMode(mode) {
  return !!M.MODES[mode];
}

function bestKey(mode) {
  return 'minesweeper_best_v1_' + mode;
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

// 迷你示意盘：数字、旗、空格各来几个
const MINI = ['1', '', '⚑', '2', '1', '', '', '2', '1'];

Page({
  data: {
    modes: MODES,
    mode: 'easy',
    modeName: '初级',
    modeLabel: '9 × 9',
    modeMines: 10,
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
    const info = M.modeInfo(mode);
    const best = readBest(mode);
    this.setData({
      modeName: info.name,
      modeLabel: info.label,
      modeMines: info.mines,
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
    wx.navigateTo({ url: '/pages/minesweeper/game/game?mode=' + this.data.mode });
  },

  goRank() {
    // 扫雷有自己的榜单页与自己的表（minesweeper_rank），不再共用一个通用榜单
    wx.navigateTo({ url: '/pages/minesweeper/rank/rank?mode=' + this.data.mode });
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
      title: '扫雷：9×9 / 12×12 / 16×16 三档，第一次点开一定不是雷',
      path: '/pages/minesweeper/index/index',
    };
  },
});
