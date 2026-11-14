const Break = require('../../../utils/breakout.js');
const BreakoutRank = require('../../../utils/breakoutRank.js');
const Safe = require('../../../utils/safe.js');

const STORAGE_BEST = 'breakout_best_v1';

// 30fps：每帧只 setData 三个数字（球 x/y、板 x），砖块只在被打掉时整批更新
const FRAME_MS = 33;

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
    modeName: '标准',
    modeBadge: '9 × 5',
    stageW: 480,
    stageH: 300,
    ballSize: 10,
    paddleLeft: 0,
    paddleBottom: 16,
    paddleW: 90,
    paddleH: 10,
    ballX: 0,
    ballY: 0,
    launched: false,
    bricks: [],
    score: 0,
    level: 1,
    lives: 3,
    leftN: 0,
    needN: 0,
    timeText: '00:00',
    paused: false,
    dlgOpen: false,
    dlgScore: 0,
    dlgLevel: 1,
    dlgTime: '',
    dlgRank: '',
    dlgRankOn: false,
  },

  onLoad(query) {
    const mode = Break.MODES[query && query.mode] ? query.mode : 'normal';
    const info = Break.MODES[mode];
    this.mode = mode;
    this.state = null;
    this.timer = null;
    this.lastTick = 0;
    this.startedAt = 0;
    this.elapsedBase = 0;
    this.finished = false;
    this.paused = false;
    this.stageLeft = 12;
    this.lastClockUi = 0;
    this.retried = false;

    this.setData({
      capRight: Safe.capsule().padRight,
      modeName: info.name,
      modeBadge: info.badge,
      lives: info.lives,
      score: 0,
      level: 1,
      paused: false,
      dlgOpen: false,
    });
  },

  onReady() {
    // 先按窗口估一版，避免首帧空白；再用真实容器尺寸精修
    this.applyFallback();
    this.measure();
  },

  onUnload() {
    this.stopTimer();
  },

  onHide() {
    if (!this.finished && !this.paused && this.state && this.state.launched) {
      this.pause();
    }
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
    return {
      width: Math.max(200, winW - 110),
      height: Math.max(160, winH - 56),
    };
  },

  applyFallback() {
    const box = this.fallbackStageSize();
    this.build(box.width, box.height);
  },

  // 量的是 .stage 自己（它撑满 .stage-wrap），这样宽高和左边界一次拿全，
  // 触摸点换算法也就不必再猜 dock 有多宽
  measure() {
    const query = wx.createSelectorQuery().in(this);
    query.select('.stage').boundingClientRect();
    query.exec((res) => {
      const rect = res && res[0];
      if (rect && rect.width > 120 && rect.height > 100) {
        this.stageLeft = rect.left;
        this.build(rect.width, rect.height);
        return;
      }
      // 首帧量不到（元素还没排完）就再试一次，仍失败则沿用估算尺寸
      if (!this.retried) {
        this.retried = true;
        setTimeout(() => {
          this.measure();
        }, 120);
      }
    });
  },

  // 尺寸定下来后重建一张球场：在此之前不跑物理，避免用错误的宽高算出一屏砖
  build(w, h) {
    const wasLaunched = this.state ? this.state.launched : false;
    const prevScore = this.state ? this.state.score : 0;
    if (this.state && (Math.abs(this.state.W - w) < 2 && Math.abs(this.state.H - h) < 2)) return;

    this.state = Break.newGame(this.mode, w, h);
    // 尺寸精修时如果玩家已经在打了，把比分带过来，别让分数凭空归零
    this.state.score = prevScore;
    this.state.launched = false;

    this.setData(
      {
        stageW: this.state.W,
        stageH: this.state.H,
        ballSize: this.state.r * 2,
        paddleW: this.state.paddleW,
        paddleH: this.state.paddleH,
        paddleBottom: this.state.H - this.state.paddleY - this.state.paddleH,
        launched: false,
      },
      () => {
        this.render(true);
        if (wasLaunched) this.startTimer();
      }
    );
  },

  // ---------- 渲染 ----------

  render(full) {
    const s = this.state;
    if (!s) return;
    const patch = {
      ballX: Math.round(s.ballX - s.r),
      ballY: Math.round(s.ballY - s.r),
      paddleLeft: Math.round(s.paddleX - s.paddleW / 2),
      launched: s.launched,
    };
    if (full) {
      patch.bricks = s.bricks.map(function (b) {
        return { i: b.i, l: b.x, t: b.y, w: b.w, h: b.h, tone: b.tone, alive: b.alive };
      });
      patch.score = s.score;
      patch.level = s.level;
      patch.lives = s.lives;
      patch.leftN = s.bricksLeft;
      patch.needN = s.brickTotal;
    }
    this.setData(patch);
  },

  // ---------- 计时 ----------

  elapsed() {
    if (!this.startedAt) return this.elapsedBase;
    return this.elapsedBase + (Date.now() - this.startedAt);
  },

  startClock() {
    if (this.startedAt) return;
    this.startedAt = Date.now();
  },

  stopClock() {
    if (this.startedAt) {
      this.elapsedBase += Date.now() - this.startedAt;
      this.startedAt = 0;
    }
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
    const s = this.state;
    if (!s.launched) {
      this.lastTick = Date.now();
      return;
    }

    const now = Date.now();
    let dt = now - this.lastTick;
    this.lastTick = now;
    if (dt < 0) dt = 0;

    const events = Break.step(s, dt);

    let full = false;
    let over = false;
    for (let i = 0; i < events.length; i++) {
      const type = events[i].type;
      if (type === 'brick' || type === 'level' || type === 'lost') full = true;
      if (type === 'level') {
        wx.showToast({ title: '第 ' + events[i].level + ' 关', icon: 'none' });
      }
      if (type === 'over') over = true;
    }

    this.render(full);

    // 时间读数 200ms 刷一次就够，不必每帧拼字符串
    if (now - this.lastClockUi > 200) {
      this.lastClockUi = now;
      this.setData({ timeText: Break.formatTime(this.elapsed()) });
    }

    if (over) this.finish();
  },

  // ---------- 操作 ----------

  onTouchStart(event) {
    if (this.paused || this.finished || !this.state) return;
    this.trackTouch(event);
    this.tryLaunch();
  },

  onTouchMove(event) {
    if (this.paused || this.finished || !this.state) return;
    this.trackTouch(event);
  },

  trackTouch(event) {
    const touch = (event.touches && event.touches[0]) || (event.changedTouches && event.changedTouches[0]);
    if (!touch) return;
    const x = (Number(touch.clientX) || 0) - this.stageLeft;
    Break.movePaddle(this.state, x);
    this.setData({
      paddleLeft: Math.round(this.state.paddleX - this.state.paddleW / 2),
      ballX: Math.round(this.state.ballX - this.state.r),
      ballY: Math.round(this.state.ballY - this.state.r),
    });
  },

  tryLaunch() {
    const s = this.state;
    if (!s || s.launched || s.over || this.finished) return;
    if (!Break.launch(s)) return;
    this.startClock();
    this.startTimer();
    this.setData({ launched: true });
  },

  togglePause() {
    if (this.finished || !this.state) return;
    if (this.paused) this.resume();
    else this.pause();
  },

  pause() {
    if (this.finished) return;
    this.paused = true;
    this.stopClock();
    this.stopTimer();
    this.setData({ paused: true, timeText: Break.formatTime(this.elapsed()) });
  },

  resume() {
    this.paused = false;
    this.setData({ paused: false });
    if (this.state && this.state.launched) {
      this.startClock();
      this.startTimer();
    }
  },

  replay() {
    this.stopTimer();
    this.finished = false;
    this.paused = false;
    this.startedAt = 0;
    this.elapsedBase = 0;
    this.lastClockUi = 0;
    this.state = Break.newGame(this.mode, this.data.stageW, this.data.stageH);
    this.setData({
      paused: false,
      dlgOpen: false,
      dlgRank: '',
      dlgRankOn: false,
      timeText: '00:00',
    });
    this.render(true);
  },

  // ---------- 结算 ----------

  finish() {
    if (this.finished) return;
    this.finished = true;
    this.stopTimer();
    this.stopClock();

    const s = this.state;
    const ms = this.elapsed();
    saveBest(this.mode, { score: s.score, level: s.level });

    this.setData({
      dlgOpen: true,
      dlgScore: s.score,
      dlgLevel: s.level,
      dlgTime: Break.formatTime(ms),
      timeText: Break.formatTime(ms),
      dlgRank: '',
      dlgRankOn: false,
    });

    BreakoutRank.addRecord(this.mode, { score: s.score, level: s.level })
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
    wx.navigateTo({ url: '/pages/breakout/rank/rank?mode=' + this.mode });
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
      title: '打砖块：我能打到第几关？',
      path: '/pages/breakout/index/index',
    };
  },
});
