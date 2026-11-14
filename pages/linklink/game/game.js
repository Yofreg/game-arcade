const L = require('../../../utils/linklink.js');
const Rank = require('../../../utils/arcadeRank.js');
const Safe = require('../../../utils/safe.js');

const RANK_GAME = 'linklink';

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
    modeName: '轻松',
    modeLabel: '6 × 6',
    cells: [],
    cell: 26,
    fs: 13,
    boardW: 0,
    timeText: '00:00',
    steps: 0,
    leftPairs: 18,
    paused: false,
    dlgOpen: false,
    dlgTime: '',
    dlgSteps: 0,
    dlgTip: '',
  },

  onLoad(query) {
    const mode = L.MODES[query && query.mode] ? query.mode : 'easy';
    this.mode = mode;
    this.state = L.newGame(mode, null);
    this.steps = 0;
    this.elapsedBase = 0;
    this.startedAt = 0;
    this.timer = null;
    this.finished = false;
    this.paused = false;
    this.dlgOpen = false;

    const info = L.modeInfo(mode);
    this.setData({
      modeName: info.name,
      modeLabel: info.label,
      capRight: Safe.capsule().padRight,
    });
    this.render();
  },

  onReady() {
    this.applyFallback();
    this.measure();
  },

  onUnload() {
    this.stopClock();
  },

  onHide() {
    if (!this.finished && !this.paused && this.steps > 0) this.pause();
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
    const cols = this.state.cols;
    const rows = this.state.rows;
    const GAP = 2;
    let cell = Math.floor(Math.min((stageW - GAP * cols) / cols, (stageH - GAP * rows) / rows));
    if (cell > 46) cell = 46;
    if (cell < 16) cell = 16;
    this.setData({
      cell: cell,
      fs: Math.max(10, Math.floor(cell * 0.5)),
      boardW: cols * (cell + GAP),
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
      const v = this.state.cells[i];
      list.push({
        i: i,
        text: v ? L.symbolOf(v) : '',
        cls: v ? 'c-k' + v : 'c-empty',
        sel: i === this.state.sel,
      });
    }
    return list;
  },

  render() {
    this.setData({
      cells: this.buildCells(),
      steps: this.steps,
      leftPairs: Math.floor((this.state.total - this.state.cleared) / 2),
    });
  },

  // ---------- 操作 ----------

  onTap(event) {
    if (this.paused || this.dlgOpen || this.finished) return;
    const i = Number(event.currentTarget.dataset.i);
    if (isNaN(i)) return;
    const res = L.pick(this.state, i);
    if (!res.ok && res.reason === 'empty') return;

    this.steps++;
    if (!this.timer) this.startClock();
    this.render();

    if (!res.ok) return;
    if (L.isCleared(this.state)) {
      this.finish();
      return;
    }
    // 消除后可能整盘无解，必须自动重排，否则玩家会卡死
    if (!L.hasMove(this.state)) {
      L.shuffle(this.state, null);
      this.render();
      wx.showToast({ title: '没有可连的，已自动重排', icon: 'none', duration: 1200 });
    }
  },

  manualShuffle() {
    if (this.paused || this.dlgOpen || this.finished) return;
    const ok = L.shuffle(this.state, null);
    this.steps += 2;
    this.render();
    wx.showToast({
      title: ok ? '已重排 · +2 步' : '重排失败',
      icon: 'none',
      duration: 1200,
    });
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
    if (this.steps > 0) this.startClock();
  },

  // ---------- 结算 ----------

  finish() {
    if (this.finished) return;
    this.finished = true;
    this.stopClock();
    const timeMs = this.elapsedBase;
    this.setData({
      paused: false,
      dlgOpen: true,
      dlgTime: fmt(timeMs),
      dlgSteps: this.steps,
      dlgTip: '正在提交成绩…',
    });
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
    const key = 'linklink_best_v1_' + this.mode;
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
    this.state = L.newGame(this.mode, null);
    this.steps = 0;
    this.elapsedBase = 0;
    this.startedAt = 0;
    this.finished = false;
    this.paused = false;
    this.dlgOpen = false;
    this.stopClock();
    this.setData({ timeText: '00:00', steps: 0, paused: false, dlgOpen: false, dlgTip: '' });
    this.render();
  },

  goBack() {
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/linklink/index/index' });
      },
    });
  },
});
