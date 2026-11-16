// 跳一跳的核心规则（纯函数，不碰 wx.*，方便 Node 无头测试）。
//
// 规则：
//   · 每跳随机出一个「提示时长」hold，1.00s ~ 5.00s，玩家要按住差不多这么久再松手；
//   · 每块板子随机出一个「板块长度」plate，0.60s ~ 1.20s；
//     plate 是容差窗口的**两倍** —— plate = 0.60 时，时间差超过 0.30s 就踩空掉下去
//     （板的中心是靶心，两边各留 plate/2 的余量，所以整块板的宽度就是 plate）；
//   · 时间差 ≤ 0.01s → 50 分；≤ 0.10s → 30 分；≤ 0.25s → 20 分；其余没掉下去 → 10 分。
//
// 三种模式（只影响「几条命 / 看不看得见进度条 / 板长会不会收窄」，计分口径完全一样）：
//   classic 经典：一命，显示进度条，板长固定在 0.60 ~ 1.20s；
//   fun     娱乐：两条命，掉一次不算结束，但按着的时候不给进度条和读数，只凭手感；
//   expert  高手：一命，每跳满 8 步板长收窄一档（下限 -0.01s、上限 -0.02s），
//                 30 档之后到底，板长固定 0.30 ~ 0.60s。
//
// 所有时间都以 10ms（厘秒）为粒度取整：这样界面上「保留两位小数」的数字，
// 和判定用的是同一个值，不会出现「显示差 0.01 却被判成 30 分」这种自相矛盾。
// 50 分档正好是这个粒度的一格 —— 差 0.01s 就是「差一格」，看得见也够得着。
//
// 判定一律用整数毫秒做乘法（diff * 2 > plate），不出现 0.15 这种浮点比较。

const TICK = 10; // 时间粒度：10ms = 0.01s

const HOLD_MIN = 1000; // 提示时长下限 1.00s
const HOLD_MAX = 5000; // 提示时长上限 5.00s

const PLATE_MIN = 600; // 板块长度下限 0.60s
const PLATE_MAX = 1200; // 板块长度上限 1.20s

const PERFECT = 10; // 时间差 ≤ 0.01s
const GREAT = 100; // 时间差 ≤ 0.10s
const GOOD = 250; // 时间差 ≤ 0.25s

const SCORE_PERFECT = 50;
const SCORE_GREAT = 30;
const SCORE_GOOD = 20;
const SCORE_OK = 10;

// ---------- 高手模式的收窄 ----------
// 每 8 跳一档：下限 -0.01s、上限 -0.02s。上限掉得快，所以板子不仅变短，还越来越窄。
// 30 档之后下限 0.60-0.30=0.30、上限 1.20-0.60=0.60，两个数同时到底，之后不再收窄。
const SHRINK_EVERY = 8;
const SHRINK_MIN_STEP = 10;
const SHRINK_MAX_STEP = 20;
const SHRINK_STEPS = 30;
const PLATE_FLOOR_MIN = 300;
const PLATE_FLOOR_MAX = 600;

const MODES = {
  classic: {
    key: 'classic',
    name: '经典模式',
    short: '经典',
    badge: '一命',
    desc: '一命制，一次踩空就结束',
    lives: 1,
    bar: true,
    shrink: false,
  },
  fun: {
    key: 'fun',
    name: '娱乐模式',
    short: '娱乐',
    badge: '两条命',
    desc: '不给进度条，只凭手感；掉两次才结束',
    lives: 2,
    bar: false,
    shrink: false,
  },
  expert: {
    key: 'expert',
    name: '高手模式',
    short: '高手',
    badge: '8 跳收窄',
    desc: '每 8 跳板长收窄，最低 0.30~0.60 秒',
    lives: 1,
    bar: true,
    shrink: true,
  },
};

const MODE_ORDER = ['classic', 'fun', 'expert'];

function modeOf(mode) {
  return MODES[mode] ? mode : 'classic';
}

function modeInfo(mode) {
  return MODES[modeOf(mode)];
}

const LEVELS = {
  perfect: { key: 'perfect', name: '毫厘不差', score: SCORE_PERFECT },
  great: { key: 'great', name: '正中靶心', score: SCORE_GREAT },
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
  const lo = Math.round(min);
  const hi = Math.max(lo, Math.round(max));
  const span = Math.floor((hi - lo) / TICK) + 1;
  const r = typeof rng === 'function' ? rng() : Math.random();
  let k = Math.floor((isFinite(r) ? r : 0) * span);
  if (!(k >= 0)) k = 0;
  if (k > span - 1) k = span - 1;
  return lo + k * TICK;
}

// 当前板长区间：非高手模式恒为 0.60 ~ 1.20，高手模式按已跳步数一档档收窄
function plateRange(mode, jumps) {
  const shrink = !!MODES[modeOf(mode)].shrink;
  let level = 0;
  if (shrink) {
    const done = Math.floor(Number(jumps) || 0);
    level = done > 0 ? Math.floor(done / SHRINK_EVERY) : 0;
    if (level > SHRINK_STEPS) level = SHRINK_STEPS;
  }
  let min = PLATE_MIN - level * SHRINK_MIN_STEP;
  let max = PLATE_MAX - level * SHRINK_MAX_STEP;
  // 30 档时两个数正好同时落在地板上（0.30 / 0.60），下面两行只是兜底
  if (min < PLATE_FLOOR_MIN) min = PLATE_FLOOR_MIN;
  if (max < PLATE_FLOOR_MAX) max = PLATE_FLOOR_MAX;
  if (max < min) max = min;
  return { min: min, max: max, level: level, capped: level >= SHRINK_STEPS };
}

// 一轮：提示时长 + 目标板长度
function newRound(rng, mode, jumps) {
  const range = plateRange(mode, jumps);
  return {
    hold: randStep(rng, HOLD_MIN, HOLD_MAX),
    plate: randStep(rng, range.min, range.max),
    min: range.min,
    max: range.max,
    level: range.level,
  };
}

// 容差半径：板子中心到板子边缘
function tolerance(round) {
  return (round && round.plate ? round.plate : 0) / 2;
}

// 判定一次松手 → { dead, diff, actual, hold, plate, score, level, levelName }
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
  } else if (diff <= GREAT) {
    level = 'great';
    score = SCORE_GREAT;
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
function create(rng, mode) {
  const m = modeOf(mode);
  return {
    mode: m,
    score: 0,
    jumps: 0,
    best: 0,
    lives: MODES[m].lives,
    misses: 0,
    over: false,
    round: newRound(rng, m, 0),
  };
}

// 走一步：返回 { res, state }
// 死了就扣一条命；命扣完 over=true，分数与跳数停在死亡前（这一跳不算跳过了板子）。
// 娱乐模式第一次掉下去时 over=false 且目标板**不换** —— 回到原地重跳同一块，不算跳过。
function play(state, holdMs, rng) {
  const mode = modeOf(state.mode);
  const total = state.lives === undefined ? MODES[mode].lives : state.lives;
  const res = judge(state.round, holdMs);

  if (res.dead) {
    const lives = Math.max(0, total - 1);
    return {
      res: res,
      state: {
        mode: mode,
        score: state.score,
        jumps: state.jumps,
        best: state.best,
        lives: lives,
        misses: (state.misses || 0) + 1,
        over: lives <= 0,
        round: state.round,
      },
    };
  }

  const score = state.score + res.score;
  const jumps = state.jumps + 1;
  return {
    res: res,
    state: {
      mode: mode,
      score: score,
      jumps: jumps,
      best: Math.max(state.best || 0, score),
      lives: total,
      misses: state.misses || 0,
      over: false,
      // 用跳过之后的步数算下一块板的区间：第 8 跳落地后，第 9 块板就窄了一档
      round: newRound(rng, mode, jumps),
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

// 板长区间的文案：高手模式给当前档位，其余固定
function rangeText(mode, jumps) {
  const range = plateRange(mode, jumps);
  return formatSec(range.min) + '~' + formatSec(range.max);
}

module.exports = {
  TICK: TICK,
  HOLD_MIN: HOLD_MIN,
  HOLD_MAX: HOLD_MAX,
  PLATE_MIN: PLATE_MIN,
  PLATE_MAX: PLATE_MAX,
  PERFECT: PERFECT,
  GREAT: GREAT,
  GOOD: GOOD,
  SCORE_PERFECT: SCORE_PERFECT,
  SCORE_GREAT: SCORE_GREAT,
  SCORE_GOOD: SCORE_GOOD,
  SCORE_OK: SCORE_OK,
  SHRINK_EVERY: SHRINK_EVERY,
  SHRINK_MIN_STEP: SHRINK_MIN_STEP,
  SHRINK_MAX_STEP: SHRINK_MAX_STEP,
  SHRINK_STEPS: SHRINK_STEPS,
  PLATE_FLOOR_MIN: PLATE_FLOOR_MIN,
  PLATE_FLOOR_MAX: PLATE_FLOOR_MAX,
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  LEVELS: LEVELS,
  modeOf: modeOf,
  modeInfo: modeInfo,
  quantize: quantize,
  randStep: randStep,
  plateRange: plateRange,
  newRound: newRound,
  tolerance: tolerance,
  judge: judge,
  create: create,
  play: play,
  formatSec: formatSec,
  diffText: diffText,
  rangeText: rangeText,
};
