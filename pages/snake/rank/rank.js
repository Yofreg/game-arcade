const S = require('../../../utils/snake.js');
const SnakeRank = require('../../../utils/snakeRank.js');
const Safe = require('../../../utils/safe.js');

function sourceLabel(source, errorText) {
  if (source === 'cloud') return '云端排行';
  if (source === 'local') return errorText ? '本机 · ' + errorText : '本机排行';
  return '读取中…';
}

// 本机最佳是按「模式 × 倍率」分 key 存的，榜单只关心无尽模式，四档取最大
function myBestEndless() {
  let best = 0;
  S.SPEED_VALUES.forEach(function (sp) {
    try {
      const v = Number(wx.getStorageSync('snake_best_v1_endless_' + sp) || 0);
      if (v > best) best = v;
    } catch (err) {
      /* 读不到就当 0 */
    }
  });
  return best;
}

Page({
  data: {
    rows: [],
    count: 0,
    top: '',
    total: 0,
    myBest: 0,
    source: '',
    sourceText: '读取中…',
    cloudError: '',
    loading: true,
    capRight: 100,
    narrow: false,
    collection: SnakeRank.COLLECTION,
  },

  onLoad() {
    const cap = Safe.capsule();
    this.setData({
      capRight: cap.padRight,
      narrow: cap.width < 620,
      myBest: myBestEndless(),
    });
    this.load();
    this.loadCount();
  },

  load() {
    this.setData({ loading: true });
    SnakeRank.fetchRows()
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
      })
      .catch(() => {
        this.setData({ loading: false });
      });
  },

  loadCount() {
    SnakeRank.fetchCount()
      .then((res) => {
        this.setData({ total: (res && res.count) || 0 });
      })
      .catch(() => {});
  },

  refresh() {
    this.setData({ myBest: myBestEndless() });
    this.load();
    this.loadCount();
  },

  goPlay() {
    wx.redirectTo({ url: '/pages/snake/game/game?mode=endless&speed=1' });
  },

  goBack() {
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/snake/index/index' });
      },
    });
  },

  onShareAppMessage() {
    return {
      title: '贪吃蛇无尽榜：最高 ' + (this.data.top || '—') + '，来挑战',
      path: '/pages/snake/rank/rank',
    };
  },
});
