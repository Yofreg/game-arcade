const Arcade = require('../../../utils/arcade.js');
const ScoreRank = require('../../../utils/scoreRank.js');
const Safe = require('../../../utils/safe.js');

const GAME = 'shooter';
const G = Arcade.gameOf(GAME);
const META = ScoreRank.metaOf(GAME);

// 第十三版：连击按「局内最高连击」记；战机用来筛选
const FIGHTER_NAMES = { A: '疾风', B: '冷锋', C: '磐石', D: '裂空' };
const FIGHTERS = [
  { key: 'all', name: '全部' },
  { key: 'A', name: '疾风' },
  { key: 'B', name: '冷锋' },
  { key: 'C', name: '磐石' },
  { key: 'D', name: '裂空' },
];

function sourceLabel(source, errorText) {
  if (source === 'cloud') return '云端排行 · 全部玩家';
  if (source === 'local') return errorText ? '本机排行 · ' + errorText : '本机排行 · 未连接云开发';
  return '读取中…';
}

Page({
  data: {
    gameName: '星际射击',
    subName: '关卡',
    scoreName: '分数',
    collection: ScoreRank.collectionOf(GAME),
    tabs: [],
    tab: 'assault',
    tabName: '突击',
    tabLabel: '4 格血',
    rows: [],
    count: 0,
    top: '',
    done: 0,
    loading: true,
    source: '',
    sourceText: '读取中…',
    cloudError: '',
    capRight: 100,
    // 排序：score / combo；筛选：all 或 A~D
    sort: 'score',
    sortName: '分数',
    fighter: 'all',
    fighters: FIGHTERS,
    fighterName: '全部',
    // 第十九版：无尽不计连击，切到无尽时把「连击」列与排序收起来
    showCombo: true,
    endless: false,
  },

  onLoad(query) {
    const mode = Arcade.modeOf(GAME, query && query.mode);
    const info = G.modes[mode];

    this.mode = mode;
    this.cache = {};
    this.rowsAll = [];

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
    const key = mode + '|' + this.data.sort;
    if (this.cache[key]) {
      this.apply(mode, this.cache[key]);
      return;
    }
    this.setData({ loading: true });
    ScoreRank.fetchRows(GAME, mode, { sort: this.data.sort }).then((res) => {
      this.cache[key] = res;
      this.apply(mode, res);
    });
  },

  apply(mode, res) {
    const info = G.modes[mode];
    const errorText = (res && res.errorText) || '';
    const source = (res && res.source) || '';
    this.rowsAll = (res && res.rows) || [];
    this.patch = {
      tab: mode,
      tabName: info.name,
      tabLabel: info.label,
      showCombo: !info.endless,
      endless: !!info.endless,
      source: source,
      sourceText: sourceLabel(source, errorText),
      cloudError: errorText,
      loading: false,
    };
    this.renderRows();
  },

  // 战机筛选与名次重排都在前端做：一次取 50 条，切筛选不用再请求
  renderRows() {
    const f = this.data.fighter;
    const all = this.rowsAll || [];
    const kept = all.filter(function (r) {
      return f === 'all' || r.fighter === f;
    });
    const rows = kept.map(function (r, i) {
      return {
        id: r.id,
        rank: i + 1,
        scoreText: r.scoreText,
        comboText: r.comboText,
        subText: r.subText,
        cleared: !!r.cleared,
        fighterName: FIGHTER_NAMES[r.fighter] || '—',
        durText: r.durText || '—',
        dayText: (r.dateText || '').split(' ')[0],
      };
    });
    // 无尽榜的头名更有意义的是「关卡」（分数与关卡同向，但关卡更直观）
    const endless = this.patch && this.patch.endless !== undefined ? this.patch.endless : this.data.endless;
    const top = rows.length
      ? this.data.sort === 'combo'
        ? rows[0].comboText
        : endless
          ? rows[0].subText
          : rows[0].scoreText
      : '';
    this.setData(
      Object.assign({}, this.patch, {
        rows: rows,
        count: rows.length,
        top: top,
      })
    );
  },

  switchTab(event) {
    const mode = event.currentTarget.dataset.mode;
    if (!G.modes[mode] || mode === this.data.tab) return;
    this.mode = mode;
    // 无尽没有连击：从「按连击」切过来时回到按分数排
    if (G.modes[mode].endless && this.data.sort !== 'score') {
      this.setData({ sort: 'score', sortName: '分数' });
    }
    this.fetch(mode);
  },

  // 按分数 / 按连击：换排序要重新取榜（云端按对应字段排序）
  setSort(event) {
    const sort = event.currentTarget.dataset.sort;
    // 无尽只按分数排（它连「连击」这个维度都没有）
    if (sort === 'combo' && this.data.endless) return;
    if (sort !== 'combo') {
      if (this.data.sort === 'score') return;
      this.setData({ sort: 'score', sortName: '分数' });
    } else {
      if (this.data.sort === 'combo') return;
      this.setData({ sort: 'combo', sortName: '连击' });
    }
    this.fetch(this.data.tab);
  },

  setFighter(event) {
    const key = event.currentTarget.dataset.fighter;
    if (!key || key === this.data.fighter) return;
    let name = '全部';
    FIGHTERS.forEach(function (f) {
      if (f.key === key) name = f.name;
    });
    this.patch = this.patch || {};
    this.setData({ fighter: key, fighterName: name });
    this.renderRows();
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
      title: '星际射击排行榜：全服最高分打到第几关',
      path: '/pages/shooter/rank/rank',
    };
  },
});
