const Jump = require('../../../utils/jump.js');
const JumpRank = require('../../../utils/jumpRank.js');
const Safe = require('../../../utils/safe.js');

function sourceLabel(source, errorText) {
  if (source === 'cloud') return '云端排行';
  if (source === 'local') return errorText ? '本机 · ' + errorText : '本机排行';
  return '读取中…';
}

function tabsOf(mode, counts) {
  return Jump.MODE_ORDER.map(function (key) {
    const info = Jump.MODES[key];
    const n = counts && counts[key] ? counts[key] : 0;
    return {
      key: key,
      name: info.short,
      meta: info.badge,
      count: n,
      countText: n > 0 ? n + ' 局' : '暂无',
    };
  });
}

// 排行榜按模式分开：同一张表 jump_rank 里用 mode 字段区分，
// 切 tab 只换查询条件，不换集合，也不影响另外两个榜。
Page({
  data: {
    tabs: [],
    tab: 'classic',
    tabName: '经典模式',
    tabDesc: '一命制，一次踩空就结束',
    rows: [],
    count: 0,
    top: '',
    modeTotal: 0,
    total: 0,
    source: '',
    sourceText: '读取中…',
    cloudError: '',
    loading: true,
    capRight: 100,
    narrow: false,
    collection: JumpRank.COLLECTION,
  },

  onLoad(query) {
    const cap = Safe.capsule();
    const mode = Jump.modeOf(query && query.mode);
    const info = Jump.MODES[mode];
    this.mode = mode;
    this.counts = {};
    this.cache = {};

    this.setData({
      capRight: cap.padRight,
      narrow: cap.width < 620,
      tabs: tabsOf(mode, {}),
      tab: mode,
      tabName: info.name,
      tabDesc: info.desc,
    });
    this.load(mode);
    this.loadCounts();
  },

  load(mode) {
    const key = mode;
    this.setData({ loading: true });
    JumpRank.fetchRows(mode)
      .then((res) => {
        const rows = (res && res.rows) || [];
        const errorText = (res && res.errorText) || '';
        this.cache[key] = res;
        this.setData({
          tab: mode,
          rows: rows,
          count: rows.length,
          top: rows.length ? rows[0].scoreText : '',
          source: (res && res.source) || '',
          sourceText: sourceLabel(res && res.source, errorText),
          cloudError: errorText,
          loading: false,
        });
      })
      .catch(() => {
        this.setData({ loading: false });
      });
  },

  // 三个模式的局数一次拿全，切 tab 时数字已经在了
  loadCounts() {
    JumpRank.fetchCounts()
      .then((res) => {
        const counts = (res && res.counts) || {};
        this.counts = counts;
        const mode = this.data.tab;
        this.setData({
          tabs: tabsOf(mode, counts),
          total: counts.total || 0,
          modeTotal: counts[mode] || 0,
        });
      })
      .catch(() => {});
  },

  switchTab(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!Jump.MODES[mode] || mode === this.data.tab) return;
    const info = Jump.MODES[mode];
    this.setData({
      tab: mode,
      tabName: info.name,
      tabDesc: info.desc,
      rows: [],
      count: 0,
      top: '',
      modeTotal: this.counts[mode] || 0,
      loading: true,
    });
    this.load(mode);
  },

  refresh() {
    this.cache = {};
    this.load(this.data.tab);
    this.loadCounts();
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
      title: '跳一跳排行榜：经典 / 娱乐 / 高手，三个模式分榜',
      path: '/pages/jump/rank/rank?mode=' + this.data.tab,
    };
  },
});
