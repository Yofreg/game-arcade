const Arcade = require('../../../utils/arcade.js');
const Rank = require('../../../utils/breakoutRank.js');
const Safe = require('../../../utils/safe.js');

const GAME = 'breakout';
const G = Arcade.gameOf(GAME);

function sourceLabel(source, errorText) {
  if (source === 'cloud') return '云端排行 · 全部玩家';
  if (source === 'local') return errorText ? '本机排行 · ' + errorText : '本机排行 · 未连接云开发';
  return '读取中…';
}

Page({
  data: {
    gameName: '打砖块',
    collection: Rank.COLLECTION,
    tabs: [],
    tab: 'easy',
    tabName: '轻松',
    tabLabel: '8 × 4',
    rows: [],
    count: 0,
    top: '',
    done: 0,
    loading: true,
    source: '',
    sourceText: '读取中…',
    cloudError: '',
    capRight: 100,
  },

  onLoad(query) {
    const mode = Arcade.modeOf(GAME, query && query.mode);
    const info = G.modes[mode];

    this.mode = mode;
    this.cache = {};
    this.doneMap = {};

    wx.setNavigationBarTitle({ title: G.name + '排行榜' });

    this.setData({
      tab: mode,
      tabName: info.name,
      tabLabel: info.badge,
      tabs: Arcade.tabsOf(GAME, {}),
      capRight: Safe.capsule().padRight,
    });

    this.fetchDone();
    this.fetch(mode);
  },

  // 一次聚合拿三个难度的局数，切 tab 不必重查
  fetchDone() {
    Rank.fetchDone(G.order).then((res) => {
      const counts = (res && res.counts) || {};
      let total = 0;
      G.order.forEach(function (key) {
        total += counts[key] || 0;
      });
      this.setData({
        done: total,
        tabs: Arcade.tabsOf(GAME, counts),
      });
    });
  },

  fetch(mode) {
    if (this.cache[mode]) {
      this.apply(mode, this.cache[mode]);
      return;
    }
    this.setData({ loading: true });
    Rank.fetchRows(mode).then((res) => {
      this.cache[mode] = res;
      this.apply(mode, res);
    });
  },

  apply(mode, res) {
    const info = G.modes[mode];
    const rows = (res && res.rows) || [];
    const errorText = (res && res.errorText) || '';
    const source = (res && res.source) || '';
    this.setData({
      tab: mode,
      tabName: info.name,
      tabLabel: info.badge,
      rows: rows,
      count: rows.length,
      top: rows.length ? rows[0].scoreText : '',
      loading: false,
      source: source,
      sourceText: sourceLabel(source, errorText),
      cloudError: errorText,
    });
  },

  switchTab(event) {
    const mode = event.currentTarget.dataset.mode;
    // 不能用 Arcade.modeInfo 校验：它对非法值会回退成默认模式，等于「非法也能切」
    if (!G.modes[mode] || mode === this.data.tab) return;
    this.mode = mode;
    this.fetch(mode);
  },

  refresh() {
    this.cache = {};
    this.fetchDone();
    this.fetch(this.data.tab);
  },

  goBack() {
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/home/home' });
      },
    });
  },

  onShareAppMessage() {
    return {
      title: '打砖块排行榜：看看全服最高分打到第几关',
      path: '/pages/breakout/rank/rank',
    };
  },
});
