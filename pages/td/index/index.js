const Safe = require('../../../utils/safe.js');
const Td = require('../../../utils/td.js');

const STORAGE_BEST = 'td_best_v1';

const MODES = Td.MODE_ORDER.map(function (key) {
  const m = Td.MODES[key];
  return { key: m.key, name: m.name, badge: m.badge, desc: m.desc, meta: m.meta };
});

const TOWERS = Td.TOWER_ORDER.map(function (key) {
  const t = Td.TOWERS[key];
  return { key: t.key, name: t.name, cost: t.cost, color: t.color, meta: t.meta, desc: t.desc };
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
    score: Math.max(0, Math.round(Number(one && one.score) || 0)),
    wave: Math.max(0, Math.round(Number(one && one.wave) || 0)),
    cleared: !!(one && one.cleared),
  };
}

Page({
  data: {
    modes: MODES,
    towers: TOWERS,
    mode: 'normal',
    modeLabel: '警戒',
    bestScore: '—',
    bestWave: '—',
    hasBest: false,
    capRight: 100,
    narrow: false,
  },

  onLoad(query) {
    const cap = Safe.capsule();
    const mode = Td.MODES[query && query.mode] ? query.mode : 'normal';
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
      modeLabel: Td.modeOf(mode).name,
      bestScore: best.score > 0 ? best.score : '—',
      bestWave: best.cleared ? '通关' : best.wave > 0 ? '第 ' + best.wave + ' 波' : '—',
      hasBest: best.score > 0,
    });
  },

  pickMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!Td.MODES[mode] || mode === this.data.mode) return;
    this.refresh(mode);
  },

  startGame() {
    wx.navigateTo({ url: '/pages/td/game/game?mode=' + this.data.mode });
  },

  goRank() {
    wx.navigateTo({ url: '/pages/td/rank/rank?mode=' + this.data.mode });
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
      title: '星港塔防：三道弯的航道，拦得住第 15 波吗',
      path: '/pages/td/index/index',
    };
  },
});
