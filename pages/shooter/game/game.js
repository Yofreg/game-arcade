const Shooter = require('../../../utils/shooter.js');
const ScoreRank = require('../../../utils/scoreRank.js');
const Safe = require('../../../utils/safe.js');

const STORAGE_BEST = 'shooter_best_v1';
const GAME = 'shooter';

// 手指比飞船低一点，别把机体挡住
const FINGER_LIFT = 18;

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

function powerPips(cols, max) {
  const list = [];
  for (let i = 0; i < max; i++) list.push({ i: i, on: i < cols });
  return list;
}

const DROP_COLOR = {
  P: '#fb923c',
  X: '#4ade80',
  H: '#67e8f9',
  S: '#fbbf24',
  W: Shooter.WING_DEFS.W.color,
  Q: Shooter.WING_DEFS.Q.color,
  T: Shooter.WING_DEFS.T.color,
};
const DROP_SOFT = {
  P: 'rgba(251, 146, 60, 0.22)',
  X: 'rgba(74, 222, 128, 0.22)',
  H: 'rgba(103, 232, 249, 0.22)',
  S: 'rgba(251, 191, 36, 0.22)',
  W: Shooter.WING_DEFS.W.soft,
  Q: Shooter.WING_DEFS.Q.soft,
  T: Shooter.WING_DEFS.T.soft,
};
// 道具满了再吃，统一折分提示（僚机算一类）
const DROP_NAME = { P: '火力', X: '血量', H: '护盾', S: '清屏', W: '僚机', Q: '僚机', T: '僚机' };
const WING_LEVEL_PIPS = 3;

// 敌机按等级上色：越高级越凶（琥珀 → 橙 → 粉 → 紫 → 红）
const FOE_COLOR = {
  1: '#fbbf24',
  2: '#fb923c',
  3: '#f472b6',
  4: '#c084fc',
  5: '#f87171',
};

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
    cols: 1,
    pips: powerPips(1, Shooter.MAX_COLS),
    fireText: '4 发/秒',
    wing: '',
    wingLv: 0,
    wingName: '',
    wingPips: powerPips(0, WING_LEVEL_PIPS),
    wingText: '还没装僚机',
    wingLocked: false,
    shieldCharges: 0,
    bombCharges: 0,
    shieldReady: false,
    bombReady: false,
    shieldText: '',
    wave: 1,
    timeText: '00:00',
    flash: '',
    bossWarn: '',
    paused: false,
    over: false,
    backAsk: false,
    dlgOpen: false,
    dlgScore: 0,
    dlgWave: 0,
    dlgKills: 0,
    dlgBoss: 0,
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
    this.stageLeft = 0;
    this.stageTop = 0;
    this.stagePadTop = 0;
    this.rafId = 0;
    this.lastTs = 0;
    this.flashUntil = 0;
    this.flashText = '';
    this.paused = false;
    this.over = false;
    this.backAsk = false;
    this.backWasPaused = false;
    this.lastHud = {};

    this.setData({
      capRight: cap.padRight,
      narrow: cap.width < 350,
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
        w = Math.max(200, winW - 24);
        h = Math.max(240, winH - 170);
      }
      // 触摸点要换算成画布内坐标，左上角一并记住
      this.stageLeft = rect && typeof rect.left === 'number' ? rect.left : 0;
      this.stageTop = rect && typeof rect.top === 'number' ? rect.top : 0;
      this.layout(w, h);
    });
  },

  // 竖向玩法：世界宽度固定，按宽度定缩放，高度换算成世界高（夹在 280~440）
  layout(stageW, stageH) {
    const scale = stageW / Shooter.WORLD_W;
    const worldH = Math.max(
      Shooter.MIN_WORLD_H,
      Math.min(Shooter.MAX_WORLD_H, stageH / scale)
    );
    this.scale = scale;
    this.worldH = worldH;
    this.boardW = Math.round(stageW);
    this.boardH = Math.round(worldH * scale);
    // 画布在 stage 里垂直居中：手指坐标要先减掉这段留白
    this.stagePadTop = Math.max(0, (stageH - this.boardH) / 2);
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
    this.state = Shooter.newGame(
      this.mode,
      Shooter.WORLD_W,
      Math.random,
      this.worldH || Shooter.WORLD_H
    );
    this.paused = false;
    this.over = false;
    this.backAsk = false;
    this.lastTs = 0;
    this.flashText = '';
    this.flashUntil = 0;
    this.lastHud = {};
    this.setData({
      paused: false,
      over: false,
      backAsk: false,
      bossWarn: '',
      dlgOpen: false,
      dlgRank: '',
      dlgRankOn: false,
      score: 0,
      hp: info.hp,
      maxHp: info.hp,
      cells: hudCells(info.hp, info.hp),
      cols: 1,
      pips: powerPips(1, Shooter.MAX_COLS),
      fireText: this.fireTextFor(1),
      wing: '',
      wingLv: 0,
      wingName: '',
      wingPips: powerPips(0, WING_LEVEL_PIPS),
      wingText: '还没装僚机',
      wingLocked: false,
      shieldCharges: 0,
      bombCharges: 0,
      shieldReady: false,
      bombReady: false,
      shieldText: '',
      wave: 1,
      timeText: '00:00',
      flash: '',
    });
  },

  fireTextFor(cols) {
    return cols * Shooter.FIRE_PER_SEC + ' 发/秒';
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
    this.syncHud();
  },

  flash(text, ms) {
    this.flashText = text;
    this.flashUntil = Date.now() + (ms || 1200);
    this.setData({ flash: text });
  },

  handleEvents(events) {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === 'over') {
        this.finish();
      } else if (ev.type === 'hurt') {
        this.setData({ hp: ev.left, cells: hudCells(ev.left, this.state.ship.maxHp), cols: ev.cols });
      } else if (ev.type === 'wave') {
        this.setData({ wave: ev.wave });
      } else if (ev.type === 'bossWarn') {
        this.flash('前方 BOSS 出现 · ' + Math.round(ev.inMs / 1000) + ' 秒后抵达', 2200);
      } else if (ev.type === 'boss') {
        this.flash('BOSS 母舰来了 · ' + ev.hp + ' 血');
      } else if (ev.type === 'bossKill') {
        this.flash('击落母舰 +' + ev.score + ' · 下一架 ' + ev.nextHp + ' 血', 2200);
      } else if (ev.type === 'bomb') {
        this.flash('清屏 · 全体 -' + ev.dmg);
      } else if (ev.type === 'drop') {
        if (ev.wing && ev.locked) {
          const def = Shooter.WING_DEFS[ev.kind];
          this.flash('僚机已锁定 · ' + (def ? def.name : '僚机') + ' 不要，+' + ev.score + ' 分');
        } else if (ev.wing && !ev.full) {
          const def = Shooter.WING_DEFS[ev.kind];
          const name = def ? def.name : '僚机';
          this.flash(ev.swap ? '僚机换成 ' + name + ' · Lv1' : name + ' 升到 Lv' + ev.lv);
        } else if (ev.full) {
          this.flash((DROP_NAME[ev.kind] || '道具') + '已满 · +' + ev.score + ' 分');
        } else if (ev.kind === 'X') {
          this.setData({ hp: this.state.ship.hp, cells: hudCells(this.state.ship.hp, this.state.ship.maxHp) });
        }
      }
    }
  },

  syncHud() {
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
    if (this.lastHud.cols !== s.ship.cols) {
      this.lastHud.cols = s.ship.cols;
      patch.cols = s.ship.cols;
      patch.pips = powerPips(s.ship.cols, Shooter.MAX_COLS);
      patch.fireText = this.fireTextFor(s.ship.cols);
    }
    if (this.lastHud.shieldCharges !== s.ship.shieldCharges) {
      this.lastHud.shieldCharges = s.ship.shieldCharges;
      patch.shieldCharges = s.ship.shieldCharges;
      patch.shieldReady = s.ship.shieldCharges > 0;
    }
    if (this.lastHud.bombCharges !== s.ship.bombCharges) {
      this.lastHud.bombCharges = s.ship.bombCharges;
      patch.bombCharges = s.ship.bombCharges;
      patch.bombReady = s.ship.bombCharges > 0;
    }
    const wing = s.ship.wing || '';
    const wingLv = wing ? s.ship.wingLv || 1 : 0;
    if (this.lastHud.wing !== wing || this.lastHud.wingLv !== wingLv) {
      this.lastHud.wing = wing;
      this.lastHud.wingLv = wingLv;
      const def = Shooter.WING_DEFS[wing];
      patch.wing = wing;
      patch.wingLv = wingLv;
      patch.wingName = def ? def.name : '';
      patch.wingPips = powerPips(wingLv, WING_LEVEL_PIPS);
      patch.wingText = def ? def.name + ' Lv' + wingLv : '还没装僚机';
    }
    const locked = !!(s.ship.wing && s.ship.wingLocked);
    if (this.lastHud.wingLocked !== locked) {
      this.lastHud.wingLocked = locked;
      patch.wingLocked = locked;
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
    const shield = Math.ceil(Shooter.shieldLeft(s));
    if (this.lastHud.shield !== shield) {
      this.lastHud.shield = shield;
      patch.shieldText = shield > 0 ? shield + 's' : '';
    }
    // BOSS 预警：最后 15 秒在画布上方挂一条倒计时
    let warn = '';
    if (!Shooter.bossOf(s)) {
      const left = Math.ceil(s.nextBossAt - s.time);
      if (left > 0 && left <= Shooter.BOSS_WARN_MS / 1000) warn = '前方 BOSS 出现 · ' + left + 's';
    }
    if (this.lastHud.bossWarn !== warn) {
      this.lastHud.bossWarn = warn;
      patch.bossWarn = warn;
    }
    if (this.flashText && Date.now() > this.flashUntil) {
      this.flashText = '';
      patch.flash = '';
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

    // 星野：两层不同速度
    this.drawStars(ctx, W, H, t, 0.28, 26, 0.28);
    this.drawStars(ctx, W, H, t, 0.62, 16, 0.5);

    // 敌方子弹
    for (let i = 0; i < s.ebullets.length; i++) this.drawEnemyBullet(ctx, s.ebullets[i]);

    // 敌机（Boss 最后画，压在最上面）
    for (let i = 0; i < s.enemies.length; i++) {
      if (!s.enemies[i].boss) this.drawEnemy(ctx, s.enemies[i], t);
    }
    for (let i = 0; i < s.enemies.length; i++) {
      if (s.enemies[i].boss) this.drawBoss(ctx, s.enemies[i], t);
    }

    // 僚机激光：压在敌机上面，才看得出打穿一条线
    for (let i = 0; i < s.beams.length; i++) this.drawBeam(ctx, s.beams[i]);

    // 我方子弹：跟着弹道转，扇形火力才看得出来
    for (let i = 0; i < s.bullets.length; i++) {
      const b = s.bullets[i];
      if (b.big) {
        // T 散弹的大弹：青色实心球 + 外圈光晕
        ctx.fillStyle = 'rgba(45, 212, 191, 0.28)';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * 2.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#5eead4';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ecfeff';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * 0.45, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.atan2(b.vy, b.vx) + Math.PI / 2);
      // 外发光比弹芯略长一点，看起来才有尾迹
      ctx.fillStyle = 'rgba(34, 211, 238, 0.4)';
      ctx.fillRect(-1.8, -10, 3.6, 14);
      ctx.fillStyle = 'rgba(186, 250, 255, 0.98)';
      ctx.fillRect(-1.1, -8, 2.2, 10);
      ctx.restore();
    }

    // 跟踪弹
    for (let i = 0; i < s.missiles.length; i++) this.drawMissile(ctx, s.missiles[i]);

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

    // Boss 血条
    const boss = Shooter.bossOf(s);
    if (boss) this.drawBossBar(ctx, boss, W);

    // 提示语
    if (this.flashText) {
      ctx.fillStyle = 'rgba(186, 240, 255, 0.94)';
      ctx.font = '600 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.flashText, W / 2, boss ? 46 : 30);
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

  // W 激光：从机头一直顶到屏幕上方，越靠上越淡
  drawBeam(ctx, b) {
    const a = Math.max(0, b.life / b.max);
    const grad = ctx.createLinearGradient(0, b.y, 0, 0);
    grad.addColorStop(0, 'rgba(216, 180, 254, ' + (0.95 * a).toFixed(2) + ')');
    grad.addColorStop(0.55, 'rgba(167, 139, 250, ' + (0.6 * a).toFixed(2) + ')');
    grad.addColorStop(1, 'rgba(167, 139, 250, ' + (0.18 * a).toFixed(2) + ')');
    ctx.fillStyle = grad;
    ctx.fillRect(b.x - 3.4, 0, 6.8, b.y);
    ctx.fillStyle = 'rgba(250, 245, 255, ' + (0.85 * a).toFixed(2) + ')';
    ctx.fillRect(b.x - 1.2, 0, 2.4, b.y);
  },

  // Q 跟踪弹：小导弹，跟着速度方向转
  drawMissile(ctx, m) {
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(Math.atan2(m.vy, m.vx) + Math.PI / 2);
    ctx.fillStyle = 'rgba(251, 113, 133, 0.3)';
    ctx.fillRect(-1.8, 2, 3.6, 13);
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(3.4, 3);
    ctx.lineTo(0, 1.2);
    ctx.lineTo(-3.4, 3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffe4e6';
    ctx.fillRect(-1, -3.4, 2, 4.2);
    ctx.restore();
  },

  drawEnemyBullet(ctx, b) {
    if (b.big) {
      ctx.fillStyle = 'rgba(248, 113, 113, 0.22)';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(252, 165, 165, 0.95)';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(254, 226, 226, 0.9)';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.fillStyle = 'rgba(248, 113, 113, 0.95)';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(254, 202, 202, 0.5)';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r * 0.5, 0, Math.PI * 2);
    ctx.fill();
  },

  drawShip(ctx, s, t) {
    const ship = s.ship;
    const x = ship.x;
    const y = ship.y;
    const invuln = Shooter.isInvuln(s);
    const shielded = Shooter.shieldLeft(s) > 0;

    // 尾焰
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

    // 机身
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

    // 火力列数：机尾的小亮点，几列就亮几个
    for (let i = 0; i < ship.cols; i++) {
      const px = x - ((ship.cols - 1) * 3) / 2 + i * 3;
      ctx.fillStyle = 'rgba(253, 224, 71, 0.95)';
      ctx.fillRect(px - 1, y + 9, 2, 2);
    }

    // 僚机吊舱：挂在两翼，颜色跟着当前僚机；等级用舱下的小点表示
    const wing = ship.wing ? Shooter.WING_DEFS[ship.wing] : null;
    if (wing) {
      const lv = ship.wingLv || 1;
      for (let side = -1; side <= 1; side += 2) {
        const px = x + side * 12;
        ctx.fillStyle = wing.color;
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.moveTo(px, y - 6);
        ctx.lineTo(px + side * 4, y + 1);
        ctx.lineTo(px, y + 4);
        ctx.lineTo(px - side * 4, y + 1);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
        for (let k = 0; k < lv; k++) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
          ctx.fillRect(px - 2 + k * 2.4, y + 5.6, 1.6, 1.6);
        }
      }
    }

    // 锁定标记：机头上方挂一把小锁，锁着就不会被别的拾取顶掉
    if (ship.wing && ship.wingLocked) {
      const ly = y - 24;
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.95)';
      ctx.fillStyle = 'rgba(251, 191, 36, 0.95)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(x, ly - 3, 3.1, Math.PI, 0);
      ctx.stroke();
      ctx.fillRect(x - 4.4, ly - 3, 8.8, 6.4);
      ctx.fillStyle = 'rgba(69, 26, 3, 0.9)';
      ctx.fillRect(x - 0.7, ly - 1.2, 1.4, 2.8);
    }

    // 护盾泡：青色是手动开的 10 秒盾，暖色是挨打后自动的 3 秒盾
    if (shielded) {
      const itemShield = s.ship.shieldUntil > s.time;
      ctx.strokeStyle = itemShield ? 'rgba(103, 232, 249, 0.85)' : 'rgba(253, 186, 116, 0.9)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(x, y - 2, 19, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = itemShield ? 'rgba(34, 211, 238, 0.12)' : 'rgba(251, 146, 60, 0.14)';
      ctx.fill();
    }
  },

  drawEnemy(ctx, e, t) {
    const x = e.x;
    const y = e.y;
    const hit = e.hitAt && t - e.hitAt < 0.12;
    const col = FOE_COLOR[e.type] || FOE_COLOR[1];
    ctx.save();
    if (e.type === 1) {
      // 侦察机：小菱形
      ctx.fillStyle = hit ? '#fecaca' : col;
      ctx.beginPath();
      ctx.moveTo(x, y + 9);
      ctx.lineTo(x + 9, y);
      ctx.lineTo(x, y - 9);
      ctx.lineTo(x - 9, y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(69, 26, 3, 0.85)';
      ctx.beginPath();
      ctx.arc(x, y, 2.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.type === 2) {
      // 截击机：向下的箭头
      ctx.fillStyle = hit ? '#fecaca' : col;
      ctx.beginPath();
      ctx.moveTo(x, y + 11);
      ctx.lineTo(x + 10, y - 9);
      ctx.lineTo(x + 3, y - 5);
      ctx.lineTo(x - 3, y - 5);
      ctx.lineTo(x - 10, y - 9);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(120, 53, 15, 0.8)';
      ctx.fillRect(x - 1.2, y - 2, 2.4, 7);
    } else if (e.type === 3) {
      // 重型机：六边形 + 两根炮管
      ctx.fillStyle = hit ? '#fecaca' : col;
      ctx.beginPath();
      ctx.moveTo(x, y - 11);
      ctx.lineTo(x + 11, y - 4);
      ctx.lineTo(x + 11, y + 6);
      ctx.lineTo(x, y + 12);
      ctx.lineTo(x - 11, y + 6);
      ctx.lineTo(x - 11, y - 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(80, 7, 36, 0.75)';
      ctx.fillRect(x - 8, y - 6, 3, 10);
      ctx.fillRect(x + 5, y - 6, 3, 10);
      ctx.fillStyle = 'rgba(255, 228, 230, 0.9)';
      ctx.beginPath();
      ctx.arc(x, y - 1, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.type === 4) {
      // 战舰：宽体梯形 + 侧翼
      ctx.fillStyle = hit ? '#fecaca' : col;
      ctx.beginPath();
      ctx.moveTo(x - 13, y - 9);
      ctx.lineTo(x + 13, y - 9);
      ctx.lineTo(x + 9, y + 13);
      ctx.lineTo(x - 9, y + 13);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(59, 7, 100, 0.7)';
      ctx.fillRect(x - 16, y - 4, 4, 9);
      ctx.fillRect(x + 12, y - 4, 4, 9);
      ctx.fillStyle = 'rgba(233, 213, 255, 0.9)';
      ctx.fillRect(x - 4, y - 5, 8, 9);
    } else {
      // 要塞：大方块 + 两侧挂舱
      ctx.fillStyle = hit ? '#fecaca' : col;
      ctx.beginPath();
      ctx.moveTo(x - 15, y - 12);
      ctx.lineTo(x + 15, y - 12);
      ctx.lineTo(x + 17, y + 10);
      ctx.lineTo(x + 6, y + 16);
      ctx.lineTo(x - 6, y + 16);
      ctx.lineTo(x - 17, y + 10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(69, 10, 10, 0.7)';
      ctx.fillRect(x - 21, y - 6, 5, 12);
      ctx.fillRect(x + 16, y - 6, 5, 12);
      ctx.fillStyle = 'rgba(254, 226, 226, 0.92)';
      ctx.fillRect(x - 6, y - 6, 12, 8);
      ctx.fillStyle = 'rgba(69, 10, 10, 0.6)';
      ctx.fillRect(x - 6, y - 2, 12, 2);
    }
    // 血条：2 级以上、掉过血才画
    if (e.maxHp > 20 && e.hp < e.maxHp) {
      const bw = e.w;
      const by = y - e.h / 2 - 5;
      ctx.fillStyle = 'rgba(51, 65, 85, 0.92)';
      ctx.fillRect(x - bw / 2 - 1, by - 1, bw + 2, 4);
      ctx.fillStyle = '#f87171';
      ctx.fillRect(x - bw / 2, by, (bw * e.hp) / e.maxHp, 2);
    }
    ctx.restore();
  },

  drawBoss(ctx, e, t) {
    const x = e.x;
    const y = e.y;
    const hit = e.hitAt && t - e.hitAt < 0.12;
    ctx.save();
    // 底盘
    ctx.fillStyle = hit ? '#fecaca' : '#475569';
    ctx.beginPath();
    ctx.moveTo(x - 46, y - 16);
    ctx.lineTo(x + 46, y - 16);
    ctx.lineTo(x + 38, y + 18);
    ctx.lineTo(x + 18, y + 28);
    ctx.lineTo(x - 18, y + 28);
    ctx.lineTo(x - 38, y + 18);
    ctx.closePath();
    ctx.fill();
    // 装甲高光
    ctx.fillStyle = 'rgba(148, 163, 184, 0.9)';
    ctx.fillRect(x - 30, y - 12, 60, 6);
    // 两侧炮台
    ctx.fillStyle = '#334155';
    ctx.fillRect(x - 44, y - 2, 12, 18);
    ctx.fillRect(x + 32, y - 2, 12, 18);
    // 核心
    const pulse = 0.7 + Math.sin(t * 5) * 0.3;
    ctx.fillStyle = 'rgba(248, 113, 113, ' + (0.35 * pulse).toFixed(2) + ')';
    ctx.beginPath();
    ctx.arc(x, y + 2, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(x, y + 2, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(254, 226, 226, 0.95)';
    ctx.beginPath();
    ctx.arc(x, y + 2, 3.4, 0, Math.PI * 2);
    ctx.fill();
    // 顶部金边
    ctx.fillStyle = 'rgba(251, 191, 36, 0.85)';
    ctx.fillRect(x - 46, y - 18, 92, 2);
    ctx.restore();
  },

  drawBossBar(ctx, boss, W) {
    const pad = 14;
    const barW = W - pad * 2;
    const y = 14;
    ctx.fillStyle = 'rgba(51, 65, 85, 0.85)';
    ctx.fillRect(pad, y, barW, 8);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.fillRect(pad, y + 8, barW, 1);
    const pct = Math.max(0, boss.hp) / boss.maxHp;
    const grad = ctx.createLinearGradient(pad, 0, pad + barW, 0);
    grad.addColorStop(0, '#f87171');
    grad.addColorStop(1, '#fb923c');
    ctx.fillStyle = grad;
    ctx.fillRect(pad, y, barW * pct, 8);
    ctx.fillStyle = 'rgba(254, 226, 226, 0.95)';
    ctx.font = '600 9px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('BOSS', pad, y + 18);
    ctx.textAlign = 'right';
    ctx.fillText(Math.max(0, Math.ceil(boss.hp)) + ' / ' + boss.maxHp, pad + barW, y + 18);
  },

  drawDrop(ctx, d, t) {
    const pulse = 0.75 + Math.sin(t * 8 + d.t) * 0.25;
    const soft = DROP_SOFT[d.kind] || DROP_SOFT.P;
    const col = DROP_COLOR[d.kind] || DROP_COLOR.P;
    const isWing = !!Shooter.WING_DEFS[d.kind];
    ctx.save();
    ctx.fillStyle = soft;
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r * 1.5 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col;
    if (isWing) {
      // 僚机用菱形底座，和普通道具的圆球区分开
      const rr = d.r * 1.02;
      ctx.beginPath();
      ctx.moveTo(d.x, d.y - rr);
      ctx.lineTo(d.x + rr, d.y);
      ctx.lineTo(d.x, d.y + rr);
      ctx.lineTo(d.x - rr, d.y);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r * 0.86, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#0b1120';
    ctx.font = '700 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(d.kind, d.x, d.y + 0.5);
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
    const y = (Number(touch.clientY) || 0) - this.stageTop - this.stagePadTop;
    Shooter.moveTo(this.state, x / this.scale, (y - FINGER_LIFT) / this.scale);
  },

  // 点僚机栏：锁住 / 解锁。锁住后吃到别的类型只加分，不换机
  toggleWingLock() {
    if (!this.state || this.over || this.paused) return;
    const ev = Shooter.toggleWingLock(this.state);
    if (!ev) {
      this.flash('先捡一个僚机再锁', 900);
      return;
    }
    this.flash(ev.locked ? '僚机已锁定 · 换类型只加分' : '僚机已解锁 · 可以换类型');
    this.syncHud();
  },

  // 手动开护盾
  fireShield() {
    if (!this.state || this.over || this.paused) return;
    const ev = Shooter.useShield(this.state);
    if (!ev) {
      this.flash('身上没有护盾', 900);
      return;
    }
    this.flash('护盾展开 · 10 秒无敌');
    this.syncHud();
  },

  // 手动清屏
  fireBomb() {
    if (!this.state || this.over || this.paused) return;
    const evs = Shooter.useBomb(this.state);
    if (!evs) {
      this.flash('身上没有清屏', 900);
      return;
    }
    this.handleEvents(evs);
    this.syncHud();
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
      bossWarn: '',
      dlgScore: s.score,
      dlgWave: s.wave,
      dlgKills: s.kills,
      dlgBoss: s.bossKills,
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

  // 左上角返回：先弹二次确认，免得打了一半误触退出
  askBack() {
    if (this.backAsk) return;
    this.backAsk = true;
    this.backWasPaused = this.paused; // 本来就暂停着的话，取消后还是暂停
    if (!this.over && this.state && !this.paused) this.pause();
    this.setData({ backAsk: true });
  },

  cancelBack() {
    if (!this.backAsk) return;
    this.backAsk = false;
    this.setData({ backAsk: false });
    if (!this.over && !this.backWasPaused) this.resume();
  },

  // 真的退出：暂停弹窗、结算都走这里
  goBack() {
    this.backAsk = false;
    this.setData({ backAsk: false });
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/home/home' });
      },
    });
  },

  onShareAppMessage() {
    return {
      title: '星际射击：六档火力配僚机，能扛到第几架 BOSS？',
      path: '/pages/shooter/index/index',
    };
  },
});
