const JumpRank = require('../../../utils/jumpRank.js');
const Safe = require('../../../utils/safe.js');

function sourceLabel(source, errorText) {
  if (source === 'cloud') return '云端排行';
  if (source === 'local') return errorText ? '本机 · ' + errorText : '本机排行';
  return '读取中…';
}

Page({
  data: {
    rows: [],
    count: 0,
    top: '',
    total: 0,
    source: '',
    sourceText: '读取中…',
    cloudError: '',
    loading: true,
    capRight: 100,
    narrow: false,
    collection: JumpRank.COLLECTION,
  },

  onLoad() {
    const cap = Safe.capsule();
    this.setData({ capRight: cap.padRight, narrow: cap.width < 620 });
    this.load();
  },

  load() {
    this.setData({ loading: true });
    JumpRank.fetchRows()
      .then((res) => {
        const rows = (res && res.rows) || [];
        const errorText = (res && res.errorText) || '';
        this.setData({
          rows: rows,
          count: rows.length,
          top: rows.length ? rows[0].scoreText : '',
          source: (res && res.source) || '',
          sourceText: sourceLabel(res && res.source, errorText),
          cloudError: errorText,
          loading: false,
        });
        // 榜单先出来，挑战次数慢一步补上，不让它卡住整页
        return JumpRank.fetchCount();
      })
      .then((c) => {
        if (c) this.setData({ total: c.count || 0 });
      })
      .catch(() => {
        this.setData({ loading: false });
      });
  },

  refresh() {
    this.load();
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
      title: '跳一跳排行榜：看看全服最高分是多少',
      path: '/pages/jump/rank/rank',
    };
  },
});
