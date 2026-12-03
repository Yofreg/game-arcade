// 水果切切：把水果抛上来，手指划过就切开；切到炸弹掉一条命。
//
// 纯逻辑，不依赖 wx.*，无头也能跑。坐标系就是画布自己的 CSS 像素（左上角 0,0），
// 重力、出果速度都按画面高度换算，所以 667×375 和 568×320 的飞行时间一样，
// 不会出现「小屏上水果掉得更快」的手感差异。
//
// 判定和绘制用的是同一套半径：视觉上切到了，逻辑就一定切到了。

const MODES = {
  easy: {
    key: 'easy',
    name: '悠闲',
    badge: '4 条命',
    meta: '水果慢、炸弹少',
    desc: '抛得慢、炸弹少，先练手感',
    label: '悠闲',
    lives: 4,
    spawnGap: 1.05,
    firstDelay: 1.1,
    bomb: 0.055,
    extra: 0,
    gravity: 0.94,
  },
  normal: {
    key: 'normal',
    name: '标准',
    badge: '3 条命',
    meta: '标准节奏',
    desc: '标准抛速，炸弹开始上桌',
    label: '标准',
    lives: 3,
    spawnGap: 0.86,
    firstDelay: 0.95,
    bomb: 0.105,
    extra: 0.05,
    gravity: 1,
  },
  hard: {
    key: 'hard',
    name: '狂暴',
    badge: '2 条命',
    meta: '又多又快',
    desc: '两条命、满屏乱飞，只留高手',
    label: '狂暴',
    lives: 2,
    spawnGap: 0.68,
    firstDelay: 0.8,
    bomb: 0.16,
    extra: 0.14,
    gravity: 1.06,
  },
};

const MODE_ORDER = ['easy', 'normal', 'hard'];

// 水果表：r 是相对画面高度的半径，score 是基础分，rare 是「金果」的三倍分
const FRUITS = [
  { key: 'watermelon', r: 0.086, score: 6, rind: '#16a34a', rind2: '#4ade80', flesh: '#fb7185', seed: '#3b0a12' },
  { key: 'orange', r: 0.072, score: 5, rind: '#f97316', rind2: '#fdba74', flesh: '#fed7aa' },
  { key: 'apple', r: 0.068, score: 5, rind: '#dc2626', rind2: '#f87171', flesh: '#fef2f2' },
  { key: 'lemon', r: 0.061, score: 4, rind: '#eab308', rind2: '#fde047', flesh: '#fef9c3' },
  { key: 'kiwi', r: 0.064, score: 5, rind: '#65a30d', rind2: '#a3e635', flesh: '#ecfccb' },
  { key: 'grape', r: 0.057, score: 4, rind: '#7c3aed', rind2: '#a78bfa', flesh: '#ede9fe' },
];

// 连切窗口：一次划屏里间隔不超过 0.42 秒算同一次连切，倍率最多 ×4
const COMBO_GAP = 0.42;
const COMBO_MAX = 4;
// 刀痕保留时长（秒），画的时候按年龄淡出
const TRAIL_LIFE = 0.24;
// 切到炸弹后的震屏 / 闪白时长
const BOMB_SHAKE = 0.4;

function clamp(v, lo, hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

function rand(s) {
  const fn = typeof s.rng === 'function' ? s.rng : Math.random;
  return fn();
}

function modeOf(mode) {
  return MODES[mode] || MODES.normal;
}

function newRun(mode, W, H, rng) {
  const info = modeOf(mode);
  return {
    mode: info.key,
    info: info,
    W: W,
    H: H,
    rng: typeof rng === 'function' ? rng : Math.random,
    t: 0,
    score: 0,
    slices: 0,
    misses: 0,
    bombs: 0,
    lives: info.lives,
    maxLives: info.lives,
    combo: 0,
    bestCombo: 0,
    comboUntil: 0,
    comboAt: 0,
    fruits: [],
    halves: [],
    juices: [],
    pops: [],
    fx: [],
    trail: [],
    nextId: 1,
    spawnCd: info.firstDelay,
    over: false,
    shakeUntil: 0,
    flashUntil: 0,
    hurtUntil: 0,
  };
}

function gravityOf(s) {
  return s.H * 3.5 * s.info.gravity;
}

function pickFruit(s) {
  const r = rand(s);
  let acc = 0;
  const total = FRUITS.reduce(function (a, f) {
    return a + f.score;
  }, 0);
  for (let i = 0; i < FRUITS.length; i++) {
    acc += FRUITS[i].score / total;
    if (r <= acc) return FRUITS[i];
  }
  return FRUITS[0];
}

function addFruit(s, x, vy, vx, def, rare) {
  const r = s.H * def.r * (rare ? 1.06 : 1);
  const f = {
    id: s.nextId++,
    key: def.key,
    x: x,
    y: s.H + r + 6,
    vx: vx,
    vy: vy,
    r: r,
    rot: (rand(s) - 0.5) * 0.8,
    rotV: (rand(s) - 0.5) * 2.4,
    rind: def.rind,
    rind2: def.rind2,
    flesh: def.flesh,
    seed: def.seed || '',
    score: def.score,
    rare: !!rare,
    bomb: false,
    dead: false,
  };
  s.fruits.push(f);
  return f;
}

function addBomb(s, x, vx) {
  const r = s.H * 0.066;
  const g = gravityOf(s);
  const f = {
    id: s.nextId++,
    key: 'bomb',
    x: x,
    y: s.H + r + 6,
    vx: vx,
    vy: -Math.sqrt(2 * g * s.H * (0.6 + rand(s) * 0.16)),
    r: r,
    rot: 0,
    rotV: 1.6,
    bomb: true,
    dead: false,
    score: 0,
  };
  s.fruits.push(f);
  return f;
}

// 抛一波：1~3 个水果，狂暴档更容易多抛；炸弹最多一个，且开局 6 秒不扔
function spawnBurst(s) {
  const info = s.info;
  const ramp = clamp(s.t / 100, 0, 1);
  const g = gravityOf(s);
  let n = 1;
  if (rand(s) < 0.22 + 0.42 * ramp) n += 1;
  if (rand(s) < 0.04 + 0.3 * ramp) n += 1;
  if (rand(s) < info.extra) n += 1;
  n = Math.min(3, n);

  const bombFirst = s.t > 6 && rand(s) < info.bomb;
  for (let i = 0; i < n; i++) {
    const spread = n > 1 ? (i - (n - 1) / 2) * 0.16 : 0;
    const x = s.W * (0.14 + rand(s) * 0.72) + s.W * spread;
    const px = clamp(x, s.W * 0.1, s.W * 0.9);
    const rise = s.H * (0.58 + rand(s) * 0.2);
    const vy = -Math.sqrt(2 * g * rise);
    const vx = (rand(s) - 0.5) * s.W * 0.3 + (px < s.W * 0.5 ? s.W * 0.04 : -s.W * 0.04);
    if (bombFirst && i === 0) {
      addBomb(s, px, vx * 0.9);
      continue;
    }
    const rare = rand(s) < 0.045;
    addFruit(s, px, vy, vx, pickFruit(s), rare);
  }
}

function addJuice(s, f, n) {
  for (let i = 0; i < n; i++) {
    const ang = rand(s) * Math.PI * 2;
    const sp = 40 + rand(s) * 210;
    s.juices.push({
      x: f.x + (rand(s) - 0.5) * f.r,
      y: f.y + (rand(s) - 0.5) * f.r,
      vx: Math.cos(ang) * sp,
      vy: Math.sin(ang) * sp - 40,
      r: 1.5 + rand(s) * 3.2,
      color: f.flesh,
      life: 0.5 + rand(s) * 0.5,
      max: 1,
    });
  }
}

// 切开的果肉：两瓣各自旋着飞开
function addHalves(s, f, dirX, dirY) {
  const nx = dirX || 0;
  const ny = dirY || -1;
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? 1 : -1;
    s.halves.push({
      x: f.x,
      y: f.y,
      vx: f.vx * 0.4 + side * (34 + f.r * 2.6) - nx * 60,
      vy: f.vy * 0.34 - 52 - ny * 26,
      r: f.r,
      rot: f.rot,
      rotV: side * (2.4 + rand(s) * 1.8),
      life: 1.1,
      max: 1.1,
      side: side,
      key: f.key,
      rind: f.rind,
      rind2: f.rind2,
      flesh: f.flesh,
      seed: f.seed || '',
    });
  }
}

function addPop(s, x, y, text, color, big) {
  s.pops.push({ x: x, y: y, text: text, color: color, t: 0, life: 0.85, big: !!big });
}

// 点到线段的距离：刀痕那一小段是否切到圆
function distToSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 < 0.0001) return Math.sqrt((px - x1) * (px - x1) + (py - y1) * (py - y1));
  let t = ((px - x1) * dx + (py - y1) * dy) / len2;
  t = clamp(t, 0, 1);
  const cx = x1 + dx * t;
  const cy = y1 + dy * t;
  return Math.sqrt((px - cx) * (px - cx) + (py - cy) * (py - cy));
}

function sliceFruit(s, f, evs, nx, ny) {
  f.dead = true;
  s.slices += 1;
  const warm = s.t <= s.comboUntil;
  s.combo = warm ? s.combo + 1 : 1;
  s.comboUntil = s.t + COMBO_GAP;
  s.comboAt = s.t;
  if (s.combo > s.bestCombo) s.bestCombo = s.combo;
  const mul = Math.min(COMBO_MAX, s.combo);
  const base = Math.round(f.score * (f.rare ? 3 : 1));
  const gain = base * mul;
  s.score += gain;
  addJuice(s, f, f.rare ? 22 : 14);
  addHalves(s, f, nx, ny);
  addPop(s, f.x, f.y - f.r * 0.5, '+' + gain, f.rare ? '#fde68a' : '#fff7ed', s.combo >= 3 || f.rare);
  s.fx.push({ x: f.x, y: f.y, r: f.r * 0.9, t: 0, life: 0.22, kind: 'slash' });
  evs.push({ type: 'slice', fruit: f.key, combo: s.combo, gain: gain, rare: f.rare });
  if (s.combo >= 2) evs.push({ type: 'combo', combo: s.combo, x: f.x, y: f.y });
}

function sliceBomb(s, f, evs) {
  f.dead = true;
  s.bombs += 1;
  s.lives = Math.max(0, s.lives - 1);
  s.flashUntil = s.t + 0.28;
  s.shakeUntil = s.t + BOMB_SHAKE;
  s.hurtUntil = s.t + 0.6;
  s.combo = 0;
  s.comboUntil = 0;
  s.fx.push({ x: f.x, y: f.y, r: f.r * 3.2, t: 0, life: 0.5, kind: 'boom' });
  addJuice(s, { x: f.x, y: f.y, r: f.r, flesh: '#fca5a5' }, 18);
  addPop(s, f.x, f.y - f.r, '炸弹！', '#fca5a5', true);
  evs.push({ type: 'bomb', lives: s.lives });
  if (s.lives <= 0) {
    s.over = true;
    evs.push({ type: 'over', reason: 'bomb' });
  }
}

// 手指移动：记一个刀痕点，并把「上一个点 → 这个点」这一小段拿去和所有水果求交
function move(s, x, y) {
  const evs = [];
  if (s.over) return evs;
  const pts = s.trail;
  const last = pts.length ? pts[pts.length - 1] : null;
  if (!last) {
    pts.push({ x: x, y: y, t: s.t });
    return evs;
  }
  const dx = x - last.x;
  const dy = y - last.y;
  const d2 = dx * dx + dy * dy;
  if (d2 < 9) return evs; // 抖动不要重复判定，也不堆点
  const len = Math.sqrt(d2);
  const nx = dx / len;
  const ny = dy / len;
  pts.push({ x: x, y: y, t: s.t });
  if (pts.length > 26) pts.shift();

  for (let i = 0; i < s.fruits.length; i++) {
    const f = s.fruits[i];
    if (f.dead || f.y + f.r < 0) continue;
    if (distToSeg(f.x, f.y, last.x, last.y, x, y) > f.r * 0.94) continue;
    if (f.bomb) sliceBomb(s, f, evs);
    else sliceFruit(s, f, evs, nx, ny);
  }
  return evs;
}

function releaseTrail(s, x, y) {
  if (typeof x === 'number' && typeof y === 'number') move(s, x, y);
}

function step(s, dtMs) {
  const evs = [];
  if (s.over) return evs;
  const dt = clamp(dtMs / 1000, 0, 0.05);
  s.t += dt;
  const g = gravityOf(s);

  // 出果
  s.spawnCd -= dt;
  if (s.spawnCd <= 0) {
    spawnBurst(s);
    const ramp = clamp(s.t / 100, 0, 1);
    s.spawnCd = s.info.spawnGap * (1 - 0.42 * ramp);
  }

  // 水果
  for (let i = s.fruits.length - 1; i >= 0; i--) {
    const f = s.fruits[i];
    if (f.dead) {
      s.fruits.splice(i, 1);
      continue;
    }
    f.vy += g * dt;
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    f.rot += f.rotV * dt;
    if (f.x < f.r * 0.6) {
      f.x = f.r * 0.6;
      f.vx = Math.abs(f.vx) * 0.7;
    } else if (f.x > s.W - f.r * 0.6) {
      f.x = s.W - f.r * 0.6;
      f.vx = -Math.abs(f.vx) * 0.7;
    }
    if (f.y - f.r > s.H + 10 && f.vy > 0) {
      s.fruits.splice(i, 1);
      if (!f.bomb) {
        s.misses += 1;
        s.lives = Math.max(0, s.lives - 1);
        s.hurtUntil = s.t + 0.55;
        addPop(s, clamp(f.x, 40, s.W - 40), s.H - 26, '漏掉了 -1', '#fda4af', false);
        evs.push({ type: 'miss', lives: s.lives });
        if (s.lives <= 0) {
          s.over = true;
          evs.push({ type: 'over', reason: 'miss' });
        }
      }
    }
  }

  // 果瓣
  for (let i = s.halves.length - 1; i >= 0; i--) {
    const h = s.halves[i];
    h.vy += g * dt;
    h.x += h.vx * dt;
    h.y += h.vy * dt;
    h.rot += h.rotV * dt;
    h.life -= dt;
    if (h.life <= 0 || h.y - h.r > s.H + 40) s.halves.splice(i, 1);
  }

  // 汁水
  for (let i = s.juices.length - 1; i >= 0; i--) {
    const j = s.juices[i];
    j.vy += g * 0.5 * dt;
    j.x += j.vx * dt;
    j.y += j.vy * dt;
    j.life -= dt;
    if (j.life <= 0) s.juices.splice(i, 1);
  }

  // 飘字
  for (let i = s.pops.length - 1; i >= 0; i--) {
    const p = s.pops[i];
    p.t += dt;
    p.y -= (p.big ? 46 : 32) * dt;
    if (p.t >= p.life) s.pops.splice(i, 1);
  }

  // 刀光 / 爆炸圈
  for (let i = s.fx.length - 1; i >= 0; i--) {
    const fx = s.fx[i];
    fx.t += dt;
    if (fx.t >= fx.life) s.fx.splice(i, 1);
  }

  // 刀痕过期
  for (let i = s.trail.length - 1; i >= 0; i--) {
    if (s.t - s.trail[i].t > TRAIL_LIFE) s.trail.splice(i, 1);
  }

  // 连切窗口过了就归零，界面上的「×N」跟着消失
  if (s.combo > 0 && s.t > s.comboUntil) s.combo = 0;

  return evs;
}

function comboLabel(s) {
  if (s.combo < 2) return '';
  return s.combo + ' 连切 ×' + Math.min(COMBO_MAX, s.combo);
}

module.exports = {
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  FRUITS: FRUITS,
  COMBO_GAP: COMBO_GAP,
  COMBO_MAX: COMBO_MAX,
  TRAIL_LIFE: TRAIL_LIFE,
  modeOf: modeOf,
  newRun: newRun,
  step: step,
  move: move,
  releaseTrail: releaseTrail,
  distToSeg: distToSeg,
  comboLabel: comboLabel,
  gravityOf: gravityOf,
};
