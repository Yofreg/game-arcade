const Sudoku = require('../../../utils/sudoku.js');
const Rank = require('../../../utils/arcadeRank.js');
const Safe = require('../../../utils/safe.js');

const RANK_GAME = 'sudoku';
const STORAGE_BEST = 'sudoku_best_v1';

function readAll() {
  try {
    const raw = wx.getStorageSync(STORAGE_BEST);
    return raw && typeof raw === 'object' ? raw : {};
  } catch (err) {
    return {};
  }
}

function saveBest(mode, record) {
  const all = readAll();
  const old = all[mode];
  if (old && old.timeMs > 0 && old.timeMs <= record.timeMs) return;
  all[mode] = { timeMs: record.timeMs, mistakes: record.mistakes };
  try {
    wx.setStorageSync(STORAGE_BEST, all);
  } catch (err) {
    /* 存不下也不影响本局 */
  }
}

function fmt(ms) {
  const total = Math.floor((ms || 0) / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return (m < 10 ? '0' + m : String(m)) + ':' + (s < 10 ? '0' + s : String(s));
}

Page({
  data: {
    capRight: 100,
    modeName: '经典',
    modeBadge: '9 × 9',
    size: 9,
    boxW: 3,
    boxH: 3,
    cell: 32,
    boardW: 288,
    fs: 16,
    cells: [],
    digits: [1, 2, 3, 4, 5, 6, 7, 8, 9],
    filled: 0,
    total: 81,
    blanks: 48,
    leftN: 48,
    mistakes: 0,
    marks: 0,
    timeText: '00:00',
    paused: false,
    dlgOpen: false,
    dlgTime: '',
    dlgMistakes: 0,
    dlgRank: '',
    dlgRankOn: false,
  },

  onLoad(query) {
    const mode = Sudoku.MODES[query && query.mode] ? query.mode : 'hard';
    const info = Sudoku.MODES[mode];
    this.mode = mode;

    const gen = Sudoku.generate(mode);
    this.state = Sudoku.createState(gen);
    this.startedAt = 0;
    this.elapsedBase = 0;
    this.finished = false;
    this.paused = false;
    this.timer = null;

    const digits = [];
    for (let v = 1; v <= gen.size; v++) digits.push(v);

    this.setData({
      capRight: Safe.capsule().padRight,
      modeName: info.name,
      modeBadge: info.badge,
      size: gen.size,
      boxW: gen.boxW,
      boxH: gen.boxH,
      total: gen.size * gen.size,
      blanks: gen.blanks,
      leftN: gen.blanks,
      filled: Sudoku.filledCount(this.state),
      digits: digits,
    });

    this.render();
  },

  onReady() {
    this.applyFallback();
    this.measure();
  },

  onUnload() {
    this.stopTimer();
  },

  onHide() {
    if (!this.finished && !this.paused) this.pause();
  },

  // ---------- 尺寸 ----------

  fallbackStageSize() {
    let winW = 667;
    let winH = 375;
    try {
      const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      winW = info.windowWidth || winW;
      winH = info.windowHeight || winH;
    } catch (err) {
      /* 用默认值 */
    }
    return { width: Math.max(200, winW - 200), height: Math.max(160, winH - 56) };
  },

  applyFallback() {
    const box = this.fallbackStageSize();
    this.applySize(box.width, box.height);
  },

  measure() {
    const query = wx.createSelectorQuery().in(this);
    query.select('.board-wrap').boundingClientRect();
    query.exec((res) => {
      const rect = res && res[0];
      if (rect && rect.width > 100 && rect.height > 100) {
        this.applySize(rect.width - 4, rect.height - 4);
      }
    });
  },

  applySize(w, h) {
    const size = this.data.size;
    const PAD = 4;
    const cell = Math.max(16, Math.floor((Math.min(w, h) - PAD) / size));
    this.setData({
      cell: cell,
      boardW: cell * size,
      fs: Math.max(10, Math.round(cell * 0.5)),
    });
  },

  // ---------- 渲染 ----------

  render() {
    const s = this.state;
    const size = s.size;
    const bad = Sudoku.conflictMask(s);
    const sel = s.sel;
    const selRow = sel >= 0 ? Math.floor(sel / size) : -1;
    const selCol = sel >= 0 ? sel % size : -1;
    const selBox = sel >= 0 ? Sudoku.boxIndex(s, selRow, selCol) : -1;

    const cells = s.cells.map(function (c, i) {
      const r = Math.floor(i / size);
      const col = i % size;
      const box = Sudoku.boxIndex(s, r, col);
      return {
        i: i,
        v: c.v ? c.v : '',
        given: c.given,
        // 预设标记：长按打上去的「这数是猜的」，只影响长相，不参与任何判定
        marked: !!c.mark,
        sel: i === sel,
        bad: !!bad[i],
        hl: sel >= 0 && (r === selRow || col === selCol || box === selBox),
        // 宫的边界画粗线（最后一列 / 最后一行不画）
        thickR: (col + 1) % s.boxW === 0 && col !== size - 1,
        thickB: (r + 1) % s.boxH === 0 && r !== size - 1,
      };
    });

    this.setData({
      cells: cells,
      filled: Sudoku.filledCount(s),
      leftN: Math.max(0, s.cells.length - Sudoku.filledCount(s)),
      mistakes: s.mistakes,
      marks: Sudoku.markedCount(s),
    });
  },

  // ---------- 计时 ----------

  elapsed() {
    if (!this.startedAt) return this.elapsedBase;
    return this.elapsedBase + (Date.now() - this.startedAt);
  },

  startClock() {
    if (this.finished) return;
    if (this.timer) return;
    this.startedAt = Date.now();
    this.timer = setInterval(() => {
      this.setData({ timeText: fmt(this.elapsed()) });
    }, 500);
  },

  stopClock() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.startedAt) {
      this.elapsedBase += Date.now() - this.startedAt;
      this.startedAt = 0;
    }
  },

  stopTimer() {
    this.stopClock();
  },

  // ---------- 操作 ----------

  tapCell(event) {
    if (this.paused || this.finished) return;
    const i = Number(event.currentTarget.dataset.i);
    if (!(i >= 0) || i >= this.state.cells.length) return;
    this.state.sel = i;
    this.render();
  },

  tapDigit(event) {
    if (this.paused || this.finished) return;
    const s = this.state;
    const v = Number(event.currentTarget.dataset.v);
    if (s.sel < 0) {
      wx.showToast({ title: '先点一个空格', icon: 'none' });
      return;
    }
    if (s.cells[s.sel].given) {
      wx.showToast({ title: '题目给的数字不能改', icon: 'none' });
      return;
    }

    const res = Sudoku.setValue(s, s.sel, v);
    if (!res.ok) return;

    if (v > 0) this.startClock();
    this.render();

    if (res.conflict) {
      wx.showToast({ title: '和同行 / 同列 / 同宫重复了', icon: 'none' });
      return;
    }
    if (res.solved) this.finish();
  },

  // 长按格子：给已填的数字打上「预设」标记（再长按取消）。
  // 标记纯粹是给自己看的记号 —— 不计失误、不判冲突、不影响通关。
  longPressCell(event) {
    if (this.paused || this.finished) return;
    const s = this.state;
    const ds = (event && event.currentTarget && event.currentTarget.dataset) || {};
    const i = Number(ds.i);
    if (!(i >= 0) || i >= s.cells.length) return;

    // 长按也顺手选中，视觉上才不会「点了别处却标了这一格」
    s.sel = i;
    const res = Sudoku.toggleMark(s, i);
    this.render();

    if (res.ok) return;
    if (res.reason === 'empty') {
      wx.showToast({ title: '先填个数字，再长按标记', icon: 'none' });
    } else if (res.reason === 'given') {
      wx.showToast({ title: '题目给的数字不用标', icon: 'none' });
    }
  },

  erase() {
    if (this.paused || this.finished) return;
    const s = this.state;
    if (s.sel < 0) return;
    const res = Sudoku.setValue(s, s.sel, 0);
    if (res.ok) this.render();
  },

  togglePause() {
    if (this.finished) return;
    if (this.paused) this.resume();
    else this.pause();
  },

  pause() {
    if (this.finished) return;
    this.paused = true;
    this.stopClock();
    this.setData({ paused: true, timeText: fmt(this.elapsed()) });
  },

  resume() {
    this.paused = false;
    this.setData({ paused: false });
    if (!this.finished) this.startClock();
  },

  replay() {
    this.stopClock();
    this.finished = false;
    this.paused = false;
    this.startedAt = 0;
    this.elapsedBase = 0;

    const gen = Sudoku.generate(this.mode);
    this.state = Sudoku.createState(gen);
    this.setData({
      paused: false,
      dlgOpen: false,
      timeText: '00:00',
      dlgRank: '',
      dlgRankOn: false,
      blanks: gen.blanks,
    });
    this.render();
  },

  // ---------- 结算 ----------

  finish() {
    if (this.finished) return;
    this.finished = true;
    this.stopClock();

    const s = this.state;
    const ms = this.elapsed();
    saveBest(this.mode, { timeMs: ms, mistakes: s.mistakes });

    this.setData({
      dlgOpen: true,
      dlgTime: fmt(ms),
      dlgMistakes: s.mistakes,
      dlgRank: '',
      dlgRankOn: false,
      timeText: fmt(ms),
    });

    Rank.addRecord(RANK_GAME, this.mode, { timeMs: ms, steps: s.mistakes })
      .then((res) => {
        const rank = (res && res.rank) || 0;
        let text = '';
        if (!rank) {
          text = '用时没记上，可稍后在榜单页刷新';
        } else if (res.source === 'cloud') {
          text = '已上传全服榜 · 当前第 ' + rank + ' 名';
        } else {
          text = '已存到本机 · 第 ' + rank + ' 名' + (res.errorText ? '（' + res.errorText + '）' : '');
        }
        this.setData({ dlgRank: text, dlgRankOn: !!rank });
      })
      .catch(() => {
        this.setData({ dlgRank: '成绩上报失败，可稍后在排行榜刷新', dlgRankOn: false });
      });
  },

  // ---------- 导航 ----------

  goRank() {
    wx.navigateTo({ url: '/pages/sudoku/rank/rank?mode=' + this.mode });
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
      title: '数独：这道 9×9 我用了多少秒？',
      path: '/pages/sudoku/index/index',
    };
  },
});
