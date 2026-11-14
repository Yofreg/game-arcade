const Safe = require('../../../utils/safe.js');
const Sudoku = require('../../../utils/sudoku.js');

const STORAGE_BEST = 'sudoku_best_v1';

const MODES = Sudoku.MODE_ORDER.map(function (key) {
  const m = Sudoku.MODES[key];
  return { key: m.key, name: m.name, badge: m.badge, desc: m.desc, meta: m.meta };
});

// 左侧示意：一个已填好的 4×4 盘面挖掉几格（数字是 1~4 的合法解）
const DEMO_VALUES = [1, 0, 0, 4, 0, 4, 1, 0, 4, 1, 0, 0, 0, 0, 4, 1];
const DEMO_CELLS = DEMO_VALUES.map(function (v, i) {
  const r = Math.floor(i / 4);
  const c = i % 4;
  return {
    i: i,
    v: v,
    empty: !v,
    // 2×2 宫的边界画粗线（最后一列 / 最后一行不画）
    thickR: (c + 1) % 2 === 0 && c !== 3,
    thickB: (r + 1) % 2 === 0 && r !== 3,
  };
});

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
    mistakes: Math.max(0, Math.round(Number(one && one.mistakes) || 0)),
  };
}

function fmt(ms) {
  const total = Math.floor((ms || 0) / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return (m < 10 ? '0' + m : String(m)) + ':' + (s < 10 ? '0' + s : String(s));
}

Page({
  data: {
    modes: MODES,
    mode: 'hard',
    modeLabel: '经典',
    bestTime: '—',
    bestMistakes: '—',
    hasBest: false,
    demoCells: DEMO_CELLS,
    capRight: 100,
    narrow: false,
  },

  onLoad(query) {
    const cap = Safe.capsule();
    const mode = Sudoku.MODES[query && query.mode] ? query.mode : 'hard';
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
      modeLabel: Sudoku.modeOf(mode).name,
      bestTime: best.timeMs > 0 ? fmt(best.timeMs) : '—',
      bestMistakes: best.timeMs > 0 ? best.mistakes + ' 次' : '—',
      hasBest: best.timeMs > 0,
    });
  },

  pickMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!Sudoku.MODES[mode] || mode === this.data.mode) return;
    this.refresh(mode);
  },

  startGame() {
    wx.navigateTo({ url: '/pages/sudoku/game/game?mode=' + this.data.mode });
  },

  goRank() {
    wx.navigateTo({ url: '/pages/sudoku/rank/rank?mode=' + this.data.mode });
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
      title: '数独：4×4 到 9×9，每道题都只有一个答案',
      path: '/pages/sudoku/index/index',
    };
  },
});
