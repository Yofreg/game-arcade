const Shooter = require('../../../utils/shooter.js');
const ScoreRank = require('../../../utils/scoreRank.js');
const Safe = require('../../../utils/safe.js');

const STORAGE_BEST = 'shooter_best_v1';
const GAME = 'shooter';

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
  const old = all[mode] || { score: 0, wave: 0 };
  all[mode] = {
    score: Math.max(old.score || 0, record.score),
    wave: Math.max(old.wave || 0, record.wave),
  };
  try {
    wx.setStorageSync(STORAGE_BEST, all);
  } catch (err) {
    /* 存不下也不影响本局 */
  }
}

function hudCells(hp, max) {
  const list = [];
  for (let i = 0; i < max; i++) list.push({ i: i, on: i < hp });
  return list;
}

Page({
  data: {
    capRight: 100,
    narrow: false,
    modeName: '突击',
    modeBadge: '3 格血',
    boardW: 0,
    boardH: 0,
    canvasReady: false,
    score: 0,
    hp: 3,
    maxHp: 3,
    cells: hudCells(3, 3),
    wave: 1,
    timeText: '00:00',
    spreadText: '',
    shieldText: '',
    waveFlash: '',
    paused: false,
    over: false,
    dlgOpen: false,
    dlgScore: 0,
    dlgWave: 0,
    dlgKills: 0,
    dlgRank: '',
    dlgRankOn: false,
  },

  onLoad(query) {
    const mode = Shooter.MODES[query && query.mode] ? query.mode : 'assault';
    const info = Shooter.MODES[mode];
    const cap = Safe.capsule();

    this.mode = mode;
    this.state = null;
    this.canvas = null;
    this.ctx = null;
    this.scale = 1;
    this.dpr = 2;
    this.boardW = 0;
    this.boardH = 0;
    this.rafId = 0;
    this.lastTs = 0;
    this.hudAt = 0;
    this.flashUntil = 0;
    this.waveFlash = '';
    this.paused = false;
    this.over = false;
    this.lastHud = {};

    this.setData({
      capRight: cap.padRight,
      narrow: cap.width < 620,
      modeName: info.name,
      modeBadge: info.badge,
      hp: info.hp,
      maxHp: info.hp,
      cells: hudCells(info.hp, info.hp),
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
        w = Math.max(240, winW - 150);
        h = Math.max(180, winH - 56);
      }
      // 触摸点要换算成画布内的横坐标，左边界的值一并记住
      this.stageLeft = rect && typeof rect.left === 'number' ? rect.left : 0;
      this.layout(w, h);
    });
  },

  // 世界高固定 300，按高度定缩放，宽度自然铺满
  layout(stageW, stageH) {
    this.scale = stageH / Shooter.WORLD_H;
    this.boardW = Math.round(stageW);
    this.boardH = Math.round(stageH);
    this.setData({ boardW: this.boardW, boardH: this.boardH }, () => {
      this.initCanvas();
    });
  },

  initCanvas() {
    const query = wx.createSelectorQuery().in(this);
    query.select('#space').fields({ node: true, size: true });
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
    const info = Shooter.MODES[this.mode];
    this.state = Shooter.newGame(this.mode, this.boardW / this.scale, Math.random);
    this.paused = false;
    this.over = false;
    this.lastTs = 0;
    this.hudAt = 0;
    this.waveFlash = '';
    this.lastHud = {};
    this.setData({
      paused: false,
      over: false,
      dlgOpen: false,
      dlgRank: '',
      dlgRankOn: false,
      score: 0,
      hp: info.hp,
      maxHp: info.hp,
      cells: hudCells(info.hp, info.hp),
      wave: 1,
      timeText: '00:00',
      spreadText: '',
      shieldText: '',
      waveFlash: '',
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
      const events = Shooter.step(this.state, dt);
      if (events.length) this.handleEvents(events);
    }
    this.draw();
    this.syncHud(ts);
  },

  handleEvents(events) {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === 'over') {
        this.finish();
      } else if (ev.type === 'hurt') {
        this.setData({ hp: ev.left, cells: hudCells(ev.left, this.state.ship.maxHp) });
      } else if (ev.type === 'wave') {
        this.waveFlash = '第 ' + ev.wave + ' 波 · +' + ev.bonus;
        this.flashUntil = Date.now() + 1100;
        this.setData({ waveFlash: this.waveFlash, wave: ev.wave });
      } else if (ev.type === 'drop') {
        if (ev.kind === 'heal') {
          this.setData({ hp: this.state.ship.hp, cells: hudCells(this.state.ship.hp, this.state.ship.maxHp) });
        }
      }
    }
  },

  syncHud(ts) {
    if (!this.state) return;
    const s = this.state;
    const patch = {};
    if (this.lastHud.score !== s.score) {
      this.lastHud.score = s.score;
      patch.score = s.score;
    }
    if (this.lastHud.hp !== s.ship.hp) {
      this.lastHud.hp = s.ship.hp;
      patch.hp = s.ship.hp;
      patch.cells = hudCells(s.ship.hp, s.ship.maxHp);
    }
    if (this.lastHud.wave !== s.wave) {
      this.lastHud.wave = s.wave;
      patch.wave = s.wave;
    }
    const t = Shooter.formatTime(s.time);
    if (this.lastHud.time !== t) {
      this.lastHud.time = t;
      patch.timeText = t;
    }
    const spread = Math.ceil(Shooter.spreadLeft(s));
    if (this.lastHud.spread !== spread) {
      this.lastHud.spread = spread;
      patch.spreadText = spread > 0 ? spread + 's' : '';
    }
    const shield = Math.ceil(Shooter.shieldLeft(s));
    if (this.lastHud.shield !== shield) {
      this.lastHud.shield = shield;
      patch.shieldText = shield > 0 ? shield + 's' : '';
    }
    if (this.waveFlash && Date.now() > this.flashUntil) {
      this.waveFlash = '';
      patch.waveFlash = '';
    }
    if (Object.keys(patch).length) this.setData(patch);
  },

  // ---------- 绘制 ----------

  draw() {
    const s = this.state;
    const ctx = this.ctx;
    if (!ctx || !s) return;
    const k = this.scale * this.dpr;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    const W = s.W;
    const H = s.H;
    const t = s.time;

    // 底色 + 顶部星云
    ctx.fillStyle = '#05070e';
    ctx.fillRect(0, 0, W, H);
    const neb = ctx.createRadialGradient(W * 0.5, -30, 8, W * 0.5, -30, H * 1.05);
    neb.addColorStop(0, 'rgba(56, 189, 248, 0.18)');
    neb.addColorStop(0.45, 'rgba(99, 102, 241, 0.08)');
    neb.addColorStop(1, 'rgba(5, 7, 14, 0)');
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, W, H);

    // 星野：两层不同速度，越靠下越亮
    this.drawStars(ctx, W, H, t, 0.28, 26, 0.28);
    this.drawStars(ctx, W, H, t, 0.62, 16, 0.5);

    // 敌方子弹
    for (let i = 0; i < s.ebullets.length; i++) {
      const b = s.ebullets[i];
      ctx.fillStyle = 'rgba(248, 113, 113, 0.95)';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(254, 202, 202, 0.5)';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 敌机
    for (let i = 0; i < s.enemies.length; i++) this.drawEnemy(ctx, s.enemies[i], t);

    // 我方子弹
    for (let i = 0; i < s.bullets.length; i++) {
      const b = s.bullets[i];
      ctx.fillStyle = 'rgba(165, 243, 252, 0.95)';
      ctx.fillRect(b.x - 1.2, b.y - 7, 2.4, 9);
      ctx.fillStyle = 'rgba(34, 211, 238, 0.45)';
      ctx.fillRect(b.x - 2.4, b.y - 4, 4.8, 12);
    }

    // 掉落
    for (let i = 0; i < s.drops.length; i++) this.drawDrop(ctx, s.drops[i], t);

    // 粒子
    for (let i = 0; i < s.particles.length; i++) {
      const p = s.particles[i];
      const a = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color + a.toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.6 + a * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }

    // 飞船
    this.drawShip(ctx, s, t);

    // 波次提示
    if (this.waveFlash) {
      ctx.fillStyle = 'rgba(125, 211, 252, 0.92)';
      ctx.font = '600 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.waveFlash, W / 2, 44);
    }
  },

  drawStars(ctx, W, H, t, speed, count, alpha) {
    const span = H + 30;
    for (let i = 0; i < count; i++) {
      const x = (i * 73.7) % W;
      const y = ((i * 41.3 + t * speed * 60) % span) - 20;
      ctx.fillStyle = 'rgba(226, 232, 240, ' + (alpha * (0.4 + ((i * 7) % 6) / 10)).toFixed(2) + ')';
      const r = i % 5 === 0 ? 1.6 : 1;
      ctx.fillRect(x, y, r, r * 2.2);
    }
  },

  drawShip(ctx, s, t) {
    const ship = s.ship;
    const x = ship.x;
    const y = ship.y;
    const invuln = Shooter.isInvuln(s);
    const shielded = Shooter.shieldLeft(s) > 0;

    // 尾焰：两簇抖动的三角
    const flick = 0.7 + Math.sin(t * 26) * 0.25;
    ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.beginPath();
    ctx.moveTo(x - 5, y + 10);
    ctx.lineTo(x + 5, y + 10);
    ctx.lineTo(x, y + 12 + 10 * flick);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(253, 224, 71, 0.7)';
    ctx.beginPath();
    ctx.moveTo(x - 2.4, y + 10);
    ctx.lineTo(x + 2.4, y + 10);
    ctx.lineTo(x, y + 10 + 7 * flick);
    ctx.closePath();
    ctx.fill();

    // 机身：三角 + 两侧短翼
    const blink = invuln && !shielded ? 0.45 + 0.55 * Math.abs(Math.sin(t * 14)) : 1;
    ctx.globalAlpha = blink;
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(x, y - 14);
    ctx.lineTo(x + 8, y + 8);
    ctx.lineTo(x, y + 5);
    ctx.lineTo(x - 8, y + 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.moveTo(x, y - 12);
    ctx.lineTo(x + 3, y + 2);
    ctx.lineTo(x - 3, y + 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(125, 211, 252, 0.85)';
    ctx.fillRect(x - 11, y - 2, 4, 7);
    ctx.fillRect(x + 7, y - 2, 4, 7);
    ctx.globalAlpha = 1;

    // 护盾泡
    if (shielded) {
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(x, y - 2, 19, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(34, 211, 238, 0.12)';
      ctx.fill();
    }
  },

  drawEnemy(ctx, e, t) {
    const x = e.x;
    const y = e.y;
    const hit = e.hitAt && t - e.hitAt < 0.12;
    ctx.save();
    if (e.type === 'tank') {
      ctx.fillStyle = hit ? '#fecaca' : '#7c3aed';
      ctx.beginPath();
      ctx.moveTo(x - 15, y - 8);
      ctx.lineTo(x + 15, y - 8);
      ctx.lineTo(x + 11, y + 12);
      ctx.lineTo(x - 11, y + 12);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(233, 213, 255, 0.9)';
      ctx.fillRect(x - 5, y - 4, 10, 10);
      ctx.fillStyle = 'rgba(167, 139, 250, 0.35)';
      ctx.fillRect(x - 15, y - 12, 30, 4);
    } else if (e.type === 'dart') {
      ctx.fillStyle = hit ? '#fecaca' : '#fb7185';
      ctx.beginPath();
      ctx.moveTo(x, y + 12);
      ctx.lineTo(x + 8, y - 6);
      ctx.lineTo(x, y - 2);
      ctx.lineTo(x - 8, y - 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(254, 205, 211, 0.85)';
      ctx.fillRect(x - 1.2, y - 4, 2.4, 8);
    } else {
      ctx.fillStyle = hit ? '#fecaca' : '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(x, y + 10);
      ctx.lineTo(x + 11, y - 4);
      ctx.lineTo(x + 4, y - 10);
      ctx.lineTo(x - 4, y - 10);
      ctx.lineTo(x - 11, y - 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(254, 243, 199, 0.9)';
      ctx.beginPath();
      ctx.arc(x, y - 2, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // 血条：只给残血的重装画
    if (e.maxHp > 1 && e.hp < e.maxHp) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
      ctx.fillRect(x - 12, y - 18, 24, 3);
      ctx.fillStyle = '#f87171';
      ctx.fillRect(x - 12, y - 18, (24 * e.hp) / e.maxHp, 3);
    }
    ctx.restore();
  },

  drawDrop(ctx, d, t) {
    const pulse = 0.75 + Math.sin(t * 8 + d.t) * 0.25;
    ctx.save();
    if (d.kind === 'power') {
      ctx.fillStyle = 'rgba(251, 146, 60, 0.22)';
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r * 1.5 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r * 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3b1a05';
      ctx.font = '600 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('×3', d.x, d.y + 2.6);
    } else if (d.kind === 'shield') {
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.95)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r * 0.9 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(34, 211, 238, 0.28)';
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(74, 222, 128, 0.22)';
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r * 1.4 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r * 0.75, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#052e16';
      ctx.fillRect(d.x - 1.5, d.y - 4, 3, 8);
      ctx.fillRect(d.x - 4, d.y - 1.5, 8, 3);
    }
    ctx.restore();
  },

  // ---------- 操作 ----------

  onTouchStart(event) {
    this.trackTouch(event);
  },

  onTouchMove(event) {
    this.trackTouch(event);
  },

  trackTouch(event) {
    if (!this.state || this.over || this.paused) return;
    const touch = (event.touches && event.touches[0]) || (event.changedTouches && event.changedTouches[0]);
    if (!touch) return;
    const x = (Number(touch.clientX) || 0) - this.stageLeft;
    Shooter.moveTo(this.state, x / this.scale);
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
    if (this.over) return;
    this.paused = false;
    this.lastTs = 0;
    this.setData({ paused: false });
  },

  replay() {
    this.setData({ paused: false, dlgOpen: false, dlgRank: '', dlgRankOn: false });
    this.resetGame();
  },

  // ---------- 结算 ----------

  finish() {
    if (this.over) return;
    this.over = true;
    const s = this.state;
    saveBest(this.mode, { score: s.score, wave: s.wave });

    this.setData({
      dlgOpen: true,
      paused: false,
      over: true,
      dlgScore: s.score,
      dlgWave: s.wave,
      dlgKills: s.kills,
      dlgRank: '',
      dlgRankOn: false,
    });

    ScoreRank.addRecord(GAME, this.mode, { score: s.score, sub: s.wave })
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

  // ---------- 导航 ----------

  goRank() {
    wx.navigateTo({ url: '/pages/shooter/rank/rank?mode=' + this.mode });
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
      title: '星际射击：2 格血能撑到第几波？',
      path: '/pages/shooter/index/index',
    };
  },
});
