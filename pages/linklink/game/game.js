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
    iceLeft: 0,
    shufflesLeft: 3,
    combo: 0,
    paused: false,
    dlgOpen: false,
    dlgTime: '',
    dlgSteps: 0,
    dlgCombo: 0,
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
    // 连击：4 秒内连续消掉算一段，只用于展示与结算，不进榜
    this.combo = 0;
    this.maxCombo = 0;
    this.lastClearAt = 0;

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
      const blocked = !!(this.state.block && this.state.block[i]);
      const iced = !blocked && v && this.state.ice[i] > 0;
      let cls = 'c-empty';
      let text = '';
      if (blocked) cls = 'c-block';
      else if (v) {
        cls = 'c-k' + v;
        text = L.symbolOf(v);
        if (iced) cls += ' c-ice';
      }
      list.push({
        i: i,
        text: text,
        cls: cls,
        sel: i === this.state.sel,
      });
    }
    return list;
  },

  render() {
    let tiles = 0;
    let ice = 0;
    for (let i = 0; i < this.state.cells.length; i++) {
      if (this.state.cells[i]) tiles++;
      if (this.state.ice[i] > 0) ice++;
    }
    this.setData({
      cells: this.buildCells(),
      steps: this.steps,
      leftPairs: Math.floor(tiles / 2),
      iceLeft: ice,
      shufflesLeft: this.state.shuffles,
      combo: this.combo,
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

    if (res.ok) this.noteClear(res);

    this.render();
    if (!res.ok) {
      if (res.reason === 'icy') {
        wx.showToast({ title: '冰封的只能和冰封的连', icon: 'none', duration: 1000 });
      }
      return;
    }

    if (res.cleared.length === 0 && res.cracked.length > 0) {
      wx.showToast({ title: '冰碎了 · 再连一次才消掉', icon: 'none', duration: 900 });
    }
    if (L.isCleared(this.state)) {
      this.finish();
      return;
    }
    // 消除后可能整盘无解，必须自动重排，否则玩家会卡死（自动重排不消耗次数）
    if (!L.hasMove(this.state)) {
      L.shuffle(this.state, null);
      this.render();
      wx.showToast({ title: '没有可连的，已自动重排', icon: 'none', duration: 1200 });
    }
  },

  // 连击只影响结算上的「最佳连击」，不改变用时/步数口径
  noteClear(res) {
    const now = Date.now();
    if (res.cleared.length === 0 && res.cracked.length === 0) return;
    if (this.lastClearAt && now - this.lastClearAt <= 4000) this.combo += 1;
    else this.combo = 1;
    this.lastClearAt = now;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
  },

  manualShuffle() {
    if (this.paused || this.dlgOpen || this.finished) return;
    if (this.state.shuffles <= 0) {
      wx.showToast({ title: '重排次数用完了', icon: 'none', duration: 1200 });
      return;
    }
    const ok = L.shuffle(this.state, null);
    if (!ok) {
      wx.showToast({ title: '重排失败', icon: 'none', duration: 1200 });
      return;
    }
    this.state.shuffles -= 1;
    this.steps += 2;
    this.render();
    wx.showToast({
      title: '已重排 · +2 步 · 还剩 ' + this.state.shuffles + ' 次',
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
      dlgCombo: this.maxCombo,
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
    const key = 'linklink_best_v2_' + this.mode;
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
    this.combo = 0;
    this.maxCombo = 0;
    this.lastClearAt = 0;
    this.stopClock();
    this.setData({
      timeText: '00:00',
      steps: 0,
      combo: 0,
      paused: false,
      dlgOpen: false,
      dlgTip: '',
    });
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
