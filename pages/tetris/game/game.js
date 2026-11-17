const T = require('../../../utils/tetris.js');
const Rank = require('../../../utils/rank.js');
const Safe = require('../../../utils/safe.js');

const MODE_NAMES = {
  classic: '经典模式',
  casual: '娱乐模式',
  crazy: '疯狂模式',
  funny: '搞笑模式',
};

const ROWS = T.ROWS;
const COLS = T.COLS;
const NEXT_UNIT = 12;
// 与首页可选速度保持一致
const SPEED_VALUES = [1, 1.2, 1.5, 2];

function pad2(n) {
  return n < 10 ? '0' + n : '' + n;
}

function formatTime(ms) {
  const total = Math.floor(ms / 1000);
  return pad2(Math.floor(total / 60)) + ':' + pad2(total % 60);
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

function drawCell(ctx, x, y, size, color) {
  const pad = Math.max(1, size * 0.07);
  const s = size - pad * 2;
  const r = Math.max(2, size * 0.2);
  ctx.fillStyle = color;
  roundRect(ctx, x + pad, y + pad, s, s, r);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.24)';
  roundRect(ctx, x + pad + s * 0.16, y + pad + s * 0.14, s * 0.68, s * 0.2, r * 0.6);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  roundRect(ctx, x + pad + s * 0.14, y + pad + s * 0.74, s * 0.72, s * 0.16, r * 0.5);
  ctx.fill();
}

function drawGhost(ctx, x, y, size, color) {
  const pad = Math.max(1, size * 0.12);
  ctx.save();
  ctx.globalAlpha = 0.34;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  roundRect(ctx, x + pad, y + pad, size - pad * 2, size - pad * 2, Math.max(2, size * 0.18));
  ctx.stroke();
  ctx.restore();
}

Page({
  data: {
    mode: 'classic',
    modeName: '经典模式',
    rotateCap: '',
    flipHint: '',
    dropGlyph: '⇓',
    dropCap: '按住加速',
    hardGlyph: '↓',
    hardCap: '直落到底',
    hardUp: false,
    capRight: 100,
    narrow: false,
    speed: 1,
    speedText: '1.0',
    score: 0,
    lines: 0,
    timeText: '00:00',
    stageFactor: '1.00',
    intervalText: '1000',
    boardW: 0,
    boardH: 0,
    nextCells: [],
    nextW: 28,
    nextH: 28,
    nextUnit: NEXT_UNIT,
    paused: false,
    over: false,
    best: 0,
    finalScore: 0,
    finalLines: 0,
    finalTime: '00:00',
    isNewBest: false,
    rankText: '',
    canvasReady: false,
    saving: false,
    saveTip: '',
    exitOpen: false,
    exitSaving: false,
  },

  onLoad(query) {
    const wanted = query && query.mode;
    const mode = MODE_NAMES[wanted] ? wanted : 'classic';
    let speed = Number(query && query.speed);
    if (SPEED_VALUES.indexOf(speed) < 0) speed = 1;

    this.mode = mode;
    this.speed = speed;
    // 搞笑模式：形状同娱乐模式，但从下往上爬，左右键反向
    this.rise = mode === 'funny';
    this.bag = [];
    this.board = T.newBoard();
    this.cellSize = 14;
    this.boardW = 0;
    this.boardH = 0;
    this.score = 0;
    this.lines = 0;
    this.elapsed = 0;
    this.acc = 0;
    this.hudAcc = 0;
    this.lastTs = 0;
    this.paused = false;
    this.over = false;
    this.boost = false;
    this.running = false;
    this.needDraw = true;
    this.piece = null;
    this.next = null;
    this.px = 0;
    this.py = 0;
    this.canvas = null;
    this.ctx = null;

    let dpr = 2;
    try {
      const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      dpr = info.pixelRatio || 2;
    } catch (err) {
      dpr = 2;
    }
    this.dpr = dpr;
    this.frameBound = this.frame.bind(this);

    const cap = Safe.capsule();
    this.setData({
      mode: mode,
      modeName: MODE_NAMES[mode],
      speed: speed,
      speedText: speed.toFixed(1),
      rotateCap: mode === 'crazy' ? '换形' : '',
      flipHint: this.rise ? '↑ 上爬 · 反向' : '',
      dropGlyph: this.rise ? '⇑' : '⇓',
      // 一键到底：搞笑模式是往上爬，箭头和说明都要跟着翻
      hardGlyph: this.rise ? '↑' : '↓',
      hardCap: this.rise ? '直冲到顶' : '直落到底',
      hardUp: this.rise,
      // 右上角胶囊避让；窄屏再收起次要标签
      capRight: cap.padRight,
      narrow: cap.width < 620,
    });
  },

  onReady() {
    this.measureStage();
  },

  measureStage() {
    wx.createSelectorQuery()
      .in(this)
      .select('.stage')
      .boundingClientRect((rect) => {
        let stageW = rect && rect.width ? rect.width : 0;
        let stageH = rect && rect.height ? rect.height : 0;
        if (!stageW || !stageH) {
          let winW = 375;
          let winH = 667;
          try {
            const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
            winW = info.windowWidth || winW;
            winH = info.windowHeight || winH;
          } catch (err) {
            /* 使用默认值 */
          }
          stageW = winW - 24;
          stageH = winH - 260;
        }
        const cell = Math.max(7, Math.floor(Math.min((stageW - 6) / COLS, (stageH - 6) / ROWS)));
        this.cellSize = cell;
        this.boardW = cell * COLS;
        this.boardH = cell * ROWS;
        this.setData({ boardW: this.boardW, boardH: this.boardH }, () => {
          this.initCanvas();
        });
      })
      .exec();
  },

  initCanvas() {
    wx.createSelectorQuery()
      .in(this)
      .select('#board')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res || !res[0] || !res[0].node) {
          this.setData({ canvasReady: false });
          return;
        }
        const canvas = res[0].node;
        const ctx = canvas.getContext('2d');
        canvas.width = this.boardW * this.dpr;
        canvas.height = this.boardH * this.dpr;
        ctx.scale(this.dpr, this.dpr);
        this.canvas = canvas;
        this.ctx = ctx;
        this.setData({ canvasReady: true });
        this.running = true;
        this.resetGame();
        this.frameBound = this.frame.bind(this);
        this.canvas.requestAnimationFrame(this.frameBound);
      });
  },

  // ---------- 游戏流程 ----------

  resetGame() {
    this.board = T.newBoard();
    this.bag = T.createBag();
    this.score = 0;
    this.lines = 0;
    this.elapsed = 0;
    this.acc = 0;
    this.hudAcc = 0;
    this.lastTs = 0;
    this.over = false;
    this.paused = false;
    this.boost = false;
    this.piece = null;
    this.next = this.genPiece();
    this.spawn();
    this.needDraw = true;
    this.setData({
      over: false,
      paused: false,
      score: 0,
      lines: 0,
      timeText: '00:00',
      stageFactor: '1.00',
      intervalText: String(Math.round(this.interval())),
      isNewBest: false,
      rankText: '',
      saving: false,
      saveTip: '',
      exitOpen: false,
      exitSaving: false,
    });
  },

  genPiece() {
    if (this.mode === 'casual' || this.mode === 'crazy' || this.mode === 'funny') return T.makePiece(this.mode);
    if (!this.bag || this.bag.length === 0) this.bag = T.createBag();
    return this.bag.shift();
  },

  // 统一走这个判断，上落模式顶部也算墙
  hits(matrix, x, y) {
    return T.collide(this.board, matrix, x, y, this.rise);
  },

  spawn() {
    this.piece = this.next || this.genPiece();
    this.next = this.genPiece();
    this.px = T.spawnX(this.piece.matrix);
    this.py = T.spawnY(this.piece.matrix, this.rise);
    this.acc = 0;
    this.updateNextPreview(this.next);
    this.needDraw = true;
    if (this.hits(this.piece.matrix, this.px, this.py)) {
      this.gameOver();
    }
  },

  tick() {
    if (!this.piece || this.over) return;
    this.needDraw = true;
    const ny = this.rise ? this.py - 1 : this.py + 1;
    if (!this.hits(this.piece.matrix, this.px, ny)) {
      this.py = ny;
    } else {
      this.lockPiece();
    }
  },

  lockPiece() {
    const overflow = T.lockPiece(this.board, this.piece.matrix, this.px, this.py, this.piece.color);
    const result = T.clearLines(this.board, this.rise);
    this.board = result.board;
    if (result.cleared > 0) {
      this.lines += result.cleared;
      this.score += T.lineScore(result.cleared);
    }
    this.piece = null;
    this.needDraw = true;
    if (overflow) {
      this.gameOver();
      return;
    }
    this.spawn();
  },

  gameOver() {
    if (this.over) return;
    this.over = true;
    this.piece = null;
    this.needDraw = true;
    this.stopRepeat();
    this.stopBoost();
    const bestInfo = this.saveBest();
    // 成绩不自动入库，等玩家在弹窗里确认后再写排行榜
    this.setData({
      over: true,
      finalScore: this.score,
      finalLines: this.lines,
      finalTime: formatTime(this.elapsed),
      best: bestInfo.best,
      isNewBest: this.score > bestInfo.prev && this.score > 0,
      rankText: '',
      saving: false,
      saveTip: '',
      exitOpen: false,
    });
  },

  // ---------- 成绩保存与退出 ----------

  buildRecord() {
    return {
      score: this.score,
      timeMs: Math.round(this.elapsed),
      speed: this.speed,
      at: Date.now(),
    };
  },

  hasProgress() {
    return this.score > 0 || this.elapsed > 3000;
  },

  // 顶部返回键 / 暂停弹窗的返回首页都走这里
  requestExit() {
    this.stopRepeat();
    this.stopBoost();
    if (this.over || !this.hasProgress()) {
      this.leavePage();
      return;
    }
    this.paused = true;
    this.lastTs = 0;
    this.needDraw = true;
    this.setData({ paused: true, exitOpen: true, exitSaving: false, saveTip: '' });
  },

  leavePage() {
    this.running = false;
    this.stopRepeat();
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/tetris/index/index' });
      },
    });
  },

  handleSaved(res, done) {
    let title = '';
    if (res && res.source === 'cloud') {
      title = res.rank > 0 ? '已存入云端 · 第 ' + res.rank + ' 名' : '已存入云端排行榜';
    } else if (res && res.source === 'local') {
      title = res.rank > 0 ? '已存本机 · 第 ' + res.rank + ' 名' : '已存到本机';
    } else {
      title = '0 分不入榜';
    }
    this.setData({ saveTip: title });
    wx.showToast({ title: title, icon: 'none', duration: 1400 });
    setTimeout(done, 700);
  },

  handleSaveFail() {
    this.saving = false;
    this.exitSaving = false;
    this.setData({ saving: false, exitSaving: false, saveTip: '保存失败，请重试' });
    wx.showToast({ title: '保存失败，请重试', icon: 'none' });
  },

  // 游戏结束弹窗：保存并退出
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

  // 游戏结束弹窗：不保存直接退出
  onDiscardAndExit() {
    this.leavePage();
  },

  // 游戏结束弹窗：再来一局（本局不保存）
  onReplay() {
    this.resetGame();
  },

  // 未结束退出弹窗：保存并退出
  onExitSave() {
    if (this.exitSaving) return;
    this.exitSaving = true;
    this.setData({ exitSaving: true, saveTip: '正在保存…' });
    const self = this;
    Rank.addRecord(this.mode, this.buildRecord())
      .then(function (res) {
        self.exitSaving = false;
        self.setData({ exitSaving: false });
        self.handleSaved(res, function () {
          self.leavePage();
        });
      })
      .catch(function () {
        self.handleSaveFail();
      });
  },

  // 未结束退出弹窗：直接退出，不保存
  onExitDiscard() {
    this.leavePage();
  },

  // 未结束退出弹窗：继续游戏
  onExitCancel() {
    this.setData({ exitOpen: false, saveTip: '' });
    this.resumeGame();
  },

  saveBest() {
    const key = 'tetris_best_v2_' + this.mode + '_' + this.speed;
    let prev = 0;
    try {
      prev = Number(wx.getStorageSync(key) || 0);
    } catch (err) {
      prev = 0;
    }
    const best = Math.max(prev, this.score);
    if (this.score > prev) {
      try {
        wx.setStorageSync(key, this.score);
      } catch (err) {
        /* 忽略存储失败 */
      }
    }
    return { prev: prev, best: best };
  },

  // ---------- 速度计算 ----------
  // 时间倍率是「相加」的（1.0 → 1.1 → 1.2 …），所选倍速再乘上去；
  // 长按下落键时在此基础上再把速度翻一倍。

  tier() {
    return T.stageTier(this.elapsed);
  },

  interval() {
    return T.dropInterval(this.tier(), this.speed, this.boost);
  },

  updateHud() {
    this.setData({
      score: this.score,
      lines: this.lines,
      timeText: formatTime(this.elapsed),
      stageFactor: T.stageFactor(this.tier()).toFixed(2),
      intervalText: String(Math.round(this.interval())),
    });
  },

  updateNextPreview(piece) {
    const m = piece.matrix;
    const size = T.shapeSize(m);
    const cols = Math.max(2, size.w);
    const rows = Math.max(2, size.h);
    const cells = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const on = y < m.length && x < m[y].length && m[y][x];
        cells.push({
          i: y * cols + x,
          on: !!on,
          color: on ? piece.color : 'transparent',
        });
      }
    }
    this.setData({
      nextCells: cells,
      nextW: cols * NEXT_UNIT,
      nextH: rows * NEXT_UNIT,
      nextUnit: NEXT_UNIT,
    });
  },

  // ---------- 操作 ----------

  canAct() {
    return !!this.piece && !this.paused && !this.over && !!this.ctx;
  },

  move(dx) {
    if (!this.canAct()) return;
    if (!this.hits(this.piece.matrix, this.px + dx, this.py)) {
      this.px += dx;
      this.needDraw = true;
    }
  },

  rotate(dir) {
    if (!this.canAct()) return;
    const rotated = dir < 0 ? T.rotateCCW(this.piece.matrix) : T.rotateCW(this.piece.matrix);
    // 上落模式撞的是顶墙，踢墙时优先往下让位
    const kicks = this.rise
      ? [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, 1], [-1, 1], [1, 1]]
      : [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, -1], [-1, -1], [1, -1]];
    for (let i = 0; i < kicks.length; i++) {
      const nx = this.px + kicks[i][0];
      const ny = this.py + kicks[i][1];
      if (!this.hits(rotated, nx, ny)) {
        this.piece.matrix = rotated;
        this.px = nx;
        this.py = ny;
        this.needDraw = true;
        return;
      }
    }
  },

  // 疯狂模式：不旋转，直接随机换成一个新形状（颜色也换，方便看出变化）
  mutate() {
    if (!this.canAct()) return;
    const res = T.reshapePiece(this.board, this.piece.matrix, this.px, this.py);
    if (!res) {
      // 附近实在放不下，保持原形状，给个轻微反馈
      if (wx.vibrateShort) {
        try {
          wx.vibrateShort({ type: 'light' });
        } catch (err) {
          /* 忽略 */
        }
      }
      return;
    }
    this.piece.matrix = res.matrix;
    this.piece.color = T.randomColor();
    this.piece.key = 'R' + T.cellCount(res.matrix);
    this.px = res.px;
    this.py = res.py;
    this.needDraw = true;
  },

  softDrop() {
    if (!this.canAct()) return;
    const ny = this.rise ? this.py - 1 : this.py + 1;
    if (!this.hits(this.piece.matrix, this.px, ny)) {
      this.py = ny;
      this.acc = 0;
      this.needDraw = true;
    } else {
      this.lockPiece();
      this.updateHud();
    }
  },

  // ⇓ / ⇑：按住不放 = 常态 3 倍速下落，松手立刻回到正常节奏
  // 已贴到 120ms 下限时加速不再叠加（按了也不会更快）
  pressDrop() {
    if (!this.canAct()) return;
    this.boost = true;
    // 按下先落一格，单击一下也有反馈（不再是「一点击直接到底」）
    this.softDrop();
  },

  releaseDrop() {
    this.boost = false;
  },

  // ↓ / ↑：一键直落到底，落点立刻锁定
  // 刻意不加分：加分口径一变，排行榜的历史成绩就跟着失真，这里只做「省时间」
  hardDrop() {
    if (!this.canAct()) return;
    const m = this.piece.matrix;
    const dist = this.rise
      ? T.riseDistance(this.board, m, this.px, this.py)
      : T.dropDistance(this.board, m, this.px, this.py);
    if (dist > 0) this.py += this.rise ? -dist : dist;
    this.needDraw = true;
    this.lockPiece();
    this.updateHud();
    try {
      wx.vibrateShort({ type: 'light' });
    } catch (err) {
      /* 忽略 */
    }
  },

  stopBoost() {
    this.boost = false;
  },

  // 搞笑模式把左右输入反过来（只翻输入，物理方向不变）
  inputDx(dir) {
    return this.rise ? -dir : dir;
  },

  // 长按左右持续移动
  pressMove(event) {
    const dir = Number(event.currentTarget.dataset.dir) === -1 ? -1 : 1;
    const dx = this.inputDx(dir);
    this.move(dx);
    this.stopRepeat();
    this.repeatDelay = setTimeout(() => {
      this.repeatTimer = setInterval(() => {
        this.move(dx);
      }, 90);
    }, 320);
  },

  releaseMove() {
    this.stopRepeat();
  },

  stopRepeat() {
    if (this.repeatDelay) {
      clearTimeout(this.repeatDelay);
      this.repeatDelay = null;
    }
    if (this.repeatTimer) {
      clearInterval(this.repeatTimer);
      this.repeatTimer = null;
    }
  },

  onLeft() {
    this.move(this.inputDx(-1));
  },

  onRight() {
    this.move(this.inputDx(1));
  },

  onRotate() {
    if (this.mode === 'crazy') {
      this.mutate();
      return;
    }
    this.rotate(1);
  },

  togglePause() {
    if (this.over) return;
    this.stopRepeat();
    this.stopBoost();
    this.paused = !this.paused;
    this.lastTs = 0;
    this.needDraw = true;
    this.setData({ paused: this.paused });
  },

  resumeGame() {
    if (this.over) return;
    this.paused = false;
    this.stopBoost();
    this.lastTs = 0;
    this.needDraw = true;
    this.setData({ paused: false });
  },

  restartGame() {
    this.resetGame();
  },

  goRank() {
    wx.navigateTo({
      url: '/pages/tetris/rank/rank?mode=' + this.mode,
    });
  },

  goBack() {
    this.requestExit();
  },

  onShareAppMessage() {
    return {
      title: '我在俄罗斯方块里消了 ' + this.lines + ' 行，来试试',
      path: '/pages/tetris/index/index',
    };
  },

  // ---------- 主循环 ----------

  frame(ts) {
    if (!this.running) return;
    const now = typeof ts === 'number' ? ts : Date.now();
    let dt = this.lastTs ? now - this.lastTs : 16;
    this.lastTs = now;
    if (!(dt > 0)) dt = 16;
    if (dt > 200) dt = 200;

    if (!this.paused && !this.over && this.piece) {
      this.elapsed += dt;
      this.acc += dt;
      let guard = 0;
      while (this.acc >= this.interval() && guard < 20) {
        this.acc -= this.interval();
        this.tick();
        guard++;
        if (this.over || !this.piece) break;
      }
      this.hudAcc += dt;
      if (this.hudAcc >= 200) {
        this.hudAcc = 0;
        this.updateHud();
      }
    }

    if (this.needDraw) this.draw();

    if (this.canvas) {
      this.rafId = this.canvas.requestAnimationFrame(this.frameBound);
    }
  },

  // ---------- 渲染 ----------

  draw() {
    const ctx = this.ctx;
    if (!ctx) return;
    const cell = this.cellSize;
    const w = this.boardW;
    const h = this.boardH;
    this.needDraw = false;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0a0d19';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(110,130,190,0.10)';
    ctx.lineWidth = 1;
    for (let x = 1; x < COLS; x++) {
      ctx.beginPath();
      ctx.moveTo(x * cell + 0.5, 0);
      ctx.lineTo(x * cell + 0.5, h);
      ctx.stroke();
    }
    for (let y = 1; y < ROWS; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y * cell + 0.5);
      ctx.lineTo(w, y * cell + 0.5);
      ctx.stroke();
    }

    for (let y = 0; y < ROWS; y++) {
      const row = this.board[y];
      for (let x = 0; x < COLS; x++) {
        if (row[x]) drawCell(ctx, x * cell, y * cell, cell, row[x]);
      }
    }

    if (this.piece) {
      const m = this.piece.matrix;
      const ghost = this.rise
        ? T.riseDistance(this.board, m, this.px, this.py)
        : T.dropDistance(this.board, m, this.px, this.py);
      if (ghost > 0) {
        const baseY = this.rise ? this.py - ghost : this.py + ghost;
        for (let y = 0; y < m.length; y++) {
          for (let x = 0; x < m[y].length; x++) {
            if (!m[y][x]) continue;
            drawGhost(ctx, (this.px + x) * cell, (baseY + y) * cell, cell, this.piece.color);
          }
        }
      }
      for (let y = 0; y < m.length; y++) {
        for (let x = 0; x < m[y].length; x++) {
          if (!m[y][x]) continue;
          drawCell(ctx, (this.px + x) * cell, (this.py + y) * cell, cell, this.piece.color);
        }
      }
    }

    ctx.strokeStyle = 'rgba(120,150,255,0.18)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
  },

  onHide() {
    this.stopRepeat();
    this.stopBoost();
    if (!this.over && !this.paused) {
      this.paused = true;
      this.lastTs = 0;
      this.needDraw = true;
      this.setData({ paused: true });
    }
  },

  onUnload() {
    this.running = false;
    this.stopRepeat();
    if (this.canvas && this.rafId) {
      try {
        this.canvas.cancelAnimationFrame(this.rafId);
      } catch (err) {
        /* 忽略 */
      }
    }
  },
});
