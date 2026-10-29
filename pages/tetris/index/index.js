const Safe = require('../../../utils/safe.js');

const MODES = [
  {
    key: 'classic',
    name: '经典模式',
    badge: '四格',
    desc: '标准 7 种四格方块，随机顺序落下。',
  },
  {
    key: 'casual',
    name: '娱乐模式',
    badge: '3~5 格',
    desc: '3~4 格随机异形，5 格限长条 / 十字 / L / T。',
  },
  {
    key: 'crazy',
    name: '疯狂模式',
    badge: '随机变形',
    desc: '形状同娱乐模式，但 ⟳ 不旋转，直接换个新形状。',
  },
  {
    key: 'funny',
    name: '搞笑模式',
    badge: '反着来',
    desc: '形状同娱乐模式，但方块从底部往上爬，← → 反着走。',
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

const STORAGE_MODE = 'tetris_last_mode';
const STORAGE_SPEED = 'tetris_last_speed';

function bestKey(mode, speed) {
  return 'tetris_best_v2_' + mode + '_' + speed;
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
      url: '/pages/tetris/rank/rank?mode=' + this.data.mode,
    });
  },

  startGame() {
    const mode = this.data.mode;
    const speed = this.data.speed;
    wx.navigateTo({
      url: '/pages/tetris/game/game?mode=' + mode + '&speed=' + speed,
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
      title: '俄罗斯方块 24×15，来比比谁消得多',
      path: '/pages/tetris/index/index',
    };
  },
});
