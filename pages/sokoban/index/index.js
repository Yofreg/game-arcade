const Safe = require('../../../utils/safe.js');
const Sokoban = require('../../../utils/sokoban.js');

const STORAGE = 'sokoban_progress_v1';

// 每档存一个「已通关到第几关」，选关页直接读它
function readProgress() {
  try {
    const raw = wx.getStorageSync(STORAGE);
    return raw && typeof raw === 'object' ? raw : {};
  } catch (err) {
    return {};
  }
}

function clearedOf(pack) {
  const one = readProgress()[pack];
  const n = Math.max(0, Math.min(Sokoban.levelCount(pack), Math.round(Number(one && one.cleared) || 0)));
  return n;
}

Page({
  data: {
    modes: [],
    mode: 'easy',
    modeLabel: '入门',
    nextLevel: 1,
    total: 10,
    cleared: 0,
    capRight: 100,
    narrow: false,
  },

  onLoad(query) {
    const cap = Safe.capsule();
    const mode = Sokoban.PACKS[query && query.mode] ? query.mode : 'easy';
    this.setData({ capRight: cap.padRight, narrow: cap.width < 620 });
    this.refresh(mode);
  },

  onShow() {
    this.refresh(this.data.mode);
  },

  refresh(mode) {
    const modes = Sokoban.MODE_ORDER.map(function (key) {
      const m = Sokoban.PACKS[key];
      const total = Sokoban.levelCount(key);
      const cleared = clearedOf(key);
      return {
        key: m.key,
        name: m.name,
        badge: m.badge,
        desc: m.desc,
        meta: m.meta,
        total: total,
        cleared: cleared,
        progress: cleared + ' / ' + total,
        done: cleared >= total,
      };
    });
    const cleared = clearedOf(mode);
    const total = Sokoban.levelCount(mode);
    this.setData({
      modes: modes,
      mode: mode,
      modeLabel: Sokoban.packOf(mode).name,
      cleared: cleared,
      total: total,
      nextLevel: Math.min(total, cleared + 1),
    });
  },

  pickMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!Sokoban.PACKS[mode] || mode === this.data.mode) return;
    this.refresh(mode);
  },

  startGame() {
    const level = Math.max(1, this.data.nextLevel);
    wx.navigateTo({ url: '/pages/sokoban/game/game?pack=' + this.data.mode + '&level=' + level });
  },

  goRank() {
    wx.navigateTo({ url: '/pages/sokoban/rank/rank?mode=' + this.data.mode });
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
      title: '推箱子：30 关，从 2 个箱子推到 4 个',
      path: '/pages/sokoban/index/index',
    };
  },
});
