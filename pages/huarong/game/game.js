const C = require('../../../utils/huarong.js');
const Rank = require('../../../utils/huarongRank.js');
const Safe = require('../../../utils/safe.js');

function pad2(n) {
  return n < 10 ? '0' + n : '' + n;
}

function formatTime(ms) {
  const total = Math.floor((ms || 0) / 1000);
  return pad2(Math.floor(total / 60)) + ':' + pad2(total % 60);
}

const MODE_NAMES = {
  easy: '简单模式',
  normal: '普通模式',
  hard: '困难模式',
  hell: '地狱模式',
};

// 格子边长上限：3 × 3 时舞台再大也不让格子撑到夸张
const MAX_CELL = 84;

Page({
  data: {
    mode: 'easy',
    modeName: '简单模式',
    modeLabel: '4 × 4',
    modeMax: 15,
    size: 4,
    boardW: 0,
    boardH: 0,
    tiles: [],
    steps: 0,
    timeText: '00:00',
    percent: 0,
    paused: false,
    started: false,
    over: false,
    // 结束面板
    finalSteps: 0,
    finalTime: '00:00',
    bestSteps: 0,
    bestTime: '—',
    isNewBest: false,
    rankText: '',
    saving: false,
    saveTip: '',
    exitOpen: false,
    capRight: 100,
    narrow: false,
  },

  onLoad(query) {
    const wanted = query && query.mode;
    const mode = C.MODES[wanted] ? wanted : 'easy';
    const info = C.modeInfo(mode);

    this.mode = mode;
    this.size = info.size;
    this.cell = 40;
    this.gap = 4;
    this.boardW = 0;
    this.boardH = 0;
    this.board = C.newBoard(this.size);
    this.steps = 0;
    this.elapsed = 0;
    this.startedAt = 0;
    this.timer = null;
    this.started = false;
    this.paused = false;
    this.over = false;
    this.tilesReady = false;

    const cap = Safe.capsule();
    const best = this.readBest();
    this.setData({
      mode: mode,
      modeName: MODE_NAMES[mode],
      modeLabel: info.label,
      modeMax: info.max,
      size: info.size,
      bestSteps: best.steps,
      bestTime: best.timeMs ? formatTime(best.timeMs) : '—',
      capRight: cap.padRight,
      narrow: cap.width < 620,
    });
    this.resetBoard();
  },

  onReady() {
    // 先用窗口尺寸兜底画一版：即使量不到舞台，也不会出现「中间空白」
    this.fallbackStageSize();
    // 再按真实舞台尺寸精修
    this.measureStage();
  },

  onHide() {
    // 离开页面就停表，回来继续，不做「后台也在跑」的计分
    if (!this.over && this.started) {
      this.pauseTimer();
      this.paused = true;
      this.setData({ paused: true });
    }
  },

  onUnload() {
    this.stopTimer();
  },

  // ---------- 尺寸与渲染 ----------

  measureStage(retry) {
    // 注意：wx 的选择器查询必须 exec() 才会执行，漏了它回调永远不触发，棋盘就是空白
    wx.createSelectorQuery()
      .in(this)
      .select('.stage')
      .boundingClientRect((rect) => {
        const stageW = (rect && rect.width) || 0;
        const stageH = (rect && rect.height) || 0;
        if (stageW && stageH) {
          this.applySize(stageW, stageH);
          return;
        }
        // 首帧偶尔量不到，隔一帧再试；两次都不行就沿用兜底尺寸
        if ((retry || 0) < 2) {
          setTimeout(() => this.measureStage((retry || 0) + 1), 60);
        }
      })
      .exec();
  },

  // 舞台还没量出来时的估算：窗口宽 - 页面内边距 - 左右两个操作区
  fallbackStageSize() {
    let winW = 667;
    let winH = 375;
    try {
      const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      winW = info.windowWidth || winW;
      winH = info.windowHeight || winH;
    } catch (err) {
      /* 使用默认值 */
    }
    // .dock 宽 23%（上限 186 / 下限 84），左右各一个，中间两个 8px 间距，页面左右 padding 12
    const dock = Math.min(186, Math.max(84, Math.round(winW * 0.23)));
    // 纵向：上下 padding 6 + 顶栏 36 + 主体 padding-top 4
    this.applySize(winW - 24 - dock * 2 - 16, winH - 12 - 36 - 4);
  },

  // 正方形棋盘：先按 gap=4 算，格子太小再把 gap 收到 3
  // 舞台留 8px 内缩，避免最大格子时棋盘贴住屏幕上下边缘
  applySize(stageW, stageH) {
    const size = this.size;
    const usableW = Math.max(stageW - 4, 60);
    const usableH = Math.max(stageH - 8, 60);
    let gap = 4;
    let cell = Math.floor(Math.min((usableW - gap * (size - 1)) / size, (usableH - gap * (size - 1)) / size));
    if (cell < 34) {
      gap = 3;
      cell = Math.floor(Math.min((usableW - gap * (size - 1)) / size, (usableH - gap * (size - 1)) / size));
    }
    // 3 × 3 只有 9 格，铺满会大得离谱，给个上限让它居中留白
    if (cell > MAX_CELL) cell = MAX_CELL;
    if (!(cell > 0)) cell = 24;
    this.cell = cell;
    this.gap = gap;
    this.boardW = size * cell + (size - 1) * gap;
    this.boardH = this.boardW;
    this.tilesReady = true;
    this.setData({
      boardW: this.boardW,
      boardH: this.boardH,
      tiles: this.buildTiles(),
      percent: Math.round(C.progress(this.board, size) * 100),
    });
  },

  // 每个数字一块；空格不渲染，露出底色就是「坑」
  buildTiles() {
    const size = this.size;
    const cell = this.cell;
    const gap = this.gap;
    const tiles = [];
    if (!this.tilesReady) return tiles;
    for (let i = 0; i < this.board.length; i++) {
      const v = this.board[i];
      if (!v) continue;
      const x = i % size;
      const y = (i - x) / size;
      tiles.push({
        v: v,
        index: i,
        x: x * (cell + gap),
        y: y * (cell + gap),
        w: cell,
        h: cell,
        fs: Math.max(11, Math.round(cell * 0.42)),
        // 已经站在自己位置上的数字换个颜色，进度一眼看出来
        done: v === i + 1,
      });
    }
    return tiles;
  },

  // ---------- 计时 ----------

  tickTimer() {
    if (this.paused || this.over) return;
    this.elapsed = this.startedAt ? Date.now() - this.startedAt : this.elapsed;
    this.setData({ timeText: formatTime(this.elapsed) });
  },

  startTimer() {
    if (this.timer || this.over) return;
    this.startedAt = Date.now() - this.elapsed;
    this.timer = setInterval(() => this.tickTimer(), 200);
  },

  pauseTimer() {
    if (this.startedAt) this.elapsed = Date.now() - this.startedAt;
    this.startedAt = 0;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.setData({ timeText: formatTime(this.elapsed) });
  },

  stopTimer() {
    this.pauseTimer();
  },

  resumeTimer() {
    if (!this.started || this.over) return;
    this.startTimer();
  },

  // ---------- 移动 ----------

  canPlay() {
    return !this.over && !this.paused;
  },

  tapTile(event) {
    if (!this.canPlay()) return;
    const index = Number(event.currentTarget.dataset.index);
    if (!(index >= 0)) return;
    const res = C.move(this.board, this.size, index);
    if (!res.moved) return;
    this.afterMove();
  },

  onDir(event) {
    if (!this.canPlay()) return;
    const dir = event.currentTarget.dataset.dir;
    const res = C.moveDir(this.board, this.size, dir);
    if (!res.moved) return;
    this.afterMove();
  },

  afterMove() {
    this.steps++;
    if (!this.started) {
      this.started = true;
      this.startTimer();
    }
    this.setData({
      tiles: this.buildTiles(),
      steps: this.steps,
      percent: Math.round(C.progress(this.board, this.size) * 100),
    });
    if (C.isSolved(this.board, this.size)) this.finish();
  },

  // ---------- 完成 ----------

  finish() {
    if (this.over) return;
    this.over = true;
    this.pauseTimer();
    const timeMs = this.elapsed;
    const best = this.saveBest(this.steps, timeMs);
    this.setData({
      over: true,
      paused: false,
      started: true,
      finalSteps: this.steps,
      finalTime: formatTime(timeMs),
      bestSteps: best.bestSteps,
      bestTime: best.bestTime ? formatTime(best.bestTime) : '—',
      isNewBest: best.newSteps || best.newTime,
      rankText: '',
      saving: false,
      saveTip: '',
      exitOpen: false,
    });
  },

  readBest() {
    const key = 'huarong_best_v2_' + this.mode;
    let raw = null;
    try {
      raw = wx.getStorageSync(key);
    } catch (err) {
      raw = null;
    }
    if (!raw || typeof raw !== 'object') return { steps: 0, timeMs: 0 };
    return {
      steps: Math.max(0, Math.round(Number(raw.steps) || 0)),
      timeMs: Math.max(0, Math.round(Number(raw.timeMs) || 0)),
    };
  },

  // 步数与用时各记各的最好成绩
  saveBest(steps, timeMs) {
    const prev = this.readBest();
    const newSteps = steps > 0 && (!prev.steps || steps < prev.steps);
    const newTime = timeMs > 0 && (!prev.timeMs || timeMs < prev.timeMs);
    const best = {
      steps: newSteps ? steps : prev.steps,
      timeMs: newTime ? timeMs : prev.timeMs,
    };
    try {
      wx.setStorageSync('huarong_best_v2_' + this.mode, best);
    } catch (err) {
      /* 存储失败不影响游戏 */
    }
    return { prev: prev, newSteps: newSteps, newTime: newTime, bestSteps: best.steps, bestTime: best.timeMs };
  },

  buildRecord() {
    return {
      steps: this.steps,
      timeMs: Math.round(this.elapsed),
      at: Date.now(),
    };
  },

  // ---------- 保存 ----------

  handleSaved(res, done) {
    let title = '';
    let tip = '';
    if (res && res.source === 'cloud') {
      title = res.rank > 0 ? '已存入云端 · 第 ' + res.rank + ' 名' : '已存入云端排行榜';
      tip = title;
    } else if (res && res.source === 'local') {
      title = res.rank > 0 ? '已存本机 · 第 ' + res.rank + ' 名' : '已存到本机';
      // 降级到本机时把云端失败的原因一起写在面板上（toast 太窄放不下）
      tip = res.errorText ? title + '（云端' + res.errorText + '）' : title;
    } else {
      title = '没有步数，不入榜';
      tip = title;
    }
    this.setData({ saveTip: tip });
    wx.showToast({ title: title, icon: 'none', duration: 1400 });
    if (typeof done !== 'function') return;
    setTimeout(done, 700);
  },

  handleSaveFail() {
    this.saving = false;
    this.setData({ saving: false, saveTip: '保存失败，请重试' });
    wx.showToast({ title: '保存失败，请重试', icon: 'none' });
  },

  onSaveAndExit() {
    if (this.saving) return;
    this.saving = true;
    this.setData({ saving: true, saveTip: '正在保存…' });
    const self = this;
    Rank.addRecord(this.mode, this.buildRecord())
      .then(function (res) {
        self.saving = false;
        self.setData({ saving: false });
        self.handleSaved(res, function () {
          self.leavePage();
        });
      })
      .catch(function () {
        self.handleSaveFail();
      });
  },

  onSaveStay() {
    if (this.saving) return;
    this.saving = true;
    this.setData({ saving: true, saveTip: '正在保存…' });
    const self = this;
    Rank.addRecord(this.mode, this.buildRecord())
      .then(function (res) {
        self.saving = false;
        self.setData({ saving: false });
        const title = res && res.rank > 0 ? '已保存 · 当前第 ' + res.rank + ' 名' : '已保存';
        const tip = res && res.source === 'local' && res.errorText ? title + '（云端' + res.errorText + '）' : title;
        self.setData({ saveTip: tip });
        wx.showToast({ title: title, icon: 'none', duration: 1400 });
      })
      .catch(function () {
        self.handleSaveFail();
      });
  },

  onReplay() {
    this.resetBoard();
  },

  onDiscardAndExit() {
    this.leavePage();
  },

  leavePage() {
    this.stopTimer();
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/huarong/index/index' });
      },
    });
  },

  // ---------- 控制 ----------

  resetBoard() {
    this.stopTimer();
    const shuffled = C.shuffleMode(this.mode);
    this.board = shuffled.board;
    this.steps = 0;
    this.elapsed = 0;
    this.started = false;
    this.paused = false;
    this.over = false;
    const best = this.readBest();
    this.setData({
      tiles: this.buildTiles(),
      steps: 0,
      timeText: '00:00',
      percent: Math.round(C.progress(this.board, this.size) * 100),
      paused: false,
      started: false,
      over: false,
      finalSteps: 0,
      finalTime: '00:00',
      bestSteps: best.steps,
      bestTime: best.timeMs ? formatTime(best.timeMs) : '—',
      isNewBest: false,
      rankText: '',
      saving: false,
      saveTip: '',
      exitOpen: false,
    });
  },

  restart() {
    this.resetBoard();
  },

  togglePause() {
    if (this.over) return;
    this.paused = !this.paused;
    if (this.paused) {
      this.pauseTimer();
    } else {
      this.resumeTimer();
    }
    this.setData({ paused: this.paused });
  },

  // 未完成退出：先确认，本局不计入排行榜
  goBack() {
    if (this.over || !this.started) {
      this.leavePage();
      return;
    }
    this.pauseTimer();
    this.paused = true;
    this.setData({ paused: true, exitOpen: true, saveTip: '' });
  },

  onExitCancel() {
    this.setData({ exitOpen: false });
    this.paused = false;
    this.resumeTimer();
    this.setData({ paused: false });
  },

  onExitDiscard() {
    this.leavePage();
  },

  goRank() {
    wx.navigateTo({ url: '/pages/huarong/rank/rank?mode=' + this.mode });
  },

  onShareAppMessage() {
    return {
      title: '数字华容道 ' + this.data.modeLabel + '：我用了 ' + this.steps + ' 步',
      path: '/pages/huarong/index/index',
    };
  },
});
