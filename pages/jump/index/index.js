const Safe = require('../../../utils/safe.js');

const STORAGE_BEST = 'jump_best_v1';

// 三条得分线 + 一条死亡线，跟 utils/jump.js 的常量一一对应
const RULES = [
  { key: 'perfect', score: '30', title: '时间差 ≤ 0.10 秒', desc: '踩在板子正中间', cls: 'rule-p' },
  { key: 'good', score: '20', title: '时间差 ≤ 0.25 秒', desc: '落在板面上，很稳', cls: 'rule-g' },
  { key: 'ok', score: '10', title: '其余没掉下去', desc: '擦着板边站住', cls: 'rule-o' },
  { key: 'dead', score: '掉', title: '时间差 > 板长的一半', desc: '板长 0.60 秒时，就是超过 0.30 秒', cls: 'rule-d' },
];

function readBest() {
  let raw = null;
  try {
    raw = wx.getStorageSync(STORAGE_BEST);
  } catch (err) {
    raw = null;
  }
  if (!raw || typeof raw !== 'object') return { score: 0, jumps: 0 };
  return {
    score: Math.max(0, Math.round(Number(raw.score) || 0)),
    jumps: Math.max(0, Math.round(Number(raw.jumps) || 0)),
  };
}

Page({
  data: {
    rules: RULES,
    bestScore: 0,
    bestJumps: 0,
    hasBest: false,
    holdMin: '1.00',
    holdMax: '6.00',
    plateMin: '0.60',
    plateMax: '1.00',
    capRight: 100,
    narrow: false,
  },

  onLoad() {
    const cap = Safe.capsule();
    const best = readBest();
    this.setData({
      capRight: cap.padRight,
      narrow: cap.width < 620,
      bestScore: best.score,
      bestJumps: best.jumps,
      hasBest: best.score > 0,
    });
  },

  // 从对局页返回时刷新一下最佳成绩
  onShow() {
    const best = readBest();
    this.setData({
      bestScore: best.score,
      bestJumps: best.jumps,
      hasBest: best.score > 0,
    });
  },

  startGame() {
    wx.navigateTo({ url: '/pages/jump/game/game' });
  },

  goRank() {
    wx.navigateTo({ url: '/pages/jump/rank/rank' });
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
      title: '跳一跳：按住 1~6 秒再松手，差 0.10 秒内拿满分',
      path: '/pages/jump/index/index',
    };
  },
});
