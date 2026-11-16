const Z = require('../../../utils/maze.js');
const Rank = require('../../../utils/arcadeRank.js');
const Safe = require('../../../utils/safe.js');

const RANK_GAME = 'maze';
const SWIPE = 18;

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
    modeName: '简单',
    modeLabel: '9 × 9',
    cells: [],
    cell: 22,
    fs: 11,
    boardW: 0,
    timeText: '00:00',
    steps: 0,
    relicGot: 0,
    relicTotal: 0,
    exitOpen: false,
    paused: false,
    dlgOpen: false,
    dlgTime: '',
    dlgSteps: 0,
    dlgTip: '',
  },

  onLoad(query) {
    const mode = Z.MODES[query && query.mode] ? query.mode : 'easy';
    this.mode = mode;
    this.state = Z.generate(mode);
    this.pos = this.state.start;
    this.steps = 0;
    this.elapsedBase = 0;
    this.startedAt = 0;
    this.timer = null;
    this.finished = false;
    this.paused = false;
    this.dlgOpen = false;
    this.touch = null;
    // 走过的格子留在记忆里，看不见的地方是黑的
    this.seen = [];
    for (let i = 0; i < this.state.size * this.state.size; i++) this.seen.push(false);

    const info = Z.modeInfo(mode);
    this.setData({
      modeName: info.name,
      modeLabel: info.label,
      capRight: Safe.capsule().padRight,
      relicTotal: Z.relicCount(this.state),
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
    const size = this.state.size;
    let cell = Math.floor(Math.min(stageW, stageH) / size);
    if (cell > 36) cell = 36;
    if (cell < 12) cell = 12;
    this.setData({
      cell: cell,
      fs: Math.max(9, Math.floor(cell * 0.52)),
      boardW: cell * size,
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
    const size = this.state.size;
    const fog = this.state.fog || 2;
    const vis = Z.visibleMap(this.state, this.pos, fog);
    const list = [];
    for (let i = 0; i < size * size; i++) {
      if (vis[i]) this.seen[i] = true;
      const wall = this.state.cells[i];
      const x = i % size;
      const y = Math.floor(i / size);
      const on = i === this.pos;
      const goal = i === this.state.goal;
      const relic = Z.atRelic(this.state, i);
      const known = vis[i] || this.seen[i];
      let text = '';
      if (on) text = '●';
      else if (relic && known) text = '◆';
      else if (goal && known) text = '★';

      let cls = 'cell';
      if (!known) cls += ' cell-dark';
      else if (!vis[i]) cls += ' cell-remembered';
      if (on) cls += ' cell-on';
      if (goal) cls += ' cell-goal';
      if (goal && !Z.exitOpen(this.state)) cls += ' cell-lock';
      if (relic) cls += ' cell-relic';

      // 没走到过的地方连墙都不画：只留一个黑块，
      // 否则墙的轮廓会把整张迷宫的走向透出去，迷雾就白做了
      const w = known ? 2 : 0;
      list.push({
        i: i,
        cls: cls,
        t: wall & Z.N ? w : 0,
        l: wall & Z.W ? w : 0,
        r: x === size - 1 && wall & Z.E ? w : 0,
        b: y === size - 1 && wall & Z.S ? w : 0,
        on: on,
        goal: goal,
        text: text,
      });
    }
    return list;
  },

  render() {
    const left = Z.relicsLeft(this.state);
    this.setData({
      cells: this.buildCells(),
      steps: this.steps,
      relicGot: Z.relicCount(this.state) - left,
      exitOpen: left === 0,
    });
  },

  // ---------- 操作 ----------

  onDir(event) {
    const dir = event.currentTarget.dataset.dir;
    this.tryMove(dir);
  },

  onTouchStart(event) {
    const t = event.touches && event.touches[0];
    if (!t) return;
    this.touch = { x: t.clientX, y: t.clientY };
  },

  onTouchEnd(event) {
    if (!this.touch) return;
    const t = event.changedTouches && event.changedTouches[0];
    const start = this.touch;
    this.touch = null;
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < SWIPE && Math.abs(dy) < SWIPE) return;
    if (Math.abs(dx) >= Math.abs(dy)) this.tryMove(dx > 0 ? 'right' : 'left');
    else this.tryMove(dy > 0 ? 'down' : 'up');
  },

  tryMove(dir) {
    if (this.paused || this.dlgOpen || this.finished) return;
    const next = Z.move(this.state, this.pos, dir);
    if (next < 0) return;
    this.pos = next;
    this.steps++;
    if (!this.timer) this.startClock();

    const got = Z.collectRelic(this.state, this.pos);
    this.render();
    if (got) {
      const left = Z.relicsLeft(this.state);
      wx.showToast({
        title: left > 0 ? '拾到符文 · 还差 ' + left + ' 枚' : '符文集齐 · 出口已开',
        icon: 'none',
        duration: 1100,
      });
    }
    if (Z.atGoal(this.state, this.pos)) {
      if (Z.exitOpen(this.state)) this.finish();
      else {
        wx.showToast({
          title: '出口还锁着 · 还差 ' + Z.relicsLeft(this.state) + ' 枚符文',
          icon: 'none',
          duration: 1200,
        });
      }
    }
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
    const key = 'maze_best_v2_' + this.mode;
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
    this.state = Z.generate(this.mode);
    this.pos = this.state.start;
    this.steps = 0;
    this.elapsedBase = 0;
    this.startedAt = 0;
    this.finished = false;
    this.paused = false;
    this.dlgOpen = false;
    this.stopClock();
    this.seen = [];
    for (let i = 0; i < this.state.size * this.state.size; i++) this.seen.push(false);
    this.setData({
      timeText: '00:00',
      steps: 0,
      paused: false,
      dlgOpen: false,
      dlgTip: '',
      relicTotal: Z.relicCount(this.state),
    });
    this.render();
  },

  goBack() {
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/maze/index/index' });
      },
    });
  },
});
