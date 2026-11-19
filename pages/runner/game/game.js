const Runner = require('../../../utils/runner.js');
const ScoreRank = require('../../../utils/scoreRank.js');
const Safe = require('../../../utils/safe.js');

const STORAGE_BEST = 'runner_best_v1';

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
  const old = all[mode] || { score: 0, meters: 0 };
  all[mode] = {
    score: Math.max(old.score || 0, record.score),
    meters: Math.max(old.meters || 0, record.meters),
  };
  try {
    wx.setStorageSync(STORAGE_BEST, all);
  } catch (err) {
    /* 存不下也不影响本局 */
  }
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

Page({
  data: {
    capRight: 100,
    narrow: false,
    modeName: '标准',
    modeBadge: '1.0×',
    score: 0,
    meters: 0,
    coins: 0,
    speedText: '390',
    timeText: '00:00',
    paused: false,
    over: false,
    canvasReady: false,
    boardW: 0,
    boardH: 0,
    flashText: '',
    dlgOpen: false,
    dlgScore: 0,
    dlgMeters: 0,
    dlgCoins: 0,
    dlgRank: '',
    dlgRankOn: false,
  },

  onLoad(query) {
    const mode = Runner.MODES[query && query.mode] ? query.mode : 'normal';
    const info = Runner.MODES[mode];
    const cap = Safe.capsule();

    this.mode = mode;
    this.state = null;
    this.canvas = null;
    this.ctx = null;
    this.scale = 1;
    this.boardW = 0;
    this.boardH = 0;
    this.paused = false;
    this.over = false;
    this.rafId = 0;
    this.lastTs = 0;
    this.hudAt = 0;
    this.flashUntil = 0;
    this.lastHud = {};
    this.touchY = 0;

    this.setData({
      capRight: cap.padRight,
      narrow: cap.width < 620,
      modeName: info.name,
      modeBadge: info.badge,
      speedText: String(info.speed),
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
        w = Math.max(240, winW - 300);
        h = Math.max(160, winH - 56);
      }
      this.layout(w, h);
    });
  },

  // 世界高固定 300（地面在 236），按高度定缩放，宽度自然铺满
  layout(stageW, stageH) {
    this.scale = stageH / Runner.WORLD_H;
    this.boardW = Math.round(stageW);
    this.boardH = Math.round(stageH);
    this.setData({ boardW: this.boardW, boardH: this.boardH }, () => {
      this.initCanvas();
    });
  },

  initCanvas() {
    const query = wx.createSelectorQuery().in(this);
    query.select('#track').fields({ node: true, size: true });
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

  resetGame() {
    this.state = Runner.newGame(this.mode, Math.random);
    this.paused = false;
    this.over = false;
    this.lastTs = 0;
    this.hudAt = 0;
    this.flashUntil = 0;
    this.lastHud = {};
    this.setData({
      paused: false,
      over: false,
      dlgOpen: false,
      dlgRank: '',
      dlgRankOn: false,
      score: 0,
      meters: 0,
      coins: 0,
      timeText: '00:00',
      flashText: '',
      speedText: String(Math.round(this.state.speedBase)),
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
    if (dt > 80) dt = 80;

    if (!this.paused && !this.over && this.state) {
      const events = Runner.step(this.state, dt, Math.random);
      if (events.length) this.handleEvents(events);
    }

    this.draw();
    this.syncHud(ts);
  },

  handleEvents(events) {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === 'coin') {
        this.flash('+10');
      } else if (ev.type === 'over') {
        this.finish();
      }
    }
  },

  flash(text) {
    this.flashText = text;
    this.flashUntil = Date.now() + 600;
    this.setData({ flashText: text });
  },

  syncHud(ts) {
    if (!this.state) return;
    const s = this.state;
    const m = Runner.meters(s);
    const patch = {};
    if (this.lastHud.score !== s.score) {
      this.lastHud.score = s.score;
      patch.score = s.score;
    }
    if (this.lastHud.meters !== m) {
      this.lastHud.meters = m;
      patch.meters = m;
    }
    if (this.lastHud.coins !== s.coins) {
      this.lastHud.coins = s.coins;
      patch.coins = s.coins;
    }
    const sp = Math.round(s.speed);
    if (this.lastHud.speed !== sp) {
      this.lastHud.speed = sp;
      patch.speedText = String(sp);
    }
    if (this.flashText && Date.now() > this.flashUntil) {
      this.flashText = '';
      patch.flashText = '';
    }
    if (ts - this.hudAt > 250) {
      this.hudAt = ts;
      patch.timeText = Runner.formatTime(s.time);
    }
    if (Object.keys(patch).length) this.setData(patch);
  },

  // ---------- 绘制 ----------

  draw() {
    const ctx = this.ctx;
    const s = this.state;
    if (!ctx || !s) return;
    const W = this.boardW;
    const H = this.boardH;
    const k = this.scale * this.dpr;
    // 之后全部用「世界单位」画：高 300，宽 = 画布 CSS 宽 / 缩放
    // 注意 viewW 不能再除 dpr，否则在 2x 屏上只会画出左半边（画布是 W*dpr 像素）
    ctx.setTransform(k, 0, 0, k, 0, 0);
    const viewW = W / this.scale;

    // 天空
    const sky = ctx.createLinearGradient(0, 0, 0, Runner.WORLD_H);
    sky.addColorStop(0, '#0d1830');
    sky.addColorStop(0.55, '#102b33');
    sky.addColorStop(1, '#0a121c');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, viewW, Runner.WORLD_H);

    // 天上几颗暗星：视差最慢，压一压上半部分大片纯色
    const starOff = (s.dist * 0.08) % 420;
    ctx.fillStyle = 'rgba(186, 230, 255, 0.2)';
    for (let i = 0; i < 16; i++) {
      const sx = (((i * 97 + 31 - starOff) % 420) + 420) % 420;
      if (sx > viewW) continue;
      const sy = 16 + ((i * 53) % 118);
      ctx.fillRect(sx, sy, 2, 2);
    }

    // 远景山丘：视差 0.25
    const off1 = (s.dist * 0.25) % 320;
    ctx.fillStyle = 'rgba(45, 212, 191, 0.09)';
    for (let i = -1; i < viewW / 320 + 2; i++) {
      const bx = i * 320 - off1;
      ctx.beginPath();
      ctx.moveTo(bx, Runner.GROUND_Y);
      ctx.quadraticCurveTo(bx + 80, Runner.GROUND_Y - 110, bx + 160, Runner.GROUND_Y - 46);
      ctx.quadraticCurveTo(bx + 240, Runner.GROUND_Y - 130, bx + 320, Runner.GROUND_Y);
      ctx.closePath();
      ctx.fill();
    }

    // 近景山丘：视差 0.55
    const off2 = (s.dist * 0.55) % 260;
    ctx.fillStyle = 'rgba(52, 211, 153, 0.1)';
    for (let i = -1; i < viewW / 260 + 2; i++) {
      const bx = i * 260 - off2;
      ctx.beginPath();
      ctx.moveTo(bx, Runner.GROUND_Y);
      ctx.quadraticCurveTo(bx + 70, Runner.GROUND_Y - 62, bx + 140, Runner.GROUND_Y - 26);
      ctx.quadraticCurveTo(bx + 200, Runner.GROUND_Y - 70, bx + 260, Runner.GROUND_Y);
      ctx.closePath();
      ctx.fill();
    }

    // 地面：上亮下暗的一层土，别整块死黑
    const soil = ctx.createLinearGradient(0, Runner.GROUND_Y, 0, Runner.WORLD_H);
    soil.addColorStop(0, '#12312b');
    soil.addColorStop(0.35, '#0d2020');
    soil.addColorStop(1, '#070c10');
    ctx.fillStyle = soil;
    ctx.fillRect(0, Runner.GROUND_Y, viewW, Runner.WORLD_H - Runner.GROUND_Y);
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, Runner.GROUND_Y);
    ctx.lineTo(viewW, Runner.GROUND_Y);
    ctx.stroke();

    // 地面刻度：跟着距离滚动
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.22)';
    ctx.lineWidth = 1;
    const tick = 46;
    const offTick = s.dist % tick;
    for (let x = -offTick; x < viewW; x += tick) {
      ctx.beginPath();
      ctx.moveTo(x, Runner.GROUND_Y + 3);
      ctx.lineTo(x + 14, Runner.GROUND_Y + 9);
      ctx.stroke();
    }

    // 障碍
    for (let i = 0; i < s.obstacles.length; i++) {
      this.drawObstacle(s.obstacles[i]);
    }

    this.drawPlayer();
  },

  drawObstacle(o) {
    const ctx = this.ctx;
    const ground = Runner.GROUND_Y;
    const top = ground - (o.y + o.h);

    if (o.type === 'coin') {
      const cx = o.x + o.w / 2;
      const cy = ground - (o.y + o.h / 2);
      ctx.beginPath();
      ctx.arc(cx, cy, o.w / 2, 0, Math.PI * 2);
      ctx.fillStyle = '#fbbf24';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, o.w / 2 - 4, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(120, 53, 15, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
      return;
    }

    if (o.type === 'spike') {
      ctx.beginPath();
      ctx.moveTo(o.x, ground);
      ctx.lineTo(o.x + o.w / 2, top);
      ctx.lineTo(o.x + o.w, ground);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, top, 0, ground);
      g.addColorStop(0, '#fca5a5');
      g.addColorStop(1, '#dc2626');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(80, 7, 7, 0.8)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      return;
    }

    if (o.type === 'bar') {
      // 横杆 + 两根吊绳（越往上越淡，像从画外垂下来）
      const rope = ctx.createLinearGradient(0, 0, 0, top);
      rope.addColorStop(0, 'rgba(148, 163, 184, 0.04)');
      rope.addColorStop(0.7, 'rgba(148, 163, 184, 0.22)');
      rope.addColorStop(1, 'rgba(148, 163, 184, 0.38)');
      ctx.fillStyle = rope;
      ctx.fillRect(o.x + 6, 0, 3, top);
      ctx.fillRect(o.x + o.w - 9, 0, 3, top);
      roundRect(ctx, o.x, top, o.w, o.h, 6);
      const g = ctx.createLinearGradient(0, top, 0, top + o.h);
      g.addColorStop(0, '#fcd34d');
      g.addColorStop(1, '#d97706');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(120, 53, 15, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // 斜条纹
      ctx.save();
      ctx.beginPath();
      ctx.rect(o.x, top, o.w, o.h);
      ctx.clip();
      ctx.strokeStyle = 'rgba(120, 53, 15, 0.35)';
      ctx.lineWidth = 6;
      for (let x = o.x - o.h; x < o.x + o.w; x += 18) {
        ctx.beginPath();
        ctx.moveTo(x, top + o.h);
        ctx.lineTo(x + o.h, top);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    // block
    roundRect(ctx, o.x, top, o.w, o.h, 5);
    const gb = ctx.createLinearGradient(0, top, 0, top + o.h);
    gb.addColorStop(0, '#c4b5fd');
    gb.addColorStop(1, '#6d28d9');
    ctx.fillStyle = gb;
    ctx.fill();
    ctx.strokeStyle = 'rgba(46, 16, 101, 0.9)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(46, 16, 101, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(o.x + 6, top + o.h / 2);
    ctx.lineTo(o.x + o.w - 6, top + o.h / 2);
    ctx.stroke();
  },

  drawPlayer() {
    const ctx = this.ctx;
    const s = this.state;
    const p = s.player;
    const h = Runner.playerHeight(s);
    const x = p.x;
    const y = Runner.GROUND_Y - p.y - h;
    const w = p.sliding ? Runner.PLAYER_W + 8 : Runner.PLAYER_W;

    // 拖影
    ctx.fillStyle = 'rgba(52, 211, 153, 0.16)';
    roundRect(ctx, x - 14, y + 6, w, h - 6, 10);
    ctx.fill();

    roundRect(ctx, x, y, w, h, 8);
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#6ee7b7');
    g.addColorStop(1, '#0f9c72');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(4, 47, 34, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 眼睛：告诉玩家朝右跑
    ctx.fillStyle = '#062b1f';
    ctx.beginPath();
    ctx.arc(x + w - 9, y + (p.sliding ? h * 0.42 : 16), 2.6, 0, Math.PI * 2);
    ctx.fill();

    // 跑动的小腿：贴地时按时间摆动
    if (p.onGround && !p.sliding) {
      const swing = Math.sin(s.time * 18) * 5;
      ctx.strokeStyle = '#0f9c72';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x + 8, y + h);
      ctx.lineTo(x + 8 + swing, y + h + 4);
      ctx.moveTo(x + w - 8, y + h);
      ctx.lineTo(x + w - 8 - swing, y + h + 4);
      ctx.stroke();
    }
  },

  // ---------- 操作 ----------

  jump() {
    if (this.paused || this.over || !this.state) return;
    Runner.jump(this.state);
  },

  slide() {
    if (this.paused || this.over || !this.state) return;
    Runner.slide(this.state);
  },

  onTouchStart(event) {
    const touch = (event.touches && event.touches[0]) || (event.changedTouches && event.changedTouches[0]);
    this.touchY = touch ? Number(touch.clientY) || 0 : 0;
    this.touchAt = Date.now();
  },

  onTouchEnd(event) {
    if (this.paused || this.over || !this.state) return;
    const touch = (event.changedTouches && event.changedTouches[0]) || null;
    const y = touch ? Number(touch.clientY) || 0 : 0;
    const dy = y - this.touchY;
    // 下滑 = 滑铲，其余都算跳
    if (dy > 26) this.slide();
    else this.jump();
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
    const m = Runner.meters(s);
    saveBest(this.mode, { score: s.score, meters: m });
    this.setData({
      over: true,
      dlgOpen: true,
      dlgScore: s.score,
      dlgMeters: m,
      dlgCoins: s.coins,
      dlgRank: '',
      dlgRankOn: false,
    });

    ScoreRank.addRecord('runner', this.mode, { score: s.score, sub: m })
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
    wx.navigateTo({ url: '/pages/runner/rank/rank?mode=' + this.mode });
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
      title: '跑酷：我跑到了 ' + (this.state ? Runner.meters(this.state) : 0) + ' 米',
      path: '/pages/runner/index/index',
    };
  },
});
