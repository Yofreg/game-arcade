const Pulse = require('../../../utils/pulse.js');
const ScoreRank = require('../../../utils/scoreRank.js');
const Safe = require('../../../utils/safe.js');

const STORAGE_BEST = 'pulse_best_v1';
// 30fps：每帧只推可见音符（一般 4~12 条）和三个数字，音符位置由引擎现算
const FRAME_MS = 33;

const JUDGE_TEXT = {
  perfect: 'PERFECT',
  great: 'GREAT',
  good: 'GOOD',
};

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
  const old = all[mode] || { score: 0, grade: '' };
  if (record.score < (old.score || 0)) return;
  all[mode] = { score: Math.max(old.score || 0, record.score), grade: record.grade || old.grade || '' };
  try {
    wx.setStorageSync(STORAGE_BEST, all);
  } catch (err) {
    /* 存不下也不影响本局 */
  }
}

// 固定种子的 LCG：尺寸精修重建时不换谱面
function makeRng(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return function () {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

Page({
  data: {
    capRight: 100,
    modeName: '标准',
    modeBadge: '132 BPM',
    stageW: 480,
    stageH: 300,
    judgeY: 252,
    laneW: 120,
    lanes: [0, 1, 2, 3],
    notes: [],
    score: 0,
    combo: 0,
    maxCombo: 0,
    accText: '100',
    progress: 0,
    judgeText: '',
    judgeKind: '',
    judgeOn: false,
    sparkLane: 0,
    sparkOn: false,
    started: false,
    paused: false,
    dlgOpen: false,
    dlgScore: 0,
    dlgCombo: 0,
    dlgAcc: '0%',
    dlgGrade: 'D',
    dlgCounts: '',
    dlgRank: '',
    dlgRankOn: false,
  },

  onLoad(query) {
    const mode = Pulse.MODES[query && query.mode] ? query.mode : 'normal';
    const info = Pulse.MODES[mode];
    this.mode = mode;
    this.state = null;
    this.timer = null;
    this.lastTick = 0;
    this.finished = false;
    this.paused = false;
    this.stageLeft = 12;
    this.stageTop = 0;
    this.startedOnce = false;
    this.seed = (Date.now() % 100000) + 1;
    this.judgeTimer = null;
    this.sparkTimer = null;
    this.sparkOff = null;

    this.setData({
      capRight: Safe.capsule().padRight,
      modeName: info.name,
      modeBadge: info.badge,
      score: 0,
      combo: 0,
      started: false,
      paused: false,
      dlgOpen: false,
      notes: [],
      progress: 0,
    });
  },

  onReady() {
    this.applyFallback();
    this.measure();
  },

  onUnload() {
    this.stopTimer();
    if (this.judgeTimer) clearTimeout(this.judgeTimer);
    if (this.sparkTimer) clearTimeout(this.sparkTimer);
    if (this.sparkOff) clearTimeout(this.sparkOff);
  },

  onHide() {
    if (!this.finished && this.data.started && !this.paused) this.pause();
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
      width: Math.max(240, winW - 220),
      height: Math.max(150, winH - 108),
    };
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
      if (rect && rect.width > 120 && rect.height > 100) {
        this.stageLeft = rect.left;
        this.stageTop = rect.top;
        this.build(rect.width, rect.height);
      }
    });
  },

  build(w, h) {
    // 已经开打就不再换尺寸，换谱面等于把这一局作废
    if (this.startedOnce) return;
    const W = Math.round(w);
    const H = Math.round(h);
    if (this.state && Math.abs(this.state.W - W) < 2 && Math.abs(this.state.H - H) < 2) return;

    this.state = Pulse.newGame(this.mode, W, H, makeRng(this.seed));
    this.setData({
      stageW: this.state.W,
      stageH: this.state.H,
      judgeY: this.state.judgeY,
      laneW: this.state.laneW,
      score: 0,
      combo: 0,
      maxCombo: 0,
      accText: '100',
      progress: 0,
      started: false,
    });
    this.render();
  },

  // ---------- 渲染 ----------

  render() {
    const s = this.state;
    if (!s) return;

    const list = [];
    for (let i = 0; i < s.notes.length; i++) {
      const n = s.notes[i];
      if (n.hit) continue;
      const y = Pulse.noteY(s, n);
      if (y < -30 || y > s.judgeY + 64) continue;
      const pad = 4;
      list.push({
        id: n.id,
        left: Math.round(n.lane * s.laneW + pad),
        top: Math.round(y - 7),
        w: Math.max(8, Math.round(s.laneW - pad * 2)),
        gold: n.gold,
      });
    }

    this.setData({
      notes: list,
      score: s.score,
      combo: s.combo,
      maxCombo: s.maxCombo,
      accText: String(Math.round(Pulse.accuracy(s))),
      progress: Math.min(1, s.t / Math.max(1, s.endAt)),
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
    const s = this.state;
    const now = Date.now();
    let dt = now - this.lastTick;
    this.lastTick = now;
    if (dt < 0) dt = 0;

    const events = Pulse.step(s, dt);
    let miss = false;
    let end = false;
    for (let i = 0; i < events.length; i++) {
      if (events[i].type === 'miss') miss = true;
      if (events[i].type === 'end') end = true;
    }
    if (miss) this.flashJudge('MISS', 'miss', 260);
    this.render();
    if (end) this.finish();
  },

  // ---------- 操作 ----------

  startPlay() {
    if (this.data.started || this.finished || !this.state) return;
    if (!Pulse.start(this.state)) return;
    this.startedOnce = true;
    this.setData({ started: true });
    this.startTimer();
  },

  tapLane(event) {
    if (!this.data.started || this.paused || this.finished || !this.state) return;
    const lane = Number(event.currentTarget.dataset.lane);
    const res = Pulse.tap(this.state, lane);
    if (!res) return;
    this.burst(lane);
    if (res.type === 'hit') {
      this.flashJudge(JUDGE_TEXT[res.judgement], res.judgement, 320);
      this.setData({ score: res.score, combo: res.combo, maxCombo: this.state.maxCombo });
    }
  },

  burst(lane) {
    // wx:if 没参与，靠 class 开关重启动画：先关掉再开，下一帧才会重新跑
    this.setData({ sparkLane: lane, sparkOn: false });
    if (this.sparkTimer) clearTimeout(this.sparkTimer);
    this.sparkTimer = setTimeout(() => {
      this.setData({ sparkOn: true });
    }, 16);
    this.sparkOff = setTimeout(() => {
      this.setData({ sparkOn: false });
    }, 240);
  },

  flashJudge(text, kind, ms) {
    if (this.judgeTimer) clearTimeout(this.judgeTimer);
    this.setData({ judgeText: text, judgeKind: kind, judgeOn: true });
    this.judgeTimer = setTimeout(() => {
      this.setData({ judgeOn: false });
    }, ms);
  },

  togglePause() {
    if (this.finished || !this.state || !this.data.started) return;
    if (this.paused) this.resume();
    else this.pause();
  },

  pause() {
    if (this.finished) return;
    this.paused = true;
    this.stopTimer();
    this.setData({ paused: true });
  },

  resume() {
    this.paused = false;
    this.setData({ paused: false });
    if (this.data.started && !this.finished) {
      this.lastTick = Date.now();
      this.startTimer();
    }
  },

  replay() {
    this.stopTimer();
    this.finished = false;
    this.paused = false;
    this.startedOnce = false;
    this.seed = (Date.now() % 100000) + 1;
    this.state = null;
    this.setData({
      paused: false,
      dlgOpen: false,
      dlgRank: '',
      dlgRankOn: false,
      started: false,
      notes: [],
      score: 0,
      combo: 0,
      maxCombo: 0,
      accText: '100',
      progress: 0,
      judgeOn: false,
    });
    this.build(this.data.stageW, this.data.stageH);
  },

  // ---------- 结算 ----------

  finish() {
    if (this.finished) return;
    this.finished = true;
    this.stopTimer();
    if (this.judgeTimer) clearTimeout(this.judgeTimer);

    const s = this.state;
    const st = Pulse.statsOf(s);
    saveBest(this.mode, { score: st.score, grade: st.grade });

    this.setData({
      dlgOpen: true,
      dlgScore: st.score,
      dlgCombo: st.maxCombo,
      dlgAcc: Math.round(st.accuracy) + '%',
      dlgGrade: st.grade,
      dlgCounts: 'P ' + st.perfect + ' · G ' + st.great + ' · 好 ' + st.good + ' · 漏 ' + st.miss,
      dlgRank: '',
      dlgRankOn: false,
    });

    ScoreRank.addRecord('pulse', this.mode, { score: st.score, sub: st.maxCombo })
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
    wx.navigateTo({ url: '/pages/pulse/rank/rank?mode=' + this.mode });
  },

  goBack() {
    if (this.data.started && !this.finished) {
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
      title: '脉冲节拍：四轨音游，你能打出几个 Perfect？',
      path: '/pages/pulse/index/index',
    };
  },
});
