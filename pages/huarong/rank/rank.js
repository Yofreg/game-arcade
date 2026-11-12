const Rank = require('../../../utils/huarongRank.js');
const C = require('../../../utils/huarong.js');
const Safe = require('../../../utils/safe.js');

// 排行榜：先选模式（tab），再选排序维度（按用时 / 按步数）
const MODE_ORDER = C.MODE_ORDER;
const SORT_OPTIONS = [
  { value: 'time', label: '按用时' },
  { value: 'steps', label: '按步数' },
];

function modeLabel(mode) {
  return C.modeInfo(mode).label;
}

function sourceLabel(source, errorText) {
  if (source === 'cloud') return '云端排行 · 全部玩家';
  if (source === 'local') return '本机排行 · ' + (errorText || '未连接云开发');
  return '读取中…';
}

function emptyCounts() {
  const counts = {};
  MODE_ORDER.forEach(function (mode) {
    counts[mode] = 0;
  });
  return counts;
}

Page({
  data: {
    tabs: [],
    tab: 'easy',
    tabName: '简单模式',
    tabLabel: '3 × 3',
    sorts: SORT_OPTIONS,
    sort: 'time',
    rows: [],
    top: '',
    count: 0,
    done: 0,
    doneMap: emptyCounts(),
    doneSource: '',
    loading: true,
    failed: false,
    source: '',
    sourceText: '读取中…',
    cloudError: '',
    capRight: 100,
  },

  onLoad(query) {
    let focus = 'easy';
    const wanted = query && query.mode;
    if (Rank.MODE_NAMES[wanted]) {
      focus = wanted;
    } else {
      try {
        const saved = wx.getStorageSync('huarong_last_mode');
        if (Rank.MODE_NAMES[saved]) focus = saved;
      } catch (err) {
        focus = 'easy';
      }
    }

    // 模式 + 排序的组合结果单独缓存，来回切不用重新请求
    this.cache = {};
    const tabs = MODE_ORDER.map(function (mode) {
      return { mode: mode, name: Rank.modeName(mode), label: modeLabel(mode), count: 0 };
    });

    this.setData({
      tabs: tabs,
      tab: focus,
      tabName: Rank.modeName(focus),
      tabLabel: modeLabel(focus),
      capRight: Safe.capsule().padRight,
    });
    this.fetchDone();
    this.fetch(focus, this.data.sort, false);
  },

  // 全服各模式完成局数：一次聚合，三个 tab 共用
  fetchDone() {
    const self = this;
    Rank.fetchDone().then(function (res) {
      const counts = res.counts || emptyCounts();
      self.doneMap = counts;
      self.setData({
        doneMap: counts,
        done: counts[self.data.tab] || 0,
        doneSource: res.source || '',
        tabs: MODE_ORDER.map(function (mode) {
          return {
            mode: mode,
            name: Rank.modeName(mode),
            label: modeLabel(mode),
            count: counts[mode] || 0,
          };
        }),
      });
    });
  },

  fetch(mode, sort, force) {
    const key = mode + '|' + sort;
    const cached = this.cache[key];
    if (cached && !force) {
      this.apply(mode, sort, cached);
      return;
    }

    const self = this;
    this.setData({ loading: true, failed: false, source: '', sourceText: sourceLabel('') });

    Rank.fetchRows(mode, sort).then(
      function (res) {
        const data = { rows: res.rows || [], source: res.source || '', errorText: res.errorText || '' };
        self.cache[key] = data;
        self.apply(mode, sort, data);
      },
      function () {
        const data = { rows: [], source: 'local', failed: true, errorText: '读取异常' };
        self.cache[key] = data;
        self.apply(mode, sort, data);
      }
    );
  },

  apply(mode, sort, data) {
    if (this.data.tab !== mode || this.data.sort !== sort) return;
    const rows = (data.rows || []).map(function (item) {
      return {
        id: item.id,
        rank: item.rank,
        steps: item.steps,
        total: item.steps + ' 步',
        timeText: item.timeText,
        dateText: item.dateText,
      };
    });
    const first = rows.length ? rows[0] : null;
    this.setData({
      rows: rows,
      // 表头那行的「当前最好」跟着排序维度走
      top: first ? (sort === 'steps' ? first.total : first.timeText) : '',
      count: rows.length,
      done: (this.doneMap && this.doneMap[mode]) || this.data.done,
      loading: false,
      failed: !!data.failed,
      source: data.source || '',
      sourceText: sourceLabel(data.source || '', data.errorText || ''),
      cloudError: data.errorText || '',
    });
  },

  switchTab(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!Rank.MODE_NAMES[mode] || mode === this.data.tab) return;
    this.setData({
      tab: mode,
      tabName: Rank.modeName(mode),
      tabLabel: modeLabel(mode),
      done: (this.doneMap && this.doneMap[mode]) || 0,
      rows: [],
      top: '',
      count: 0,
      loading: true,
      failed: false,
    });
    this.fetch(mode, this.data.sort, false);
  },

  switchSort(event) {
    const sort = event.currentTarget.dataset.sort === 'steps' ? 'steps' : 'time';
    if (sort === this.data.sort) return;
    this.setData({ sort: sort, rows: [], top: '', count: 0, loading: true, failed: false });
    this.fetch(this.data.tab, sort, false);
  },

  refresh() {
    if (this.data.loading) return;
    this.cache = {};
    this.fetchDone();
    this.fetch(this.data.tab, this.data.sort, true);
  },

  goBack() {
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/huarong/index/index' });
      },
    });
  },

  onShareAppMessage() {
    return {
      title: '数字华容道排行榜：比步数，也比用时',
      path: '/pages/huarong/index/index',
    };
  },
});
