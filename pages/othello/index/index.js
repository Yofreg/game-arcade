const O = require('../../../utils/othello.js');
const Safe = require('../../../utils/safe.js');

const MODES = [
  {
    key: 'ai',
    name: '人机对战',
    badge: 'AI 三档',
    desc: '和电脑下，难度从随手到难缠。',
    hint: '选难度和我执的颜色，电脑会自己应手。',
    start: '开始对战',
  },
  {
    key: 'local',
    name: '同屏双人',
    badge: '一台手机',
    desc: '两人轮流点，面对面来一盘。',
    hint: '黑先行，两人共用这一块棋盘轮流落子。',
    start: '开始对局',
  },
  {
    key: 'online',
    name: '联机对战',
    badge: '房间号',
    desc: '建房给对手房间号，或输号加入。',
    hint: '需要云开发；建房后把 4 位房间号告诉对手。',
    start: '进入联机',
  },
];

const LEVELS = O.LEVEL_ORDER.map(function (key) {
  return O.LEVELS[key];
});

const COLORS = [
  { value: O.BLACK, label: '执黑', note: '先行' },
  { value: O.WHITE, label: '执白', note: '后行' },
];

const STORAGE_MODE = 'othello_last_mode';
const STORAGE_LEVEL = 'othello_last_level';
const STORAGE_COLOR = 'othello_last_color';

function modeOf(key) {
  return MODES.filter(function (m) {
    return m.key === key;
  })[0];
}

Page({
  data: {
    modes: MODES,
    levels: LEVELS,
    colors: COLORS,
    mode: 'ai',
    modeName: '人机对战',
    level: 'normal',
    levelName: '普通',
    color: O.BLACK,
    colorLabel: '执黑',
    startText: '开始对战',
    hintText: '',
    subText: '',
    capRight: 100,
    narrow: false,
  },

  onLoad() {
    let mode = 'ai';
    let level = 'normal';
    let color = O.BLACK;

    try {
      const savedMode = wx.getStorageSync(STORAGE_MODE);
      const savedLevel = wx.getStorageSync(STORAGE_LEVEL);
      const savedColor = Number(wx.getStorageSync(STORAGE_COLOR));
      if (modeOf(savedMode)) mode = savedMode;
      if (LEVELS.filter(function (l) { return l.key === savedLevel; }).length) level = savedLevel;
      if (savedColor === O.BLACK || savedColor === O.WHITE) color = savedColor;
    } catch (err) {
      /* 存储读失败就用默认值 */
    }

    const cap = Safe.capsule();
    this.setData({ capRight: cap.padRight, narrow: cap.width < 620 });
    this.apply(mode, level, color);
  },

  apply(mode, level, color) {
    const target = modeOf(mode) || MODES[0];
    const lv = O.LEVELS[level] || O.LEVELS.normal;
    let subText = '';
    if (target.key === 'ai') {
      subText = lv.name + ' · ' + (color === O.WHITE ? '你执白，AI 先手' : '你执黑，你先手');
    } else if (target.key === 'local') {
      subText = '双人轮流，黑棋先行';
    } else {
      subText = '创建或加入房间，与好友对下';
    }

    this.setData({
      mode: target.key,
      modeName: target.name,
      level: lv.key,
      levelName: lv.name,
      color: color,
      colorLabel: color === O.WHITE ? '执白' : '执黑',
      startText: target.start,
      hintText: target.hint,
      subText: subText,
    });
    this.ready = true;
  },

  pickMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!mode || mode === this.data.mode) return;
    this.apply(mode, this.data.level, this.data.color);
    this.remember(STORAGE_MODE, mode);
  },

  pickLevel(event) {
    const level = event.currentTarget.dataset.level;
    if (!level || level === this.data.level) return;
    this.apply(this.data.mode, level, this.data.color);
    this.remember(STORAGE_LEVEL, level);
  },

  pickColor(event) {
    const color = Number(event.currentTarget.dataset.color);
    if (!color || color === this.data.color) return;
    this.apply(this.data.mode, this.data.level, color);
    this.remember(STORAGE_COLOR, color);
  },

  remember(key, value) {
    try {
      wx.setStorageSync(key, value);
    } catch (err) {
      /* 存不下不影响本局 */
    }
  },

  startGame() {
    const mode = this.data.mode;
    if (mode === 'online') {
      wx.navigateTo({ url: '/pages/othello/room/room' });
      return;
    }
    let url = '/pages/othello/game/game?mode=' + mode;
    if (mode === 'ai') url += '&level=' + this.data.level + '&color=' + this.data.color;
    wx.navigateTo({ url: url });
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
      title: '黑白棋 8×8：夹住就翻，来下一盘',
      path: '/pages/othello/index/index',
    };
  },
});
