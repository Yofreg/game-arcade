const M = require('../../../utils/minesweeper.js');
const Rank = require('../../../utils/arcadeRank.js');
const Safe = require('../../../utils/safe.js');

const RANK_GAME = 'minesweeper';

function pad2(n) {
  return n < 10 ? '0' + n : '' + n;
}

function fmt(ms) {
  const total = Math.floor((ms || 0) / 1000);
  return pad2(Math.floor(total / 60)) + ':' + pad2(total % 60);
}

Page({
  data: {
    capRight: 100,
    modeName: '初级',
    modeLabel: '9 × 9',
    modeMines: 10,
    cells: [],
    cell: 20,
    fs: 11,
    boardW: 0,
    timeText: '00:00',
    steps: 0,
    minesLeft: 10,
    flags: 0,
    opened: 0,
    needOpen: 71,
    paused: false,
    dlgOpen: false,
    dlgWin: false,
    dlgTitle: '',
    dlgTime: '',
    dlgSteps: 0,
    dlgTip: '',
  },

  onLoad(query) {
    const mode = M.MODES[query && query.mode] ? query.mode : 'easy';
    this.mode = mode;
    this.state = M.newGame(mode);
    this.steps = 0;
    this.elapsedBase = 0;
    this.startedAt = 0;
    this.timer = null;
    this.finished = false;
    this.paused = false;
    this.dlgOpen = false;

    const info = M.modeInfo(mode);
    this.setData({
      modeName: info.name,
      modeLabel: info.label,
      modeMines: info.mines,
      needOpen: info.size * info.size - info.mines,
      capRight: Safe.capsule().padRight,
    });
    this.render();
  },

  onReady() {
    // 先用窗口尺寸画一版，避免首帧空白；再按真实容器精修
    this.applyFallback();
    this.measure();
  },

  onUnload() {
    this.stopClock();
  },

  onHide() {
    if (!this.finished && !this.paused && this.state.started) {
      this.pause();
    }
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
    // 左右两个 dock 各占约 20%，中间留给棋盘
    return {
      width: Math.max(winW - winW * 0.42 - 40, 120),
      height: Math.max(winH - 56, 120),
    };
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
      if (rect && rect.width > 60 && rect.height > 60) {
        this.applySize(rect.width - 6, rect.height - 6);
      }
    });
  },

  applySize(stageW, stageH) {
    const size = this.state.size;
    const GAP = 2; // 每格 1px margin × 2
    const PAD = 4; // 棋盘自己的 padding
    // 先扣掉 padding 再按格子数均分，否则 boardW 会比可用高度多出 4px 贴到屏幕边
    const maxCell = Math.floor((Math.min(stageW, stageH) - PAD) / size);
    let cell = maxCell - GAP;
    if (cell > 30) cell = 30;
    if (cell < 11) cell = 11;
    const boardW = size * (cell + GAP) + PAD;
    this.setData({
      cell: cell,
      fs: Math.max(9, Math.floor(cell * 0.58)),
      boardW: boardW,
    });
  },

  // ---------- 计时 ----------

  startClock() {
    if (this.timer) return;
    this.startedAt = Date.now();
    this.timer = setInterval(() => {
      this.setData({ timeText: fmt(this.elapsedNow()) });
    }, 500);
  },

  stopClock() {
    if (this.timer) {
      this.elapsedBase += Date.now() - this.startedAt;
      clearInterval(this.timer);
      this.timer = null;
    }
  },

  elapsedNow() {
    return this.elapsedBase + (this.timer ? Date.now() - this.startedAt : 0);
  },

  // ---------- 视图 ----------

  buildCells() {
    const list = [];
    for (let i = 0; i < this.state.cells.length; i++) {
      const c = this.state.cells[i];
      let text = '';
      let cls = 'c-hide';
      if (c.open && c.mine) {
        text = '✳';
        cls = 'c-mine';
      } else if (c.open) {
        if (c.adj > 0) {
          text = String(c.adj);
          cls = 'c-n' + c.adj;
        } else {
          cls = 'c-open';
        }
      } else if (c.flag) {
        text = '⚑';
        cls = 'c-flag';
      }
      list.push({ i: i, text: text, cls: cls });
    }
    return list;
  },

  render() {
    this.setData({
      cells: this.buildCells(),
      steps: this.steps,
      minesLeft: M.remaining(this.state),
      flags: this.state.flags,
      opened: this.state.opened,
    });
  },

  // ---------- 操作 ----------

  onCellTap(event) {
    if (this.paused || this.dlgOpen || this.finished) return;
    const i = Number(event.currentTarget.dataset.i);
    if (isNaN(i)) return;
    const res = M.dig(this.state, i);
    if (!res.ok) return;
    this.steps++;
    if (!this.timer && !this.state.dead && !this.state.won) this.startClock();
    this.render();
    if (this.state.dead) this.finish(false);
    else if (this.state.won) this.finish(true);
  },

  onCellLong(event) {
    if (this.paused || this.dlgOpen || this.finished) return;
    const i = Number(event.currentTarget.dataset.i);
    if (isNaN(i)) return;
    const res = M.toggleFlag(this.state, i);
    if (!res.ok) return;
    this.steps++;
    this.render();
  },

  togglePause() {
    if (this.finished) return;
    if (this.paused) this.resume();
    else this.pause();
  },

  pause() {
    if (this.paused || this.finished) return;
    this.paused = true;
    this.stopClock();
    this.setData({ paused: true, timeText: fmt(this.elapsedBase) });
  },

  resume() {
    if (!this.paused) return;
    this.paused = false;
    this.setData({ paused: false });
    if (this.state.started) this.startClock();
  },

  // ---------- 结算 ----------

  finish(won) {
    if (this.finished) return;
    this.finished = true;
    this.stopClock();
    const timeMs = this.elapsedBase;
    this.setData({
      paused: false,
      dlgOpen: true,
      dlgWin: won,
      dlgTitle: won ? '排雷成功' : '踩到雷了',
      dlgTime: fmt(timeMs),
      dlgSteps: this.steps,
      dlgTip: won ? '正在提交成绩…' : '踩雷不入榜，再试一次',
    });
    if (!won) return;
    this.saveBest(timeMs, this.steps);
    Rank.addRecord(RANK_GAME, this.mode, { timeMs: timeMs, steps: this.steps }).then((res) => {
      let tip = '';
      if (res && res.source === 'cloud') {
        tip = res.rank > 0 ? '已存入云端 · 第 ' + res.rank + ' 名' : '已存入云端排行榜';
      } else if (res && res.source === 'local') {
        tip = res.rank > 0 ? '已存本机 · 第 ' + res.rank + ' 名' : '已存到本机';
        if (res.errorText) tip += '（' + res.errorText + '）';
      } else {
        tip = '没有有效成绩，不入榜';
      }
      this.setData({ dlgTip: tip });
    });
  },

  saveBest(timeMs, steps) {
    const key = 'minesweeper_best_v1_' + this.mode;
    let prev = null;
    try {
      prev = wx.getStorageSync(key);
    } catch (err) {
      prev = null;
    }
    if (!prev || typeof prev !== 'object') prev = { timeMs: 0, steps: 0 };
    const next = {
      timeMs: !prev.timeMs || timeMs < prev.timeMs ? timeMs : prev.timeMs,
      steps: !prev.steps || steps < prev.steps ? steps : prev.steps,
    };
    try {
      wx.setStorageSync(key, next);
    } catch (err) {
      /* 存不进去不影响游戏 */
    }
  },

  replay() {
    this.state = M.newGame(this.mode);
    this.steps = 0;
    this.elapsedBase = 0;
    this.startedAt = 0;
    this.finished = false;
    this.paused = false;
    this.dlgOpen = false;
    this.stopClock();
    this.setData({
      timeText: '00:00',
      steps: 0,
      paused: false,
      dlgOpen: false,
      dlgWin: false,
      dlgTip: '',
    });
    this.render();
  },

  goBack() {
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/minesweeper/index/index' });
      },
    });
  },
});
