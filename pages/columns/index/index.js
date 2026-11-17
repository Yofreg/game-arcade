const Safe = require('../../../utils/safe.js');

const MODES = [
  {
    key: 'classic',
    name: '经典模式',
    badge: '空盘',
    desc: '空棋盘开局，每次两颗一组往下掉。',
  },
  {
    key: 'fun',
    name: '娱乐模式',
    badge: '15 颗',
    desc: '下方先撒 15 颗宝石，开局就能消。',
  },
  {
    key: 'crazy',
    name: '疯狂模式',
    badge: '10 块石',
    desc: '底部 10 行撒 10 块石头，挡路消不掉。',
  },
];

const SPEED_OPTIONS = [
  { label: '1.0×', value: 1, note: '正常 1 秒' },
  { label: '1.2×', value: 1.2, note: '稍快' },
  { label: '1.5×', value: 1.5, note: '较快' },
  { label: '2.0×', value: 2, note: '飞快' },
];

const SPEED_VALUES = SPEED_OPTIONS.map(function (s) {
  return s.value;
});

const STORAGE_MODE = 'columns_last_mode';
const STORAGE_SPEED = 'columns_last_speed';

function bestKey(mode, speed) {
  return 'columns_best_v1_' + mode + '_' + speed;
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
    speed: 1,
    speedText: '1.0',
    best: 0,
    capRight: 100,
    narrow: false,
  },

  onLoad() {
    let mode = 'classic';
    let speed = 1;
    try {
      const savedMode = wx.getStorageSync(STORAGE_MODE);
      const savedSpeed = wx.getStorageSync(STORAGE_SPEED);
      if (isMode(savedMode)) mode = savedMode;
      if (SPEED_VALUES.indexOf(Number(savedSpeed)) >= 0) speed = Number(savedSpeed);
    } catch (err) {
      mode = 'classic';
      speed = 1;
    }
    const cap = Safe.capsule();
    this.setData({ mode: mode, speed: speed, capRight: cap.padRight, narrow: cap.width < 620 });
    this.refreshBest(mode, speed);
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
      speedText: Number(speed).toFixed(1),
    });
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

  goRank() {
    wx.navigateTo({
      url: '/pages/columns/rank/rank?mode=' + this.data.mode,
    });
  },

  startGame() {
    wx.navigateTo({
      url: '/pages/columns/game/game?mode=' + this.data.mode + '&speed=' + this.data.speed,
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
      title: '宝石方块 20×12，两颗一组往下掉，三颗同色就能消；彩虹可补位，但每段至少 2 颗真色',
      path: '/pages/columns/index/index',
    };
  },
});
