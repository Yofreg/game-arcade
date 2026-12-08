const Safe = require('../../../utils/safe.js');
const Pulse = require('../../../utils/pulse.js');

const STORAGE_BEST = 'pulse_best_v1';

const MODES = Pulse.MODE_ORDER.map(function (key) {
  const m = Pulse.MODES[key];
  return { key: m.key, name: m.name, badge: m.badge, desc: m.desc, meta: m.meta };
});

// 左侧示意图：四条轨 + 四个落下来的音符 + 一条判定线（坐标写死，宽 66 高 46）
function demoNote(lane, top, gold) {
  const w = 13;
  return {
    style: 'left:' + (2 + lane * 16) + 'px;top:' + top + 'px;width:' + w + 'px;',
    gold: !!gold,
  };
}

const DEMO_NOTES = [demoNote(0, 6, false), demoNote(2, 16, true), demoNote(1, 30, false), demoNote(3, 36, false)];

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
    grade: (one && one.grade) || '',
  };
}

Page({
  data: {
    modes: MODES,
    mode: 'normal',
    modeLabel: '标准',
    bestScore: '—',
    bestGrade: '—',
    hasBest: false,
    demoNotes: DEMO_NOTES,
    capRight: 100,
    narrow: false,
  },

  onLoad(query) {
    const cap = Safe.capsule();
    const mode = Pulse.MODES[query && query.mode] ? query.mode : 'normal';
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
      modeLabel: Pulse.modeOf(mode).name,
      bestScore: best.score > 0 ? best.score : '—',
      bestGrade: best.grade || '—',
      hasBest: best.score > 0,
    });
  },

  pickMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!Pulse.MODES[mode] || mode === this.data.mode) return;
    this.refresh(mode);
  },

  startGame() {
    wx.navigateTo({ url: '/pages/pulse/game/game?mode=' + this.data.mode });
  },

  goRank() {
    wx.navigateTo({ url: '/pages/pulse/rank/rank?mode=' + this.data.mode });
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
      title: '脉冲节拍：四轨音游，你能打出几个 Perfect？',
      path: '/pages/pulse/index/index',
    };
  },
});
