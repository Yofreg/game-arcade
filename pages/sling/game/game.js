const Sling = require('../../../utils/sling.js');
const ScoreRank = require('../../../utils/scoreRank.js');
const Safe = require('../../../utils/safe.js');

const STORAGE_BEST = 'sling_best_v1';
const FRAME_MS = 16;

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
  if (record.score < (old.score || 0)) return;
  all[mode] = { score: Math.max(old.score || 0, record.score), level: Math.max(old.level || 0, record.level) };
  try {
    wx.setStorageSync(STORAGE_BEST, all);
  } catch (err) {
    /* 存不下也不影响本局 */
  }
}

Page({
  data: {
    capRight: 100,
    modeName: '标准',
    modeBadge: '4 球 · 3 关',
    stageW: 480,
    stageH: 300,
    groundY: 270,
    anchorLeft: 0,
    anchorTop: 0,
    posts: [],
    ballSize: 14,
    ballLeft: 0,
    ballTop: 0,
    ballOn: false,
    trail: [],
    blocks: [],
    targets: [],
    aimDots: [],
    bandL: '',
    bandR: '',
    pouchStyle: '',
    aiming: false,
    balls: 4,
    level: 1,
    levels: 3,
    score: 0,
    paused: false,
    clearOpen: false,
    clearLevel: 1,
    clearBonus: 0,
    dlgOpen: false,
    dlgScore: 0,
    dlgLevel: 0,
    dlgBalls: 0,
    dlgWon: false,
    dlgRank: '',
    dlgRankOn: false,
  },

  onLoad(query) {
    const mode = Sling.MODES[query && query.mode] ? query.mode : 'normal';
    const info = Sling.MODES[mode];
    this.mode = mode;
    this.state = null;
    this.timer = null;
    this.lastTick = 0;
    this.finished = false;
    this.paused = false;
    this.stageLeft = 12;
    this.stageTop = 0;
    this.startedOnce = false;
    this.clearTimer = null;

    this.setData({
      capRight: Safe.capsule().padRight,
      modeName: info.name,
      modeBadge: info.badge,
      balls: info.balls,
      levels: info.levels,
      level: 1,
      score: 0,
      blocks: [],
      targets: [],
      ballOn: false,
      paused: false,
      dlgOpen: false,
      clearOpen: false,
    });
  },

  onReady() {
    this.applyFallback();
    this.measure();
  },

  onUnload() {
    this.stopTimer();
    if (this.clearTimer) clearTimeout(this.clearTimer);
  },

  onHide() {
    if (!this.finished && this.state && this.state.ball && !this.paused) this.pause();
  },

  // ---------- 尺寸 ----------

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
    return { width: Math.max(320, winW - 220), height: Math.max(200, winH - 70) };
  },

  applyFallback() {
    const box = this.fallbackStageSize();
    this.build(box.width, box.height);
  },

  measure() {
    const query = wx.createSelectorQuery().in(this);
    query.select('.stage').boundingClientRect();
    query.exec((res) => {
      const rect = res && res[0];
      if (rect && rect.width > 200 && rect.height > 140) {
        this.stageLeft = rect.left;
        this.stageTop = rect.top;
        this.build(rect.width, rect.height);
      }
    });
  },

  build(w, h) {
    if (this.startedOnce) return;
    const W = Math.round(w);
    const H = Math.round(h);
    if (this.state && Math.abs(this.state.W - W) < 2 && Math.abs(this.state.H - H) < 2) return;

    this.state = Sling.newGame(this.mode, W, H, Math.random);
    this.setData({
      stageW: this.state.W,
      stageH: this.state.H,
      groundY: this.state.groundY,
      anchorLeft: this.state.anchor.x,
      anchorTop: this.state.anchor.y,
      posts: [
        { x: this.state.anchor.x - 7, y: this.state.anchor.y - 24, h: 24 },
        { x: this.state.anchor.x + 7, y: this.state.anchor.y - 24, h: 24 },
      ],
      ballSize: this.state.ballR * 2,
      balls: this.state.balls,
      level: this.state.level,
      levels: this.state.levels,
      score: 0,
    });
    this.renderAll();
  },

  // ---------- 渲染 ----------

  renderAll() {
    const s = this.state;
    if (!s) return;
    this.setData({
      blocks: s.blocks.map(function (b) {
        return { id: b.id, x: b.x, y: b.y, w: b.w, h: b.h, kind: b.kind, hurt: b.hp < b.maxHp };
      }),
      targets: s.targets.map(function (t) {
        return { id: t.id, x: Math.round(t.x - t.r), y: Math.round(t.y - t.r), d: t.r * 2 };
      }),
      balls: s.balls,
      level: s.level,
      levels: s.levels,
      score: s.score,
    });
    this.renderBall();
  },

  renderBall() {
    const s = this.state;
    if (!s) return;
    const b = s.ball;
    if (!b) {
      this.setData({ ballOn: false, trail: [] });
      return;
    }
    this.setData({
      ballOn: true,
      ballLeft: Math.round(b.x - s.ballR),
      ballTop: Math.round(b.y - s.ballR),
      trail: b.trail.map(function (p, i) {
        return { i: i, x: p.x - 2, y: p.y - 2, o: (i + 1) / 10 };
      }),
    });
  },

  renderAim() {
    const s = this.state;
    if (!s || !s.pull || s.pull.len <= 0) {
      this.setData({ aiming: false, aimDots: [], bandL: '', bandR: '', pouchStyle: '' });
      return;
    }
    const px = s.anchor.x + s.pull.dx;
    const py = s.anchor.y + s.pull.dy;
    const left = s.anchor.x - 7;
    const right = s.anchor.x + 7;
    const top = s.anchor.y;
    const band = function (fx, fy) {
      const dx = px - fx;
      const dy = py - fy;
      const len = Math.sqrt(dx * dx + dy * dy);
      const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
      return 'left:' + fx + 'px;top:' + fy + 'px;width:' + len + 'px;transform:rotate(' + deg + 'deg);';
    };
    const dots = Sling.trajectory(s, 16).map(function (p, i) {
      return { i: i, x: Math.round(p.x - 2), y: Math.round(p.y - 2) };
    });
    this.setData({
      aiming: true,
      aimDots: dots,
      bandL: band(left, top),
      bandR: band(right, top),
      pouchStyle: 'left:' + (px - 6) + 'px;top:' + (py - 6) + 'px;',
    });
  },

  // ---------- 循环 ----------

  startTimer() {
    if (this.timer) return;
    this.lastTick = Date.now();
    this.timer = setInterval(() => {
      this.tick();
    }, FRAME_MS);
  },

  stopTimer() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  },

  tick() {
    if (this.paused || this.finished || !this.state) return;
    const now = Date.now();
    let dt = now - this.lastTick;
    this.lastTick = now;
    if (dt < 0) dt = 0;

    const events = Sling.step(this.state, dt);
    let full = false;
    let clear = false;
    let over = false;
    for (let i = 0; i < events.length; i++) {
      const e = events[i].type;
      if (e === 'break' || e === 'shard' || e === 'crush') full = true;
      if (e === 'clear') clear = true;
      if (e === 'won' || e === 'over') over = true;
    }

    this.renderBall();
    if (full) this.renderAll();

    if (clear) {
      this.stopTimer();
      this.onClear();
    } else if (over) {
      this.finish();
    }
  },

  onClear() {
    const s = this.state;
    this.setData({
      clearOpen: true,
      clearLevel: s.level,
      clearBonus: Sling.SCORE_CLEAR + s.balls * Sling.SCORE_BALL,
      score: s.score,
    });
    if (this.clearTimer) clearTimeout(this.clearTimer);
    // 通关最后一关：不再进下一关，直接结算
    if (s.over) {
      this.clearTimer = setTimeout(() => {
        this.setData({ clearOpen: false });
        this.finish();
      }, 1100);
      return;
    }
    this.clearTimer = setTimeout(() => {
      if (!this.state || this.finished) return;
      Sling.nextLevel(this.state);
      this.setData({ clearOpen: false });
      this.renderAll();
    }, 1000);
  },

  // ---------- 操作 ----------

  stagePoint(event) {
    const touch = (event.touches && event.touches[0]) || (event.changedTouches && event.changedTouches[0]);
    if (!touch) return null;
    return {
      x: (Number(touch.clientX) || 0) - this.stageLeft,
      y: (Number(touch.clientY) || 0) - this.stageTop,
    };
  },

  onTouchStart(event) {
    if (this.paused || this.finished || !this.state) return;
    const s = this.state;
    if (s.over || s.phase !== 'play' || s.ball) return;
    this.startedOnce = true;
    const p = this.stagePoint(event);
    if (!p) return;
    Sling.aim(s, p.x, p.y);
    this.renderAim();
  },

  onTouchMove(event) {
    if (this.paused || this.finished || !this.state) return;
    const s = this.state;
    if (s.over || s.phase !== 'play' || s.ball) return;
    const p = this.stagePoint(event);
    if (!p) return;
    Sling.aim(s, p.x, p.y);
    this.renderAim();
  },

  onTouchEnd(event) {
    if (this.paused || this.finished || !this.state) return;
    const s = this.state;
    if (s.over || s.phase !== 'play' || s.ball) return;
    const p = this.stagePoint(event);
    if (p) Sling.aim(s, p.x, p.y);

    const launch = Sling.release(s);
    this.setData({ aiming: false, aimDots: [], bandL: '', bandR: '', pouchStyle: '' });
    if (!launch) {
      this.renderAim();
      return;
    }
    this.renderAll();
    this.startTimer();
  },

  togglePause() {
    if (this.finished) return;
    if (this.paused) this.resume();
    else this.pause();
  },

  pause() {
    if (this.finished || !this.state) return;
    this.paused = true;
    this.stopTimer();
    this.setData({ paused: true });
  },

  resume() {
    this.paused = false;
    this.setData({ paused: false });
    if (this.state && this.state.ball) {
      this.lastTick = Date.now();
      this.startTimer();
    }
  },

  replay() {
    this.stopTimer();
    if (this.clearTimer) clearTimeout(this.clearTimer);
    this.finished = false;
    this.paused = false;
    this.startedOnce = false;
    this.state = null;
    this.setData({
      paused: false,
      dlgOpen: false,
      clearOpen: false,
      dlgRank: '',
      dlgRankOn: false,
      ballOn: false,
      trail: [],
      aimDots: [],
    });
    this.build(this.data.stageW, this.data.stageH);
  },

  // ---------- 结算 ----------

  finish() {
    if (this.finished) return;
    this.finished = true;
    this.stopTimer();

    const s = this.state;
    const st = Sling.statsOf(s);
    saveBest(this.mode, { score: st.score, level: st.level });

    this.setData({
      dlgOpen: true,
      dlgScore: st.score,
      dlgLevel: st.level,
      dlgBalls: st.balls,
      dlgWon: st.won,
      dlgRank: '',
      dlgRankOn: false,
    });

    ScoreRank.addRecord('sling', this.mode, { score: st.score, sub: st.level })
      .then((res) => {
        const rank = (res && res.rank) || 0;
        let text = '';
        if (!rank) text = st.score > 0 ? '已记录，未进入前 50' : '0 分不进榜';
        else if (res.source === 'cloud') text = '已上传全服榜 · 当前第 ' + rank + ' 名';
        else text = '已存到本机 · 第 ' + rank + ' 名' + (res.errorText ? '（' + res.errorText + '）' : '');
        this.setData({ dlgRank: text, dlgRankOn: !!rank });
      })
      .catch(() => {
        this.setData({ dlgRank: '成绩上报失败，可稍后在排行榜刷新', dlgRankOn: false });
      });
  },

  // ---------- 导航 ----------

  goRank() {
    wx.navigateTo({ url: '/pages/sling/rank/rank?mode=' + this.mode });
  },

  goBack() {
    if (this.state && !this.finished && this.state.score > 0) {
      wx.showModal({
        title: '结束这一局？',
        content: '当前分数不会保存，确定退出吗？',
        success: (res) => {
          if (res.confirm) this.exit();
        },
      });
      return;
    }
    this.exit();
  },

  exit() {
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/home/home' });
      },
    });
  },

  onShareAppMessage() {
    return {
      title: '弹弓攻城：一球砸塌一座塔',
      path: '/pages/sling/index/index',
    };
  },
});
