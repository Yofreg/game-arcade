const S = require('../../../utils/snake.js');
const Safe = require('../../../utils/safe.js');

const MODES = [
  {
    key: 'classic',
    name: S.MODE_NAMES.classic,
    badge: '穿墙',
    desc: '撞墙从另一边出来，1000 分过关。',
  },
  {
    key: 'casual',
    name: S.MODE_NAMES.casual,
    badge: '15 根柱子',
    desc: '穿墙 + 棋盘里 15 根柱子，碰到就结束。',
  },
  {
    key: 'endless',
    name: S.MODE_NAMES.endless,
    badge: '无上限',
    desc: '同经典，但没有分数上限，比谁撑得久。',
  },
];

const SPEED_OPTIONS = [
  { label: '1.0×', value: 1, note: '1 秒一格' },
  { label: '1.2×', value: 1.2, note: '稍快' },
  { label: '1.5×', value: 1.5, note: '较快' },
  { label: '2.0×', value: 2, note: '飞快' },
];

const SPEED_VALUES = SPEED_OPTIONS.map(function (s) {
  return s.value;
});

const STORAGE_MODE = 'snake_last_mode';
const STORAGE_SPEED = 'snake_last_speed';

function bestKey(mode, speed) {
  return 'snake_best_v1_' + mode + '_' + speed;
}

function isMode(mode) {
  return !!MODES.filter(function (m) {
    return m.key === mode;
  }).length;
}

Page({
  data: {
    modes: MODES,
    speedOptions: SPEED_OPTIONS,
    mode: 'classic',
    modeName: '经典模式',
    modeHint: S.MODE_HINTS.classic,
    speed: 1,
    speedText: '1.0',
    moveText: '1000',
    best: 0,
    scoreTarget: S.WIN_SCORE,
    capRight: 100,
    narrow: false,
  },

  onLoad() {
    let mode = 'classic';
    let speed = 1;
    try {
      const savedMode = wx.getStorageSync(STORAGE_MODE);
      const savedSpeed = Number(wx.getStorageSync(STORAGE_SPEED));
      if (isMode(savedMode)) mode = savedMode;
      if (SPEED_VALUES.indexOf(savedSpeed) >= 0) speed = savedSpeed;
    } catch (err) {
      mode = 'classic';
      speed = 1;
    }
    const cap = Safe.capsule();
    this.setData({ mode: mode, speed: speed, capRight: cap.padRight, narrow: cap.width < 620 });
    this.refreshBest(mode, speed);
  },

  // 从游戏页返回时最高分可能变了，重新读一次
  onShow() {
    if (this.loaded) this.refreshBest(this.data.mode, this.data.speed);
  },

  refreshBest(mode, speed) {
    let best = 0;
    try {
      best = Number(wx.getStorageSync(bestKey(mode, speed)) || 0);
    } catch (err) {
      best = 0;
    }
    const target = MODES.filter((m) => m.key === mode)[0];
    this.setData({
      best: best,
      modeName: target ? target.name : '经典模式',
      modeHint: S.MODE_HINTS[mode] || '',
      speedText: Number(speed).toFixed(1),
      moveText: String(S.interval(speed)),
    });
    this.loaded = true;
  },

  pickMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!mode || mode === this.data.mode) return;
    this.setData({ mode: mode });
    try {
      wx.setStorageSync(STORAGE_MODE, mode);
    } catch (err) {
      /* 存储失败不影响游戏 */
    }
    this.refreshBest(mode, this.data.speed);
  },

  pickSpeed(event) {
    const speed = Number(event.currentTarget.dataset.speed);
    if (!speed || speed === this.data.speed) return;
    this.setData({ speed: speed });
    try {
      wx.setStorageSync(STORAGE_SPEED, speed);
    } catch (err) {
      /* 存储失败不影响游戏 */
    }
    this.refreshBest(this.data.mode, speed);
  },

  startGame() {
    wx.navigateTo({
      url: '/pages/snake/game/game?mode=' + this.data.mode + '&speed=' + this.data.speed,
    });
  },

  goHome() {
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/home/home' });
      },
    });
  },

  goStats() {
    wx.navigateTo({ url: '/pages/snake/stats/stats' });
  },

  goRank() {
    wx.navigateTo({ url: '/pages/snake/rank/rank' });
  },

  onShareAppMessage() {
    return {
      title: '贪吃蛇 20 × 20，五色种子冲向 1000 分',
      path: '/pages/snake/index/index',
    };
  },
});
