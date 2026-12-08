const Pipes = require('../../../utils/pipes.js');
const Rank = require('../../../utils/arcadeRank.js');
const Safe = require('../../../utils/safe.js');

const STORAGE_BEST = 'pipes_best_v1';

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
  const old = all[mode] || { timeMs: 0, steps: 0 };
  if (old.timeMs > 0 && record.timeMs >= old.timeMs) return;
  all[mode] = { timeMs: record.timeMs, steps: record.steps };
  try {
    wx.setStorageSync(STORAGE_BEST, all);
  } catch (err) {
    /* 存不下也不影响本局 */
  }
}

Page({
  data: {
    capRight: 100,
    modeName: '熟练',
    modeBadge: '6 × 5',
    stageW: 520,
    stageH: 300,
    cells: [],
    cellSize: 60,
    level: 1,
    levels: 3,
    steps: 0,
    timeText: '00:00',
    started: false,
    paused: false,
    clearOpen: false,
    clearLevel: 1,
    dlgOpen: false,
    dlgTime: '00:00',
    dlgSteps: 0,
    dlgLevel: 0,
    dlgWon: false,
    dlgRank: '',
    dlgRankOn: false,
  },

  onLoad(query) {
    const mode = Pipes.MODES[query && query.mode] ? query.mode : 'normal';
    const info = Pipes.MODES[mode];
    this.mode = mode;
    this.state = null;
    this.clock = null;
    this.startedAt = 0;
    this.elapsedBase = 0;
    this.finished = false;
    this.paused = false;
    this.startedOnce = false;
    this.clearTimer = null;
    this.clockUi = 0;

    this.setData({
      capRight: Safe.capsule().padRight,
      modeName: info.name,
      modeBadge: info.badge,
      levels: info.levels,
      level: 1,
      steps: 0,
      timeText: '00:00',
      paused: false,
      dlgOpen: false,
      clearOpen: false,
    });
  },

  onReady() {
    this.applyFallback();
    this.measure();
  },

  onUnload() {
    this.stopClock();
    if (this.clearTimer) clearTimeout(this.clearTimer);
  },

  onHide() {
    if (!this.finished && this.data.started && !this.paused) this.pause();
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
    return { width: Math.max(280, winW - 220), height: Math.max(200, winH - 70) };
  },

  applyFallback() {
    const box = this.fallbackStageSize();
    this.build(box.width, box.height);
  },

  measure() {
    const query = wx.createSelectorQuery().in(this);
    query.select('.stage').boundingClientRect();
    query.exec((res) => {
      const rect = res && res[0];
      if (rect && rect.width > 200 && rect.height > 140) {
        this.build(rect.width, rect.height);
      }
    });
  },

  build(w, h) {
    const W = Math.round(w);
    const H = Math.round(h);
    if (this.state && Math.abs(this.state.W - W) < 2 && Math.abs(this.state.H - H) < 2) return;
    // 已经动过手就不换盘，换盘等于把这局作废
    if (this.startedOnce && this.state) return;

    this.state = Pipes.newGame(this.mode, W, H, Math.random);
    this.setData({ stageW: W, stageH: H, cellSize: this.state.cell });
    this.render();
  },

  // ---------- 渲染 ----------

  render() {
    const s = this.state;
    if (!s) return;
    this.setData({
      cells: s.cells,
      cellSize: s.cell,
      level: s.level,
      levels: s.levels,
      steps: s.steps,
    });
  },

  // ---------- 计时 ----------

  elapsed() {
    if (!this.startedAt) return this.elapsedBase;
    return this.elapsedBase + (Date.now() - this.startedAt);
  },

  startClock() {
    if (this.startedAt) return;
    this.startedAt = Date.now();
    this.clock = setInterval(() => {
      this.setData({ timeText: Pipes.formatTime(this.elapsed()) });
    }, 200);
  },

  stopClock() {
    if (this.clock) {
      clearInterval(this.clock);
      this.clock = null;
    }
    if (this.startedAt) {
      this.elapsedBase += Date.now() - this.startedAt;
      this.startedAt = 0;
    }
  },

  // ---------- 操作 ----------

  tapCell(event) {
    if (this.finished || this.paused || !this.state) return;
    const i = Number(event.currentTarget.dataset.i);
    if (!(i >= 0)) return;

    if (!this.data.started) {
      this.startedOnce = true;
      this.setData({ started: true });
      this.startClock();
    }

    const ev = Pipes.rotate(this.state, i, []);
    this.render();
    for (let k = 0; k < ev.length; k++) {
      if (ev[k].type === 'solved') {
        this.stopClock();
        this.setData({ timeText: Pipes.formatTime(this.elapsed()) });
        this.onSolved(ev[k].last);
        return;
      }
    }
  },

  onSolved(last) {
    const s = this.state;
    this.setData({ clearOpen: true, clearLevel: s.level });
    if (this.clearTimer) clearTimeout(this.clearTimer);
    if (last) {
      this.clearTimer = setTimeout(() => {
        this.setData({ clearOpen: false });
        this.finish();
      }, 900);
      return;
    }
    this.clearTimer = setTimeout(() => {
      if (!this.state || this.finished) return;
      Pipes.nextLevel(this.state);
      this.setData({ clearOpen: false, started: true });
      this.render();
      // 下一关接着计时（时间累计）
      this.startClock();
    }, 900);
  },

  togglePause() {
    if (this.finished || !this.data.started) return;
    if (this.paused) this.resume();
    else this.pause();
  },

  pause() {
    if (this.finished) return;
    this.paused = true;
    this.stopClock();
    this.setData({ paused: true, timeText: Pipes.formatTime(this.elapsed()) });
  },

  resume() {
    this.paused = false;
    this.setData({ paused: false });
    if (this.data.started && !this.finished) {
      this.startClock();
    }
  },

  replay() {
    this.stopClock();
    if (this.clearTimer) clearTimeout(this.clearTimer);
    this.finished = false;
    this.paused = false;
    this.startedOnce = false;
    this.startedAt = 0;
    this.elapsedBase = 0;
    this.state = null;
    this.setData({
      paused: false,
      dlgOpen: false,
      clearOpen: false,
      started: false,
      steps: 0,
      level: 1,
      timeText: '00:00',
      dlgRank: '',
      dlgRankOn: false,
    });
    this.build(this.data.stageW, this.data.stageH);
  },

  // ---------- 结算 ----------

  finish() {
    if (this.finished) return;
    this.finished = true;
    this.stopClock();

    const s = this.state;
    const timeMs = this.elapsed();
    const st = Pipes.statsOf(s, timeMs);
    saveBest(this.mode, { timeMs: st.timeMs, steps: st.steps });

    this.setData({
      dlgOpen: true,
      dlgTime: Pipes.formatTime(st.timeMs),
      dlgSteps: st.steps,
      dlgLevel: st.level,
      dlgWon: st.won,
      dlgRank: '',
      dlgRankOn: false,
    });

    Rank.addRecord('pipes', this.mode, { timeMs: st.timeMs, steps: st.steps })
      .then((res) => {
        const rank = (res && res.rank) || 0;
        let text = '';
        if (!rank) text = '已记录，未进入前 50';
        else if (res.source === 'cloud') text = '已上传全服榜 · 当前第 ' + rank + ' 名';
        else text = '已存到本机 · 第 ' + rank + ' 名' + (res.errorText ? '（' + res.errorText + '）' : '');
        this.setData({ dlgRank: text, dlgRankOn: !!rank });
      })
      .catch(() => {
        this.setData({ dlgRank: '成绩上报失败，可稍后在排行榜刷新', dlgRankOn: false });
      });
  },

  // ---------- 导航 ----------

  goRank() {
    wx.navigateTo({ url: '/pages/pipes/rank/rank?mode=' + this.mode });
  },

  goBack() {
    if (this.data.started && !this.finished) {
      wx.showModal({
        title: '放弃这一局？',
        content: '用时不会保存，确定退出吗？',
        success: (res) => {
          if (res.confirm) this.exit();
        },
      });
      return;
    }
    this.exit();
  },

  exit() {
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/home/home' });
      },
    });
  },

  onShareAppMessage() {
    return {
      title: '管道工：转几下能把水接到出口？',
      path: '/pages/pipes/index/index',
    };
  },
});
