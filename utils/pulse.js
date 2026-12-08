// 脉冲节拍：四轨音游的纯逻辑。
//
// 谱面是开局一次性生成的（同 seed 同谱），之后只做「时间推进 + 判定」，
// 不依赖 wx.*，方便 Node 无头跑测试。
//
// 每条 note 只记「应该被敲中的时刻 hitAt」，渲染时的 y 由 noteY() 现算：
//   y = judgeY - (hitAt - t) * speed
// 所以推进时间不会累积浮点误差，暂停后恢复也不会跳位。
//
// 判定按时间窗（毫秒）而不是像素：不同屏幕、不同帧率下手感一致。
// 空敲不扣分，只算 whiff；漏掉的 note 过了 Good 窗就判 Miss 并清空连击。

const LANES = 4;

// 谱面前 2 秒留白，第一个音符落下来之前有时间反应
const LEAD_IN = 2000;
// 一个音符从屏幕顶落到判定线要 1.5 秒（各难度一致，视觉速度不变）
const TRAVEL_MS = 1500;
// 顶部生成点（判定线以上多高开始画）
const SPAWN_ABOVE = 40;

const PERFECT_MS = 65;
const GREAT_MS = 120;
const GOOD_MS = 190;

const SCORE = { perfect: 300, great: 200, good: 100 };
const COMBO_BONUS = 2; // 每 1 连击多 2 分，封顶 50 连击
const COMBO_CAP = 50;

const MODES = {
  calm: {
    key: 'calm',
    name: '慢板',
    badge: '112 BPM',
    label: '4 键 · 慢板',
    desc: '一拍一个音，先把判定吃准',
    meta: '约 42 秒 · 稀疏谱面',
    bpm: 112,
    density: 0.5,
    double: 0,
    gold: 0.04,
    duration: 42000,
  },
  normal: {
    key: 'normal',
    name: '标准',
    badge: '132 BPM',
    label: '4 键 · 标准',
    desc: '密度上来，偶尔双押',
    meta: '约 48 秒 · 12% 双押',
    bpm: 132,
    density: 0.72,
    double: 0.12,
    gold: 0.06,
    duration: 48000,
  },
  frenzy: {
    key: 'frenzy',
    name: '狂想',
    badge: '152 BPM',
    label: '4 键 · 狂想',
    desc: '又快又密，双押更多、金音符更多',
    meta: '约 52 秒 · 22% 双押',
    bpm: 152,
    density: 0.88,
    double: 0.22,
    gold: 0.1,
    duration: 52000,
  },
};

const MODE_ORDER = ['calm', 'normal', 'frenzy'];

function modeOf(key) {
  return MODES[key] || MODES.normal;
}

function rand(rng) {
  const fn = typeof rng === 'function' ? rng : Math.random;
  return fn();
}

function clamp(v, lo, hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

// 生成谱面：每一拍按密度决定是否出音，double 概率再叠一个不同轨的音。
function buildChart(mode, rng) {
  const notes = [];
  const beatMs = 60000 / mode.bpm;
  const last = LEAD_IN + mode.duration;
  let id = 0;

  for (let b = 0; ; b++) {
    const hitAt = LEAD_IN + b * beatMs;
    if (hitAt > last) break;
    if (rand(rng) >= mode.density) continue;

    const lane = Math.floor(rand(rng) * LANES) % LANES;
    notes.push({
      id: id++,
      lane: lane,
      hitAt: hitAt,
      gold: rand(rng) < mode.gold,
      hit: false,
      missed: false,
      judgement: '',
    });

    if (rand(rng) < mode.double) {
      let lane2 = Math.floor(rand(rng) * LANES) % LANES;
      if (lane2 === lane) lane2 = (lane2 + 1 + Math.floor(rand(rng) * (LANES - 1))) % LANES;
      notes.push({
        id: id++,
        lane: lane2,
        hitAt: hitAt,
        gold: rand(rng) < mode.gold,
        hit: false,
        missed: false,
        judgement: '',
      });
    }
  }

  return notes;
}

function newGame(modeKey, W, H, rng) {
  const mode = modeOf(modeKey);
  const w = Math.max(240, Math.round(W) || 667);
  const h = Math.max(180, Math.round(H) || 375);

  // 判定线放在底部往上 16%，下面留给四枚按键
  const judgeY = Math.round(h * 0.84);
  const speed = (judgeY + SPAWN_ABOVE) / TRAVEL_MS;
  const notes = buildChart(mode, rng);

  let endAt = LEAD_IN + mode.duration;
  if (notes.length) endAt = notes[notes.length - 1].hitAt + GOOD_MS + 500;

  return {
    mode: mode.key,
    W: w,
    H: h,
    laneW: w / LANES,
    judgeY: judgeY,
    speed: speed,
    beatMs: 60000 / mode.bpm,
    notes: notes,
    total: notes.length,
    t: 0,
    score: 0,
    combo: 0,
    maxCombo: 0,
    perfect: 0,
    great: 0,
    good: 0,
    miss: 0,
    started: false,
    ended: false,
    endAt: endAt,
  };
}

function start(s) {
  if (!s || s.ended || s.started) return false;
  s.started = true;
  s.t = 0;
  return true;
}

// 某个音符此刻在屏幕上的 y（音符中心）
function noteY(s, note) {
  return s.judgeY - (note.hitAt - s.t) * s.speed;
}

// 推进 dt 毫秒；返回 [{type:'miss'|'end', ...}]
function step(s, dtMs) {
  const events = [];
  if (!s || !s.started || s.ended) return events;

  s.t += clamp(Number(dtMs) || 0, 0, 120);

  for (let i = 0; i < s.notes.length; i++) {
    const n = s.notes[i];
    if (n.hit || n.missed) continue;
    if (s.t > n.hitAt + GOOD_MS) {
      n.missed = true;
      s.miss += 1;
      s.combo = 0;
      events.push({ type: 'miss', note: n });
    }
  }

  if (s.t >= s.endAt) {
    s.ended = true;
    events.push({ type: 'end' });
  }
  return events;
}

// 敲某一轨：找时间窗内离判定最近的那条未判 note
function tap(s, lane) {
  if (!s || !s.started || s.ended) return null;
  const l = clamp(Math.floor(Number(lane) || 0), 0, LANES - 1);

  let best = null;
  let bestGap = GOOD_MS + 1;
  for (let i = 0; i < s.notes.length; i++) {
    const n = s.notes[i];
    if (n.hit || n.missed || n.lane !== l) continue;
    const gap = Math.abs(n.hitAt - s.t);
    if (gap <= GOOD_MS && gap < bestGap) {
      bestGap = gap;
      best = n;
    }
  }
  if (!best) return { type: 'whiff', lane: l };

  let judgement = 'good';
  if (bestGap <= PERFECT_MS) judgement = 'perfect';
  else if (bestGap <= GREAT_MS) judgement = 'great';

  best.hit = true;
  best.judgement = judgement;
  s[judgement] += 1;
  s.combo += 1;
  if (s.combo > s.maxCombo) s.maxCombo = s.combo;

  const base = SCORE[judgement] * (best.gold ? 2 : 1);
  const bonus = Math.min(s.combo, COMBO_CAP) * COMBO_BONUS;
  s.score += base + bonus;

  return {
    type: 'hit',
    judgement: judgement,
    combo: s.combo,
    score: s.score,
    gold: best.gold,
    lane: l,
    gap: bestGap,
  };
}

// 命中率：Perfect 1、Great 0.7、Good 0.4，Miss 0
function accuracy(s) {
  if (!s || !s.total) return 0;
  const got = s.perfect + s.great * 0.7 + s.good * 0.4;
  return (got / s.total) * 100;
}

function gradeOf(acc) {
  if (acc >= 95) return 'S';
  if (acc >= 85) return 'A';
  if (acc >= 70) return 'B';
  if (acc >= 55) return 'C';
  return 'D';
}

function statsOf(s) {
  const acc = accuracy(s);
  return {
    score: s.score,
    maxCombo: s.maxCombo,
    accuracy: acc,
    grade: gradeOf(acc),
    perfect: s.perfect,
    great: s.great,
    good: s.good,
    miss: s.miss,
    total: s.total,
  };
}

module.exports = {
  LANES: LANES,
  LEAD_IN: LEAD_IN,
  TRAVEL_MS: TRAVEL_MS,
  SPAWN_ABOVE: SPAWN_ABOVE,
  PERFECT_MS: PERFECT_MS,
  GREAT_MS: GREAT_MS,
  GOOD_MS: GOOD_MS,
  SCORE: SCORE,
  COMBO_CAP: COMBO_CAP,
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  modeOf: modeOf,
  newGame: newGame,
  start: start,
  noteY: noteY,
  step: step,
  tap: tap,
  accuracy: accuracy,
  gradeOf: gradeOf,
  statsOf: statsOf,
};
