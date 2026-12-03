const Td = require('../../../utils/td.js');
const ScoreRank = require('../../../utils/scoreRank.js');
const Safe = require('../../../utils/safe.js');

const STORAGE_BEST = 'td_best_v1';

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
  const old = all[mode] || { score: 0, wave: 0, cleared: false };
  all[mode] = {
    score: Math.max(Number(old.score) || 0, record.score),
    wave: Math.max(Number(old.wave) || 0, record.wave),
    cleared: !!(old.cleared || record.cleared),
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

Page({
  data: {
    capRight: 100,
    narrow: false,
    modeName: '警戒',
    boardW: 0,
    boardH: 0,
    canvasReady: false,
    gold: 0,
    baseHp: 0,
    baseMax: 0,
    baseCells: [],
    score: 0,
    kills: 0,
    wave: 0,
    waveMax: 15,
    waveState: 'prep',
    breakText: '4.0s',
    leftText: '0',
    timeText: '00:00',
    shop: [],
    pickKey: 'gun',
    selTower: null,
    paused: false,
    dlgOpen: false,
    dlgClear: false,
    dlgScore: 0,
    dlgWave: 0,
    dlgKills: 0,
    dlgTime: '00:00',
    dlgRank: '',
    dlgRankOn: false,
  },

  onLoad(query) {
    const mode = Td.MODES[query && query.mode] ? query.mode : 'normal';
    const info = Td.MODES[mode];
    const cap = Safe.capsule();

    this.mode = mode;
    this.state = null;
    this.canvas = null;
    this.ctx = null;
    this.boardW = 0;
    this.boardH = 0;
    this.stageLeft = 0;
    this.stageTop = 0;
    this.elapsed = 0;
    this.lastTs = 0;
    this.hudAt = 0;
    this.shakeUntil = 0;
    this.paused = false;
    this.finished = false;
    this.rafId = 0;
    this.selId = 0;
    this.pick = 'gun';
    this.toast = '';
    this.toastUntil = 0;

    this.setData({
      capRight: cap.padRight,
      narrow: cap.width < 620,
      modeName: info.name,
      waveMax: info.waveMax,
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
        w = Math.max(320, winW - 140);
        h = Math.max(200, winH - 64);
      }
      this.stageLeft = rect && rect.left ? rect.left : 0;
      this.stageTop = rect && rect.top ? rect.top : 0;
      this.layout(w, h);
    });
  },

  layout(stageW, stageH) {
    this.boardW = Math.max(300, Math.round(stageW));
    this.boardH = Math.max(180, Math.round(stageH));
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
    this.state = Td.newGame(this.mode, this.boardW, this.boardH, Math.random);
    this.elapsed = 0;
    this.lastTs = 0;
    this.hudAt = 0;
    this.shakeUntil = 0;
    this.paused = false;
    this.finished = false;
    this.selId = 0;
    this.pick = 'gun';
    this.toast = '';
    this.toastUntil = 0;
    this.setData({
      paused: false,
      dlgOpen: false,
      dlgRank: '',
      dlgRankOn: false,
      pickKey: this.pick,
      selTower: null,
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

    if (!this.paused && !this.finished) {
      this.elapsed += dt;
      const evs = Td.step(this.state, dt);
      this.handle(evs);
      this.draw();
      if (ts - this.hudAt > 100) this.syncHud();
      if (this.state.over || this.state.cleared) {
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
      if (e.type === 'leak') {
        this.shakeUntil = this.state.t + 0.3;
        try {
          wx.vibrateShort({ type: 'medium' });
        } catch (err) {
          /* 忽略 */
        }
      } else if (e.type === 'clear' || e.type === 'waveClear') {
        this.toastText(e.type === 'clear' ? '第 15 波清空 · 星港守住了' : '第 ' + e.wave + ' 波清空 +' + e.gold + ' 金');
      }
    }
  },

  toastText(text) {
    this.toast = text;
    this.toastUntil = this.state.t + 1.4;
    this.setData({ toast: text });
  },

  syncHud() {
    const s = this.state;
    if (!s) return;
    this.hudAt = this.lastTs;
    const shop = Td.TOWER_ORDER.map((key) => {
      const def = Td.TOWERS[key];
      return {
        key: key,
        name: def.name,
        cost: def.cost,
        color: def.color,
        meta: def.meta,
        sel: key === this.pick && !this.selId,
        afford: s.gold >= def.cost,
      };
    });
    let selTower = null;
    const t = this.selId ? s.towers.find((x) => x.id === this.selId) : null;
    if (t) {
      const def = Td.towerDef(t.key);
      const st = Td.towerStat(s, t);
      selTower = {
        id: t.id,
        name: def.name,
        lv: t.lv,
        maxed: t.lv >= Td.MAX_LV,
        dmg: Math.round(st.dmg),
        range: (st.range / s.cell).toFixed(2),
        rate: st.rate.toFixed(2),
        upCost: Td.upgradeCost(s, t),
        canUp: t.lv < Td.MAX_LV && s.gold >= Td.upgradeCost(s, t),
        sellGold: Td.sellValue(s, t),
      };
    }
    const prep = s.waveState === 'prep';
    const left = s.queue.length + s.enemies.length;
    this.setData({
      gold: s.gold,
      baseHp: s.baseHp,
      baseMax: s.baseMax,
      baseCells: Td.baseCells(s),
      score: s.score,
      kills: s.kills,
      wave: s.wave,
      waveState: s.waveState,
      breakText: prep ? Math.max(0, s.prepUntil - s.t).toFixed(1) + 's' : '',
      leftText: String(left),
      timeText: fmtTime(this.elapsed),
      shop: shop,
      selTower: selTower,
      toast: s.t < this.toastUntil ? this.toast : '',
    });
  },

  // ---------- 操作 ----------

  pickTower(event) {
    const key = event.currentTarget.dataset.key;
    if (!Td.TOWERS[key]) return;
    this.pick = key;
    this.selId = 0;
    this.syncHud();
    this.draw();
  },

  onStageTap(event) {
    if (!this.state || this.paused || this.finished) return;
    const touch = (event.touches && event.touches[0]) || (event.changedTouches && event.changedTouches[0]);
    if (!touch) return;
    const x = touch.clientX - this.stageLeft;
    const y = touch.clientY - this.stageTop;
    const g = Td.gridOf(this.state, x, y);
    if (g.gx < 0 || g.gy < 0 || g.gx >= Td.GW || g.gy >= Td.GH) {
      this.selId = 0;
      this.syncHud();
      this.draw();
      return;
    }
    const tower = Td.towerAt(this.state, g.gx, g.gy);
    if (tower) {
      this.selId = tower.id;
      this.syncHud();
      this.draw();
      return;
    }
    if (Td.isPathCell(g.gx, g.gy)) {
      this.selId = 0;
      this.toastText('航道不能建塔');
      this.syncHud();
      this.draw();
      return;
    }
    const res = Td.build(this.state, g.gx, g.gy, this.pick);
    if (res.ok) {
      this.selId = res.tower.id;
      this.toastText(Td.towerDef(this.pick).name + ' 已就位');
      try {
        wx.vibrateShort({ type: 'light' });
      } catch (err) {
        /* 忽略 */
      }
    } else if (res.reason === 'gold') {
      this.toastText('金币不够，先打一波');
    } else {
      this.selId = 0;
    }
    this.syncHud();
    this.draw();
  },

  upgradeSel() {
    const s = this.state;
    if (!s || !this.selId || this.paused || this.finished) return;
    const res = Td.upgrade(s, this.selId);
    if (res.ok) this.toastText('升到 ' + res.lv + ' 级 · -' + res.cost + ' 金');
    else if (res.reason === 'gold') this.toastText('金币不够升级');
    else if (res.reason === 'max') this.toastText('已经满级');
    this.syncHud();
    this.draw();
  },

  sellSel() {
    const s = this.state;
    if (!s || !this.selId || this.paused || this.finished) return;
    const res = Td.sell(s, this.selId);
    if (res.ok) {
      this.toastText('已拆除 · 退回 ' + res.gold + ' 金');
      this.selId = 0;
    }
    this.syncHud();
    this.draw();
  },

  callWave() {
    if (!this.state || this.paused || this.finished) return;
    const res = Td.nextWave(this.state);
    if (res.ok) this.toastText('提前开波 · +' + res.gold + ' 金');
    this.syncHud();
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
    const cell = s.cell;

    ctx.save();
    if (t < this.shakeUntil) {
      const k = (this.shakeUntil - t) / 0.3;
      ctx.translate((Math.random() - 0.5) * 5 * k, (Math.random() - 0.5) * 5 * k);
    }

    // 背景
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#0a1122');
    bg.addColorStop(0.5, '#070d19');
    bg.addColorStop(1, '#0b1528');
    ctx.fillStyle = bg;
    ctx.fillRect(-8, -8, W + 16, H + 16);
    const glow = ctx.createRadialGradient(W * 0.5, H * 0.5, 10, W * 0.5, H * 0.5, W * 0.7);
    glow.addColorStop(0, 'rgba(37, 99, 235, 0.10)');
    glow.addColorStop(1, 'rgba(37, 99, 235, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // 网格：可建地块画一个淡淡的方框，空地一眼能看出来
    for (let gy = 0; gy < Td.GH; gy++) {
      for (let gx = 0; gx < Td.GW; gx++) {
        const x = s.ox + gx * cell;
        const y = s.oy + gy * cell;
        if (Td.isPathCell(gx, gy)) continue;
        ctx.fillStyle = 'rgba(56, 130, 246, 0.045)';
        ctx.fillRect(x + 2, y + 2, cell - 4, cell - 4);
        ctx.strokeStyle = 'rgba(96, 165, 250, 0.08)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 2.5, y + 2.5, cell - 5, cell - 5);
      }
    }

    // 航道：外沿压暗 + 内芯提亮 + 中线虚线
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(s.pts[0].x, s.pts[0].y);
    for (let i = 1; i < s.pts.length; i++) ctx.lineTo(s.pts[i].x, s.pts[i].y);
    ctx.strokeStyle = '#050a14';
    ctx.lineWidth = cell * 0.94;
    ctx.stroke();
    ctx.strokeStyle = '#122544';
    ctx.lineWidth = cell * 0.76;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(96, 165, 250, 0.18)';
    ctx.lineWidth = cell * 0.68;
    ctx.stroke();

    // 航道中线：一串往前流动的短箭头
    const step = cell * 1.15;
    const flow = (t * cell * 0.55) % step;
    for (let d = flow; d < s.pathLen; d += step) {
      const p = Td.pointAt(s, d);
      const k = Math.min(1, Math.min(d, s.pathLen - d) / (cell * 1.6));
      ctx.globalAlpha = 0.22 * Math.max(0, k);
      ctx.strokeStyle = '#93c5fd';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(p.x - Math.cos(p.ang) * 4, p.y - Math.sin(p.ang) * 4);
      ctx.lineTo(p.x + Math.cos(p.ang) * 2, p.y + Math.sin(p.ang) * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 入口 / 星港
    const entry = Td.pointAt(s, 0);
    ctx.fillStyle = 'rgba(248, 113, 113, ' + (0.35 + 0.2 * Math.sin(t * 4)).toFixed(2) + ')';
    ctx.beginPath();
    ctx.arc(entry.x + cell * 0.7, entry.y, cell * 0.2, 0, Math.PI * 2);
    ctx.fill();
    this.drawBase(ctx, s);

    // 选中塔的射程
    const towerSel = this.selId ? s.towers.find((x) => x.id === this.selId) : null;
    if (towerSel) {
      const st = Td.towerStat(s, towerSel);
      ctx.beginPath();
      ctx.arc(towerSel.x, towerSel.y, st.range, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(96, 165, 250, 0.08)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(towerSel.x - cell / 2 + 2, towerSel.y - cell / 2 + 2, cell - 4, cell - 4);
    }

    // 塔
    for (let i = 0; i < s.towers.length; i++) this.drawTower(ctx, s, s.towers[i], towerSel && towerSel.id === s.towers[i].id);

    // 敌舰
    for (let i = 0; i < s.enemies.length; i++) this.drawFoe(ctx, s, s.enemies[i]);

    // 弹道与爆炸
    for (let i = 0; i < s.shots.length; i++) {
      const sh = s.shots[i];
      const k = 1 - sh.t / sh.life;
      ctx.strokeStyle = sh.color;
      ctx.globalAlpha = Math.max(0, k) * 0.9;
      ctx.lineWidth = sh.w;
      ctx.beginPath();
      ctx.moveTo(sh.x0, sh.y0);
      ctx.lineTo(sh.x1, sh.y1);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < s.fx.length; i++) {
      const fx = s.fx[i];
      const k = 1 - fx.t / fx.life;
      if (fx.kind === 'frost') {
        ctx.strokeStyle = 'rgba(165, 243, 252, ' + (0.34 * k).toFixed(2) + ')';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, fx.r * (0.5 + (1 - k) * 0.35), 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(103, 232, 249, ' + (0.035 * k).toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, fx.r * 0.9, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(251, 146, 60, ' + (0.35 * k).toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, fx.r * (1.2 - k * 0.5), 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(254, 215, 170, ' + (0.7 * k).toFixed(2) + ')';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, fx.r * (0.6 + (1 - k) * 0.5), 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.restore();
  },

  drawBase(ctx, s) {
    const cell = s.cell;
    const last = s.pts[s.pts.length - 2];
    const x = last.x;
    const y = last.y;
    const r = cell * 0.42;
    const pulse = 0.5 + 0.5 * Math.sin(s.t * 3);
    ctx.save();
    const g = ctx.createRadialGradient(x, y, 2, x, y, r * 2.6);
    g.addColorStop(0, 'rgba(147, 197, 253, ' + (0.35 + 0.15 * pulse).toFixed(2) + ')');
    g.addColorStop(1, 'rgba(37, 99, 235, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.6, 0, Math.PI * 2);
    ctx.fill();
    // 六边形星港
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#1e3a8a';
    ctx.fill();
    ctx.strokeStyle = 'rgba(191, 219, 254, ' + (0.6 + 0.3 * pulse).toFixed(2) + ')';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = 'rgba(224, 242, 254, 0.9)';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  },

  drawTower(ctx, s, t, selected) {
    const cell = s.cell;
    const def = Td.towerDef(t.key);
    const r = cell * 0.34;
    ctx.save();
    ctx.translate(t.x, t.y);
    // 底座
    const g = ctx.createRadialGradient(-r * 0.4, -r * 0.45, r * 0.1, 0, 0, r);
    g.addColorStop(0, 'rgba(255,255,255,0.24)');
    g.addColorStop(0.5, def.deep);
    g.addColorStop(1, '#0b1220');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = def.color;
    ctx.lineWidth = selected ? 2.2 : 1.3;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    // 炮管 / 形态
    ctx.rotate(t.ang + Math.PI / 2);
    if (t.key === 'frost') {
      ctx.strokeStyle = def.color;
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI;
        ctx.beginPath();
        ctx.moveTo(-Math.cos(a) * r * 0.7, -Math.sin(a) * r * 0.7);
        ctx.lineTo(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(224, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const len = t.key === 'cannon' ? r * 1.62 : r * 1.46;
      const wide = t.key === 'cannon' ? r * 0.64 : r * 0.42;
      ctx.fillStyle = def.deep;
      ctx.fillRect(-wide / 2, -len, wide, len + 2);
      ctx.fillStyle = def.color;
      ctx.fillRect(-wide / 2 + 1, -len, wide - 2, len);
      // 炮口
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.arc(0, -len, wide * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 等级：底座下方一排小点
    if (t.lv > 1) {
      ctx.fillStyle = def.color;
      for (let i = 0; i < t.lv; i++) {
        ctx.beginPath();
        ctx.arc(t.x + (i - (t.lv - 1) / 2) * 4.4, t.y + r + 4, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  },

  drawFoe(ctx, s, e) {
    const def = Td.foeDef(e.key);
    const r = e.r;
    ctx.save();
    ctx.translate(e.x, e.y);
    // 影子
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.8, r * 0.8, r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(e.ang);
    // 尾焰：朝后喷一小截，敌舰才像在“开过来”
    ctx.fillStyle = 'rgba(251, 191, 36, ' + (0.18 + 0.1 * Math.sin(s.t * 18 + e.id)).toFixed(2) + ')';
    ctx.beginPath();
    ctx.moveTo(-r * 0.7, -r * 0.3);
    ctx.lineTo(-r * 1.5 - 3, 0);
    ctx.lineTo(-r * 0.7, r * 0.3);
    ctx.closePath();
    ctx.fill();

    if (e.key === 'swift') {
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.moveTo(r * 1.15, 0);
      ctx.lineTo(-r * 0.7, -r * 0.78);
      ctx.lineTo(-r * 0.3, 0);
      ctx.lineTo(-r * 0.7, r * 0.78);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 251, 235, 0.8)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    } else if (e.key === 'tank') {
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.rect(-r * 0.8, -r * 0.64, r * 1.6, r * 1.28);
      ctx.fill();
      ctx.strokeStyle = 'rgba(237, 233, 254, 0.85)';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.6)';
      ctx.fillRect(-r * 0.5, -r * 0.34, r, r * 0.68);
      ctx.fillStyle = 'rgba(196, 181, 253, 0.9)';
      ctx.fillRect(-r * 0.5, -r * 0.34, r, 2);
    } else if (e.boss) {
      const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r);
      g.addColorStop(0, '#fbcfe8');
      g.addColorStop(0.45, def.color);
      g.addColorStop(1, '#831843');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      const halo = ctx.createRadialGradient(0, 0, r * 0.9, 0, 0, r * 1.7);
      halo.addColorStop(0, 'rgba(244, 114, 182, 0.28)');
      halo.addColorStop(1, 'rgba(244, 114, 182, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(251, 207, 232, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.28, 0.2, 1.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.28, 3.34, 4.64);
      ctx.stroke();
      ctx.rotate(-e.ang + s.t * 1.6);
      ctx.strokeStyle = 'rgba(251, 207, 232, 0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0.4, 2.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 3.5, 5.3);
      ctx.stroke();
    } else {
      const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r);
      g.addColorStop(0, 'rgba(255,255,255,0.65)');
      g.addColorStop(0.4, def.color);
      g.addColorStop(1, 'rgba(0,0,0,0.45)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(254, 202, 202, 0.85)';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.beginPath();
      ctx.arc(r * 0.3, 0, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 减速冰圈
    if (s.t < e.slowUntil) {
      ctx.strokeStyle = 'rgba(165, 243, 252, 0.7)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(e.x, e.y, r + 2.4, 0, Math.PI * 2);
      ctx.stroke();
    }
    // 受击白闪
    if (s.t - e.hitAt < 0.1) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(e.x, e.y, r + 1, 0, Math.PI * 2);
      ctx.stroke();
    }
    // 血条
    const w = Math.max(r * 2.1, 14);
    const pct = Math.max(0, e.hp / e.maxHp);
    const y = e.y - r - 6;
    ctx.fillStyle = 'rgba(2, 6, 16, 0.8)';
    ctx.fillRect(e.x - w / 2, y, w, 3);
    ctx.fillStyle = pct > 0.55 ? '#4ade80' : pct > 0.25 ? '#fbbf24' : '#f87171';
    ctx.fillRect(e.x - w / 2, y, w * pct, 3);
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
    const win = s.cleared;
    saveBest(this.mode, { score: s.score, wave: s.wave, cleared: win });
    this.setData({
      dlgOpen: true,
      dlgClear: win,
      dlgScore: s.score,
      dlgWave: s.wave,
      dlgKills: s.kills,
      dlgTime: fmtTime(this.elapsed),
      dlgRank: '',
      dlgRankOn: false,
      paused: false,
      gold: s.gold,
      baseHp: s.baseHp,
      score: s.score,
      wave: s.wave,
    });
    ScoreRank.addRecord('td', this.mode, { score: s.score, sub: s.wave, cleared: win })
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
    wx.navigateTo({ url: '/pages/td/rank/rank?mode=' + this.mode });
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
      title: '星港塔防：三道弯的航道，你守到第几波',
      path: '/pages/td/index/index',
    };
  },
});
