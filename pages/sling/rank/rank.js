const Arcade = require('../../../utils/arcade.js');
const ScoreRank = require('../../../utils/scoreRank.js');
const Safe = require('../../../utils/safe.js');

const GAME = 'sling';
const G = Arcade.gameOf(GAME);
const META = ScoreRank.metaOf(GAME);

function sourceLabel(source, errorText) {
  if (source === 'cloud') return '云端排行 · 全部玩家';
  if (source === 'local') return errorText ? '本机排行 · ' + errorText : '本机排行 · 未连接云开发';
  return '读取中…';
}

Page({
  data: {
    gameName: '弹弓攻城',
    subName: '关卡',
    scoreName: '分数',
    collection: ScoreRank.collectionOf(GAME),
    tabs: [],
    tab: 'normal',
    tabName: '标准',
    tabLabel: '4 球 · 3 关',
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
      title: '弹弓攻城排行榜：全服最高分能打穿几关',
      path: '/pages/sling/rank/rank',
    };
  },
});
