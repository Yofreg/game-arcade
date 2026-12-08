// 弹弓攻城：拉皮筋瞄准、抛物线飞行、砸箱子和水晶。
//
// 物理只做「圆球 vs 矩形 / 圆球 vs 圆」两类判定，箱子本身不参与刚体模拟：
// 箱子按格子摆放，被打碎后同列上方的箱子 / 水晶会整格塌下来（settle），
// 这比真做刚体稳定得多，也不会出现箱子互相穿插卡死。
//
// 坐标系是战场像素空间（0,0 左上），所有尺寸按 W / H 的比例算，
// 换屏幕不会改变手感。纯逻辑，不依赖 wx.*。

const MODES = {
  train: {
    key: 'train',
    name: '训练',
    badge: '6 球 · 3 关',
    label: '6 球 · 3 关',
    desc: '箱子少、球多，先练手感',
    meta: '3 关 · 石头少',
    balls: 6,
    levels: 3,
    gravity: 1.12,
    stone: 0.12,
    maxH: 2,
  },
  normal: {
    key: 'normal',
    name: '标准',
    badge: '5 球 · 3 关',
    label: '5 球 · 3 关',
    desc: '五球三关，石头夹在木头里',
    meta: '3 关 · 约 1/3 石头',
    balls: 5,
    levels: 3,
    gravity: 1.34,
    stone: 0.32,
    maxH: 3,
  },
  hard: {
    key: 'hard',
    name: '攻坚',
    badge: '4 球 · 4 关',
    label: '4 球 · 4 关',
    desc: '四球四关，石头过半、堆得更高',
    meta: '4 关 · 重力更大',
    balls: 4,
    levels: 4,
    gravity: 1.44,
    stone: 0.5,
    maxH: 4,
  },
};

const MODE_ORDER = ['train', 'normal', 'hard'];

const WOOD_HP = 2;
const STONE_HP = 4;
const TARGET_HP = 1;

const SCORE_WOOD = 15;
const SCORE_STONE = 30;
const SCORE_TARGET = 120;
const SCORE_CLEAR = 150; // 清关底分
const SCORE_BALL = 60; // 每剩一颗球
const SCORE_WIN = 500; // 通关

const POWER = 10; // 拉满时的出射速度 = maxPull * POWER（每秒）
const BOUNCE = 0.42;
const SIDE_KEEP = 0.55;
const MIN_LAUNCH = 0.14; // 拉杆不足 14% 不发射
const MAX_ROWS = 10;

function clamp(v, lo, hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

function rand(rng) {
  const fn = typeof rng === 'function' ? rng : Math.random;
  return fn();
}

function modeOf(key) {
  return MODES[key] || MODES.normal;
}

function cellRect(s, gx, gy) {
  const w = Math.max(16, Math.round(s.cellW) - 4);
  const h = Math.max(10, Math.round(s.cellH) - 4);
  return {
    x: Math.round(s.baseX + gx * s.cellW + 2),
    y: Math.round(s.groundY - (gy + 1) * s.cellH + 2),
    w: w,
    h: h,
  };
}

// 一列从下往上码：木头 / 石头交替，顶上按概率放水晶
function buildLevel(s, level) {
  s.blocks = [];
  s.targets = [];
  s.level = level;
  s.phase = 'play';
  s.ball = null;
  s.pull = null;

  const stackCount = Math.min(4, 1 + level); // 2 / 3 / 4 / 4
  const slotsByCount = {
    2: [2, 4],
    3: [1, 3, 5],
    4: [0, 2, 4, 5],
  };
  const slots = slotsByCount[stackCount] || slotsByCount[3];
  let blockId = 0;
  let targetId = 0;

  slots.forEach(function (gx, i) {
    const height = 2 + Math.floor(rand(s.rng) * s.mode.maxH);
    let prevStone = false;
    for (let gy = 0; gy < height; gy++) {
      // 别让石头连成一片，偶尔强行插一块木头，保证有突破口
      let stone = rand(s.rng) < s.mode.stone;
      if (stone && prevStone) stone = false;
      prevStone = stone;
      const rect = cellRect(s, gx, gy);
      s.blocks.push({
        id: blockId++,
        gx: gx,
        gy: gy,
        x: rect.x,
        y: rect.y,
        w: rect.w,
        h: rect.h,
        kind: stone ? 'stone' : 'wood',
        hp: stone ? STONE_HP : WOOD_HP,
        maxHp: stone ? STONE_HP : WOOD_HP,
        alive: true,
        cool: 0,
      });
    }
    // 顶上的水晶：越靠后的关越容易出
    const chance = level <= 1 ? 0.62 : 0.78;
    if (rand(s.rng) < chance || i === slots.length - 1) {
      const gy = height;
      const rect = cellRect(s, gx, gy);
      s.targets.push({
        id: targetId++,
        gx: gx,
        gy: gy,
        x: rect.x + rect.w / 2,
        y: rect.y + rect.h / 2,
        r: Math.max(7, Math.round(s.cellW * 0.28)),
        hp: TARGET_HP,
        maxHp: TARGET_HP,
        alive: true,
        cool: 0,
      });
    }
  });

  // 至少两颗水晶：优先放到「还没有水晶」的那一摞顶上；都放过了就叠在最高处
  while (s.targets.length < 2) {
    let gx = -1;
    for (let i = 0; i < slots.length; i++) {
      const used = s.targets.some(function (t) {
        return t.gx === slots[i];
      });
      if (!used) {
        gx = slots[i];
        break;
      }
    }
    if (gx < 0) gx = slots[s.targets.length % slots.length];

    let top = 0;
    s.blocks.forEach(function (b) {
      if (b.gx === gx && b.gy + 1 > top) top = b.gy + 1;
    });
    s.targets.forEach(function (t) {
      if (t.gx === gx && t.gy + 1 > top) top = t.gy + 1;
    });
    const rect = cellRect(s, gx, top);
    s.targets.push({
      id: targetId++,
      gx: gx,
      gy: top,
      x: rect.x + rect.w / 2,
      y: rect.y + rect.h / 2,
      r: Math.max(7, Math.round(s.cellW * 0.28)),
      hp: TARGET_HP,
      maxHp: TARGET_HP,
      alive: true,
      cool: 0,
    });
  }

  s.targetTotal = s.targets.length;
}

function newGame(modeKey, W, H, rng) {
  const mode = modeOf(modeKey);
  const w = Math.max(320, Math.round(W) || 667);
  const h = Math.max(200, Math.round(H) || 375);

  const groundY = Math.round(h * 0.9);
  const cellW = Math.max(24, w * 0.072);
  const cellH = Math.max(14, cellW * 0.56);

  const s = {
    mode: mode,
    W: w,
    H: h,
    rng: typeof rng === 'function' ? rng : Math.random,
    groundY: groundY,
    cellW: cellW,
    cellH: cellH,
    baseX: Math.round(w * 0.5),
    anchor: { x: Math.round(w * 0.14), y: groundY - Math.round(h * 0.12) },
    maxPull: Math.round(h * 0.28),
    ballR: Math.max(5, Math.round(h * 0.022)),
    gravity: mode.gravity * h,
    balls: mode.balls,
    maxBalls: mode.balls,
    level: 1,
    levels: mode.levels,
    score: 0,
    blocks: [],
    targets: [],
    ball: null,
    pull: null,
    t: 0,
    slowMs: 0,
    over: false,
    won: false,
    cleared: false,
  };

  buildLevel(s, 1);
  return s;
}

// 拉杆：touch 相对锚点的偏移，限制在 maxPull 内
function aim(s, x, y) {
  if (!s || s.over || s.ball || s.phase !== 'play') return false;
  let dx = clamp(Number(x) - s.anchor.x, -s.maxPull, s.maxPull);
  let dy = clamp(Number(y) - s.anchor.y, -s.maxPull, s.maxPull);
  let len = Math.sqrt(dx * dx + dy * dy);
  if (len > s.maxPull) {
    dx = (dx / len) * s.maxPull;
    dy = (dy / len) * s.maxPull;
    len = s.maxPull;
  }
  s.pull = { dx: dx, dy: dy, len: len };
  return true;
}

function clearAim(s) {
  if (s) s.pull = null;
}

function release(s) {
  if (!s || s.over || s.ball || s.phase !== 'play' || !s.pull) return null;
  const p = s.pull;
  if (p.len < s.maxPull * MIN_LAUNCH) {
    s.pull = null;
    return null;
  }
  if (s.balls <= 0) return null;

  s.balls -= 1;
  s.ball = {
    x: s.anchor.x + p.dx,
    y: s.anchor.y + p.dy,
    vx: -p.dx * POWER,
    vy: -p.dy * POWER,
    trail: [],
  };
  s.pull = null;
  s.slowMs = 0;
  return { type: 'launch', balls: s.balls };
}

// 预览弹道：不动真球，只按同一套重力积分，撞地就停
function trajectory(s, count) {
  if (!s || !s.pull || s.pull.len <= 0) return [];
  const n = Math.max(4, Math.min(40, count || 18));
  const pts = [];
  const dt = 0.055;
  let x = s.anchor.x + s.pull.dx;
  let y = s.anchor.y + s.pull.dy;
  let vx = -s.pull.dx * POWER;
  let vy = -s.pull.dy * POWER;
  for (let i = 0; i < n; i++) {
    vy += s.gravity * dt;
    x += vx * dt;
    y += vy * dt;
    if (y + s.ballR > s.groundY) {
      pts.push({ x: x, y: s.groundY - s.ballR, last: true });
      break;
    }
    pts.push({ x: x, y: y, last: i === n - 1 });
  }
  return pts;
}

// 天塌：同一列从上往下压实，只降不升
function settle(s, events) {
  const byCol = {};
  const push = function (item, kind) {
    if (!byCol[item.gx]) byCol[item.gx] = [];
    item.kindOf = kind;
    byCol[item.gx].push(item);
  };
  s.blocks.forEach(function (b) {
    if (b.alive) push(b, 'block');
  });
  s.targets.forEach(function (t) {
    if (t.alive) push(t, 'target');
  });

  Object.keys(byCol).forEach(function (gx) {
    const list = byCol[gx].sort(function (a, b) {
      return a.gy - b.gy;
    });
    let nextFree = 0;
    list.forEach(function (item) {
      const fall = item.gy - nextFree;
      if (fall > 0) item.gy = nextFree;
      nextFree = item.gy + 1;
      // 塌两格以上算摔伤：拆底座才真的有意义
      if (fall >= 2 && item.alive) {
        item.hp -= 1;
        if (item.hp <= 0) {
          item.alive = false;
          if (item.kindOf === 'target') {
            s.score += SCORE_TARGET;
            if (events) events.push({ type: 'shard', id: item.id, crushed: true });
          } else {
            s.score += SCORE_WOOD;
            if (events) events.push({ type: 'break', id: item.id, crushed: true });
          }
        }
      }
    });
  });

  s.blocks.forEach(function (b) {
    if (!b.alive) return;
    const rect = cellRect(s, b.gx, b.gy);
    b.x = rect.x;
    b.y = rect.y;
  });
  s.targets.forEach(function (t) {
    if (!t.alive) return;
    const rect = cellRect(t ? s : s, t.gx, t.gy);
    t.x = rect.x + rect.w / 2;
    t.y = rect.y + rect.h / 2;
  });
}

// 圆 vs 矩形：返回碰撞法线（按穿入更浅的轴）与重叠量
function circleRect(cx, cy, r, b) {
  const nx = clamp(cx, b.x, b.x + b.w);
  const ny = clamp(cy, b.y, b.y + b.h);
  const dx = cx - nx;
  const dy = cy - ny;
  const d2 = dx * dx + dy * dy;
  if (d2 > r * r) return null;

  const ox = b.w / 2 + r - Math.abs(cx - (b.x + b.w / 2));
  const oy = b.h / 2 + r - Math.abs(cy - (b.y + b.h / 2));
  if (ox < oy) return { axis: 'x', sign: cx < b.x + b.w / 2 ? -1 : 1, depth: ox };
  return { axis: 'y', sign: cy < b.y + b.h / 2 ? -1 : 1, depth: oy };
}

function hitBlocks(s, ball, events) {
  for (let i = 0; i < s.blocks.length; i++) {
    const b = s.blocks[i];
    if (!b.alive) continue;
    if (b.cool > s.t) continue;
    const hit = circleRect(ball.x, ball.y, s.ballR, b);
    if (!hit) continue;

    // 伤害要按「撞上之前」的速度算：反弹之后速度已经被衰减掉了
    const impact = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);

    // 先推出去再反弹，避免下一帧还嵌在里面
    if (hit.axis === 'x') {
      ball.x += hit.sign * (hit.depth + 0.5);
      ball.vx = hit.sign * Math.abs(ball.vx) * BOUNCE;
      ball.vy *= 0.92;
    } else {
      ball.y += hit.sign * (hit.depth + 0.5);
      ball.vy = hit.sign * Math.abs(ball.vy) * BOUNCE;
      ball.vx *= 0.92;
    }

    const dmg = Math.max(1, Math.round(impact / 150));
    b.hp -= dmg;
    b.cool = s.t + 80;
    events.push({ type: 'block', id: b.id, dmg: dmg });
    if (b.hp <= 0) {
      b.alive = false;
      s.score += b.kind === 'stone' ? SCORE_STONE : SCORE_WOOD;
      settle(s, events);
      events.push({ type: 'break', id: b.id, kind: b.kind });
    }
    return true;
  }
  return false;
}

function hitTargets(s, ball, events) {
  for (let i = 0; i < s.targets.length; i++) {
    const tg = s.targets[i];
    if (!tg.alive || tg.cool > s.t) continue;
    const dx = ball.x - tg.x;
    const dy = ball.y - tg.y;
    const dist = Math.sqrt(dx * dx + dy * dy) || 0.001;
    const min = s.ballR + tg.r;
    if (dist > min) continue;

    const nx = dx / dist;
    const ny = dy / dist;
    ball.x = tg.x + nx * (min + 0.5);
    ball.y = tg.y + ny * (min + 0.5);
    const dot = ball.vx * nx + ball.vy * ny;
    ball.vx = (ball.vx - 2 * dot * nx) * 0.5;
    ball.vy = (ball.vy - 2 * dot * ny) * 0.5;

    tg.hp -= 1;
    tg.cool = s.t + 140;
    events.push({ type: 'target', id: tg.id, hp: tg.hp });
    if (tg.hp <= 0) {
      tg.alive = false;
      s.score += SCORE_TARGET;
      settle(s, events);
      events.push({ type: 'shard', id: tg.id });
    }
    return true;
  }
  return false;
}

function targetsLeft(s) {
  return s.targets.filter(function (t) {
    return t.alive;
  }).length;
}

// 水晶全碎：立刻清关，不必等球停下来
function checkClear(s, events) {
  if (s.phase !== 'play' || targetsLeft(s) > 0) return false;
  s.ball = null;
  s.phase = 'clear';
  s.score += SCORE_CLEAR + s.balls * SCORE_BALL;
  events.push({ type: 'clear', level: s.level, left: 0, balls: s.balls });
  if (s.level >= s.levels) {
    s.cleared = true;
    s.over = true;
    s.won = true;
    s.score += SCORE_WIN;
    events.push({ type: 'won' });
  } else {
    // 通关后还剩球，下一关会再补一颗（nextLevel 里封顶）
    s.balls += 1;
  }
  return true;
}

function ballGone(s, events) {
  if (checkClear(s, events)) return;

  s.ball = null;
  if (s.balls <= 0) {
    s.over = true;
    s.phase = 'over';
    events.push({ type: 'over' });
  }
}

function substep(s, dt, events) {
  const b = s.ball;
  if (!b) return;

  b.vy += s.gravity * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;

  // 轨迹点：只留最近 8 个，渲染用
  b.trail.push({ x: Math.round(b.x), y: Math.round(b.y) });
  if (b.trail.length > 8) b.trail.shift();

  if (b.x - s.ballR < 0) {
    b.x = s.ballR;
    b.vx = Math.abs(b.vx) * SIDE_KEEP;
  } else if (b.x + s.ballR > s.W) {
    b.x = s.W - s.ballR;
    b.vx = -Math.abs(b.vx) * SIDE_KEEP;
  }

  if (b.y + s.ballR > s.groundY) {
    b.y = s.groundY - s.ballR;
    if (Math.abs(b.vy) > 60) {
      b.vy = -Math.abs(b.vy) * BOUNCE;
      b.vx *= 0.86;
    } else {
      b.vy = 0;
      b.vx *= 0.94;
    }
  }

  hitTargets(s, b, events);
  hitBlocks(s, b, events);
  if (checkClear(s, events)) return;

  const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
  if (speed < 55 && Math.abs(b.vy) < 12) s.slowMs += dt * 1000;
  else s.slowMs = 0;

  if (s.slowMs > 600 || b.y > s.H + 80 || b.x < -80) {
    ballGone(s, events);
  }
}

// 推进 dtMs；返回事件（launch 由 release 发，其余都在这里）
function step(s, dtMs) {
  const events = [];
  if (!s || s.over || s.phase !== 'play' || !s.ball) return events;

  let left = clamp(Number(dtMs) || 0, 0, 80);
  s.t += left;
  while (left > 0.001 && s.ball && !s.over) {
    const slice = Math.min(4, left);
    left -= slice;
    substep(s, slice / 1000, events);
  }
  return events;
}

function nextLevel(s) {
  if (!s || s.over || s.phase !== 'clear') return false;
  if (s.level >= s.levels) return false;
  s.level += 1;
  s.balls = Math.min(s.maxBalls, s.balls + 1);
  buildLevel(s, s.level);
  s.phase = 'play';
  s.slowMs = 0;
  return true;
}

function statsOf(s) {
  return {
    score: s.score,
    level: s.level,
    levels: s.levels,
    balls: s.balls,
    won: !!s.won,
    cleared: !!s.cleared,
  };
}

module.exports = {
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  WOOD_HP: WOOD_HP,
  STONE_HP: STONE_HP,
  TARGET_HP: TARGET_HP,
  SCORE_WOOD: SCORE_WOOD,
  SCORE_STONE: SCORE_STONE,
  SCORE_TARGET: SCORE_TARGET,
  SCORE_CLEAR: SCORE_CLEAR,
  SCORE_BALL: SCORE_BALL,
  SCORE_WIN: SCORE_WIN,
  POWER: POWER,
  MIN_LAUNCH: MIN_LAUNCH,
  modeOf: modeOf,
  newGame: newGame,
  aim: aim,
  clearAim: clearAim,
  release: release,
  trajectory: trajectory,
  step: step,
  nextLevel: nextLevel,
  settle: settle,
  cellRect: cellRect,
  statsOf: statsOf,
};
