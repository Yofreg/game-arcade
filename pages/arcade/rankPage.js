// 排行榜页的共用骨架工厂。
//
// 每个游戏**各有自己的榜单页**（pages/<game>/rank），各自独立的 route、标题、配色和数据库表；
// 页面里真正一模一样的只有「按难度分 tab + 排序切换 + 前 50 条列表」这套交互，
// 所以把它收在这里，各页只需一行 Page(RankPage.create('minesweeper'))。
//
// 排序维度可配：默认「按用时 / 按步数」，数独只有用时一个维度，
// 传 create('sudoku', { sorts: [{ value: 'time', label: '按用时' }] }) 即可。
//
// 每页只认自己那一个 game，不再从 query 里读 game —— 页面和表都是分开的。

const Arcade = require('../../utils/arcade.js');
const Rank = require('../../utils/arcadeRank.js');
const Safe = require('../../utils/safe.js');

const SORT_OPTIONS = [
  { value: 'time', label: '按用时' },
  { value: 'steps', label: '按步数' },
];

function sourceLabel(source, errorText) {
  if (source === 'cloud') return '云端排行 · 全部玩家';
  if (source === 'local') return errorText ? '本机排行 · ' + errorText : '本机排行 · 未连接云开发';
  return '读取中…';
}

function create(game, options) {
  const g = Arcade.gameOf(game);
  // game 传错是代码写错，不是运行时输入，直接抛出来比默默展示别的榜单好
  if (!g) throw new Error('unknown game: ' + game);

  const opts = options || {};
  const sorts = Array.isArray(opts.sorts) && opts.sorts.length ? opts.sorts : SORT_OPTIONS;
  const firstSort = sorts[0].value;

  const GAME = g.key;
  const COLLECTION = Rank.collectionOf(GAME);
  const firstMode = g.order[0];

  return {
    data: {
      game: GAME,
      gameName: g.name,
      collection: COLLECTION,
      tabs: [],
      tab: firstMode,
      tabName: g.modes[firstMode].name,
      tabLabel: g.modes[firstMode].label,
      sorts: sorts,
      sort: firstSort,
      rows: [],
      top: '',
      count: 0,
      done: 0,
      doneMap: {},
      loading: true,
      failed: false,
      source: '',
      sourceText: '读取中…',
      cloudError: '',
      capRight: 100,
    },

    onLoad(query) {
      const mode = Arcade.modeOf(GAME, query && query.mode);
      const info = g.modes[mode];

      this.game = GAME;
      this.mode = mode;
      this.sort = firstSort;
      this.cache = {};
      this.doneLoaded = false;
      this.doneMap = {};

      this.setData({
        tabs: Arcade.tabsOf(GAME, {}),
        tab: mode,
        tabName: info.name,
        tabLabel: info.label,
        capRight: Safe.capsule().padRight,
      });

      try {
        wx.setNavigationBarTitle({ title: g.name + '排行榜' });
      } catch (err) {
        /* 标题设不上不影响功能 */
      }

      this.fetchDone();
      this.fetch(mode, firstSort);
    },

    // 一次聚合拿全部难度，切 tab 不用重复请求
    fetchDone() {
      Rank.fetchDone(this.game, g.order).then((res) => {
        const counts = res.counts || {};
        let total = 0;
        g.order.forEach(function (key) {
          total += counts[key] || 0;
        });
        this.doneMap = counts;
        this.setData({
          doneMap: counts,
          done: total,
          tabs: Arcade.tabsOf(this.game, counts),
        });
      });
    },

    fetch(mode, sort) {
      const key = mode + '|' + sort;
      const cached = this.cache[key];
      if (cached) {
        this.apply(mode, cached);
        return;
      }
      this.setData({ loading: true, failed: false });
      Rank.fetchRows(this.game, mode, sort).then((res) => {
        this.cache[key] = res;
        this.apply(mode, res);
      });
    },

    apply(mode, res) {
      const info = g.modes[mode];
      const rows = (res && res.rows) || [];
      const sort = this.sort;
      let top = '';
      if (rows.length) top = sort === 'steps' ? rows[0].stepsText : rows[0].timeText;

      const source = (res && res.source) || '';
      const errorText = (res && res.errorText) || '';
      this.setData({
        tab: mode,
        tabName: info.name,
        tabLabel: info.label,
        rows: rows,
        count: rows.length,
        top: top,
        loading: false,
        failed: !!(res && res.failed),
        source: source,
        sourceText: sourceLabel(source, errorText),
        cloudError: errorText,
      });
    },

    switchTab(event) {
      const mode = event.currentTarget.dataset.mode;
      // 注意不能用 Arcade.modeInfo 校验：它对非法值会退回默认模式，
      // 结果就是「非法难度也能切」，随后取 info.name 直接报错
      if (!g.modes[mode] || mode === this.data.tab) return;
      this.mode = mode;
      const info = g.modes[mode];
      this.setData({ tab: mode, tabName: info.name, tabLabel: info.label });
      this.fetch(mode, this.sort);
    },

    switchSort(event) {
      const sort = event.currentTarget.dataset.sort;
      if (sort !== 'steps' && sort !== 'time') return;
      if (sort === this.sort) return;
      this.sort = sort;
      this.setData({ sort: sort });
      this.fetch(this.data.tab, sort);
    },

    refresh() {
      this.cache = {};
      this.fetchDone();
      this.fetch(this.data.tab, this.sort);
    },

    goBack() {
      wx.navigateBack({
        fail() {
          wx.redirectTo({ url: '/pages/home/home' });
        },
      });
    },
  };
}

module.exports = {
  create: create,
  SORT_OPTIONS: SORT_OPTIONS,
  sourceLabel: sourceLabel,
};
