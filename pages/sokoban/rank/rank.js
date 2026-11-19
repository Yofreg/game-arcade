const Arcade = require('../../../utils/arcade.js');
const ScoreRank = require('../../../utils/scoreRank.js');
const Safe = require('../../../utils/safe.js');

const GAME = 'sokoban';
const G = Arcade.gameOf(GAME);
const META = ScoreRank.metaOf(GAME);

function sourceLabel(source, errorText) {
  if (source === 'cloud') return '云端排行 · 全部玩家';
  if (source === 'local') return errorText ? '本机排行 · ' + errorText : '本机排行 · 未连接云开发';
  return '读取中…';
}

Page({
  data: {
    gameName: '推箱子',
    subName: '总步数',
    scoreName: '通关',
    collection: ScoreRank.collectionOf(GAME),
    tabs: [],
    tab: 'easy',
    tabName: '入门',
    tabLabel: '2 箱',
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

    wx.setNavigationBarTitle({ title: G.name + '排行榜' });

    this.setData({
      tab: mode,
      tabName: info.name,
      tabLabel: info.label,
      subName: META.subName,
      scoreName: META.scoreName,
      tabs: Arcade.tabsOf(GAME, {}),
      capRight: Safe.capsule().padRight,
    });

    this.fetchDone();
    this.fetch(mode);
  },

  fetchDone() {
    ScoreRank.fetchDone(GAME, G.order).then((res) => {
      const counts = (res && res.counts) || {};
      let total = 0;
      G.order.forEach(function (key) {
        total += counts[key] || 0;
      });
      this.setData({ done: total, tabs: Arcade.tabsOf(GAME, counts) });
    });
  },

  fetch(mode) {
    if (this.cache[mode]) {
      this.apply(mode, this.cache[mode]);
      return;
    }
    this.setData({ loading: true });
    ScoreRank.fetchRows(GAME, mode).then((res) => {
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
      tabLabel: info.label,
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
      title: '推箱子排行榜：看看全服谁通的关多、步数少',
      path: '/pages/bubble/rank/rank',
    };
  },
});
