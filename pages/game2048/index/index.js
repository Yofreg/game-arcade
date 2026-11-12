const G = require('../../../utils/game2048.js');
const Stats = require('../../../utils/game2048Stats.js');
const Safe = require('../../../utils/safe.js');

const STORAGE_MODE = 'game2048_last_mode';

function isMode(mode) {
  return !!G.MODES[mode];
}

Page({
  data: {
    modes: [],
    mode: 'easy',
    modeName: '简单模式',
    modeLabel: '1024',
    modeDesc: '合出 1024 通关',
    bestScore: 0,
    bestMax: 0,
    hasBest: false,
    myRows: [],
    myTotal: 0,
    globalTotal: 0,
    statSource: '',
    statSourceText: '读取中…',
    statError: '',
    capRight: 100,
    narrow: false,
  },

  onLoad() {
    let mode = 'easy';
    try {
      const saved = wx.getStorageSync(STORAGE_MODE);
      if (isMode(saved)) mode = saved;
    } catch (err) {
      mode = 'easy';
    }
    const cap = Safe.capsule();
    this.setData({ capRight: cap.padRight, narrow: cap.width < 620 });
    this.pick(mode, true);
    this.refreshLocal();
    this.refreshGlobal();
  },

  // 从对局页回来时刷新：刚通关的数字要立刻体现
  onShow() {
    if (!this.onceShown) {
      this.onceShown = true;
      return;
    }
    this.refreshLocal();
    this.refreshGlobal();
  },

  // 切换模式（不写存储），preferKeep 为 true 时不覆盖当前选中
  pick(mode, isInit) {
    const key = G.modeOf(mode);
    const info = G.MODES[key];
    if (!isInit && key === this.data.mode) return;
    this.setData({
      mode: key,
      modeName: info.name,
      modeLabel: info.label,
      modeDesc: info.desc,
    });
  },

  // 本机：个人最佳 + 各模式通关次数
  refreshLocal() {
    const counts = Stats.countsOf();
    const best = Stats.bestOf(this.data.mode);
    const rows = G.MODE_ORDER.map(function (key) {
      return { key: key, name: G.MODES[key].name, label: G.MODES[key].label, n: counts[key] || 0 };
    });
    let total = 0;
    rows.forEach(function (r) {
      total += r.n;
    });
    this.myCounts = counts;
    this.setData({
      myRows: rows,
      myTotal: total,
      bestScore: best.score || 0,
      bestMax: best.max || 0,
      hasBest: (best.score || 0) > 0 || (best.max || 0) > 0,
      modes: this.buildModes(this.globalCounts || null, counts),
    });
  },

  buildModes(globalCounts, counts) {
    const mine = counts || this.myCounts || {};
    return G.MODE_ORDER.map(function (key) {
      const info = G.MODES[key];
      return {
        key: key,
        name: info.name,
        badge: info.label,
        desc: info.desc,
        target: info.target,
        global: globalCounts ? globalCounts[key] || 0 : 0,
        my: mine[key] || 0,
      };
    });
  },

  // 全服：一次聚合拿三种模式的通关数；失败就退回本机并说明原因
  refreshGlobal() {
    const self = this;
    this.setData({ statSourceText: '读取中…' });
    Stats.fetchGlobal().then(function (res) {
      if (!res) {
        self.globalCounts = null;
        self.setData({
          globalTotal: 0,
          statSource: 'local',
          statSourceText: '本机统计 · ' + (Stats.lastErrorText() || '未连接云开发'),
          statError: Stats.lastErrorText(),
          modes: self.buildModes(null, self.myCounts),
        });
        return;
      }
      self.globalCounts = res.counts;
      self.setData({
        globalTotal: res.total,
        statSource: 'cloud',
        statSourceText: '全服统计 · 全部玩家',
        statError: '',
        modes: self.buildModes(res.counts, self.myCounts),
      });
    });
  },

  pickMode(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!isMode(mode) || mode === this.data.mode) return;
    this.pick(mode, false);
    try {
      wx.setStorageSync(STORAGE_MODE, mode);
    } catch (err) {
      /* 存储失败不影响游戏 */
    }
    this.refreshLocal();
  },

  startGame() {
    wx.navigateTo({
      url: '/pages/game2048/game/game?mode=' + this.data.mode,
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
      title: '数字合成：1024 / 2048 / 4096 三档，看谁先合出来',
      path: '/pages/game2048/index/index',
    };
  },
});
