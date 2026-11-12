const G = require('../../../utils/game2048.js');
const Stats = require('../../../utils/game2048Stats.js');
const Safe = require('../../../utils/safe.js');

function pad2(n) {
  return n < 10 ? '0' + n : '' + n;
}

function formatTime(ms) {
  const total = Math.floor((ms || 0) / 1000);
  return pad2(Math.floor(total / 60)) + ':' + pad2(total % 60);
}

// 数字位数越多字号越小，保证 4 位数也不溢出格子
function fontSizeFor(cell, v) {
  if (!v) return 0;
  const digits = String(v).length;
  let ratio = 0.42;
  if (digits >= 4) ratio = 0.26;
  else if (digits === 3) ratio = 0.32;
  else if (digits === 2) ratio = 0.38;
  return Math.max(11, Math.round(cell * ratio));
}

Page({
  data: {
    mode: 'easy',
    modeName: '简单模式',
    modeLabel: '1024',
    target: 1024,
    size: 4,
    boardW: 0,
    boardH: 0,
    cell: 40,
    cells: [],
    score: 0,
    steps: 0,
    maxTile: 0,
    percent: 0,
    timeText: '00:00',
    paused: false,
    started: false,
    // 结算
    over: false,
    win: false,
    finalScore: 0,
    finalSteps: 0,
    finalTime: '00:00',
    finalMax: 0,
    bestScore: 0,
    bestMax: 0,
    isNewBest: false,
    saving: false,
    saveTip: '',
    saveSource: '',
    saveError: '',
    exitOpen: false,
    capRight: 100,
    narrow: false,
  },

  onLoad(query) {
    const wanted = query && query.mode;
    const mode = G.MODES[wanted] ? wanted : 'easy';
    const info = G.MODES[mode];

    this.mode = mode;
    this.size = G.SIZE;
    this.target = info.target;
    this.cell = 40;
    this.gap = 6;
    this.boardW = 0;
    this.boardH = 0;
    this.board = G.newBoard();
    this.score = 0;
    this.steps = 0;
    this.elapsed = 0;
    this.resumedAt = 0;
    this.timer = null;
    this.started = false;
    this.over = false;
    this.win = false;
    this.saved = false;
    this.saving = false;
    this.paused = false;
    this.history = [];

    const cap = Safe.capsule();
    const best = Stats.bestOf(mode);
    this.setData({
      mode: mode,
      modeName: info.name,
      modeLabel: info.label,
      target: info.target,
      size: G.SIZE,
      bestScore: best.score || 0,
      bestMax: best.max || 0,
      capRight: cap.padRight,
      narrow: cap.width < 620,
    });
    this.resetBoard();
  },

  onReady() {
    // 先按窗口尺寸兜底画一版，再按真实舞台精修：量不到也不会「中间空白」
    this.fallbackStageSize();
    this.measureStage();
  },

  onHide() {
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
    // 选择器查询必须 exec()，否则回调永远不触发
    wx.createSelectorQuery()
      .in(this)
      .select('.stage')
      .boundingClientRect((rect) => {
        const stageW = (rect && rect.width) || 0;
        const stageH = (rect && rect.height) || 0;
        if (!stageW || !stageH) {
          if ((retry || 0) < 2) {
            setTimeout(() => {
              this.measureStage((retry || 0) + 1);
            }, 60);
            return;
          }
          return;
        }
        this.applySize(stageW, stageH);
      })
      .exec();
  },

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
    // 左右各 23% 的方向区（84~186），页面左右内边距 12，主体间距 8×2
    const side = Math.min(186, Math.max(84, Math.round((winW - 24) * 0.23)));
    const stageW = winW - 24 - side * 2 - 16 - 4;
    const stageH = winH - 6 - 6 - 36 - 4;
    this.applySize(Math.max(stageW, 120), Math.max(stageH, 120));
  },

  // 正方形 4 × 4：先按 gap=6 算，格子太小把 gap 收到 4
  applySize(stageW, stageH) {
    const size = this.size;
    const usableW = Math.max(stageW - 4, 80);
    const usableH = Math.max(stageH - 8, 80);
    let gap = 6;
    let cell = Math.floor(Math.min((usableW - gap * (size - 1)) / size, (usableH - gap * (size - 1)) / size));
    if (cell < 40) {
      gap = 4;
      cell = Math.floor(Math.min((usableW - gap * (size - 1)) / size, (usableH - gap * (size - 1)) / size));
    }
    if (!(cell > 0)) cell = 24;

    this.cell = cell;
    this.gap = gap;
    this.boardW = size * cell + (size - 1) * gap;
    this.boardH = this.boardW;
    this.setData({
      cell: cell,
      boardW: this.boardW,
      boardH: this.boardH,
      cells: this.buildCells(),
    });
  },

  buildCells() {
    const size = this.size;
    const cell = this.cell;
    const gap = this.gap;
    const out = [];
    for (let i = 0; i < size * size; i++) {
      const x = i % size;
      const y = Math.floor(i / size);
      const v = this.board[i] || 0;
      out.push({
        i: i,
        x: x * (cell + gap),
        y: y * (cell + gap),
        v: v,
        level: v ? Math.round(Math.log(v) / Math.log(2)) : 0,
        fs: fontSizeFor(cell, v),
        goal: v >= this.target,
      });
    }
    return out;
  },

  // 只更新视图层的派生数据
  render() {
    const max = G.maxTile(this.board);
    this.setData({
      cells: this.buildCells(),
      score: this.score,
      steps: this.steps,
      maxTile: max,
      percent: G.progress(this.board, this.target),
    });
  },

  // ---------- 计时 ----------

  elapsedMs() {
    return this.elapsed + (this.resumedAt ? Date.now() - this.resumedAt : 0);
  },

  startTimer() {
    if (this.timer || this.over) return;
    this.started = true;
    this.resumedAt = Date.now();
    this.timer = setInterval(() => {
      this.tickTimer();
    }, 250);
    this.setData({ started: true, timeText: formatTime(0) });
  },

  tickTimer() {
    this.setData({ timeText: formatTime(this.elapsedMs()) });
  },

  pauseTimer() {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    if (this.resumedAt) {
      this.elapsed += Date.now() - this.resumedAt;
      this.resumedAt = 0;
    }
  },

  stopTimer() {
    this.pauseTimer();
  },

  resumeTimer() {
    if (this.over) return;
    if (!this.timer) {
      this.resumedAt = Date.now();
      this.timer = setInterval(() => {
        this.tickTimer();
      }, 250);
    }
  },

  // ---------- 操作 ----------

  onDir(event) {
    const dir = event && event.currentTarget ? event.currentTarget.dataset.dir : '';
    this.tryMove(dir);
  },

  onTouchStart(event) {
    const t = event && event.touches && event.touches[0];
    if (!t) return;
    this.touchX = t.clientX;
    this.touchY = t.clientY;
  },

  onTouchEnd(event) {
    const t = event && event.changedTouches && event.changedTouches[0];
    if (!t || this.touchX == null) return;
    const dx = t.clientX - this.touchX;
    const dy = t.clientY - this.touchY;
    this.touchX = null;
    const threshold = 20;
    if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) return; // 点一下不算滑
    const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
    this.tryMove(dir);
  },

  tryMove(dir) {
    if (this.over || this.paused) return;
    const res = G.move(this.board, dir, Math.random);
    if (!res.moved) return; // 方向无效：不补块、不计步、不启动计时

    if (!this.started) this.startTimer();
    this.history.push({ board: this.board.slice(), score: this.score, steps: this.steps });
    if (this.history.length > 50) this.history.shift();

    this.board = res.board;
    this.score += res.gained;
    this.steps += 1;
    this.render();

    if (G.isWin(this.board, this.target)) {
      this.finish(true);
      return;
    }
    if (G.isDead(this.board)) {
      this.finish(false);
    }
  },

  undo() {
    if (this.over || this.paused) return;
    const last = this.history.pop();
    if (!last) return;
    this.board = last.board;
    this.score = last.score;
    this.steps = last.steps;
    this.render();
  },

  // ---------- 结束 ----------

  finish(win) {
    this.over = true;
    this.win = !!win;
    this.stopTimer();
    const ms = this.elapsedMs();
    const max = G.maxTile(this.board);
    const best = Stats.saveBest(this.mode, this.score, max);
    const isNewBest = this.score > this.data.bestScore || max > this.data.bestMax;

    this.setData({
      over: true,
      win: !!win,
      paused: false,
      finalScore: this.score,
      finalSteps: this.steps,
      finalTime: formatTime(ms),
      finalMax: max,
      bestScore: best.score,
      bestMax: best.max,
      isNewBest: isNewBest,
    });

    if (win) this.saveWin(ms, max);
  },

  // 通关即自动计入统计：本机 +1，云端写一条，再取一次全服次数作为「全服第 N 次」
  saveWin(ms, max) {
    if (this.saved) return;
    this.saved = true;
    const self = this;
    const detail = { score: this.score, max: max, at: Date.now() };
    const mine = Stats.addWinLocal(this.mode);
    this.setData({ saving: true, saveTip: '正在计入统计…' });

    Stats.syncWin(this.mode, detail)
      .then(function (ok) {
        if (!ok) {
          const why = Stats.lastErrorText() || '未连接云开发';
          self.setData({
            saving: false,
            saveSource: 'local',
            saveTip: '已存本机 · 本模式第 ' + mine + ' 次通关',
            saveError: why,
          });
          return null;
        }
        return Stats.fetchGlobal().then(function (res) {
          const n = res && res.counts ? res.counts[self.mode] || 0 : 0;
          self.setData({
            saving: false,
            saveSource: 'cloud',
            saveTip: n > 0 ? '已计入全服统计 · 全服第 ' + n + ' 次通关' : '已计入全服统计',
            saveError: '',
          });
          return res;
        });
      })
      .catch(function () {
        self.setData({ saving: false, saveSource: 'local', saveTip: '已存本机 · 本模式第 ' + mine + ' 次通关' });
      });
  },

  // ---------- 按钮 ----------

  togglePause() {
    if (this.over) return;
    if (this.paused) {
      this.paused = false;
      this.setData({ paused: false });
      this.resumeTimer();
    } else {
      this.paused = true;
      this.pauseTimer();
      this.setData({ paused: true });
    }
  },

  restart() {
    this.resetBoard();
  },

  resetBoard() {
    this.stopTimer();
    const created = G.create(Math.random, 2);
    this.board = created.board;
    this.score = 0;
    this.steps = 0;
    this.elapsed = 0;
    this.resumedAt = 0;
    this.started = false;
    this.over = false;
    this.win = false;
    this.saved = false;
    this.saving = false;
    this.paused = false;
    this.history = [];
    this.setData({
      over: false,
      win: false,
      paused: false,
      started: false,
      exitOpen: false,
      saving: false,
      saveTip: '',
      saveSource: '',
      saveError: '',
      timeText: '00:00',
      finalScore: 0,
      finalSteps: 0,
      finalTime: '00:00',
      finalMax: 0,
      isNewBest: false,
    });
    this.render();
  },

  onReplay() {
    this.resetBoard();
  },

  goBack() {
    if (this.over) {
      this.leavePage();
      return;
    }
    if (!this.started) {
      this.leavePage();
      return;
    }
    this.paused = true;
    this.pauseTimer();
    this.setData({ paused: true, exitOpen: true });
  },

  onExitCancel() {
    this.paused = false;
    this.setData({ exitOpen: false, paused: false });
    this.resumeTimer();
  },

  onExitDiscard() {
    this.leavePage();
  },

  leavePage() {
    this.stopTimer();
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/game2048/index/index' });
      },
    });
  },

  onShareAppMessage() {
    return {
      title: '数字合成：' + this.data.modeName + '，目标 ' + this.data.modeLabel,
      path: '/pages/game2048/index/index',
    };
  },
});
