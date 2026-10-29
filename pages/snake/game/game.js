const S = require('../../../utils/snake.js');
const Safe = require('../../../utils/safe.js');

const SIZE = S.SIZE;
const DEATH_TEXT = {
  wall: '撞到墙了',
  self: '咬到自己了',
  pillar: '撞上柱子了',
  win: '棋盘填满了，你赢了',
};

const SWIPE_MIN = 18; // 滑动多少像素才算一次转向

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

Page({
  data: {
    mode: 'classic',
    modeName: '经典模式',
    modeHint: '',
    speed: 1,
    speedText: '1.0',
    intervalText: '1000',
    capRight: 100,
    narrow: false,
    score: 0,
    length: 3,
    timeText: '00:00',
    best: 0,
    finalScore: 0,
    finalLength: 3,
    finalTime: '00:00',
    reasonText: '',
    isNewBest: false,
    paused: false,
    over: false,
    canvasReady: false,
    boardW: 0,
    boardH: 0,
  },

  onLoad(query) {
    const wanted = query && query.mode;
    const mode = S.MODE_NAMES[wanted] ? wanted : 'classic';
    let speed = Number(query && query.speed);
    if (S.SPEED_VALUES.indexOf(speed) < 0) speed = 1;

    this.mode = mode;
    this.speed = speed;
    this.state = null;
    this.dir = 'right';
    this.nextDir = '';
    this.score = 0;
    this.elapsed = 0;
    this.acc = 0;
    this.hudAcc = 0;
    this.lastTs = 0;
    this.paused = false;
    this.over = false;
    this.running = false;
    this.needDraw = true;
    this.cellSize = 13;
    this.boardW = 0;
    this.boardH = 0;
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
    let best = 0;
    try {
      best = Number(wx.getStorageSync('snake_best_v1_' + mode + '_' + speed) || 0);
    } catch (err) {
      best = 0;
    }
    this.setData({
      mode: mode,
      modeName: S.MODE_NAMES[mode],
      modeHint: S.MODE_HINTS[mode] || '',
      speed: speed,
      speedText: speed.toFixed(1),
      intervalText: String(S.interval(speed)),
      best: best,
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
          stageW = winW - 330;
          stageH = winH - 48;
        }
        const cell = Math.max(8, Math.floor(Math.min((stageW - 8) / SIZE, (stageH - 8) / SIZE)));
        this.cellSize = cell;
        this.boardW = cell * SIZE;
        this.boardH = cell * SIZE;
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

  // ---------- 流程 ----------

  resetGame() {
    this.state = S.createState(this.mode);
    this.dir = this.state.dir;
    this.nextDir = '';
    this.score = 0;
    this.elapsed = 0;
    this.acc = 0;
    this.hudAcc = 0;
    this.lastTs = 0;
    this.over = false;
    this.paused = false;
    this.needDraw = true;
    this.setData({
      over: false,
      paused: false,
      score: 0,
      length: this.state.snake.length,
      timeText: '00:00',
      reasonText: '',
      isNewBest: false,
      finalScore: 0,
      finalLength: this.state.snake.length,
      finalTime: '00:00',
    });
  },

  stepOnce() {
    if (!this.state || !this.state.alive || this.over) return;
    let dir = this.nextDir || this.dir;
    if (S.isOpposite(dir, this.dir)) dir = this.dir;
    const res = S.step(this.state, dir, Math.random);
    this.state = res.state;
    this.dir = this.state.dir;
    this.nextDir = '';
    this.needDraw = true;
    this.score = this.state.score;

    if (res.event === 'eat') {
      this.updateHud();
      if (wx.vibrateShort) {
        try {
          wx.vibrateShort({ type: 'light' });
        } catch (err) {
          /* 忽略 */
        }
      }
      return;
    }
    if (res.event === 'wall' || res.event === 'self' || res.event === 'pillar' || res.event === 'win') {
      this.gameOver(res.event);
    }
  },

  gameOver(reason) {
    if (this.over) return;
    this.over = true;
    this.needDraw = true;
    const bestInfo = this.saveBest();
    this.setData({
      over: true,
      paused: false,
      score: this.score,
      length: this.state.snake.length,
      timeText: formatTime(this.elapsed),
      finalScore: this.score,
      finalLength: this.state.snake.length,
      finalTime: formatTime(this.elapsed),
      reasonText: DEATH_TEXT[reason] || '游戏结束',
      best: bestInfo.best,
      isNewBest: this.score > bestInfo.prev && this.score > 0,
    });
  },

  saveBest() {
    const key = 'snake_best_v1_' + this.mode + '_' + this.speed;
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

  updateHud() {
    this.setData({
      score: this.score,
      length: this.state ? this.state.snake.length : 0,
      timeText: formatTime(this.elapsed),
      intervalText: String(S.interval(this.speed)),
    });
  },

  // ---------- 操作 ----------

  canAct() {
    return !!this.state && this.state.alive && !this.paused && !this.over && !!this.ctx;
  },

  queueDir(dir) {
    if (!S.DIRS[dir]) return;
    if (!this.canAct()) return;
    if (S.isOpposite(dir, this.dir)) return;
    this.nextDir = dir;
  },

  onDir(event) {
    this.queueDir(event.currentTarget.dataset.dir);
  },

  onTouchStart(event) {
    const t = (event.touches && event.touches[0]) || (event.changedTouches && event.changedTouches[0]);
    if (!t) return;
    this.touchStart = { x: t.clientX, y: t.clientY };
  },

  onTouchEnd(event) {
    const start = this.touchStart;
    this.touchStart = null;
    if (!start) return;
    const t = (event.changedTouches && event.changedTouches[0]) || (event.touches && event.touches[0]);
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < SWIPE_MIN && Math.abs(dy) < SWIPE_MIN) return;
    this.queueDir(S.dirFromDelta(dx, dy));
  },

  togglePause() {
    if (this.over) return;
    this.paused = !this.paused;
    this.lastTs = 0;
    this.needDraw = true;
    this.setData({ paused: this.paused });
  },

  resumeGame() {
    if (this.over) return;
    this.paused = false;
    this.lastTs = 0;
    this.needDraw = true;
    this.setData({ paused: false });
  },

  restartGame() {
    this.resetGame();
  },

  goBack() {
    this.leavePage();
  },

  leavePage() {
    this.running = false;
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/snake/index/index' });
      },
    });
  },

  onShareAppMessage() {
    return {
      title: '贪吃蛇吃到了 ' + this.score + ' 分，来试试',
      path: '/pages/snake/index/index',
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

    if (!this.paused && !this.over && this.state && this.state.alive) {
      this.elapsed += dt;
      this.acc += dt;
      const gap = S.interval(this.speed);
      let guard = 0;
      while (this.acc >= gap && guard < 8) {
        this.acc -= gap;
        this.stepOnce();
        guard++;
        if (this.over) break;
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
    const state = this.state;
    this.needDraw = false;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0a0d19';
    ctx.fillRect(0, 0, w, h);

    // 网格
    ctx.strokeStyle = 'rgba(110,130,190,0.08)';
    ctx.lineWidth = 1;
    for (let i = 1; i < SIZE; i++) {
      ctx.beginPath();
      ctx.moveTo(i * cell + 0.5, 0);
      ctx.lineTo(i * cell + 0.5, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * cell + 0.5);
      ctx.lineTo(w, i * cell + 0.5);
      ctx.stroke();
    }

    if (!state) return;

    // 柱子
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (!state.board[y][x]) continue;
        const pad = Math.max(1, cell * 0.08);
        ctx.fillStyle = '#333b58';
        roundRect(ctx, x * cell + pad, y * cell + pad, cell - pad * 2, cell - pad * 2, Math.max(2, cell * 0.2));
        ctx.fill();
        ctx.strokeStyle = 'rgba(150,170,220,0.28)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // 食物
    if (state.food) {
      const cx = (state.food.x + 0.5) * cell;
      const cy = (state.food.y + 0.5) * cell;
      const r = Math.max(2.5, cell * 0.34);
      ctx.beginPath();
      ctx.fillStyle = 'rgba(251,113,133,0.22)';
      ctx.arc(cx, cy, r * 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.fillStyle = '#fb7185';
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.arc(cx - r * 0.3, cy - r * 0.35, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
    }

    // 蛇：头亮、身体越往尾越暗
    const body = state.snake;
    const total = Math.max(1, body.length - 1);
    for (let i = body.length - 1; i >= 0; i--) {
      const seg = body[i];
      const pad = i === 0 ? Math.max(0.5, cell * 0.05) : Math.max(1, cell * 0.1);
      const ratio = i / total;
      ctx.fillStyle = i === 0 ? '#7ef2a8' : 'hsl(152, 58%, ' + (46 - ratio * 16).toFixed(1) + '%)';
      roundRect(
        ctx,
        seg.x * cell + pad,
        seg.y * cell + pad,
        cell - pad * 2,
        cell - pad * 2,
        Math.max(2, cell * (i === 0 ? 0.32 : 0.24))
      );
      ctx.fill();
    }

    // 蛇头眼睛（朝向决定偏移）
    if (body.length) {
      const head = body[0];
      const v = S.DIRS[state.dir] || S.DIRS.right;
      const cx = (head.x + 0.5) * cell;
      const cy = (head.y + 0.5) * cell;
      const off = cell * 0.2;
      const eyeR = Math.max(1, cell * 0.1);
      const ex = v.x * off * 0.7;
      const ey = v.y * off * 0.7;
      const px = v.y !== 0 ? off : 0;
      const py = v.x !== 0 ? off : 0;
      ctx.fillStyle = '#06281a';
      ctx.beginPath();
      ctx.arc(cx + ex + px, cy + ey + py, eyeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx + ex - px, cy + ey - py, eyeR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(120,150,255,0.18)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
  },

  onHide() {
    if (!this.over && !this.paused) {
      this.paused = true;
      this.lastTs = 0;
      this.needDraw = true;
      this.setData({ paused: true });
    }
  },

  onUnload() {
    this.running = false;
    if (this.canvas && this.rafId) {
      try {
        this.canvas.cancelAnimationFrame(this.rafId);
      } catch (err) {
        /* 忽略 */
      }
    }
  },
});
