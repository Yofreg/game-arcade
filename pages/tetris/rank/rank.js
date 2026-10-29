const Rank = require('../../../utils/rank.js');
const Safe = require('../../../utils/safe.js');

// 排行榜：先选模式（tab），再按倍速筛选，两者可任意组合
const MODE_ORDER = ['classic', 'casual', 'crazy', 'funny'];
const SPEED_FILTERS = [
  { value: 0, label: '全部' },
  { value: 1, label: '1.0×' },
  { value: 1.2, label: '1.2×' },
  { value: 1.5, label: '1.5×' },
  { value: 2, label: '2.0×' },
];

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
    speeds: SPEED_FILTERS,
    speed: 0,
    speedName: '全部倍速',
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

    // 模式 + 倍速的组合结果单独缓存，来回切不用重新请求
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
    this.fetch(focus, this.data.speed, false);
  },

  // 只请求「当前模式 + 当前倍速」这一份
  fetch(mode, speed, force) {
    const key = mode + '|' + speed;
    const cached = this.cache[key];
    if (cached && !force) {
      this.apply(mode, speed, cached);
      return;
    }

    const self = this;
    this.setData({
      loading: true,
      failed: false,
      source: '',
      sourceText: sourceLabel(''),
    });

    Rank.fetchRows(mode, speed).then(
      function (res) {
        const data = { rows: res.rows || [], source: res.source || '' };
        self.cache[key] = data;
        self.apply(mode, speed, data);
      },
      function () {
        const data = { rows: [], source: 'local', failed: true };
        self.cache[key] = data;
        self.apply(mode, speed, data);
      }
    );
  },

  apply(mode, speed, data) {
    // 异步回来时条件可能已经变了，丢掉过期结果
    if (this.data.tab !== mode || this.data.speed !== speed) return;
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
    this.fetch(mode, this.data.speed, false);
  },

  switchSpeed(event) {
    const speed = Number(event.currentTarget.dataset.speed) || 0;
    if (speed === this.data.speed) return;
    const found = SPEED_FILTERS.filter(function (s) {
      return s.value === speed;
    })[0];
    this.setData({
      speed: speed,
      speedName: found ? found.label : '全部倍速',
      rows: [],
      top: 0,
      count: 0,
      loading: true,
      failed: false,
    });
    this.fetch(this.data.tab, speed, false);
  },

  refresh() {
    if (this.data.loading) return;
    this.cache = {};
    this.fetch(this.data.tab, this.data.speed, true);
  },

  goBack() {
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/tetris/index/index' });
      },
    });
  },

  onShareAppMessage() {
    return {
      title: '俄罗斯方块 24×15，四个模式各有各的榜',
      path: '/pages/tetris/index/index',
    };
  },
});
