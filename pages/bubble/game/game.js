const Bubble = require('../../../utils/bubble.js');
const ScoreRank = require('../../../utils/scoreRank.js');
const Safe = require('../../../utils/safe.js');

const STORAGE_BEST = 'bubble_best_v1';
// 落地后的飘字停留时间
const FLASH_MS = 900;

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
  const old = all[mode] || { score: 0, level: 0 };
  all[mode] = {
    score: Math.max(old.score || 0, record.score),
    level: Math.max(old.level || 0, record.level),
  };
  try {
    wx.setStorageSync(STORAGE_BEST, all);
  } catch (err) {
    /* 存不下也不影响本局 */
  }
}

Page({
  data: {
    capRight: 100,
    narrow: false,
    modeName: '标准',
    modeBadge: '6 色',
    colors: 6,
    score: 0,
    level: 1,
    left: 8,
    timeText: '00:00',
    nextHex: '#ff5b6e',
    currentHex: '#ff5b6e',
    paused: false,
    over: false,
    canvasReady: false,
    boardW: 0,
    boardH: 0,
    flashText: '',
    // 结算
    dlgOpen: false,
    dlgScore: 0,
    dlgLevel: 1,
    dlgTime: '00:00',
    dlgRank: '',
    dlgRankOn: false,
  },

  onLoad(query) {
    const mode = Bubble.MODES[query && query.mode] ? query.mode : 'normal';
    const info = Bubble.MODES[mode];
    const cap = Safe.capsule();

    this.mode = mode;
    this.state = null;
    this.canvas = null;
    this.ctx = null;
    this.cell = 16;
    this.stageLeft = 0;
    this.stageTop = 0;
    this.boardW = 0;
    this.boardH = 0;
    this.elapsed = 0;
    this.lastTs = 0;
    this.hudAt = 0;
    this.paused = false;
    this.over = false;
    this.rafId = 0;
    this.flashUntil = 0;
    this.flashText = '';
    this.lastHud = {};

    this.setData({
      capRight: cap.padRight,
      narrow: cap.width < 620,
      modeName: info.name,
      modeBadge: info.badge,
      colors: info.colors,
      score: 0,
      level: 1,
      left: info.descendEvery,
      timeText: '00:00',
      paused: false,
      over: false,
      dlgOpen: false,
    });
  },

  onReady() {
    this.measure();
  },

  onUnload() {
    this.stopLoop();
  },

  onHide() {
    if (!this.over && !this.paused && this.state) this.pause();
  },

  // ---------- 尺寸与画布 ----------

  measure() {
    const query = wx.createSelectorQuery().in(this);
    query.select('.stage').boundingClientRect();
    query.exec((res) => {
      const rect = res && res[0];
      let w = rect && rect.width ? rect.width : 0;
      let h = rect && rect.height ? rect.height : 0;
      if (!w || !h) {
        let winW = 667;
        let winH = 375;
        try {
          const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
          winW = info.windowWidth || winW;
          winH = info.windowHeight || winH;
        } catch (err) {
          /* 用默认值 */
        }
        w = Math.max(140, winW - 330);
        h = Math.max(180, winH - 56);
      }
      this.stageLeft = rect && rect.left ? rect.left : 0;
      this.stageTop = rect && rect.top ? rect.top : 0;
      this.layout(w, h);
    });
  },

  // 棋盘是 10.5 × 14.6 的竖长条：先按高度定格宽，宽度不够再按宽度缩
  layout(stageW, stageH) {
    const cw = stageW / Bubble.BOARD_W;
    const ch = stageH / Bubble.BOARD_H;
    const cell = Math.max(6, Math.floor(Math.min(cw, ch) * 10) / 10);
    this.cell = cell;
    this.boardW = Math.round(Bubble.BOARD_W * cell);
    this.boardH = Math.round(Bubble.BOARD_H * cell);
    this.setData({ boardW: this.boardW, boardH: this.boardH }, () => {
      this.initCanvas();
    });
  },

  initCanvas() {
    const query = wx.createSelectorQuery().in(this);
    query.select('#board').fields({ node: true, size: true });
    query.exec((res) => {
      if (!res || !res[0] || !res[0].node) {
        this.setData({ canvasReady: false });
        return;
      }
      const canvas = res[0].node;
      const ctx = canvas.getContext('2d');
      let dpr = 2;
      try {
        const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
        dpr = info.pixelRatio || 2;
      } catch (err) {
        dpr = 2;
      }
      this.dpr = dpr;
      canvas.width = this.boardW * dpr;
      canvas.height = this.boardH * dpr;
      ctx.scale(dpr, dpr);
      this.canvas = canvas;
      this.ctx = ctx;
      this.setData({ canvasReady: true });
      this.resetGame();
      this.frameBound = this.frame.bind(this);
      this.rafId = canvas.requestAnimationFrame(this.frameBound);
    });
  },

  stopLoop() {
    if (this.canvas && this.rafId) {
      try {
        this.canvas.cancelAnimationFrame(this.rafId);
      } catch (err) {
        /* 忽略 */
      }
      this.rafId = 0;
    }
  },

  // ---------- 局内状态 ----------

  resetGame() {
    this.state = Bubble.newGame(this.mode, Math.random);
    this.elapsed = 0;
    this.lastTs = 0;
    this.hudAt = 0;
    this.paused = false;
    this.over = false;
    this.flashUntil = 0;
    this.flashText = '';
    this.lastHud = {};
    this.setData({
      paused: false,
      over: false,
      dlgOpen: false,
      dlgRank: '',
      dlgRankOn: false,
      score: 0,
      level: 1,
      left: this.state.descendEvery,
      timeText: '00:00',
      flashText: '',
      currentHex: Bubble.colorOf(this.state.current).hex,
      nextHex: Bubble.colorOf(this.state.next).hex,
    });
  },

  // ---------- 主循环 ----------

  frame(ts) {
    if (!this.canvas) return;
    this.rafId = this.canvas.requestAnimationFrame(this.frameBound);
    if (!this.lastTs) this.lastTs = ts;
    let dt = ts - this.lastTs;
    this.lastTs = ts;
    if (dt < 0) dt = 0;
    if (dt > 100) dt = 100;

    if (!this.paused && !this.over && this.state) {
      this.elapsed += dt;
      const events = Bubble.step(this.state, dt, Math.random);
      if (events.length) this.handleEvents(events);
    }

    this.draw();
    this.syncHud(ts);
  },

  handleEvents(events) {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === 'pop') {
        this.flash(ev.count + ' 连消 +' + ev.score, true);
      } else if (ev.type === 'drop') {
        this.flash('悬空掉落 +' + ev.score, true);
      } else if (ev.type === 'clear') {
        this.flash('清屏！进入第 ' + ev.level + ' 关', true);
        wx.showToast({ title: '第 ' + ev.level + ' 关', icon: 'none' });
      } else if (ev.type === 'descend') {
        this.flash('顶下 1 行', false);
      } else if (ev.type === 'over') {
        this.finish();
      }
    }
  },

  flash(text, loud) {
    this.flashText = text;
    this.flashUntil = Date.now() + FLASH_MS;
    this.setData({ flashText: text, flashLoud: !!loud });
  },

  // 分数 / 剩余发数变化才 setData，时间 250ms 刷一次
  syncHud(ts) {
    if (!this.state) return;
    const s = this.state;
    const left = Bubble.untilDescend(s);
    const patch = {};
    if (this.lastHud.score !== s.score) {
      this.lastHud.score = s.score;
      patch.score = s.score;
    }
    if (this.lastHud.level !== s.level) {
      this.lastHud.level = s.level;
      patch.level = s.level;
    }
    if (this.lastHud.left !== left) {
      this.lastHud.left = left;
      patch.left = left;
    }
    if (this.flashText && Date.now() > this.flashUntil) {
      this.flashText = '';
      patch.flashText = '';
    }
    if (ts - this.hudAt > 250) {
      this.hudAt = ts;
      patch.timeText = Bubble.formatTime(this.elapsed);
    }
    if (Object.keys(patch).length) this.setData(patch);
  },

  // ---------- 绘制 ----------

  draw() {
    const ctx = this.ctx;
    const s = this.state;
    if (!ctx || !s) return;
    const cell = this.cell;
    const W = this.boardW;
    const H = this.boardH;

    ctx.clearRect(0, 0, W, H);

    // 底板
    ctx.fillStyle = 'rgba(10, 13, 26, 0.86)';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(120, 140, 200, 0.18)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, W - 1, H - 1);

    // 死亡线
    const deadY = Bubble.DEATH_ROW * Bubble.ROW_H * cell;
    ctx.save();
    ctx.setLineDash && ctx.setLineDash([6, 6]);
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, deadY);
    ctx.lineTo(W, deadY);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = 'rgba(248, 113, 113, 0.55)';
    ctx.font = '9px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('危险线', W - 6, deadY - 4);

    // 顶棚横梁
    ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.fillRect(0, 0, W, 3);

    const r = cell * 0.47;
    for (let row = 0; row < Bubble.ROWS_MAX; row++) {
      for (let col = 0; col < Bubble.COLS; col++) {
        const v = s.grid[row][col];
        if (!v) continue;
        this.drawBubble(Bubble.cellX(row, col) * cell, Bubble.cellY(row) * cell, r, v);
      }
    }

    // 瞄准虚线（只在没在飞的时候画）
    if (!s.shot && !this.over) {
      const points = Bubble.trace(s, s.angle, 0.42);
      ctx.save();
      ctx.strokeStyle = 'rgba(244, 114, 182, 0.45)';
      ctx.lineWidth = 1.5;
      if (ctx.setLineDash) ctx.setLineDash([4, 5]);
      ctx.beginPath();
      for (let i = 0; i < points.length; i++) {
        const px = points[i].x * cell;
        const py = points[i].y * cell;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
      // 落点提示
      const last = points[points.length - 1];
      if (last) {
        ctx.beginPath();
        ctx.fillStyle = 'rgba(244, 114, 182, 0.22)';
        ctx.arc(last.x * cell, last.y * cell, r * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 发射口
    const lx = Bubble.LAUNCH_X * cell;
    const ly = Bubble.LAUNCH_Y * cell;
    ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.beginPath();
    ctx.arc(lx, ly + r * 0.55, r * 1.15, 0, Math.PI * 2);
    ctx.fill();

    if (s.shot) {
      this.drawBubble(s.shot.x * cell, s.shot.y * cell, r, s.shot.color);
    } else if (!this.over) {
      this.drawBubble(lx, ly, r, s.current || 1);
    }

    // 发射口两侧的短导轨，让「从哪打出去」更明确
    ctx.strokeStyle = 'rgba(244, 114, 182, 0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(lx - r * 1.4, ly + r * 1.05);
    ctx.lineTo(lx - r * 0.7, ly + r * 1.05);
    ctx.moveTo(lx + r * 0.7, ly + r * 1.05);
    ctx.lineTo(lx + r * 1.4, ly + r * 1.05);
    ctx.stroke();
  },

  drawBubble(cx, cy, r, value) {
    const c = Bubble.colorOf(value);
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = c.hex;
    ctx.fill();
    // 底部暗边 + 顶部高光，不依赖渐变也能看出立体感
    ctx.beginPath();
    ctx.arc(cx, cy + r * 0.16, r * 0.86, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.strokeStyle = c.dark;
    ctx.lineWidth = Math.max(1, r * 0.22);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx - r * 0.28, cy - r * 0.32, r * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(6, 8, 18, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
  },

  // ---------- 操作 ----------

  pointOf(event) {
    const touch = (event.touches && event.touches[0]) || (event.changedTouches && event.changedTouches[0]);
    if (!touch) return null;
    return {
      x: ((Number(touch.clientX) || 0) - this.stageLeft) / this.cell,
      y: ((Number(touch.clientY) || 0) - this.stageTop) / this.cell,
    };
  },

  onTouchStart(event) {
    if (this.paused || this.over || !this.state) return;
    const p = this.pointOf(event);
    if (!p) return;
    Bubble.setAim(this.state, p.x, p.y);
  },

  onTouchMove(event) {
    if (this.paused || this.over || !this.state) return;
    const p = this.pointOf(event);
    if (!p) return;
    Bubble.setAim(this.state, p.x, p.y);
  },

  onTouchEnd(event) {
    if (this.paused || this.over || !this.state) return;
    const p = this.pointOf(event);
    if (p) Bubble.setAim(this.state, p.x, p.y);
    if (!Bubble.shoot(this.state)) return;
    this.setData({
      currentHex: Bubble.colorOf(this.state.current).hex,
      nextHex: Bubble.colorOf(this.state.next).hex,
    });
  },

  togglePause() {
    if (this.over) return;
    if (this.paused) this.resume();
    else this.pause();
  },

  pause() {
    if (this.over) return;
    this.paused = true;
    this.setData({ paused: true });
  },

  resume() {
    this.paused = false;
    this.lastTs = 0;
    this.setData({ paused: false });
  },

  replay() {
    this.stopLoop();
    this.resetGame();
    this.lastTs = 0;
    if (this.canvas) {
      this.frameBound = this.frame.bind(this);
      this.rafId = this.canvas.requestAnimationFrame(this.frameBound);
    }
  },

  // ---------- 结算与导航 ----------

  finish() {
    if (this.over || !this.state) return;
    this.over = true;
    const s = this.state;
    saveBest(this.mode, { score: s.score, level: s.level });
    this.setData({
      over: true,
      dlgOpen: true,
      dlgScore: s.score,
      dlgLevel: s.level,
      dlgTime: Bubble.formatTime(this.elapsed),
      dlgRank: '',
      dlgRankOn: false,
    });

    ScoreRank.addRecord('bubble', this.mode, { score: s.score, sub: s.level })
      .then((res) => {
        const rank = (res && res.rank) || 0;
        let text = '';
        if (!rank) {
          text = s.score > 0 ? '已记录，未进入前 50' : '0 分不进榜';
        } else if (res.source === 'cloud') {
          text = '已上传全服榜 · 当前第 ' + rank + ' 名';
        } else {
          text = '已存到本机 · 第 ' + rank + ' 名' + (res.errorText ? '（' + res.errorText + '）' : '');
        }
        this.setData({ dlgRank: text, dlgRankOn: !!rank });
      })
      .catch(() => {
        this.setData({ dlgRank: '成绩上报失败，可稍后在排行榜刷新', dlgRankOn: false });
      });
  },

  goRank() {
    wx.navigateTo({ url: '/pages/bubble/rank/rank?mode=' + this.mode });
  },

  goBack() {
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/home/home' });
      },
    });
  },

  onShareAppMessage() {
    return {
      title: '泡泡龙：我消掉了 ' + (this.state ? this.state.pops : 0) + ' 颗泡泡',
      path: '/pages/bubble/index/index',
    };
  },
});
