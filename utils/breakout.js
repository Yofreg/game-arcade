// 打砖块的纯逻辑：球、板、砖块的坐标与碰撞，全部不依赖 wx.*，方便无头测试。
//
// 坐标系就是「球场」自己的像素空间：左上角 (0,0)，右下角 (W,H)。
// 砖块 / 板 / 球半径都按 W、H 的比例算出来，所以 667×375 和 568×320
// 两档屏幕上，球飞完一颗球场高的时间是一样的，手感不会因为屏幕小而变快。
//
// 判定与渲染是同一个坐标系、同一个半径，所以「看着打到了」和「判定打到了」
// 永远是同一件事，不会出现视觉与判定对不上的情况。

const MODES = {
  easy: {
    key: 'easy',
    name: '轻松',
    badge: '8 × 4',
    meta: '3 条命',
    desc: '球最慢、板最宽，先熟悉手感',
    cols: 8,
    rows: 4,
    lives: 3,
    speed: 0.58,
    paddle: 0.24,
  },
  normal: {
    key: 'normal',
    name: '标准',
    badge: '9 × 5',
    meta: '3 条命',
    desc: '五行砖，球速与板宽都在中间',
    cols: 9,
    rows: 5,
    lives: 3,
    speed: 0.76,
    paddle: 0.19,
  },
  hard: {
    key: 'hard',
    name: '挑战',
    badge: '10 × 6',
    meta: '2 条命',
    desc: '六行砖、窄板，只有两条命',
    cols: 10,
    rows: 6,
    lives: 2,
    speed: 0.96,
    paddle: 0.155,
  },
};

const MODE_ORDER = ['easy', 'normal', 'hard'];

// 球撞板后最大的偏折角（弧度）。60° 时 vx 还占一半，不会出现贴着板横飞的情况。
const MAX_BOUNCE = 1.05;
// 最小偏折角（约 12.6°）：打在板正中时 rel 正好是 0，不兜一下就会退化成
// 「垂直上下无限弹」——既打不到砖也掉不下来，一局永远结束不了。
const MIN_BOUNCE = 0.22;
// 每块砖的分值 / 清空一层的奖励
const BRICK_SCORE = 10;
const LEVEL_SCORE = 100;
// 单次推进的上限：切后台再回来时，dt 可能是几万毫秒，直接积分会让球瞬移穿过所有砖
const MAX_STEP_MS = 80;
// 子步长：球速最快时每帧也要走上十来个像素，按 4ms 切片才不会穿过 2px 的砖缝
const SUB_STEP_MS = 4;

function clamp(v, lo, hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

function rand(rng) {
  const fn = typeof rng === 'function' ? rng : Math.random;
  return fn();
}

// 宫格这类「按行归一化」的颜色档：不管多少行，都分成 5 档
function toneOf(row, rows) {
  return Math.min(4, Math.floor((row * 5) / Math.max(1, rows)));
}

// 摆一层新砖。关卡越高行数越多，但最多 8 行——再多就顶到球刚出手的位置了。
function layoutRound(s, rows) {
  const W = s.W;
  const H = s.H;
  const cols = s.cols;
  const topPad = Math.round(H * 0.06);
  const brickW = W / cols;
  // 行数多时自动压低砖块高度，保证整片砖墙不超过球场高度的 42%
  const byRow = Math.floor((H * 0.42) / Math.max(1, rows)) - 2;
  const brickH = Math.max(7, Math.min(Math.round(H * 0.052), byRow));
  const gap = 2;

  s.bricks = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      s.bricks.push({
        i: s.bricks.length,
        x: Math.round(c * brickW + gap / 2),
        y: Math.round(topPad + r * (brickH + gap)),
        w: Math.max(4, Math.round(brickW) - gap),
        h: brickH,
        row: r,
        tone: toneOf(r, rows),
        alive: true,
      });
    }
  }
  s.rows = rows;
  s.brickTotal = s.bricks.length;
  s.bricksLeft = s.bricks.length;
  s.brickW = Math.round(brickW);
  s.brickH = brickH;
}

function resetBall(s) {
  s.ballX = s.paddleX;
  s.ballY = s.paddleY - s.r - 1;
  s.vx = 0;
  s.vy = 0;
  s.launched = false;
}

// 每关加速的上限：不封顶的话几十关之后单帧位移会大过砖块厚度，判定会变糊
const MAX_SPEED_RATIO = 2.2;

function ballSpeed(s) {
  return s.baseSpeed * Math.min(MAX_SPEED_RATIO, 1 + 0.05 * (s.level - 1));
}

function newGame(modeKey, W, H) {
  const key = MODES[modeKey] ? modeKey : 'normal';
  const mode = MODES[key];
  const w = Math.max(200, Math.round(W) || 560);
  const h = Math.max(160, Math.round(H) || 300);

  const s = {
    mode: key,
    W: w,
    H: h,
    cols: mode.cols,
    lives: mode.lives,
    maxLives: mode.lives,
    score: 0,
    level: 1,
    over: false,
    launched: false,
    paused: false,
  };

  s.r = Math.max(4, Math.round(h * 0.017));
  s.paddleW = Math.round(w * mode.paddle);
  s.paddleH = Math.max(7, Math.round(h * 0.032));
  s.paddleY = h - s.paddleH - Math.round(h * 0.05);
  s.paddleX = w / 2;
  s.baseSpeed = mode.speed * h;

  layoutRound(s, mode.rows);
  resetBall(s);
  return s;
}

// 开始/继续：把球从板上发出去，角度在 ±(16°~30°) 之间随机
function launch(s, rng) {
  if (s.over || s.launched) return false;
  const sp = ballSpeed(s);
  const sign = rand(rng) < 0.5 ? -1 : 1;
  const angle = (0.28 + rand(rng) * 0.24) * sign;
  s.vx = Math.sin(angle) * sp;
  s.vy = -Math.cos(angle) * sp;
  s.launched = true;
  return true;
}

function movePaddle(s, x) {
  const half = s.paddleW / 2;
  s.paddleX = clamp(Number(x) || 0, half, s.W - half);
  // 还没发球时，球跟着板走，玩家能自由调整起始位置
  if (!s.launched) s.ballX = s.paddleX;
}

// 球心到砖块矩形的最近点，用来做「圆 - 矩形」碰撞
function hitBrick(s) {
  const r = s.r;
  let best = -1;
  let bestDist = Infinity;
  for (let i = 0; i < s.bricks.length; i++) {
    const b = s.bricks[i];
    if (!b.alive) continue;
    // 先做包围盒预筛，绝大多数砖块一行代码就跳过了
    if (s.ballY + r < b.y || s.ballY - r > b.y + b.h) continue;
    if (s.ballX + r < b.x || s.ballX - r > b.x + b.w) continue;
    const cx = clamp(s.ballX, b.x, b.x + b.w);
    const cy = clamp(s.ballY, b.y, b.y + b.h);
    const dx = s.ballX - cx;
    const dy = s.ballY - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 <= r * r && d2 < bestDist) {
      bestDist = d2;
      best = i;
    }
  }
  return best;
}

// 按「穿透较浅的那个轴」反弹，并把球推到砖块外面，避免下一帧继续命中同一块。
// 推出的方向必须看**反弹之后**的速度：球心正好落在砖块中心时，
// 单看球心相对砖块中心的位置根本分不出该往哪边推，推错了会被塞进隔壁那块砖。
function bounceOff(s, b) {
  const r = s.r;
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const ox = b.w / 2 + r - Math.abs(s.ballX - cx);
  const oy = b.h / 2 + r - Math.abs(s.ballY - cy);
  if (ox < oy) {
    s.vx = -s.vx;
    s.ballX = s.vx > 0 ? b.x + b.w + r : b.x - r;
  } else {
    s.vy = -s.vy;
    s.ballY = s.vy > 0 ? b.y + b.h + r : b.y - r;
  }
}

function loseLife(s, events) {
  s.lives -= 1;
  events.push({ type: 'lost', lives: s.lives });
  if (s.lives <= 0) {
    s.over = true;
    events.push({ type: 'over' });
    return;
  }
  resetBall(s);
}

function nextLevel(s, events) {
  s.score += LEVEL_SCORE;
  s.level += 1;
  // 每两关加一行砖，封顶 8 行
  const rows = Math.min(8, MODES[s.mode].rows + Math.floor((s.level - 1) / 2));
  layoutRound(s, rows);
  resetBall(s);
  events.push({ type: 'level', level: s.level });
}

function substep(s, dt, events) {
  s.ballX += s.vx * dt;
  s.ballY += s.vy * dt;

  const r = s.r;

  // 左右墙
  if (s.ballX - r < 0) {
    s.ballX = r;
    s.vx = Math.abs(s.vx);
    events.push({ type: 'wall' });
  } else if (s.ballX + r > s.W) {
    s.ballX = s.W - r;
    s.vx = -Math.abs(s.vx);
    events.push({ type: 'wall' });
  }

  // 顶墙
  if (s.ballY - r < 0) {
    s.ballY = r;
    s.vy = Math.abs(s.vy);
    events.push({ type: 'wall' });
  }

  // 板：只在向下飞的时候接，否则从下方穿过板也会被弹开
  if (s.vy > 0 && s.ballY + r >= s.paddleY && s.ballY - r <= s.paddleY + s.paddleH) {
    const half = s.paddleW / 2;
    if (s.ballX + r >= s.paddleX - half && s.ballX - r <= s.paddleX + half) {
      const rel = clamp((s.ballX - s.paddleX) / half, -1, 1);
      let angle = rel * MAX_BOUNCE;
      if (Math.abs(angle) < MIN_BOUNCE) angle = rel < 0 ? -MIN_BOUNCE : MIN_BOUNCE;
      const sp = ballSpeed(s);
      s.vx = Math.sin(angle) * sp;
      s.vy = -Math.cos(angle) * sp;
      s.ballY = s.paddleY - r - 0.5;
      events.push({ type: 'paddle' });
    }
  }

  // 砖块
  const idx = hitBrick(s);
  if (idx >= 0) {
    const b = s.bricks[idx];
    b.alive = false;
    s.bricksLeft -= 1;
    s.score += BRICK_SCORE;
    bounceOff(s, b);
    events.push({ type: 'brick', index: idx, left: s.bricksLeft });
    if (s.bricksLeft <= 0) {
      nextLevel(s, events);
      return;
    }
  }

  // 掉出底部
  if (s.ballY - r > s.H) {
    loseLife(s, events);
  }
}

// 推进 dtMs 毫秒；返回这一帧发生的事件，页面据此更新分数 / 砖块 / 弹窗
function step(s, dtMs) {
  const events = [];
  if (!s || s.over || !s.launched) return events;
  let left = clamp(Number(dtMs) || 0, 0, MAX_STEP_MS);
  while (left > 0.001 && !s.over) {
    const slice = Math.min(SUB_STEP_MS, left);
    left -= slice;
    substep(s, slice / 1000, events);
  }
  return events;
}

function progress(s) {
  if (!s || !s.brickTotal) return 1;
  return clamp(1 - s.bricksLeft / s.brickTotal, 0, 1);
}

function modeOf(mode) {
  return MODES[mode] || MODES.normal;
}

function formatTime(ms) {
  const total = Math.floor((Number(ms) || 0) / 1000);
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return (m < 10 ? '0' + m : String(m)) + ':' + (sec < 10 ? '0' + sec : String(sec));
}

module.exports = {
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  MAX_BOUNCE: MAX_BOUNCE,
  BRICK_SCORE: BRICK_SCORE,
  LEVEL_SCORE: LEVEL_SCORE,
  newGame: newGame,
  launch: launch,
  movePaddle: movePaddle,
  step: step,
  resetBall: resetBall,
  ballSpeed: ballSpeed,
  progress: progress,
  modeOf: modeOf,
  formatTime: formatTime,
  toneOf: toneOf,
};
