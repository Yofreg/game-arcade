const Rank = require('../../utils/rank.js');

Page({
  data: {
    tab: 'classic',
    tabName: '经典模式',
    rows: [],
    loading: true,
    source: '',
    sourceText: '',
    errorText: '',
  },

  onLoad(query) {
    let tab = query && query.mode;
    if (tab !== 'classic' && tab !== 'casual') {
      try {
        const saved = wx.getStorageSync('tetris_last_mode');
        tab = saved === 'casual' ? 'casual' : 'classic';
      } catch (err) {
        tab = 'classic';
      }
    }
    this.setData({ tab: tab, tabName: Rank.modeName(tab) });
    this.load();
  },

  load() {
    const tab = this.data.tab;
    this.setData({ loading: true, errorText: '' });
    Rank.fetchRows(tab)
      .then((res) => {
        if (this.data.tab !== tab) return;
        this.setData({
          rows: res.rows,
          loading: false,
          source: res.source,
          sourceText: Rank.sourceText(res.source),
        });
      })
      .catch(() => {
        if (this.data.tab !== tab) return;
        const local = Rank.readLocal(tab);
        this.setData({
          rows: [],
          loading: false,
          source: 'local',
          sourceText: Rank.sourceText('local'),
          errorText: local.length ? '云端读取失败，本机还有 ' + local.length + ' 条记录' : '读取失败，请下拉刷新',
        });
      });
  },

  switchTab(event) {
    const tab = event.currentTarget.dataset.mode;
    if (!tab || tab === this.data.tab) return;
    this.setData({ tab: tab, tabName: Rank.modeName(tab), rows: [] });
    this.load();
  },

  refresh() {
    if (this.data.loading) return;
    this.load();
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
      title: '俄罗斯方块 24×15，来看看排行榜',
      path: '/pages/index/index',
    };
  },
});
