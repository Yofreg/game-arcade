// 跳一跳的核心规则（纯函数，不碰 wx.*，方便 Node 无头测试）。
//
// 规则：
//   · 每跳随机出一个「提示时长」hold，1.00s ~ 6.00s，玩家要按住差不多这么久再松手；
//   · 每块板子随机出一个「板块长度」plate，0.60s ~ 1.00s；
//     plate 是容差窗口的**两倍** —— plate = 0.60 时，时间差超过 0.30s 就踩空掉下去
//     （板的中心是靶心，两边各留 plate/2 的余量，所以整块板的宽度就是 plate）；
//   · 时间差 ≤ 0.10s → 30 分；≤ 0.25s → 20 分；其余没掉下去 → 10 分。
//
// 所有时间都以 10ms（厘秒）为粒度取整：这样界面上「保留两位小数」的数字，
// 和判定用的是同一个值，不会出现「显示差 0.10 却被判成 20 分」这种自相矛盾。
//
// 判定一律用整数毫秒做乘法（diff * 2 > plate），不出现 0.15 这种浮点比较。

const TICK = 10; // 时间粒度：10ms = 0.01s

const HOLD_MIN = 1000; // 提示时长下限 1.00s
const HOLD_MAX = 6000; // 提示时长上限 6.00s

const PLATE_MIN = 600; // 板块长度下限 0.60s
const PLATE_MAX = 1000; // 板块长度上限 1.00s

const PERFECT = 100; // 时间差 ≤ 0.10s
const GOOD = 250; // 时间差 ≤ 0.25s

const SCORE_PERFECT = 30;
const SCORE_GOOD = 20;
const SCORE_OK = 10;

const LEVELS = {
  perfect: { key: 'perfect', name: '正中靶心', score: SCORE_PERFECT },
  good: { key: 'good', name: '稳稳落板', score: SCORE_GOOD },
  ok: { key: 'ok', name: '擦边站住', score: SCORE_OK },
  dead: { key: 'dead', name: '踩空', score: 0 },
};

// 取整到 10ms。负数 / NaN / 非数字一律当 0，避免页面拿到脏数据算出奇怪的分数
function quantize(ms) {
  const v = Number(ms);
  if (!isFinite(v) || v <= 0) return 0;
  return Math.round(v / TICK) * TICK;
}

// 在 [min, max] 里按 10ms 步长取一个随机值（含两端）
function randStep(rng, min, max) {
  const span = Math.floor((max - min) / TICK) + 1;
  const r = typeof rng === 'function' ? rng() : Math.random();
  let k = Math.floor((isFinite(r) ? r : 0) * span);
  if (!(k >= 0)) k = 0;
  if (k > span - 1) k = span - 1;
  return min + k * TICK;
}

// 一轮：提示时长 + 目标板长度
function newRound(rng) {
  return {
    hold: randStep(rng, HOLD_MIN, HOLD_MAX),
    plate: randStep(rng, PLATE_MIN, PLATE_MAX),
  };
}

// 容差半径：板子中心到板子边缘
function tolerance(round) {
  return (round && round.plate ? round.plate : 0) / 2;
}

// 判定一次松手 → { dead, diff, actual, score, level, levelName }
function judge(round, holdMs) {
  const plate = round && round.plate ? round.plate : PLATE_MIN;
  const hold = round && round.hold ? round.hold : HOLD_MIN;
  const actual = quantize(holdMs);
  const diff = Math.abs(actual - hold);
  const info = { diff: diff, actual: actual, hold: hold, plate: plate };

  // 乘以 2 再比较，整数运算，边界干净：plate=600 时 diff=300 未死、310 已死
  if (diff * 2 > plate) {
    info.dead = true;
    info.score = 0;
    info.level = 'dead';
    info.levelName = LEVELS.dead.name;
    return info;
  }

  let level = 'ok';
  let score = SCORE_OK;
  if (diff <= PERFECT) {
    level = 'perfect';
    score = SCORE_PERFECT;
  } else if (diff <= GOOD) {
    level = 'good';
    score = SCORE_GOOD;
  }
  info.dead = false;
  info.score = score;
  info.level = level;
  info.levelName = LEVELS[level].name;
  return info;
}

// 新开一局
function create(rng) {
  return {
    score: 0,
    jumps: 0,
    best: 0,
    over: false,
    round: newRound(rng),
  };
}

// 走一步：返回 { res, state }
// 死了就 over=true，分数与跳数停在死亡前（这一跳不算跳过了板子）
function play(state, holdMs, rng) {
  const res = judge(state.round, holdMs);
  if (res.dead) {
    return {
      res: res,
      state: {
        score: state.score,
        jumps: state.jumps,
        best: state.best,
        over: true,
        round: state.round,
      },
    };
  }
  const score = state.score + res.score;
  return {
    res: res,
    state: {
      score: score,
      jumps: state.jumps + 1,
      best: Math.max(state.best || 0, score),
      over: false,
      round: newRound(rng),
    },
  };
}

// 秒数文本，固定两位小数，纯整数运算，不受浮点误差影响
function formatSec(ms) {
  const v = quantize(ms);
  const cs = Math.round(v / TICK); // 厘秒
  const whole = Math.floor(cs / 100);
  const frac = cs % 100;
  return whole + '.' + (frac < 10 ? '0' + frac : '' + frac);
}

// 「差 0.32s」这类文案统一走这里，免得各页面各写一份
function diffText(diff) {
  return formatSec(diff);
}

module.exports = {
  TICK: TICK,
  HOLD_MIN: HOLD_MIN,
  HOLD_MAX: HOLD_MAX,
  PLATE_MIN: PLATE_MIN,
  PLATE_MAX: PLATE_MAX,
  PERFECT: PERFECT,
  GOOD: GOOD,
  SCORE_PERFECT: SCORE_PERFECT,
  SCORE_GOOD: SCORE_GOOD,
  SCORE_OK: SCORE_OK,
  LEVELS: LEVELS,
  quantize: quantize,
  randStep: randStep,
  newRound: newRound,
  tolerance: tolerance,
  judge: judge,
  create: create,
  play: play,
  formatSec: formatSec,
  diffText: diffText,
};
