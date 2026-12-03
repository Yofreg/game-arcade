const Slice = require('../../../utils/slice.js');
const ScoreRank = require('../../../utils/scoreRank.js');
const Safe = require('../../../utils/safe.js');

const STORAGE_BEST = 'slice_best_v1';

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
  const old = all[mode] || { score: 0, combo: 0 };
  all[mode] = {
    score: Math.max(Number(old.score) || 0, record.score),
    combo: Math.max(Number(old.combo) || 0, record.combo),
  };
  try {
    wx.setStorageSync(STORAGE_BEST, all);
  } catch (err) {
    /* 存不下也不影响本局 */
  }
}

function fmtTime(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
}

function heartsOf(lives, max) {
  const list = [];
  for (let i = 0; i < max; i++) list.push(i < lives);
  return list;
}

Page({
  data: {
    capRight: 100,
    narrow: false,
    modeName: '标准',
    modeBadge: '3 条命',
    boardW: 0,
    boardH: 0,
    canvasReady: false,
    started: false,
    score: 0,
    slices: 0,
    comboText: '—',
    comboHot: false,
    hearts: [],
    bestComboText: '—',
    timeText: '00:00',
    paused: false,
    dlgOpen: false,
    dlgScore: 0,
    dlgCombo: 0,
    dlgSlices: 0,
    dlgTime: '00:00',
    dlgRank: '',
    dlgRankOn: false,
  },

  onLoad(query) {
    const mode = Slice.MODES[query && query.mode] ? query.mode : 'normal';
    const info = Slice.MODES[mode];
    const cap = Safe.capsule();

    this.mode = mode;
    this.state = null;
    this.canvas = null;
    this.ctx = null;
    this.dpr = 2;
    this.boardW = 0;
    this.boardH = 0;
    this.stageLeft = 0;
    this.stageTop = 0;
    this.elapsed = 0;
    this.lastTs = 0;
    this.hudAt = 0;
    this.armed = false;
    this.paused = false;
    this.finished = false;
    this.rafId = 0;

    this.setData({
      capRight: cap.padRight,
      narrow: cap.width < 620,
      modeName: info.name,
      modeBadge: info.badge,
      hearts: heartsOf(info.lives, info.lives),
    });
  },

  onReady() {
    this.measure();
  },

  onUnload() {
    this.stopLoop();
  },

  onHide() {
    if (!this.finished && !this.paused && this.state) this.pause();
  },

  // ---------- 尺寸 ----------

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
        w = Math.max(240, winW - 120);
        h = Math.max(180, winH - 64);
      }
      this.stageLeft = rect && rect.left ? rect.left : 0;
      this.stageTop = rect && rect.top ? rect.top : 0;
      this.layout(w, h);
    });
  },

  layout(stageW, stageH) {
    this.boardW = Math.max(240, Math.round(stageW));
    this.boardH = Math.max(160, Math.round(stageH));
    this.setData({ boardW: this.boardW, boardH: this.boardH }, () => {
      this.initCanvas();
    });
  },

  initCanvas() {
    const query = wx.createSelectorQuery().in(this);
    query.select('#cv').fields({ node: true, size: true });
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

  // ---------- 对局 ----------

  resetGame() {
    this.state = Slice.newRun(this.mode, this.boardW, this.boardH, Math.random);
    this.elapsed = 0;
    this.lastTs = 0;
    this.hudAt = 0;
    this.armed = false;
    this.paused = false;
    this.finished = false;
    const info = Slice.modeOf(this.mode);
    this.setData({
      started: false,
      paused: false,
      dlgOpen: false,
      dlgRank: '',
      dlgRankOn: false,
      score: 0,
      slices: 0,
      comboText: '—',
      comboHot: false,
      hearts: heartsOf(info.lives, info.lives),
      bestComboText: '—',
      timeText: '00:00',
    });
    this.syncHud();
    this.draw();
  },

  frame(ts) {
    if (!this.state) return;
    if (!this.lastTs) this.lastTs = ts;
    let dt = ts - this.lastTs;
    this.lastTs = ts;
    if (dt < 0) dt = 0;
    if (dt > 100) dt = 100;

    if (!this.paused && !this.finished && this.armed) {
      this.elapsed += dt;
      const evs = Slice.step(this.state, dt);
      this.handle(evs);
      this.draw();
      if (ts - this.hudAt > 100) this.syncHud();
      if (this.state.over) {
        this.finish();
        return;
      }
    } else {
      this.draw();
    }
    if (!this.finished) this.rafId = this.canvas.requestAnimationFrame(this.frameBound);
  },

  handle(evs) {
    for (let i = 0; i < evs.length; i++) {
      const e = evs[i];
      if (e.type === 'bomb' || (e.type === 'combo' && e.combo >= 4)) {
        try {
          wx.vibrateShort({ type: e.type === 'bomb' ? 'heavy' : 'light' });
        } catch (err) {
          /* 不支持震动就算了 */
        }
      }
    }
  },

  syncHud() {
    const s = this.state;
    if (!s) return;
    this.hudAt = this.lastTs;
    this.setData({
      score: s.score,
      slices: s.slices,
      comboText: s.combo >= 2 ? '×' + Math.min(Slice.COMBO_MAX, s.combo) : '—',
      comboHot: s.combo >= 2 && s.t - s.comboAt < 0.5,
      hearts: heartsOf(s.lives, s.maxLives),
      bestComboText: s.bestCombo > 1 ? '×' + s.bestCombo : '—',
      timeText: fmtTime(this.elapsed),
    });
  },

  // ---------- 输入 ----------

  pointOf(event) {
    const t = (event && event.touches && event.touches[0]) || (event && event.changedTouches && event.changedTouches[0]);
    if (!t) return null;
    return { x: t.clientX - this.stageLeft, y: t.clientY - this.stageTop };
  },

  onTouchStart(event) {
    if (!this.state || this.paused || this.finished) return;
    if (!this.armed) {
      this.armed = true;
      this.setData({ started: true });
    }
    const p = this.pointOf(event);
    if (!p) return;
    this.state.trail.length = 0;
    Slice.move(this.state, p.x, p.y);
    this.draw();
  },

  onTouchMove(event) {
    if (!this.state || this.paused || this.finished || !this.armed) return;
    const p = this.pointOf(event);
    if (!p) return;
    const evs = Slice.move(this.state, p.x, p.y);
    this.handle(evs);
    this.draw();
  },

  onTouchEnd() {
    if (!this.state) return;
    // 刀痕自己会淡出，这里只把最后一段收掉，避免松手后还挂着
    this.state.trail.length = 0;
    this.draw();
  },

  // ---------- 绘制 ----------

  draw() {
    const ctx = this.ctx;
    const s = this.state;
    if (!ctx || !s) return;
    const W = s.W;
    const H = s.H;
    const t = s.t;

    ctx.save();
    // 切到炸弹时抖一下
    if (t < s.shakeUntil) {
      const k = (s.shakeUntil - t) / 0.4;
      const amp = 5 * k;
      ctx.translate((Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp);
    }

    // 背景：深色台面 + 顶部暖光
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#221220');
    bg.addColorStop(0.55, '#120b14');
    bg.addColorStop(1, '#1b0d13');
    ctx.fillStyle = bg;
    ctx.fillRect(-8, -8, W + 16, H + 16);

    const glow = ctx.createRadialGradient(W * 0.5, H * 0.12, 8, W * 0.5, H * 0.12, H * 1.05);
    glow.addColorStop(0, 'rgba(248, 113, 113, 0.13)');
    glow.addColorStop(0.5, 'rgba(168, 85, 247, 0.05)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // 台面下沿：一条压暗的木边，水果「从下面抛上来」有落点
    const lip = ctx.createLinearGradient(0, H - 16, 0, H);
    lip.addColorStop(0, 'rgba(255, 255, 255, 0.02)');
    lip.addColorStop(1, 'rgba(0, 0, 0, 0.42)');
    ctx.fillStyle = lip;
    ctx.fillRect(0, H - 16, W, 16);

    // 果瓣 / 果汁
    for (let i = 0; i < s.halves.length; i++) this.drawHalf(ctx, s.halves[i], t);
    for (let i = 0; i < s.juices.length; i++) {
      const j = s.juices[i];
      ctx.globalAlpha = Math.max(0, Math.min(1, j.life * 2.2));
      ctx.fillStyle = j.color;
      ctx.beginPath();
      ctx.arc(j.x, j.y, j.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 水果 / 炸弹
    for (let i = 0; i < s.fruits.length; i++) this.drawFruit(ctx, s.fruits[i], t);

    // 爆点 / 切痕
    for (let i = 0; i < s.fx.length; i++) this.drawFx(ctx, s.fx[i]);

    // 刀光：所有轨迹点连成一串，按年龄淡出
    this.drawTrail(ctx, s);

    // 飘字
    for (let i = 0; i < s.pops.length; i++) {
      const p = s.pops[i];
      const k = 1 - p.t / p.life;
      ctx.globalAlpha = Math.max(0, Math.min(1, k * 1.6));
      ctx.fillStyle = p.color;
      ctx.font = '700 ' + (p.big ? 17 : 13) + 'px -apple-system, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.text, p.x, p.y);
    }
    ctx.globalAlpha = 1;

    // 连切横幅：只在刚切出来的一瞬间放大一下
    if (s.combo >= 2 && t - s.comboAt < 0.55) {
      const k = (t - s.comboAt) / 0.55;
      const scale = 1 + 0.34 * (1 - k) * (1 - k);
      const alpha = Math.min(1, (1 - k) * 2.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(W * 0.5, H * 0.2);
      ctx.scale(scale, scale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 26px -apple-system, "PingFang SC", sans-serif';
      ctx.fillStyle = 'rgba(255, 214, 120, 0.96)';
      ctx.fillText(s.combo + ' 连切', 0, 0);
      ctx.font = '700 12px -apple-system, "PingFang SC", sans-serif';
      ctx.fillStyle = 'rgba(255, 240, 200, 0.75)';
      ctx.fillText('×' + Math.min(Slice.COMBO_MAX, s.combo) + ' 分数', 0, 20);
      ctx.restore();
    }

    // 炸弹闪屏
    if (t < s.flashUntil) {
      const k = (s.flashUntil - t) / 0.28;
      ctx.fillStyle = 'rgba(255, 70, 70, ' + (0.34 * k).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }

    ctx.restore();
  },

  drawFruit(ctx, f, t) {
    const r = f.r;
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.rot);

    if (f.bomb) {
      // 炸弹：铁球 + 高光 + 引线 + 红灯
      const g = ctx.createRadialGradient(-r * 0.32, -r * 0.36, r * 0.1, 0, 0, r);
      g.addColorStop(0, '#6b7280');
      g.addColorStop(0.55, '#27272a');
      g.addColorStop(1, '#09090b');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, r - 1.4, 0, Math.PI * 2);
      ctx.stroke();
      // 高光
      ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.34, -r * 0.38, r * 0.24, r * 0.16, -0.6, 0, Math.PI * 2);
      ctx.fill();
      // 引线
      ctx.strokeStyle = '#a16207';
      ctx.lineWidth = r * 0.11;
      ctx.beginPath();
      ctx.moveTo(r * 0.1, -r * 0.94);
      ctx.quadraticCurveTo(r * 0.42, -r * 1.32, r * 0.64, -r * 1.16);
      ctx.stroke();
      const blink = 0.55 + 0.45 * Math.sin(t * 22);
      ctx.fillStyle = 'rgba(254, 202, 202, ' + blink.toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(r * 0.66, -r * 1.14, r * 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 90, 60, ' + (0.75 * blink).toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(r * 0.66, -r * 1.14, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // 金果光晕
    if (f.rare) {
      const halo = ctx.createRadialGradient(0, 0, r * 0.72, 0, 0, r * 1.6);
      halo.addColorStop(0, 'rgba(253, 230, 138, 0)');
      halo.addColorStop(0.55, 'rgba(253, 230, 138, 0.28)');
      halo.addColorStop(1, 'rgba(253, 230, 138, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }

    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.36, r * 0.08, 0, 0, r);
    g.addColorStop(0, f.rind2);
    g.addColorStop(0.6, f.rind);
    g.addColorStop(1, f.rind);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    if (f.key === 'watermelon') {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.strokeStyle = 'rgba(21, 128, 61, 0.85)';
      ctx.lineWidth = r * 0.13;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * r * 0.46, -r);
        ctx.quadraticCurveTo(i * r * 0.78, 0, i * r * 0.46, r);
        ctx.stroke();
      }
      ctx.restore();
    } else if (f.key === 'kiwi') {
      ctx.fillStyle = 'rgba(236, 252, 203, 0.5)';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(63, 98, 18, 0.8)';
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4, r * 0.06, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (f.key === 'grape') {
      ctx.fillStyle = 'rgba(76, 29, 149, 0.5)';
      ctx.beginPath();
      ctx.arc(-r * 0.2, -r * 0.2, r * 0.52, 0, Math.PI * 2);
      ctx.arc(r * 0.28, r * 0.16, r * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 高光
    ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.34, -r * 0.4, r * 0.26, r * 0.15, -0.65, 0, Math.PI * 2);
    ctx.fill();

    // 蒂 / 叶：苹果、橘子、柠檬带一片小叶子
    if (f.key !== 'grape' && f.key !== 'kiwi') {
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = r * 0.1;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.92);
      ctx.lineTo(r * 0.05, -r * 1.12);
      ctx.stroke();
      ctx.fillStyle = f.key === 'lemon' ? '#a3e635' : '#4ade80';
      ctx.beginPath();
      ctx.ellipse(r * 0.26, -r * 1.08, r * 0.26, r * 0.11, -0.5, 0, Math.PI * 2);
      ctx.fill();
    }

    if (f.rare) {
      ctx.strokeStyle = 'rgba(253, 224, 71, ' + (0.6 + 0.35 * Math.sin(t * 8)).toFixed(2) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r + 3.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(254, 240, 138, 0.9)';
      for (let i = 0; i < 4; i++) {
        const a = t * 1.6 + (i / 4) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * (r + 8), Math.sin(a) * (r + 8), 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  },

  drawHalf(ctx, h, t) {
    const k = Math.max(0, Math.min(1, h.life / h.max));
    ctx.save();
    ctx.globalAlpha = Math.min(1, k * 1.8);
    ctx.translate(h.x, h.y);
    ctx.rotate(h.rot);
    const half = Math.PI;
    ctx.beginPath();
    if (h.side > 0) ctx.arc(0, 0, h.r, -Math.PI / 2, Math.PI / 2);
    else ctx.arc(0, 0, h.r, Math.PI / 2, (Math.PI * 3) / 2);
    ctx.closePath();
    ctx.fillStyle = h.flesh;
    ctx.fill();
    // 果皮：沿弧线压一条厚边
    ctx.strokeStyle = h.rind;
    ctx.lineWidth = h.r * 0.2;
    ctx.beginPath();
    if (h.side > 0) ctx.arc(0, 0, h.r - h.r * 0.1, -Math.PI / 2, Math.PI / 2);
    else ctx.arc(0, 0, h.r - h.r * 0.1, Math.PI / 2, (Math.PI * 3) / 2);
    ctx.stroke();
    // 切面高光
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.ellipse(h.side * h.r * 0.34, -h.r * 0.2, h.r * 0.2, h.r * 0.1, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  },

  drawFx(ctx, fx) {
    const k = Math.max(0, 1 - fx.t / fx.life);
    if (fx.kind === 'boom') {
      ctx.globalAlpha = k * 0.9;
      const g = ctx.createRadialGradient(fx.x, fx.y, 2, fx.x, fx.y, fx.r);
      g.addColorStop(0, 'rgba(255, 240, 210, 0.9)');
      g.addColorStop(0.4, 'rgba(251, 146, 60, 0.6)');
      g.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, fx.r * (1 - k * 0.3), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(254, 215, 170, ' + (k * 0.8).toFixed(2) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, fx.r * (0.6 + (1 - k) * 0.7), 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(255, 255, 255, ' + (k * 0.55).toFixed(2) + ')';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, fx.r * (1 + (1 - k) * 0.7), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  },

  drawTrail(ctx, s) {
    const pts = s.trail;
    if (pts.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const age = Math.max(0, 1 - (s.t - b.t) / Slice.TRAIL_LIFE);
      if (age <= 0) continue;
      // 外发光
      ctx.strokeStyle = 'rgba(255, 214, 214, ' + (age * 0.22).toFixed(3) + ')';
      ctx.lineWidth = 9 * age + 2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      // 白芯
      ctx.strokeStyle = 'rgba(255, 255, 255, ' + (age * 0.92).toFixed(3) + ')';
      ctx.lineWidth = 3.4 * age + 0.6;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  },

  // ---------- 暂停 / 结算 ----------

  pause() {
    if (this.finished) return;
    this.paused = true;
    this.setData({ paused: true });
  },

  togglePause() {
    if (this.finished || this.data.dlgOpen) return;
    this.paused = !this.paused;
    this.lastTs = 0;
    this.setData({ paused: this.paused });
  },

  replay() {
    if (this.data.dlgOpen) this.setData({ dlgOpen: false });
    this.resetGame();
    if (!this.rafId) {
      this.lastTs = 0;
      this.rafId = this.canvas.requestAnimationFrame(this.frameBound);
    }
  },

  finish() {
    if (this.finished) return;
    this.finished = true;
    this.stopLoop();
    const s = this.state;
    saveBest(this.mode, { score: s.score, combo: s.bestCombo });
    this.setData({
      dlgOpen: true,
      dlgScore: s.score,
      dlgCombo: s.bestCombo > 1 ? '×' + s.bestCombo : '—',
      dlgSlices: s.slices,
      dlgTime: fmtTime(this.elapsed),
      dlgRank: '',
      dlgRankOn: false,
      paused: false,
      score: s.score,
      slices: s.slices,
      bestComboText: s.bestCombo > 1 ? '×' + s.bestCombo : '—',
    });
    ScoreRank.addRecord('slice', this.mode, { score: s.score, sub: s.bestCombo, combo: s.bestCombo })
      .then((res) => {
        const rank = (res && res.rank) || 0;
        let text = '';
        if (!rank) text = s.score > 0 ? '已记录，未进入前 50' : '0 分不进榜';
        else if (res.source === 'cloud') text = '已上传全服榜 · 当前第 ' + rank + ' 名';
        else text = '已存到本机 · 第 ' + rank + ' 名' + (res.errorText ? '（' + res.errorText + '）' : '');
        this.setData({ dlgRank: text, dlgRankOn: !!rank });
      })
      .catch(() => {
        this.setData({ dlgRank: '成绩上报失败，可稍后在排行榜刷新', dlgRankOn: false });
      });
  },

  goRank() {
    wx.navigateTo({ url: '/pages/slice/rank/rank?mode=' + this.mode });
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
      title: '水果切切：这一刀能连切几个？',
      path: '/pages/slice/index/index',
    };
  },
});
