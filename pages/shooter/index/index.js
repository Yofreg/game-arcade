const Safe = require('../../../utils/safe.js');
const Shooter = require('../../../utils/shooter.js');

const STORAGE_BEST = 'shooter_best_v1';

const MODES = Shooter.MODE_ORDER.map(function (key) {
  const m = Shooter.MODES[key];
  const n = Shooter.startCardCountOf(key);
  // 第十九版：无尽不要「开局 N 卡」这半句 —— 它的限次卡是开局直接全给（meta 里已经写了）
  const tail = m.endless ? '' : n > 0 ? ' · 送 ' + n + ' 卡' : ' · 无卡';
  return {
    key: m.key,
    name: m.name,
    badge: m.badge,
    desc: m.desc,
    meta: m.meta + tail,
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
    score: Math.max(0, Math.round(Number(one && one.score) || 0)),
    stage: Math.max(0, Math.round(Number(one && one.stage) || 0)),
    cleared: !!(one && one.cleared),
  };
}

Page({
  data: {
    modes: MODES,
    mode: 'assault',
    modeLabel: '突击',
    bestScore: '—',
    bestStage: '—',
    capRight: 100,
    narrow: false,
  },

  onLoad(query) {
    const cap = Safe.capsule();
    const mode = Shooter.MODES[query && query.mode] ? query.mode : 'assault';
    this.setData({ capRight: cap.padRight, narrow: cap.width < 350 });
    this.refresh(mode);
  },

  onShow() {
    this.refresh(this.data.mode);
  },

  refresh(mode) {
    const best = readBest(mode);
    let stage = '—';
    // 无尽没有 16 关上限，最远关卡照实写
    const endless = !!(Shooter.MODES[mode] && Shooter.MODES[mode].endless);
    if (best.cleared) stage = '通关';
    else if (best.stage > 0) stage = '第 ' + (endless ? best.stage : Math.min(Shooter.BOSS_STAGES, best.stage)) + ' 关';
    this.setData({
      mode: mode,
      modeLabel: Shooter.modeOf(mode).name,
      bestScore: best.score > 0 ? best.score : '—',
      bestStage: stage,
    });
  },

  pickMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!Shooter.MODES[mode] || mode === this.data.mode) return;
    this.refresh(mode);
  },

  // 先选难度，再选战机
  startGame() {
    wx.navigateTo({ url: '/pages/shooter/pick/pick?mode=' + this.data.mode });
  },

  // 第十五版：火力测试页（选机型进去，场景里还能改）
  goDps() {
    wx.navigateTo({ url: '/pages/shooter/dps/dps' });
  },

  goRank() {
    wx.navigateTo({ url: '/pages/shooter/rank/rank?mode=' + this.data.mode });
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
      title: '星际射击：四架战机各配僚机，能扛到第几架 BOSS？',
      path: '/pages/shooter/index/index',
    };
  },
});
