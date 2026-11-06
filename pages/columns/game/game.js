const C = require('../../../utils/columns.js');
const Rank = require('../../../utils/columnsRank.js');
const Safe = require('../../../utils/safe.js');

const MODE_NAMES = {
  classic: '经典模式',
  fun: '娱乐模式',
  crazy: '疯狂模式',
};

const ROWS = C.ROWS;
const COLS = C.COLS;
// 「下一个」预览里每颗宝石的边长
const NEXT_UNIT = 20;
// 与首页可选速度保持一致
const SPEED_VALUES = [1, 1.2, 1.5, 2];

function pad2(n) {
  return n < 10 ? '0' + n : '' + n;
}

function formatTime(ms) {
  const total = Math.floor(ms / 1000);
  return pad2(Math.floor(total / 60)) + ':' + pad2(total % 60);
}

// 宝石画成圆，和俄罗斯方块的方块形态区分开
const RAINBOW_STOPS = ['#f87171', '#fb923c', '#facc15', '#34d399', '#22d3ee', '#60a5fa', '#a855f7'];

function drawGem(ctx, x, y, size, value) {
  const cx = x + size / 2;
  const cy = y + size / 2;
  const r = Math.max(2, size * 0.42);
  const rainbow = C.isRainbow(value);

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  if (rainbow) {
    // 彩虹球：斜向线性渐变拼七色（比 conic-gradient 稳，各端 WebView 都认）
    // 拿不到渐变对象时退回兜底色，别让一颗宝石把整局画崩
    let grad = null;
    if (typeof ctx.createLinearGradient === 'function') {
      grad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    }
    if (grad && typeof grad.addColorStop === 'function') {
      for (let i = 0; i < RAINBOW_STOPS.length; i++) {
        grad.addColorStop(i / (RAINBOW_STOPS.length - 1), RAINBOW_STOPS[i]);
      }
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = C.gemColor(value);
    }
  } else {
    ctx.fillStyle = C.gemColor(value);
  }
  ctx.fill();

  // 左上高光
  ctx.beginPath();
  ctx.arc(cx - r * 0.3, cy - r * 0.32, r * 0.34, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fill();

  // 描边压暗，颗颗分明；彩虹改用亮边，跟普通宝石区分开
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = rainbow ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.30)';
  ctx.lineWidth = rainbow ? 1.5 : 1;
  ctx.stroke();
}

function drawGhostGem(ctx, x, y, size, value) {
  const cx = x + size / 2;
  const cy = y + size / 2;
  const r = Math.max(2, size * 0.42);
  ctx.save();
  ctx.globalAlpha = 0.34;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  // 彩虹的虚影没有单一颜色，用白圈提示「万能不能落这里」
  ctx.strokeStyle = C.isRainbow(value) ? '#ffffff' : C.gemColor(value);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

// 圆角矩形路径（Canvas 2D 的 roundRect 不是所有基础库都有，手画）
function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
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

// 疯狂模式的石块：灰色岩块 + 顶部亮面 + 两颗石斑，一眼看出「不是宝石」
function drawWall(ctx, x, y, size) {
  const pad = Math.max(1, size * 0.06);
  const w = size - pad * 2;
  const r = Math.max(1.5, size * 0.18);

  roundRectPath(ctx, x + pad, y + pad, w, w, r);
  ctx.fillStyle = '#6b7488';
  ctx.fill();

  // 顶部亮面
  ctx.save();
  roundRectPath(ctx, x + pad, y + pad, w, w, r);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(x + pad, y + pad, w, Math.max(1, w * 0.38));
  ctx.restore();

  // 描边
  roundRectPath(ctx, x + pad, y + pad, w, w, r);
  ctx.strokeStyle = 'rgba(12,16,28,0.75)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 石斑
  ctx.fillStyle = 'rgba(28,34,50,0.38)';
  ctx.beginPath();
  ctx.arc(x + pad + w * 0.34, y + pad + w * 0.64, Math.max(0.6, w * 0.09), 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + pad + w * 0.66, y + pad + w * 0.7, Math.max(0.5, w * 0.07), 0, Math.PI * 2);
  ctx.fill();
}

Page({
  data: {
    mode: 'classic',
    modeName: '经典模式',
    modeHint: '',
    capRight: 100,
    narrow: false,
    speed: 1,
    speedText: '1.0',
    score: 0,
    gems: 0,
    comboText: '',
    timeText: '00:00',
    stageFactor: '1.00',
    intervalText: '1000',
    boardW: 0,
    boardH: 0,
    nextCells: [],
    nextW: NEXT_UNIT,
    nextH: NEXT_UNIT * 2,
    paused: false,
    over: false,
    best: 0,
    finalScore: 0,
    finalGems: 0,
    finalChain: 0,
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
    this.board = C.newBoard();
    this.cellSize = 12;
    this.boardW = 0;
    this.boardH = 0;
    this.score = 0;
    this.gems = 0;
    this.maxChain = 0;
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
    this.comboTimer = null;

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
      modeHint: mode === 'fun' ? '开局 15 颗' : mode === 'crazy' ? '10 块石头' : '',
      speed: speed,
      speedText: speed.toFixed(1),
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
          let winW = 667;
          let winH = 375;
          try {
            const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
            winW = info.windowWidth || winW;
            winH = info.windowHeight || winH;
          } catch (err) {
            /* 使用默认值 */
          }
          stageW = winW - 24;
          stageH = winH - 60;
        }
        // 12 列 × 20 行，取长宽都不溢出的最小格宽
        const cell = Math.max(7, Math.floor(Math.min((stageW - 6) / COLS, (stageH - 8) / ROWS)));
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
    this.board = C.newBoard();
    // 娱乐模式：下方 16 行的范围里预先落 15 颗宝石
    if (this.mode === 'fun') C.fillFunBoard(this.board);
    // 疯狂模式：底部 10 行里随机撒 10 块不可消的石头
    if (this.mode === 'crazy') C.fillCrazyBoard(this.board);
    this.score = 0;
    this.gems = 0;
    this.maxChain = 0;
    this.elapsed = 0;
    this.acc = 0;
    this.hudAcc = 0;
    this.lastTs = 0;
    this.over = false;
    this.paused = false;
    this.boost = false;
    this.piece = null;
    this.next = C.randomPair();
    this.spawn();
    this.needDraw = true;
    this.clearCombo();
    this.setData({
      over: false,
      paused: false,
      score: 0,
      gems: 0,
      comboText: '',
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

  spawn() {
    this.piece = this.next || C.randomPair();
    this.next = C.randomPair();
    this.px = C.spawnX(this.piece);
    this.py = C.spawnY();
    this.acc = 0;
    this.updateNextPreview(this.next);
    this.needDraw = true;
    if (C.collide(this.board, this.piece, this.px, this.py)) {
      this.gameOver();
    }
  },

  tick() {
    if (!this.piece || this.over) return;
    this.needDraw = true;
    if (!C.collide(this.board, this.piece, this.px, this.py + 1)) {
      this.py++;
    } else {
      this.lock();
    }
  },

  // 落地：写进棋盘 → 补位 + 反复消除（可连锁）
  lock() {
    const locked = C.lockPiece(this.board, this.piece, this.px, this.py);
    const result = C.resolve(this.board);
    this.piece = null;
    this.needDraw = true;

    if (result.gems > 0) {
      this.gems += result.gems;
      this.score += result.score;
      if (result.chain > this.maxChain) this.maxChain = result.chain;
      if (result.chain >= 2) this.flashCombo(result.chain);
    }

    if (locked.overflow) {
      this.gameOver();
      return;
    }
    this.spawn();
  },

  flashCombo(chain) {
    this.setData({ comboText: '连锁 ×' + chain });
    if (this.comboTimer) clearTimeout(this.comboTimer);
    this.comboTimer = setTimeout(() => {
      this.comboTimer = null;
      this.setData({ comboText: '' });
    }, 1200);
  },

  clearCombo() {
    if (this.comboTimer) {
      clearTimeout(this.comboTimer);
      this.comboTimer = null;
    }
  },

  gameOver() {
    if (this.over) return;
    this.over = true;
    this.piece = null;
    this.needDraw = true;
    this.stopRepeat();
    this.stopBoost();
    this.clearCombo();
    const bestInfo = this.saveBest();
    // 成绩不自动入库，等玩家在弹窗里确认后再写排行榜
    this.setData({
      over: true,
      comboText: '',
      finalScore: this.score,
      finalGems: this.gems,
      finalChain: this.maxChain,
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
    this.clearCombo();
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/columns/index/index' });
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
    if (typeof done !== 'function') return;
    setTimeout(done, 700);
  },

  handleSaveFail() {
    this.saving = false;
    this.exitSaving = false;
    this.setData({ saving: false, exitSaving: false, saveTip: '保存失败，请重试' });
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

  onDiscardAndExit() {
    this.leavePage();
  },

  onReplay() {
    this.resetGame();
  },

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

  onExitDiscard() {
    this.leavePage();
  },

  onExitCancel() {
    this.setData({ exitOpen: false, saveTip: '' });
    this.resumeGame();
  },

  saveBest() {
    const key = 'columns_best_v1_' + this.mode + '_' + this.speed;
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

  // ---------- 速度：与俄罗斯方块同一套曲线 ----------

  tier() {
    return C.stageTier(this.elapsed);
  },

  interval() {
    return C.dropInterval(this.tier(), this.speed, this.boost);
  },

  updateHud() {
    this.setData({
      score: this.score,
      gems: this.gems,
      timeText: formatTime(this.elapsed),
      stageFactor: C.stageFactor(this.tier()).toFixed(2),
      intervalText: String(Math.round(this.interval())),
    });
  },

  // 下一个：两颗竖着摆
  updateNextPreview(piece) {
    const cells = [
      { i: 0, color: C.gemColor(piece.a), rainbow: C.isRainbow(piece.a) },
      { i: 1, color: C.gemColor(piece.b), rainbow: C.isRainbow(piece.b) },
    ];
    this.setData({
      nextCells: cells,
      nextW: NEXT_UNIT,
      nextH: NEXT_UNIT * 2,
    });
  },

  // ---------- 操作 ----------

  canAct() {
    return !!this.piece && !this.paused && !this.over && !!this.ctx;
  },

  move(dx) {
    if (!this.canAct()) return;
    if (!C.collide(this.board, this.piece, this.px + dx, this.py)) {
      this.px += dx;
      this.needDraw = true;
    }
  },

  // 旋转：竖 ⇄ 横，并把两颗的上下/左右顺序换过来（4 个朝向循环）
  rotate() {
    if (!this.canAct()) return;
    const next = C.rotatePiece(this.piece);
    for (let i = 0; i < C.KICKS.length; i++) {
      const nx = this.px + C.KICKS[i][0];
      const ny = this.py + C.KICKS[i][1];
      if (!C.collide(this.board, next, nx, ny)) {
        this.piece = next;
        this.px = nx;
        this.py = ny;
        this.needDraw = true;
        return;
      }
    }
  },

  softDrop() {
    if (!this.canAct()) return;
    if (!C.collide(this.board, this.piece, this.px, this.py + 1)) {
      this.py++;
      this.acc = 0;
      this.needDraw = true;
    } else {
      this.lock();
      this.updateHud();
    }
  },

  // ⇓：按住不放 = 常态 3 倍速下落，松手立刻回到正常节奏
  pressDrop() {
    if (!this.canAct()) return;
    this.boost = true;
    this.softDrop();
  },

  releaseDrop() {
    this.boost = false;
  },

  stopBoost() {
    this.boost = false;
  },

  pressMove(event) {
    const dir = Number(event.currentTarget.dataset.dir) === -1 ? -1 : 1;
    this.move(dir);
    this.stopRepeat();
    this.repeatDelay = setTimeout(() => {
      this.repeatTimer = setInterval(() => {
        this.move(dir);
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
    this.move(-1);
  },

  onRight() {
    this.move(1);
  },

  onRotate() {
    this.rotate();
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
      url: '/pages/columns/rank/rank?mode=' + this.mode,
    });
  },

  goBack() {
    this.requestExit();
  },

  onShareAppMessage() {
    return {
      title: '我在宝石方块里消了 ' + this.gems + ' 颗，最高连锁 ×' + (this.maxChain || 1),
      path: '/pages/columns/index/index',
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

    // 网格：12 列 × 20 行，线画淡一点就好
    ctx.strokeStyle = 'rgba(110,130,190,0.09)';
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
        if (!row[x]) continue;
        if (row[x] === C.WALL) drawWall(ctx, x * cell, y * cell, cell);
        else drawGem(ctx, x * cell, y * cell, cell, row[x]);
      }
    }

    if (this.piece) {
      // 落点虚影
      const dist = C.dropDistance(this.board, this.piece, this.px, this.py);
      if (dist > 0) {
        const ghost = C.cellsOf(this.piece, this.px, this.py + dist);
        for (let i = 0; i < ghost.length; i++) {
          drawGhostGem(ctx, ghost[i].x * cell, ghost[i].y * cell, cell, ghost[i].color);
        }
      }
      const cells = C.cellsOf(this.piece, this.px, this.py);
      for (let i = 0; i < cells.length; i++) {
        drawGem(ctx, cells[i].x * cell, cells[i].y * cell, cell, cells[i].color);
      }
    }

    ctx.strokeStyle = 'rgba(168,140,255,0.20)';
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
    this.clearCombo();
    if (this.canvas && this.rafId) {
      try {
        this.canvas.cancelAnimationFrame(this.rafId);
      } catch (err) {
        /* 忽略 */
      }
    }
  },
});
