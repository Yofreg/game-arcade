const Rank = require('../../utils/rank.js');
const Safe = require('../../utils/safe.js');

// 排行榜：一次只看一个模式，顶部 tab 切换
const MODE_ORDER = ['classic', 'casual', 'crazy', 'funny'];

function sourceLabel(source) {
  if (source === 'cloud') return '云端排行 · 全部玩家';
  if (source === 'local') return '本机排行 · 未连接云开发';
  return '读取中…';
}

Page({
  data: {
    tabs: [],
    tab: 'classic',
    tabName: '经典模式',
    rows: [],
    top: 0,
    count: 0,
    loading: true,
    failed: false,
    source: '',
    sourceText: '读取中…',
    capRight: 100,
  },

  onLoad(query) {
    let focus = 'classic';
    const wanted = query && query.mode;
    if (Rank.MODE_NAMES[wanted]) {
      focus = wanted;
    } else {
      try {
        const saved = wx.getStorageSync('tetris_last_mode');
        if (Rank.MODE_NAMES[saved]) focus = saved;
      } catch (err) {
        focus = 'classic';
      }
    }

    // 每个模式的结果单独缓存，切回来不用重新请求
    this.cache = {};

    const tabs = MODE_ORDER.map(function (mode) {
      return { mode: mode, name: Rank.modeName(mode) };
    });

    this.setData({
      tabs: tabs,
      tab: focus,
      tabName: Rank.modeName(focus),
      capRight: Safe.capsule().padRight,
    });
    this.load(focus, false);
  },

  // 只请求当前 tab 的模式，其他模式切过去再请求
  load(mode, force) {
    const cached = this.cache[mode];
    if (cached && !force) {
      this.apply(mode, cached);
      return;
    }

    const self = this;
    this.setData({
      loading: true,
      failed: false,
      source: '',
      sourceText: sourceLabel(''),
    });

    Rank.fetchRows(mode).then(
      function (res) {
        const data = {
          rows: res.rows || [],
          source: res.source || '',
        };
        self.cache[mode] = data;
        if (self.data.tab === mode) self.apply(mode, data);
      },
      function () {
        const data = { rows: [], source: 'local', failed: true };
        self.cache[mode] = data;
        if (self.data.tab === mode) self.apply(mode, data);
      }
    );
  },

  apply(mode, data) {
    if (this.data.tab !== mode) return;
    const rows = (data.rows || []).map(function (item) {
      return {
        id: item.id,
        rank: item.rank,
        score: item.score,
        timeText: item.timeText,
        speedText: item.speedText,
        dateText: item.dateText,
      };
    });
    this.setData({
      rows: rows,
      top: rows.length ? rows[0].score : 0,
      count: rows.length,
      loading: false,
      failed: !!data.failed,
      source: data.source || '',
      sourceText: sourceLabel(data.source || ''),
    });
  },

  switchTab(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!Rank.MODE_NAMES[mode] || mode === this.data.tab) return;
    this.setData({
      tab: mode,
      tabName: Rank.modeName(mode),
      rows: [],
      top: 0,
      count: 0,
      loading: true,
      failed: false,
    });
    this.load(mode, false);
  },

  refresh() {
    if (this.data.loading) return;
    this.cache = {};
    this.load(this.data.tab, true);
  },

  goBack() {
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/index/index' });
      },
    });
  },

  onShareAppMessage() {
    return {
      title: '俄罗斯方块 24×15，四个模式各有各的榜',
      path: '/pages/index/index',
    };
  },
});
