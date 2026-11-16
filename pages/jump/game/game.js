const Jump = require('../../../utils/jump.js');
const JumpRank = require('../../../utils/jumpRank.js');
const Safe = require('../../../utils/safe.js');

// 视觉比例：按住 1 秒 = 水平 SPEED 像素（按屏幕宽度算出来）。
// 跳跃距离 = 按住秒数 × speed，板子宽度 = 板长秒数 × speed ——
// 两侧用同一个比例，所以「落点有没有站在板上」在视觉上和判定上永远是同一件事，
// 不会出现看起来站住了却被判死的情况。
const SPEED_MAX = 72;
const SPEED_MIN = 44;
// 两块板之间再留 26px：提示最短 1.00 秒时，板子也不会和前一块贴在一起
const GAP = 26;
const BASE_X = 72;
const HERO = 14;
// 最长一跳 5 秒 + 最宽板 1.2 秒，一共 6.2 秒的宽度，必须落在舞台内
const SPAN_SEC = 6.2;

const FLY_MS = 340; // 起跳飞行时长（和 wxss 里的过渡一致）
const FALL_MS = 460; // 掉落动画时长
const POP_MS = 700; // 「+30」飘字停留
const REVIVE_MS = 1100; // 娱乐模式「还剩一次」提示停留

const START_PLATE = 800; // 起始那块板的宽度（玩家站的地方，不参与判定）
const BEST_PREFIX = 'jump_best_v2_';

function bestKey(mode) {
  return BEST_PREFIX + Jump.modeOf(mode);
}

function readBest(mode) {
  let raw = null;
  try {
    raw = wx.getStorageSync(bestKey(mode));
  } catch (err) {
    raw = null;
  }
  if (!raw || typeof raw !== 'object') return 0;
  return Math.max(0, Math.round(Number(raw.score) || 0));
}

Page({
  data: {
    capRight: 100,
    narrow: false,
    mode: 'classic',
    modeName: '经典模式',
    modeShort: '经典',
    showBar: true,
    score: 0,
    jumps: 0,
    best: 0,
    lives: 1,
    holdTip: '1.00',
    plateTip: '0.60',
    hintText: '',
    x1: BASE_X,
    w1: 41.6,
    x2: 120,
    w2: 41.6,
    heroX: 58,
    goalX: 120,
    coreW: 14,
    pressing: false,
    flying: false,
    fallen: false,
    power: 0,
    liveText: '0.00',
    pop: '',
    notice: '',
    dlgOpen: false,
    dlgTitle: '',
    dlgMode: '',
    dlgScore: 0,
    dlgJumps: 0,
    dlgBest: 0,
    dlgTip: '',
    dlgTip2: '',
    dlgRank: '',
    dlgRankOn: false,
  },

  onLoad(query) {
    const cap = Safe.capsule();
    const mode = Jump.modeOf(query && query.mode);
    const info = Jump.modeInfo(mode);
    // 舞台宽度 = 屏宽 - 左右各 12px 内边距；再反推 1 秒该画多少像素，
    // 保证「5.00 秒 + 最宽的 1.20 秒板」也不会跑出屏幕
    const stageW = Math.max(280, cap.width - 24);
    const fit = (stageW - BASE_X - GAP - 16) / SPAN_SEC;
    this.speed = Math.max(SPEED_MIN, Math.min(SPEED_MAX, fit));
    this.now = function () {
      return Date.now();
    };
    this.rng = Math.random;
    this.mode = mode;
    this.best = readBest(mode);
    this.setData({
      capRight: cap.padRight,
      narrow: cap.width < 620,
      mode: mode,
      modeName: info.name,
      modeShort: info.short,
      showBar: info.bar,
      best: this.best,
    });
    this.begin();
  },

  onHide() {
    // 切后台时触摸会被系统打断，这次按压不算数
    if (this.locked) {
      this.locked = false;
      this.clearTimer();
      this.setData({ pressing: false, power: 0 });
    }
  },

  onUnload() {
    this.clearTimer();
    clearTimeout(this.flyTimer);
    clearTimeout(this.fallTimer);
    clearTimeout(this.popTimer);
  },

  clearTimer() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  },

  // ---------- 一局 ----------

  begin() {
    this.clearTimer();
    clearTimeout(this.flyTimer);
    clearTimeout(this.fallTimer);
    clearTimeout(this.popTimer);
    this.locked = false;
    this.busy = false;
    this.state = Jump.create(this.rng, this.mode);
    this.setData({
      score: 0,
      jumps: 0,
      best: this.best,
      lives: this.state.lives,
      pressing: false,
      flying: false,
      fallen: false,
      power: 0,
      liveText: '0.00',
      pop: '',
      notice: '',
      dlgOpen: false,
      dlgTip: '',
      dlgTip2: '',
      dlgRank: '',
    });
    this.applyRound(START_PLATE, this.state.round);
  },

  // 板长（毫秒）换算成屏幕像素
  platePx(ms) {
    return (ms / 1000) * this.speed;
  },

  // 底部那行提示：三种模式各自不同，且高手模式要跟着档位走
  hintOf(round, jumps) {
    if (this.mode === 'fun') {
      return '不显示进度条，全凭手感 · 掉两次才结束（还剩 ' + this.state.lives + ' 次）';
    }
    if (this.mode === 'expert') {
      const range = Jump.plateRange(this.mode, jumps);
      const rank = '第 ' + (range.level + 1) + ' 档';
      if (range.capped) {
        return rank + ' · 板长 ' + Jump.rangeText(this.mode, jumps) + ' 秒 · 已经窄到底';
      }
      const left = Jump.SHRINK_EVERY - (jumps % Jump.SHRINK_EVERY);
      return rank + ' · 板长 ' + Jump.rangeText(this.mode, jumps) + ' 秒 · 再跳 ' + left + ' 跳收窄';
    }
    return '长按蓄力，松手起跳 · 差 0.01 秒内得 50 分';
  },

  // 摆好「当前板 + 目标板」，并把小人放回当前板中间
  applyRound(prevPlate, round) {
    const x1 = BASE_X;
    const w1 = this.platePx(prevPlate);
    const w2 = this.platePx(round.plate);
    const x2 = x1 + this.platePx(round.hold) + GAP;
    this.setData({
      x1: x1,
      w1: w1,
      x2: x2,
      w2: w2,
      goalX: x2 + w2 / 2,
      heroX: x1 + w1 / 2 - HERO / 2,
      holdTip: Jump.formatSec(round.hold),
      plateTip: Jump.formatSec(round.plate),
      // 30 分区：时间差 ≤ 0.10 秒，对应板上中心 ±0.10 × speed 像素
      coreW: Math.max(10, Math.round(this.speed * 0.2)),
      hintText: this.hintOf(round, this.state ? this.state.jumps : 0),
      flying: false,
      fallen: false,
    });
  },

  // ---------- 按压 ----------

  onDown() {
    if (!this.state || this.state.over || this.locked || this.busy) return;
    this.locked = true;
    this.downAt = this.now();
    this.setData({ pressing: true, power: 0, liveText: '0.00', pop: '' });
    // 娱乐模式刻意不显示读数与进度条：只有一个「按住」的动作，全靠手感
    if (!this.data.showBar) return;
    this.timer = setInterval(() => {
      const ms = Math.max(0, this.now() - this.downAt);
      const pct = Math.min(100, (ms / Jump.HOLD_MAX) * 100);
      this.setData({ liveText: Jump.formatSec(ms), power: pct });
    }, 40);
  },

  onUp() {
    if (!this.locked) return;
    this.locked = false;
    this.busy = true;
    this.clearTimer();

    const held = Math.max(0, this.now() - this.downAt);
    const actual = Jump.quantize(held);
    // 落点 = 当前板中心 + 按住秒数 × SPEED + 固定留白
    const landX = this.data.x1 + this.data.w1 / 2 + (actual / 1000) * this.speed + GAP - HERO / 2;

    this.setData({ pressing: false, power: 0, liveText: Jump.formatSec(held) });
    // 先挂上「飞行中」（让 left 带上过渡），下一帧再改位置，否则会瞬移
    this.setData({ flying: true }, () => {
      this.setData({ heroX: landX });
    });

    this.flyTimer = setTimeout(() => this.land(held), FLY_MS);
  },

  land(held) {
    const prev = this.state.round;
    const out = Jump.play(this.state, held, this.rng);
    this.state = out.state;
    this.busy = false;

    if (out.res.dead) {
      this.setData({ flying: false, fallen: true, pop: '', lives: this.state.lives });
      if (this.state.over) {
        this.fallTimer = setTimeout(() => this.finish(out.res, prev), FALL_MS);
        return;
      }
      // 娱乐模式：还有一条命，回原地重跳同一块板（目标不换）
      this.fallTimer = setTimeout(() => this.revive(), FALL_MS);
      return;
    }

    this.setData({
      score: this.state.score,
      jumps: this.state.jumps,
      best: Math.max(this.best, this.state.score),
      pop: '+' + out.res.score,
    });
    clearTimeout(this.popTimer);
    this.popTimer = setTimeout(() => this.setData({ pop: '' }), POP_MS);

    this.applyRound(prev.plate, this.state.round);
  },

  // 掉下去但还没结束：小人爬回板上，接着跳同一块
  revive() {
    const base = this.data.x1 + this.data.w1 / 2 - HERO / 2;
    this.setData({ fallen: false, flying: true }, () => {
      this.setData({ heroX: base });
    });
    this.flyTimer = setTimeout(() => this.setData({ flying: false }), FLY_MS);

    this.setData({
      notice: '掉下去一次，还剩 ' + this.state.lives + ' 次机会',
      hintText: this.hintOf(this.state.round, this.state.jumps),
    });
    clearTimeout(this.popTimer);
    this.popTimer = setTimeout(() => this.setData({ notice: '' }), REVIVE_MS);
  },

  // ---------- 结算 ----------

  finish(res, prev) {
    const score = this.state.score;
    const jumps = this.state.jumps;
    const info = Jump.modeInfo(this.mode);
    let newBest = false;
    if (score > this.best) {
      this.best = score;
      newBest = true;
      try {
        wx.setStorageSync(bestKey(this.mode), { score: score, jumps: jumps, at: Date.now() });
      } catch (err) {
        /* 存不进去不影响游戏 */
      }
    }

    const tol = Jump.tolerance(prev || this.state.round);
    // 分成两句：一句讲这一跳差了多少，一句讲板子给了多少余量，
    // 免得挤成一行后在窄屏上断在「±0.30 / 秒」这种地方
    const tip1 =
      '按住 ' + Jump.formatSec(res.actual) + ' 秒，目标 ' + Jump.formatSec(res.hold) + ' 秒，差了 ' + Jump.formatSec(res.diff) + ' 秒。';
    const tip2 = '这块板只容 ±' + Jump.formatSec(tol) + ' 秒，超出去就滑下去了。';

    let title = '这一跳踩空了';
    if (this.state.misses > 1) title = '两次都踩空了';
    else if (newBest) title = '新纪录，但踩空了';

    this.setData({
      dlgOpen: true,
      dlgTitle: title,
      dlgMode: info.name + (this.mode === 'expert' ? ' · 第 ' + (Jump.plateRange(this.mode, jumps).level + 1) + ' 档' : ''),
      dlgScore: score,
      dlgJumps: jumps,
      dlgBest: this.best,
      dlgTip: tip1,
      dlgTip2: tip2,
      dlgRank: '',
      dlgRankOn: false,
    });

    if (score <= 0) {
      this.setData({ dlgRank: '0 分不上榜，再来一次', dlgRankOn: true });
      return;
    }

    JumpRank.addRecord({ score: score, jumps: jumps, mode: this.mode }).then((res2) => {
      let text = '';
      if (res2.source === 'cloud') {
        text = res2.rank ? '已上传' + info.short + '榜 · 第 ' + res2.rank + ' 名' : '已上传' + info.short + '榜';
      } else if (res2.source === 'local') {
        text = '已存本机 · 第 ' + res2.rank + ' 名' + (res2.errorText ? '（' + res2.errorText + '）' : '');
      }
      this.setData({ dlgRank: text, dlgRankOn: !!text });
    });
  },

  // ---------- 按钮 ----------

  restart() {
    this.begin();
  },

  goRank() {
    wx.navigateTo({ url: '/pages/jump/rank/rank?mode=' + this.mode });
  },

  goBack() {
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/home/home' });
      },
    });
  },
});
