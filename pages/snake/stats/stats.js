const S = require('../../../utils/snake.js');
const Stats = require('../../../utils/snakeStats.js');
const Safe = require('../../../utils/safe.js');

const SPEEDS = S.SPEED_VALUES; // [1, 1.2, 1.5, 2]

function pad2(n) {
  return n < 10 ? '0' + n : '' + n;
}

// 最近一次通关：今年的只显示月-日 时:分，跨年补年份
function dateText(ts) {
  const t = Number(ts) || 0;
  if (!t) return '';
  const d = new Date(t);
  const now = new Date();
  const clock = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  const md = pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  return d.getFullYear() === now.getFullYear() ? md + ' ' + clock : d.getFullYear() + '-' + md;
}

function speedLabel(speed) {
  return (Number(speed) || 1).toFixed(1) + '×';
}

Page({
  data: {
    speeds: [],
    rows: [],
    colTexts: [],
    grand: 0,
    grandText: '0',
    doneCells: 0,
    cellTotal: 0,
    lastText: '还没有通关记录',
    hasData: false,
    winLength: S.WIN_LENGTH,
    capRight: 100,
    narrow: false,
    source: 'local', // local | cloud
    sourceText: '本机数据',
    totalLabel: '本机通关局数',
    footText: '',
    myTotal: 0,
    loading: true,
    failed: false,
  },

  onLoad() {
    const cap = Safe.capsule();
    this.token = 0;
    this.shown = false;
    this.setData({
      speeds: SPEEDS.map(function (s) {
        return { value: s, label: speedLabel(s) };
      }),
      capRight: cap.padRight,
      narrow: cap.width < 620,
    });
    // 先拿本机数据顶上，云端回来再覆盖，避免白屏
    this.render(Stats.snapshot(), 'local', false);
    this.refresh();
  },

  // 从游戏页返回时重新拉一次全服数据
  onShow() {
    if (this.shown) this.refresh();
    this.shown = true;
  },

  refresh() {
    const token = ++this.token;
    this.setData({ loading: true });
    Stats.fetchGlobal().then((res) => {
      if (token !== this.token) return; // 只认最后一次请求，避免旧响应盖新数据
      if (!res) {
        this.cloudSnap = null;
        this.render(Stats.snapshot(), 'local', true);
        this.setData({ loading: false });
        return;
      }
      this.cloudSnap = res;
      this.render(res, 'cloud', false);
      this.setData({ loading: false });
    });
  },

  // snap: { cells, total, last }
  render(snap, source, failed) {
    const cells = (snap && snap.cells) || {};
    const myTotal = Stats.totalOf(Stats.load().cells);
    const colTotals = SPEEDS.map(function () {
      return 0;
    });
    let grand = 0;
    let max = 0;

    const rows = S.MODE_ORDER.map(function (mode) {
      let rowTotal = 0;
      const list = SPEEDS.map(function (speed, i) {
        const count = cells[Stats.cellKey(mode, speed)] || 0;
        colTotals[i] += count;
        rowTotal += count;
        if (count > max) max = count;
        return { value: speed, count: count, text: count > 0 ? String(count) : '—', on: count > 0 };
      });
      grand += rowTotal;
      return {
        mode: mode,
        name: S.MODE_NAMES[mode],
        cells: list,
        total: rowTotal,
        totalText: rowTotal > 0 ? String(rowTotal) : '—',
        on: rowTotal > 0,
      };
    });

    // 最高的一格 / 一行单独描一下，扫一眼就知道哪个组合最热
    let doneCells = 0;
    const rowMax = rows.reduce(function (acc, r) {
      return Math.max(acc, r.total);
    }, 0);
    rows.forEach(function (row) {
      row.bestRow = row.total > 0 && row.total === rowMax;
      row.cells.forEach(function (c) {
        if (c.count > 0) doneCells += 1;
        c.top = c.count > 0 && c.count === max;
      });
    });

    const last = snap && snap.last;
    let lastText = '还没有通关记录';
    if (last) {
      const name = S.MODE_NAMES[last.mode] || last.mode;
      lastText = name + ' ' + speedLabel(last.speed) + ' · ' + dateText(last.at);
    }

    const cloud = source === 'cloud';
    this.setData({
      rows: rows,
      colTexts: colTotals.map(function (n, i) {
        return { k: i, text: n > 0 ? String(n) : '—' };
      }),
      grand: grand,
      grandText: String(grand),
      doneCells: doneCells,
      cellTotal: S.MODE_ORDER.length * SPEEDS.length,
      lastText: lastText,
      hasData: grand > 0,
      source: source,
      sourceText: cloud ? '全服数据' : '本机数据',
      totalLabel: cloud ? '全服通关 · 本机 ' + myTotal + ' 局' : '本机通关局数',
      footText: cloud
        ? '每通关一局自动 +1 · 云端全服统计，含所有玩家'
        : failed
        ? '云端读取失败，先显示本机记录 · 点刷新重试'
        : '未连上云端，先显示本机记录',
      myTotal: myTotal,
      failed: !!failed,
    });
    this.built = true;
  },

  // 只清本机，云端全服数据不受影响
  resetStats() {
    wx.showModal({
      title: '清空本机统计',
      content: '只删除本机保存的通关局数，云端全服数据不受影响。确定清空？',
      confirmText: '清空',
      confirmColor: '#f87171',
      success: (res) => {
        if (!res.confirm) return;
        Stats.clear();
        // 云端数据还在，清完本机后仍按全服展示，只是「本机 N 局」变 0
        if (this.data.source === 'cloud' && this.cloudSnap) {
          this.render(this.cloudSnap, 'cloud', false);
        } else {
          this.render(Stats.snapshot(), 'local', this.data.failed);
        }
        wx.showToast({ title: '已清空本机', icon: 'none' });
      },
    });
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
      title: '全服已经通关 ' + this.data.grand + ' 局贪吃蛇，来加一局',
      path: '/pages/snake/index/index',
    };
  },
});
