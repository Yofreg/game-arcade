const Safe = require('../../../utils/safe.js');
const Shooter = require('../../../utils/shooter.js');

const CARDS = Shooter.FIGHTER_ORDER.map(function (key) {
  const f = Shooter.FIGHTERS[key];
  const w = Shooter.WINGS[f.wing];
  return {
    key: f.key,
    name: f.name,
    role: f.role,
    desc: f.desc,
    mainLabel: f.mainLabel,
    wingLabel: f.wingLabel,
    wingName: w.name,
    ultLabel: f.ultLabel,
    shape: f.shape,
  };
});

Page({
  data: {
    cards: CARDS,
    pick: 'A',
    pickName: '疾风',
    pickRole: '快速爆发',
    mode: 'assault',
    modeName: '突击',
    modeBadge: '4 格血',
    capRight: 100,
    narrow: false,
  },

  onLoad(query) {
    const cap = Safe.capsule();
    const mode = Shooter.MODES[query && query.mode] ? query.mode : 'assault';
    const info = Shooter.MODES[mode];
    const pick = Shooter.FIGHTERS[query && query.fighter] ? query.fighter : 'A';
    const f = Shooter.FIGHTERS[pick];
    this.setData({
      capRight: cap.padRight,
      narrow: cap.width < 350,
      mode: mode,
      modeName: info.name,
      modeBadge: info.badge,
      pick: pick,
      pickName: f.name,
      pickRole: f.role,
    });
  },

  pickCard(event) {
    const key = event.currentTarget.dataset.key;
    if (!Shooter.FIGHTERS[key] || key === this.data.pick) return;
    const f = Shooter.FIGHTERS[key];
    this.setData({
      pick: key,
      pickName: f.name,
      pickRole: f.role,
    });
  },

  start() {
    // 第十八版：开局强化卡不在这里选，进对局后开场直接弹三选一
    wx.navigateTo({
      url: '/pages/shooter/game/game?mode=' + this.data.mode + '&fighter=' + this.data.pick,
    });
  },

  goBack() {
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/shooter/index/index' });
      },
    });
  },

  onShareAppMessage() {
    return {
      title: '星际射击：四架战机各配僚机，你选哪一架？',
      path: '/pages/shooter/index/index',
    };
  },
});
