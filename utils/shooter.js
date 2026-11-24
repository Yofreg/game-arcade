// 星际射击（Star Shooter）—— 竖向玩法 · 全屏移动 + 七档火力 + 四道具 + 三僚机 + 五级敌机 + Boss
//
// 坐标沿用「设计像素」：世界宽度固定 240（竖屏一条竖带），高度按容器比例算，
// y 向下为正。不传高度时退回 300，老调用与测试都还能用。
//
// 火力：默认 1 列，每列每 0.25 秒打一发，单发 10 点伤害。
//   1~2 列直线；3 列 ±12°；4 列中间两列直线（错开 8px）、外侧 ±16°；
//   5 列 ±20°；6 列中间两列直线、外侧 ±12°；7 列七条均匀铺在 ±12°（总 24°）。
//   吃到 P 加一列（上限 7），挨打掉一列（下限 1）。
//
// 受伤：每次掉血自动套 3 秒护盾（见 AUTO_SHIELD_MS）。
//
// 道具（击落敌机按概率掉，全部「吃到即生效」，不用点按钮）：
//   P 火力 +1 列，上限 7 列
//   X 回 1 格血
//   H 护盾：拾取即开，直接把护盾时间刷新成 10 秒（上限 10 秒）
//   S 清屏：拾取即放，清掉全部敌弹 + 对所有敌机 100 伤害
// 已经没得加的时候还吃到，一律折成 FULL_SCORE 分（见 addDropScore）：
//   P 满 7 列、X 满血、H 护盾本来就还剩 10 秒，都折分；S 每次都是真放。
// 一架敌机最多掉几个道具：1、2 级只掉 1 个，3 级以上最多 2 个（BOSS 不受限，
// 见 ENEMY_TYPES 的 maxDrops）。僚机算另一类掉落，不占这个名额。
//
// 僚机（另一种掉落，随机出 W / Q / T，最高 4 级；换类型直接回到 1 级）
//   拾取后可以把僚机栏锁上（toggleWingLock）：锁住时再吃到别的类型只加 100 分、
//   不换机；同类照样升级。换机不会把锁带过去（能换就说明没锁）：
//   W 激光：每 2 秒一轮，1/2/3/4 级打 2/3/4/5 条竖直光柱，每条 60 伤害
//   Q 跟踪弹：固定每 1.5 秒一轮，1/2/3/4 级发 2/3/4/5 枚，每枚 60 伤害
//   T 散弹：两侧各两颗大型子弹（4 颗，同一炮口 -4° / +4°），每颗 20 伤害；
//           一轮间隔 1 / 0.8 / 0.6 / 0.4 秒
//
// 敌机 1~5 级见 ENEMY_TYPES；Boss 每 4 分钟来一次（提前 15 秒预警，见 BOSS_WARN_MS），
// 首架 6000 血，打掉后下一次 +2000 血、高级敌机出现概率更高。
// 全场第一架被打掉的敌机保底掉一颗 P。
//
// 所有函数都不碰 wx / DOM，随机来源由调用方传入，方便 node 里复现测试。

const WORLD_W = 240; // 竖屏：宽度固定，高度随容器变
const WORLD_H = 300; // 不传高度时的兜底（也用于测试）
const MIN_WORLD_H = 280;
const MAX_WORLD_H = 440;
const SHIP_W = 22;
const SHIP_H = 26;
const SHIP_START_Y = 250; // 世界高 300 时飞船在这；换算法见 newGame 的 H-50

const BULLET_SPEED = 520;
const BULLET_DMG = 10;
const FIRE_MS = 250; // 每一列的开火间隔
const MAX_COLS = 7;
// 每一列打出去的（横向偏移, 角度）：中间两列是直线但左右错开一点，不然会重叠成一条
const COLS_PATTERN = {
  1: [{ dx: 0, deg: 0 }],
  2: [{ dx: -7, deg: 0 }, { dx: 7, deg: 0 }],
  3: [{ dx: 0, deg: -12 }, { dx: 0, deg: 0 }, { dx: 0, deg: 12 }],
  4: [{ dx: 0, deg: -16 }, { dx: -8, deg: 0 }, { dx: 8, deg: 0 }, { dx: 0, deg: 16 }],
  5: [
    { dx: 0, deg: -20 },
    { dx: 0, deg: -10 },
    { dx: 0, deg: 0 },
    { dx: 0, deg: 10 },
    { dx: 0, deg: 20 },
  ],
  6: [
    { dx: 0, deg: -12 },
    { dx: 0, deg: -6 },
    { dx: -8, deg: 0 },
    { dx: 8, deg: 0 },
    { dx: 0, deg: 6 },
    { dx: 0, deg: 12 },
  ],
  // 7 列：奇数条不好再放「两列直线」，就均匀铺开，最外侧还是 ±12°（总 24°）
  7: [
    { dx: 0, deg: -12 },
    { dx: 0, deg: -8 },
    { dx: 0, deg: -4 },
    { dx: 0, deg: 0 },
    { dx: 0, deg: 4 },
    { dx: 0, deg: 8 },
    { dx: 0, deg: 12 },
  ],
};
// 每档最大偏角（HUD / 测试用）
const COLS_ANGLE = { 1: 0, 2: 0, 3: 12, 4: 16, 5: 20, 6: 12, 7: 12 };

const SHIELD_MS = 10000; // H 拾取后护盾拉满到 10 秒，上限也是 10 秒
const SHIELD_FULL_TOL = 0.5; // 剩余时间离满值不到半秒，就当「没得补了」，折分
const AUTO_SHIELD_MS = 3000; // 挨一下之后自动套 3 秒护盾
const BOMB_DMG = 100;
const FULL_SCORE = 100; // 道具没得加（或满了）还吃到，折 100 分

// ---------- 僚机（W 激光 / Q 跟踪弹 / T 散弹）----------
const WING_KINDS = ['W', 'Q', 'T'];
const WING_MAX_LV = 4;
const WING_LV_SCORE = 100; // 同类已满级再吃，折 100 分

const WING_DEFS = {
  W: { key: 'W', name: '激光', color: '#a78bfa', soft: 'rgba(167, 139, 250, 0.22)' },
  Q: { key: 'Q', name: '跟踪弹', color: '#fb7185', soft: 'rgba(251, 113, 133, 0.22)' },
  T: { key: 'T', name: '散弹', color: '#2dd4bf', soft: 'rgba(45, 212, 191, 0.22)' },
};

const LASER_MS = 2000; // 每 2 秒一轮
const LASER_DMG = 60;
const LASER_W = 6; // 光柱判定宽度
const LASER_LIFE = 0.24; // 光柱残留时间（只影响观感）
// 每级的光柱位置（相对机身中心）：1~4 级 2/3/4/5 条
const LASER_OFFS = {
  1: [-10, 10],
  2: [-13, 0, 13],
  3: [-16, -6, 6, 16],
  4: [-18, -9, 0, 9, 18],
};

const HOMING_MS = 1500; // 每 1.5 秒一轮，各等级都是这个节奏
const HOMING_DMG = 60;
const HOMING_N = { 1: 2, 2: 3, 3: 4, 4: 5 };
const HOMING_SPEED = 250;
const HOMING_TURN = 5.2; // 每秒最多转多少弧度
const HOMING_LIFE = 3.2;

const SHOTGUN_MS = { 1: 1000, 2: 800, 3: 600, 4: 400 }; // 每级一轮的间隔：1.0 / 0.8 / 0.6 / 0.4 秒
const SHOTGUN_DMG = 20;
const SHOTGUN_DEG = [-4, 4]; // 每一侧的两颗：一颗往左偏 4 度、一颗往右偏 4 度
const SHOTGUN_SIDES = [-1, 1]; // 左右两个炮口
const SHOTGUN_OFFS = 11; // 炮口离机身的横向距离

const WAVE_MS = 25000; // 每 25 秒抬一档难度
const BOSS_EVERY_MS = 240000; // 每 4 分钟来一架 Boss
const BOSS_WARN_MS = 15000; // 提前 15 秒预告「前方 BOSS 出现」
const BOSS_BASE_HP = 6000;
const BOSS_HP_STEP = 2000;
const BOSS_SCORE = 1000;

const MODES = {
  cruise: {
    key: 'cruise',
    name: '巡航',
    badge: '4 格血',
    label: '4 格血',
    desc: '敌机慢、弹幕稀，先熟悉手感。',
    meta: '敌机慢 · 弹幕稀',
    hp: 4,
    mul: 1,
    spawn: 1.55,
  },
  assault: {
    key: 'assault',
    name: '突击',
    badge: '3 格血',
    label: '3 格血',
    desc: '标准节奏，三级开始会朝你开火。',
    meta: '标准节奏 · 会开火',
    hp: 3,
    mul: 1.15,
    spawn: 1.2,
  },
  hell: {
    key: 'hell',
    name: '炼狱',
    badge: '2 格血',
    label: '2 格血',
    desc: '两格血，弹幕密到没地方站。',
    meta: '弹幕密 · 硬碰硬',
    hp: 2,
    mul: 1.35,
    spawn: 0.95,
  },
};

const MODE_ORDER = ['cruise', 'assault', 'hell'];

// 掉落表：[道具, 概率]，各自独立判定，所以一次可能掉好几个；
// 判定顺序固定 P → S → H → X（低级机名额满了就先给靠前的，见 rollDrops）
// maxDrops 兜住：1、2 级只掉一个，3~5 级最多两个，BOSS 不受限
const ENEMY_TYPES = {
  1: {
    key: 1,
    name: '侦察机',
    hp: 20,
    w: 20,
    h: 18,
    score: 10,
    speed: 54,
    sway: 26,
    fire: 0,
    shots: 0,
    drops: [['P', 0.1]],
    maxDrops: 1,
  },
  2: {
    key: 2,
    name: '截击机',
    hp: 40,
    w: 24,
    h: 20,
    score: 40,
    speed: 46,
    sway: 20,
    fire: 2,
    shots: 1,
    drops: [['P', 0.15], ['S', 0.05]],
    maxDrops: 1,
    wing: 0.05,
  },
  3: {
    key: 3,
    name: '重型机',
    hp: 80,
    w: 28,
    h: 24,
    score: 90,
    speed: 38,
    sway: 16,
    fire: 2,
    shots: 3,
    drops: [['P', 0.2], ['S', 0.1], ['H', 0.1]],
    maxDrops: 2,
    wing: 0.1,
  },
  4: {
    key: 4,
    name: '战舰',
    hp: 140,
    w: 32,
    h: 28,
    score: 160,
    speed: 32,
    sway: 12,
    fire: 2,
    shots: 5,
    drops: [['P', 0.15], ['S', 0.15], ['H', 0.15], ['X', 0.05]],
    maxDrops: 2,
    wing: 0.15,
  },
  5: {
    key: 5,
    name: '要塞',
    hp: 220,
    w: 36,
    h: 32,
    score: 250,
    speed: 26,
    sway: 8,
    fire: 2,
    shots: 7,
    drops: [['S', 0.2], ['H', 0.2], ['X', 0.2]],
    maxDrops: 2,
    wing: 0.2,
  },
  boss: {
    key: 'boss',
    name: '母舰',
    hp: BOSS_BASE_HP,
    w: 92,
    h: 58,
    score: BOSS_SCORE,
    speed: 16,
    sway: 0,
    fire: 3,
    shots: 0,
    boss: true,
    drops: [['P', 1], ['S', 0.5], ['H', 0.5]],
    maxDrops: 4, // BOSS 不设上限：P + S/H + 僚机
    wing: 0.5,
  },
};

const ENEMY_ORDER = [1, 2, 3, 4, 5];
const DROP_KINDS = ['P', 'X', 'H', 'S'];

// 每一档的敌机等级权重（下标 0 对应 1 级）
const WAVE_TABLE = [
  [1.0, 0.0, 0.0, 0.0, 0.0],
  [0.74, 0.26, 0.0, 0.0, 0.0],
  [0.56, 0.3, 0.14, 0.0, 0.0],
  [0.44, 0.3, 0.18, 0.08, 0.0],
  [0.34, 0.28, 0.22, 0.12, 0.04],
  [0.26, 0.27, 0.24, 0.15, 0.08],
];

function modeOf(mode) {
  return MODES[mode] || MODES.assault;
}

function bossHpFor(bossKills) {
  return BOSS_BASE_HP + BOSS_HP_STEP * Math.max(0, bossKills || 0);
}

// 当前这一档的等级权重；每打掉一架 Boss，权重就往 4、5 级挪一档
function levelWeights(state) {
  const idx = Math.min(WAVE_TABLE.length, Math.max(1, Math.round(state.wave || 1))) - 1;
  const row = WAVE_TABLE[idx].slice();
  const boost = Math.min(3, state.bossKills || 0);
  for (let i = 0; i < boost; i++) {
    const cut = Math.min(0.09, Math.max(0, row[0] - 0.12));
    row[0] -= cut;
    row[3] += cut * 0.55;
    row[4] += cut * 0.45;
  }
  let sum = 0;
  for (let i = 0; i < row.length; i++) sum += row[i];
  if (!sum) sum = 1;
  return row.map(function (v) {
    return v / sum;
  });
}

function pickLevel(state, random) {
  const w = levelWeights(state);
  let roll = random();
  for (let i = 0; i < w.length; i++) {
    if (roll < w[i]) return i + 1;
    roll -= w[i];
  }
  return 1;
}

// width：世界宽度（竖屏固定 WORLD_W）；height：世界高度（按容器比例算，缺省 300）
function newGame(mode, width, rng, height) {
  const m = modeOf(mode);
  const random = typeof rng === 'function' ? rng : Math.random;
  const W = Math.max(240, Math.round(Number(width) || 480));
  const H = clamp(Math.round(Number(height) || WORLD_H), MIN_WORLD_H, MAX_WORLD_H);
  return {
    mode: m.key,
    W: W,
    H: H,
    mul: m.mul,
    spawnBase: m.spawn,
    rng: random,
    score: 0,
    kills: 0,
    bossKills: 0,
    time: 0,
    wave: 1,
    nextWaveAt: WAVE_MS / 1000,
    ship: {
      x: W / 2,
      // 屏幕越高，飞船就贴在离底 50 的位置
      y: H - (WORLD_H - SHIP_START_Y),
      w: SHIP_W,
      h: SHIP_H,
      hp: m.hp,
      maxHp: m.hp,
      cols: 1,
      invulnUntil: 0,
      shieldUntil: 0,
      wing: '',
      wingLv: 0,
      wingCd: 0,
      wingLocked: false,
    },
    bullets: [],
    ebullets: [],
    enemies: [],
    drops: [],
    particles: [],
    missiles: [],
    beams: [],
    fireCd: 0,
    spawnCd: 1.1, // 开局先空一秒，让手指找位置
    nextId: 1,
    bossId: 0,
    firstKillDone: false, // 第一架被击落的敌机保底掉 P
    nextBossAt: BOSS_EVERY_MS / 1000,
    nextBossHp: BOSS_BASE_HP,
    bossWarned: false, // 这一轮的 15 秒预警已经发过了
    over: false,
    reason: '',
  };
}

// ---------- 飞行与开火 ----------

function clamp(v, lo, hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

// 全屏移动：x、y 都跟手，留一点边距别让机体被裁掉
function moveTo(state, x, y) {
  if (!state || state.over) return;
  const s = state.ship;
  const nx = Number(x);
  const hasY = typeof y === 'number' && isFinite(y);
  if (isFinite(nx)) s.x = clamp(nx, s.w / 2 + 5, state.W - s.w / 2 - 5);
  if (hasY) s.y = clamp(y, s.h / 2 + 8, state.H - s.h / 2 - 6);
}

function colsOf(state) {
  return state && state.ship ? state.ship.cols : 1;
}

function spreadDegOf(cols) {
  const c = clamp(Math.round(cols || 1), 1, MAX_COLS);
  return COLS_ANGLE[c] || 0;
}

// 一列一发，走 COLS_PATTERN：1~2 列直线，3~6 列越来越散
function shoot(state) {
  const s = state.ship;
  const cols = clamp(Math.round(s.cols || 1), 1, MAX_COLS);
  const pat = COLS_PATTERN[cols] || COLS_PATTERN[1];
  const nose = s.y - s.h / 2 + 2;
  for (let i = 0; i < pat.length; i++) {
    addShipBullet(state, s.x + pat[i].dx, nose, (pat[i].deg * Math.PI) / 180);
  }
}

function addShipBullet(state, x, y, rad) {
  state.bullets.push({
    x: x,
    y: y,
    vx: Math.sin(rad) * BULLET_SPEED,
    vy: -Math.cos(rad) * BULLET_SPEED,
    r: 2.6,
    dmg: BULLET_DMG,
  });
}

// 四道具共用：已经到上限还吃到，统一折分
function addDropScore(state, kind, events) {
  state.score += FULL_SCORE;
  events.push({ type: 'drop', kind: kind, full: true, score: FULL_SCORE });
}

function addPower(state, events) {
  const s = state.ship;
  if (s.cols >= MAX_COLS) {
    addDropScore(state, 'P', events);
    return;
  }
  s.cols += 1;
  events.push({ type: 'drop', kind: 'P', full: false, cols: s.cols });
}

// H 护盾：拾取即生效，直接把护盾刷新成满 10 秒（已经满 10 秒就折分）
function shieldNow(state, events) {
  const list = events || [];
  const s = state.ship;
  // 护盾就是「刷到满 10 秒」，本来还剩 9.5 秒以上就没什么可补的，折 100 分
  if (shieldLeft(state) >= SHIELD_MS / 1000 - SHIELD_FULL_TOL) {
    addDropScore(state, 'H', list);
    return { full: true, ms: 0 };
  }
  s.shieldUntil = state.time + SHIELD_MS / 1000;
  list.push({ type: 'drop', kind: 'H', shield: SHIELD_MS, auto: true });
  return { full: false, ms: SHIELD_MS };
}

// S 清屏：拾取即放，敌弹全清，敌机（含 Boss）各吃 100 伤害
function bombNow(state, events) {
  const list = events || [];
  list.push({ type: 'bomb', cleared: state.ebullets.length, dmg: BOMB_DMG });
  state.ebullets.length = 0;
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    if (damageEnemy(state, e, BOMB_DMG, list)) state.enemies.splice(i, 1);
  }
  list.push({ type: 'drop', kind: 'S', auto: true });
  return list;
}

function shipAlive(state) {
  return !!state && state.ship.hp > 0;
}

function isInvuln(state) {
  return !state || state.time < state.ship.invulnUntil || state.time < state.ship.shieldUntil;
}

// 手动护盾和「受伤自动护盾」都算，取剩余更久的那个
function shieldLeft(state) {
  if (!state) return 0;
  const s = state.ship;
  const until = Math.max(s.shieldUntil || 0, s.invulnUntil || 0);
  const left = until - state.time;
  return left > 0 ? left : 0;
}

// ---------- 僚机 ----------

function wingOf(state) {
  const s = state && state.ship;
  return {
    wing: s && s.wing ? s.wing : '',
    lv: s && s.wing ? s.wingLv || 1 : 0,
    name: s && s.wing && WING_DEFS[s.wing] ? WING_DEFS[s.wing].name : '',
  };
}

function wingInterval(kind, lv) {
  if (kind === 'W') return LASER_MS;
  if (kind === 'Q') return HOMING_MS;
  if (kind === 'T') return SHOTGUN_MS[lv] || SHOTGUN_MS[1];
  return 0;
}

function nearestEnemy(state, x, y) {
  let best = null;
  let bestD = 0;
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    const dx = e.x - x;
    const dy = e.y - y;
    const d = dx * dx + dy * dy;
    if (!best || d < bestD) {
      best = e;
      bestD = d;
    }
  }
  return best;
}

// W 激光：竖直光柱，打穿前方同一条线上的所有敌机
function fireLaser(state, lv, events) {
  const s = state.ship;
  const offs = LASER_OFFS[lv] || LASER_OFFS[1];
  const y0 = s.y - s.h / 2;
  for (let i = 0; i < offs.length; i++) {
    const x = clamp(s.x + offs[i], 6, state.W - 6);
    state.beams.push({ x: x, y: y0, life: LASER_LIFE, max: LASER_LIFE, lv: lv });
    for (let k = state.enemies.length - 1; k >= 0; k--) {
      const e = state.enemies[k];
      if (e.y > y0 + 2) continue; // 只打前方的
      if (Math.abs(x - e.x) > e.w / 2 + LASER_W / 2) continue;
      if (damageEnemy(state, e, LASER_DMG, events)) state.enemies.splice(k, 1);
    }
  }
  events.push({ type: 'wing', kind: 'W', lv: lv, beams: offs.length });
}

// Q 跟踪弹：每轮 N 枚，先向两侧铺开再各自拐向最近的敌机
function fireHoming(state, lv) {
  const s = state.ship;
  const n = HOMING_N[lv] || HOMING_N[1];
  const y = s.y - s.h / 2 + 2;
  const target = nearestEnemy(state, s.x, y);
  for (let i = 0; i < n; i++) {
    const a = (i - (n - 1) / 2) * 0.26;
    state.missiles.push({
      x: s.x,
      y: y,
      vx: Math.sin(a) * HOMING_SPEED,
      vy: -Math.cos(a) * HOMING_SPEED,
      target: target ? target.id : 0,
      t: 0,
      dmg: HOMING_DMG,
      r: 3,
    });
  }
  return n;
}

// T 散弹：左右两个炮口各打两颗大弹，每口一颗 -4 度、一颗 +4 度
// （左右炮口用同一对角度，所以四颗呈两两对称的两对，而不是一整个扇形）
function fireShotgun(state) {
  const s = state.ship;
  const y = s.y - s.h / 2 + 2;
  let n = 0;
  for (let k = 0; k < SHOTGUN_SIDES.length; k++) {
    const x = s.x + SHOTGUN_SIDES[k] * SHOTGUN_OFFS;
    for (let i = 0; i < SHOTGUN_DEG.length; i++) {
      const a = (SHOTGUN_DEG[i] * Math.PI) / 180;
      state.bullets.push({
        x: x,
        y: y,
        vx: Math.sin(a) * BULLET_SPEED * 0.8,
        vy: -Math.cos(a) * BULLET_SPEED * 0.8,
        r: 4.4,
        dmg: SHOTGUN_DMG,
        big: true,
      });
      n += 1;
    }
  }
  return n;
}

function tickWing(state, dt, events) {
  const s = state.ship;
  if (!s.wing) return;
  s.wingCd = (s.wingCd || 0) - dt;
  if (s.wingCd > 1e-6) return;
  const lv = clamp(s.wingLv || 1, 1, WING_MAX_LV);
  if (s.wing === 'W') {
    fireLaser(state, lv, events);
  } else if (s.wing === 'Q') {
    events.push({ type: 'wing', kind: 'Q', lv: lv, n: fireHoming(state, lv) });
  } else if (s.wing === 'T') {
    events.push({ type: 'wing', kind: 'T', lv: lv, n: fireShotgun(state) });
  }
  s.wingCd = wingInterval(s.wing, lv) / 1000;
}

// 跟踪弹每帧：限速转向 + 命中判定
function tickMissiles(state, dt, events) {
  for (let i = state.missiles.length - 1; i >= 0; i--) {
    const m = state.missiles[i];
    m.t += dt;
    let target = null;
    for (let k = 0; k < state.enemies.length; k++) {
      if (state.enemies[k].id === m.target) {
        target = state.enemies[k];
        break;
      }
    }
    if (!target) target = nearestEnemy(state, m.x, m.y);
    m.target = target ? target.id : 0;

    let cur = Math.atan2(m.vy, m.vx);
    const want = target ? Math.atan2(target.y - m.y, target.x - m.x) : -Math.PI / 2;
    let diff = want - cur;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const maxTurn = HOMING_TURN * dt;
    cur += clamp(diff, -maxTurn, maxTurn);
    m.vx = Math.cos(cur) * HOMING_SPEED;
    m.vy = Math.sin(cur) * HOMING_SPEED;
    m.x += m.vx * dt;
    m.y += m.vy * dt;

    let hit = false;
    for (let k = state.enemies.length - 1; k >= 0; k--) {
      const e = state.enemies[k];
      if (Math.abs(m.x - e.x) > e.w / 2 + m.r) continue;
      if (Math.abs(m.y - e.y) > e.h / 2 + m.r) continue;
      if (damageEnemy(state, e, m.dmg, events)) state.enemies.splice(k, 1);
      hit = true;
      break;
    }
    if (hit || m.t > HOMING_LIFE || m.y < -20 || m.x < -20 || m.x > state.W + 20) {
      state.missiles.splice(i, 1);
    }
  }
}

function tickBeams(state, dt) {
  for (let i = state.beams.length - 1; i >= 0; i--) {
    state.beams[i].life -= dt;
    if (state.beams[i].life <= 0) state.beams.splice(i, 1);
  }
}

// ---------- 生成 ----------

function spawnEnemy(state, type, x) {
  const def = ENEMY_TYPES[type] || ENEMY_TYPES[1];
  const random = state.rng;
  const e = {
    id: state.nextId++,
    type: def.key,
    level: def.boss ? 6 : def.key,
    boss: !!def.boss,
    x: x,
    baseX: x,
    y: -def.h / 2 - 8,
    w: def.w,
    h: def.h,
    hp: def.hp,
    maxHp: def.hp,
    vy: def.speed * state.mul,
    sway: def.sway,
    phase: random() * Math.PI * 2,
    fireAt: def.fire ? def.fire * (0.6 + random() * 0.6) : 0,
    plan: null,
    hitAt: 0,
  };
  state.enemies.push(e);
  return e;
}

function spawnWave(state) {
  const random = state.rng;
  const count = state.wave >= 4 && random() < 0.45 ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const pad = 28;
    const x = pad + random() * Math.max(1, state.W - pad * 2);
    spawnEnemy(state, pickLevel(state, random), x);
  }
  const base = state.spawnBase / (1 + (state.wave - 1) * 0.09);
  state.spawnCd = clamp(base * (0.85 + random() * 0.3), 0.5, 2.4);
}

function spawnBoss(state, events) {
  const boss = spawnEnemy(state, 'boss', state.W / 2);
  boss.hp = boss.maxHp = state.nextBossHp;
  boss.y = -boss.h / 2 - 10;
  boss.targetY = 64;
  boss.phase = 0;
  boss.fireAt = 1.6;
  state.bossId = boss.id;
  events.push({ type: 'boss', hp: boss.hp, kills: state.bossKills });
  return boss;
}

// 敌弹：以「指向玩家」为中线做扇形
function enemyShootFan(state, e, count, spreadDeg, opts) {
  const o = opts || {};
  const s = state.ship;
  const base = Math.atan2(s.y - e.y, s.x - e.x);
  const speed = (o.speed || 108) * state.mul;
  const total = Math.max(1, Math.round(count));
  for (let i = 0; i < total; i++) {
    const off = total === 1 ? 0 : ((-spreadDeg + (2 * spreadDeg * i) / (total - 1)) * Math.PI) / 180;
    const a = base + off;
    state.ebullets.push({
      x: e.x,
      y: e.y + e.h / 2 - 4,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      r: o.r || 3.6,
      big: !!o.big,
    });
  }
}

// Boss 每 3 秒起一轮，三种随机弹幕
function startBossPlan(state, e) {
  const roll = state.rng();
  if (roll < 0.34) {
    // 连续三波、每波 5 颗，共 15 颗
    e.plan = { kind: 'waves', left: 3, gap: 0.34, cd: 0, per: 5, spread: 34 };
  } else if (roll < 0.67) {
    // 快速连发 12 颗
    e.plan = { kind: 'burst', left: 12, gap: 0.08, cd: 0, per: 1, spread: 0 };
  } else {
    // 三轮、每轮 3 颗大型弹，共 9 颗
    e.plan = { kind: 'heavy', left: 3, gap: 0.42, cd: 0, per: 3, spread: 22, big: true };
  }
}

function tickBossPlan(state, e, dt) {
  const plan = e.plan;
  if (!plan) return;
  plan.cd -= dt;
  if (plan.cd > 0) return;
  if (plan.left <= 0) {
    e.plan = null;
    return;
  }
  enemyShootFan(state, e, plan.per, plan.spread, {
    big: plan.big,
    r: plan.big ? 7 : 3.6,
    speed: plan.big ? 88 : 116,
  });
  plan.left -= 1;
  plan.cd = plan.gap;
  if (plan.left <= 0) e.plan = null;
}

// ---------- 伤害与掉落 ----------

function explode(state, x, y, color, count) {
  const random = state.rng;
  for (let i = 0; i < count; i++) {
    const ang = random() * Math.PI * 2;
    const sp = 40 + random() * 140;
    state.particles.push({
      x: x,
      y: y,
      vx: Math.cos(ang) * sp,
      vy: Math.sin(ang) * sp,
      life: 0.35 + random() * 0.35,
      max: 0.7,
      color: color,
      r: 1.4 + random() * 1.8,
    });
  }
}

function dropAt(state, x, y, kind) {
  state.drops.push({ x: x, y: y, vy: 58, kind: kind, r: 9, t: 0 });
}

function rollDrops(state, e, events) {
  const def = ENEMY_TYPES[e.boss ? 'boss' : e.type] || ENEMY_TYPES[1];
  const list = def.drops || [];
  // 一架最多掉几个：1、2 级 1 个，3 级以上 2 个，BOSS 不设限
  const cap = Math.max(1, def.maxDrops || 1);
  let n = 0;
  // 全场第一架被击落的敌机保底掉 P，开局不至于一列火力硬扛
  const first = !e.boss && !state.firstKillDone;
  if (first) {
    dropAt(state, e.x, e.y, 'P');
    state.firstKillDone = true;
    n = 1;
  }
  for (let i = 0; i < list.length && n < cap; i++) {
    if (first && list[i][0] === 'P') continue; // 保底已经给过 P，别叠成两颗
    if (state.rng() < list[i][1]) {
      const offset = n === 0 ? 0 : (n % 2 ? 1 : -1) * 10 * Math.ceil(n / 2);
      dropAt(state, e.x + offset, e.y, list[i][0]);
      n += 1;
    }
  }
  // 僚机是另一类掉落，不占道具名额：低级机也能「一个道具 + 一架僚机」
  if (def.wing && state.rng() < def.wing) {
    const kind = WING_KINDS[Math.floor(state.rng() * WING_KINDS.length) % WING_KINDS.length];
    const offset = n === 0 ? 0 : (n % 2 ? 1 : -1) * 10 * Math.ceil(n / 2);
    dropAt(state, e.x + offset, e.y, kind);
    n += 1;
  }
  return n;
}

// 返回 true 表示这架被打掉了
function damageEnemy(state, e, amount, events) {
  e.hp -= amount;
  e.hitAt = state.time;
  if (e.hp > 0) return false;
  const def = ENEMY_TYPES[e.boss ? 'boss' : e.type] || ENEMY_TYPES[1];
  state.score += def.score;
  state.kills += 1;
  if (e.boss) {
    state.bossKills += 1;
    state.bossId = 0;
    state.nextBossHp = bossHpFor(state.bossKills);
    state.nextBossAt = state.time + BOSS_EVERY_MS / 1000;
    state.bossWarned = false; // 下一架的 15 秒预警重新计时
    events.push({ type: 'bossKill', score: def.score, nextHp: state.nextBossHp });
    explode(state, e.x, e.y, 'rgba(251,191,36,', 34);
  } else {
    explode(state, e.x, e.y, 'rgba(251,191,36,', 10);
  }
  events.push({ type: 'kill', kind: e.boss ? 'boss' : e.type, score: def.score });
  rollDrops(state, e, events);
  return true;
}

// 僚机：没有就装上 1 级；同类升级；换类型回到 1 级；满级再吃折 100 分
// 锁定之后，捡到别的类型只加分、不换机（同类照样升级）
function applyWing(state, kind, events) {
  const s = state.ship;
  const prev = s.wing || '';
  const lv = s.wingLv || 0;
  if (prev === kind) {
    if (lv >= WING_MAX_LV) {
      state.score += WING_LV_SCORE;
      events.push({ type: 'drop', kind: kind, wing: true, full: true, score: WING_LV_SCORE, lv: lv });
      return;
    }
    s.wingLv = lv + 1;
    s.wingCd = 0;
    events.push({ type: 'drop', kind: kind, wing: true, lv: s.wingLv, up: true });
    return;
  }
  if (prev && s.wingLocked) {
    state.score += WING_LV_SCORE;
    events.push({
      type: 'drop',
      kind: kind,
      wing: true,
      locked: true,
      score: WING_LV_SCORE,
      lv: lv,
      keep: prev,
    });
    return;
  }
  s.wing = kind;
  s.wingLv = 1;
  s.wingCd = 0;
  events.push({ type: 'drop', kind: kind, wing: true, lv: 1, swap: true, from: prev });
}

// 点僚机栏：锁住 / 解锁。身上没僚机时没得锁
function toggleWingLock(state) {
  if (!state || state.over) return null;
  const s = state.ship;
  if (!s.wing) return null;
  s.wingLocked = !s.wingLocked;
  return { type: 'wingLock', locked: !!s.wingLocked, wing: s.wing };
}

// 四种道具全是「吃到即生效」：H 拉满护盾、S 立刻清屏，都不用点按钮
function applyDrop(state, kind, events) {
  const s = state.ship;
  const list = events || [];
  if (kind === 'P') {
    addPower(state, list);
  } else if (kind === 'X') {
    if (s.hp < s.maxHp) {
      s.hp += 1;
      list.push({ type: 'drop', kind: 'X', left: s.hp });
    } else {
      addDropScore(state, 'X', list);
    }
  } else if (kind === 'H') {
    shieldNow(state, list);
  } else if (kind === 'S') {
    bombNow(state, list);
  } else if (WING_DEFS[kind]) {
    applyWing(state, kind, list);
  }
}

function hurt(state, events) {
  const s = state.ship;
  s.hp -= 1;
  s.invulnUntil = state.time + AUTO_SHIELD_MS / 1000; // 受伤自动 3 秒护盾
  if (s.cols > 1) s.cols -= 1; // 受伤同步掉一列火力
  events.push({ type: 'hurt', left: s.hp, cols: s.cols, shield: AUTO_SHIELD_MS });
  explode(state, s.x, s.y, 'rgba(248,113,113,', 14);
  if (s.hp <= 0) {
    s.hp = 0;
    state.over = true;
    state.reason = 'down';
    events.push({ type: 'over' });
  }
}

function overlapsShip(state, e) {
  const s = state.ship;
  return Math.abs(e.x - s.x) < (e.w + s.w) / 2 - 3 && Math.abs(e.y - s.y) < (e.h + s.h) / 2 - 3;
}

// ---------- 主循环 ----------

function step(state, dtMs) {
  if (!state || state.over) return [];
  const events = [];
  const dt = Math.max(0, Math.min(50, Number(dtMs) || 0)) / 1000;
  if (!dt) return events;
  const random = state.rng;
  state.time += dt;

  // 难度台阶
  while (state.time >= state.nextWaveAt) {
    state.wave += 1;
    state.nextWaveAt += WAVE_MS / 1000;
    events.push({ type: 'wave', wave: state.wave });
  }

  // Boss 到场：提前 15 秒先喊一嗓子，到点再放出来
  if (!state.bossId) {
    if (!state.bossWarned && state.time >= state.nextBossAt - BOSS_WARN_MS / 1000) {
      state.bossWarned = true;
      events.push({ type: 'bossWarn', inMs: BOSS_WARN_MS, hp: state.nextBossHp });
    }
    if (state.time >= state.nextBossAt) spawnBoss(state, events);
  }

  // 自动开火：每列 0.25 秒一发，一起打出去
  state.fireCd -= dt;
  // 留一点容差：0.25 减若干次浮点 dt 不一定正好落到 0
  if (state.fireCd <= 1e-6) {
    shoot(state);
    state.fireCd = FIRE_MS / 1000;
  }

  // 僚机（W 激光 / Q 跟踪弹 / T 散弹）
  tickWing(state, dt, events);
  tickMissiles(state, dt, events);
  tickBeams(state, dt);

  // 刷敌
  state.spawnCd -= dt;
  if (state.spawnCd <= 0) spawnWave(state);

  // 我方子弹
  for (let i = state.bullets.length - 1; i >= 0; i--) {
    const b = state.bullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.y < -14 || b.x < -14 || b.x > state.W + 14) state.bullets.splice(i, 1);
  }

  // 敌机移动与开火
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    if (e.boss) {
      if (e.y < e.targetY) {
        e.y += e.vy * dt;
        if (e.y > e.targetY) e.y = e.targetY;
      } else {
        e.phase += dt * 0.55;
        e.x = state.W / 2 + Math.sin(e.phase) * Math.max(10, state.W / 2 - e.w / 2 - 12);
        e.y = e.targetY + Math.sin(e.phase * 1.7) * 8;
      }
      if (e.plan) tickBossPlan(state, e, dt);
      else {
        e.fireAt -= dt;
        if (e.fireAt <= 0 && e.y > 8) {
          startBossPlan(state, e);
          e.fireAt = 3;
        }
      }
    } else {
      e.y += e.vy * dt;
      if (e.sway) {
        e.phase += dt * 2.2;
        e.x = e.baseX + Math.sin(e.phase) * e.sway;
        if (e.x < e.w / 2 + 4) e.x = e.w / 2 + 4;
        if (e.x > state.W - e.w / 2 - 4) e.x = state.W - e.w / 2 - 4;
      }
      const def = ENEMY_TYPES[e.type];
      if (def && def.fire) {
        e.fireAt -= dt;
        if (e.fireAt <= 0 && e.y > 0) {
          enemyShootFan(state, e, def.shots, def.shots <= 1 ? 0 : 10 + def.shots * 4);
          e.fireAt = def.fire * (0.85 + random() * 0.3);
        }
      }
    }

    if (e.y - e.h / 2 > state.H + 24 && !e.boss) {
      state.enemies.splice(i, 1);
      continue;
    }

    // 撞机：扣一血；普通敌机一起炸掉，Boss 撞不动
    if (!isInvuln(state) && overlapsShip(state, e)) {
      hurt(state, events);
      if (!e.boss) {
        explode(state, e.x, e.y, 'rgba(248,113,113,', 12);
        state.enemies.splice(i, 1);
      }
      if (state.over) return events;
    }
  }

  // 敌弹
  for (let i = state.ebullets.length - 1; i >= 0; i--) {
    const b = state.ebullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.y > state.H + 16 || b.y < -24 || b.x < -24 || b.x > state.W + 24) {
      state.ebullets.splice(i, 1);
      continue;
    }
    const s = state.ship;
    if (Math.abs(b.x - s.x) < s.w / 2 + b.r && Math.abs(b.y - s.y) < s.h / 2 + b.r) {
      state.ebullets.splice(i, 1);
      if (!isInvuln(state)) {
        hurt(state, events);
        if (state.over) return events;
      }
    }
  }

  // 我方子弹打敌机
  for (let i = state.bullets.length - 1; i >= 0; i--) {
    const b = state.bullets[i];
    for (let k = state.enemies.length - 1; k >= 0; k--) {
      const e = state.enemies[k];
      if (Math.abs(b.x - e.x) > e.w / 2 + b.r) continue;
      if (Math.abs(b.y - e.y) > e.h / 2 + b.r) continue;
      state.bullets.splice(i, 1);
      if (damageEnemy(state, e, b.dmg || BULLET_DMG, events)) state.enemies.splice(k, 1);
      break;
    }
  }

  // 掉落
  for (let i = state.drops.length - 1; i >= 0; i--) {
    const d = state.drops[i];
    d.y += d.vy * dt;
    d.t += dt;
    if (d.y > state.H + 16) {
      state.drops.splice(i, 1);
      continue;
    }
    const s = state.ship;
    if (Math.abs(d.x - s.x) < s.w / 2 + d.r && Math.abs(d.y - s.y) < s.h / 2 + d.r) {
      applyDrop(state, d.kind, events);
      state.drops.splice(i, 1);
    }
  }

  // 粒子
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.96;
    p.vy *= 0.96;
  }

  return events;
}

function bossOf(state) {
  if (!state || !state.bossId) return null;
  for (let i = 0; i < state.enemies.length; i++) {
    if (state.enemies[i].id === state.bossId) return state.enemies[i];
  }
  return null;
}

function formatTime(seconds) {
  const total = Math.floor(seconds || 0);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' + s : s);
}

module.exports = {
  WORLD_W: WORLD_W,
  WORLD_H: WORLD_H,
  MIN_WORLD_H: MIN_WORLD_H,
  MAX_WORLD_H: MAX_WORLD_H,
  SHIP_W: SHIP_W,
  SHIP_H: SHIP_H,
  SHIP_START_Y: SHIP_START_Y,
  BULLET_SPEED: BULLET_SPEED,
  BULLET_DMG: BULLET_DMG,
  FIRE_MS: FIRE_MS,
  FIRE_PER_SEC: 1000 / FIRE_MS,
  MAX_COLS: MAX_COLS,
  COLS_ANGLE: COLS_ANGLE,
  COLS_PATTERN: COLS_PATTERN,
  SHIELD_MS: SHIELD_MS,
  SHIELD_FULL_TOL: SHIELD_FULL_TOL,
  AUTO_SHIELD_MS: AUTO_SHIELD_MS,
  BOMB_DMG: BOMB_DMG,
  WING_KINDS: WING_KINDS,
  WING_MAX_LV: WING_MAX_LV,
  WING_LV_SCORE: WING_LV_SCORE,
  WING_DEFS: WING_DEFS,
  LASER_MS: LASER_MS,
  LASER_DMG: LASER_DMG,
  LASER_OFFS: LASER_OFFS,
  HOMING_MS: HOMING_MS,
  HOMING_DMG: HOMING_DMG,
  HOMING_N: HOMING_N,
  SHOTGUN_MS: SHOTGUN_MS,
  SHOTGUN_DMG: SHOTGUN_DMG,
  SHOTGUN_DEG: SHOTGUN_DEG,
  SHOTGUN_SIDES: SHOTGUN_SIDES,
  SHOTGUN_OFFS: SHOTGUN_OFFS,
  FULL_SCORE: FULL_SCORE,
  WAVE_MS: WAVE_MS,
  BOSS_EVERY_MS: BOSS_EVERY_MS,
  BOSS_WARN_MS: BOSS_WARN_MS,
  BOSS_BASE_HP: BOSS_BASE_HP,
  BOSS_HP_STEP: BOSS_HP_STEP,
  BOSS_SCORE: BOSS_SCORE,
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  ENEMY_TYPES: ENEMY_TYPES,
  ENEMY_ORDER: ENEMY_ORDER,
  DROP_KINDS: DROP_KINDS,
  WAVE_TABLE: WAVE_TABLE,
  modeOf: modeOf,
  bossHpFor: bossHpFor,
  levelWeights: levelWeights,
  pickLevel: pickLevel,
  newGame: newGame,
  moveTo: moveTo,
  step: step,
  shoot: shoot,
  spawnEnemy: spawnEnemy,
  spawnWave: spawnWave,
  spawnBoss: spawnBoss,
  shieldNow: shieldNow,
  bombNow: bombNow,
  applyDrop: applyDrop,
  applyWing: applyWing,
  toggleWingLock: toggleWingLock,
  wingOf: wingOf,
  wingInterval: wingInterval,
  damageEnemy: damageEnemy,
  colsOf: colsOf,
  spreadDegOf: spreadDegOf,
  isInvuln: isInvuln,
  shieldLeft: shieldLeft,
  bossOf: bossOf,
  shipAlive: shipAlive,
  formatTime: formatTime,
};
