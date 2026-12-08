// 管道工：旋转管件，把左侧的水引到右侧出口。
//
// 棋盘先按「随机生成树」造一张全连通的管网（每个格子都至少接一条边），
// 所以一定存在一条从水源到出口的通路；然后把除水源外的每个格子随机转 0~3 下，
// 打乱成谜题。水源格固定不转，作为「水从这里进来」的锚点。
//
// 水用 BFS 从水源往外灌：相邻两格的接口必须互相对上才通。
// 出口格被灌到、并且它的东侧接口朝外，就算过关。
//
// 纯逻辑，不依赖 wx.*。

const N = 1;
const E = 2;
const S = 4;
const W = 8;
const DIRS = [N, E, S, W];

const MODES = {
  easy: {
    key: 'easy',
    name: '入门',
    badge: '5 × 4',
    label: '5 × 4 · 3 关',
    desc: '棋盘小、岔路少，先认清接口',
    meta: '3 关 · 从 5 × 4 起',
    cols: 5,
    rows: 4,
    levels: 3,
  },
  normal: {
    key: 'normal',
    name: '熟练',
    badge: '6 × 5',
    label: '6 × 5 · 3 关',
    desc: '六列五行的标准盘，三关连打',
    meta: '3 关 · 从 6 × 5 起',
    cols: 6,
    rows: 5,
    levels: 3,
  },
  hard: {
    key: 'hard',
    name: '大师',
    badge: '7 × 6',
    label: '7 × 6 · 4 关',
    desc: '更大的盘、四关连打，岔路更多',
    meta: '4 关 · 从 7 × 6 起',
    cols: 7,
    rows: 6,
    levels: 4,
  },
};

const MODE_ORDER = ['easy', 'normal', 'hard'];

function modeOf(key) {
  return MODES[key] || MODES.normal;
}

function rand(rng) {
  const fn = typeof rng === 'function' ? rng : Math.random;
  return fn();
}

function idx(s, x, y) {
  return y * s.cols + x;
}

// 顺时针转 k 次：北→东→南→西→北
function rotMask(mask, k) {
  let out = 0;
  for (let d = 0; d < 4; d++) {
    if (mask & DIRS[d]) out |= 1 << ((d + k) % 4);
  }
  return out;
}

function opposite(bit) {
  if (bit === N) return S;
  if (bit === S) return N;
  if (bit === E) return W;
  return E;
}

// 随机生成树（DFS 回溯），返回每个格子的连接掩码
function spanning(cols, rows, rng) {
  const total = cols * rows;
  const masks = new Array(total).fill(0);
  const seen = new Array(total).fill(false);
  const start = Math.floor(rand(rng) * total);
  const stack = [start];
  seen[start] = true;

  while (stack.length) {
    const cur = stack[stack.length - 1];
    const cx = cur % cols;
    const cy = Math.floor(cur / cols);
    const opts = [];
    if (cy > 0 && !seen[cur - cols]) opts.push({ to: cur - cols, bit: N, back: S });
    if (cx < cols - 1 && !seen[cur + 1]) opts.push({ to: cur + 1, bit: E, back: W });
    if (cy < rows - 1 && !seen[cur + cols]) opts.push({ to: cur + cols, bit: S, back: N });
    if (cx > 0 && !seen[cur - 1]) opts.push({ to: cur - 1, bit: W, back: E });
    if (!opts.length) {
      stack.pop();
      continue;
    }
    const pick = opts[Math.floor(rand(rng) * opts.length)];
    masks[cur] |= pick.bit;
    masks[pick.to] |= pick.back;
    seen[pick.to] = true;
    stack.push(pick.to);
  }
  return masks;
}

// 从水源 BFS，返回 { wet, wetCount, reachedSink }
function flow(s) {
  const wet = new Array(s.cols * s.rows).fill(false);
  const queue = [s.src];
  wet[s.src] = true;
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const cx = cur % s.cols;
    const cy = Math.floor(cur / s.cols);
    const m = s.masks[cur];
    // 逐方向看：本格有接口、邻居存在、邻居也有对向接口
    if ((m & N) && cy > 0) {
      const nb = cur - s.cols;
      if (!wet[nb] && s.masks[nb] & S) {
        wet[nb] = true;
        queue.push(nb);
      }
    }
    if ((m & E) && cx < s.cols - 1) {
      const nb = cur + 1;
      if (!wet[nb] && s.masks[nb] & W) {
        wet[nb] = true;
        queue.push(nb);
      }
    }
    if ((m & S) && cy < s.rows - 1) {
      const nb = cur + s.cols;
      if (!wet[nb] && s.masks[nb] & N) {
        wet[nb] = true;
        queue.push(nb);
      }
    }
    if ((m & W) && cx > 0) {
      const nb = cur - 1;
      if (!wet[nb] && s.masks[nb] & E) {
        wet[nb] = true;
        queue.push(nb);
      }
    }
  }
  let count = 0;
  for (let i = 0; i < wet.length; i++) if (wet[i]) count++;
  return { wet: wet, wetCount: count, reachedSink: wet[s.sink] && !!(s.masks[s.sink] & E) };
}

// 打乱：除水源外每格随机转 0~3 下，转到「已经通了」就再换一次
function scramble(s, rng) {
  for (let attempt = 0; attempt < 30; attempt++) {
    for (let i = 0; i < s.masks.length; i++) {
      s.masks[i] = s.base[i];
      s.rots[i] = 0;
    }
    for (let i = 0; i < s.masks.length; i++) {
      if (i === s.src) continue;
      const k = Math.floor(rand(rng) * 4);
      s.masks[i] = rotMask(s.base[i], k);
      s.rots[i] = k;
    }
    const f = flow(s);
    if (!f.reachedSink) return;
  }
}

function layoutBoard(s) {
  s.cells = [];
  const f = flow(s);
  s.wet = f.wet;
  for (let y = 0; y < s.rows; y++) {
    for (let x = 0; x < s.cols; x++) {
      const i = y * s.cols + x;
      const m = s.masks[i];
      s.cells.push({
        i: i,
        left: Math.round(s.padX + x * s.cell),
        top: Math.round(s.padY + y * s.cell),
        n: !!(m & N),
        e: !!(m & E),
        s: !!(m & S),
        w: !!(m & W),
        wet: !!s.wet[i],
        src: i === s.src,
        sink: i === s.sink,
        rots: s.rots[i],
      });
    }
  }
  s.wetCount = f.wetCount;
  s.solved = f.reachedSink;
}

function makeBoard(s, level) {
  s.level = level;
  s.base = spanning(s.cols, s.rows, s.rng);
  // 入口 / 出口：左侧中间进，右侧中间出
  const midY = Math.floor(s.rows / 2);
  s.src = midY * s.cols;
  s.sink = midY * s.cols + (s.cols - 1);
  s.base[s.src] |= W;
  s.base[s.sink] |= E;
  s.masks = s.base.slice();
  s.rots = new Array(s.base.length).fill(0);
  scramble(s, s.rng);
  s.steps = 0;
  s.phase = 'play';
  layoutBoard(s);
}

function newGame(modeKey, W, H, rng) {
  const mode = modeOf(modeKey);
  const w = Math.max(280, Math.round(W) || 667);
  const h = Math.max(200, Math.round(H) || 375);
  const cols = mode.cols;
  const rows = mode.rows;
  // 棋盘居中，留一点边
  const pad = 10;
  const cell = Math.floor(Math.min((w - pad * 2) / cols, (h - pad * 2) / rows));

  const s = {
    mode: mode.key,
    W: w,
    H: h,
    cols: cols,
    rows: rows,
    cell: cell,
    padX: Math.round((w - cell * cols) / 2),
    padY: Math.round((h - cell * rows) / 2),
    rng: typeof rng === 'function' ? rng : Math.random,
    levels: mode.levels,
    level: 0,
    steps: 0,
    phase: 'play',
    cells: [],
    masks: [],
    base: [],
    rots: [],
    wet: [],
    wetCount: 0,
    solved: false,
  };

  makeBoard(s, 1);
  return s;
}

// 点一格：转 90°，重新灌水。返回事件
function rotate(s, index, events) {
  const ev = events || [];
  if (!s || s.phase !== 'play') return ev;
  const i = Math.round(Number(index));
  if (!(i >= 0) || i >= s.masks.length) return ev;
  if (i === s.src) return ev; // 水源固定

  s.masks[i] = rotMask(s.masks[i], 1);
  s.rots[i] = (s.rots[i] + 1) % 4;
  s.steps += 1;
  layoutBoard(s);

  ev.push({ type: 'rotate', index: i, rots: s.rots[i] });
  if (s.solved) {
    s.phase = s.level >= s.levels ? 'won' : 'clear';
    ev.push({ type: 'solved', level: s.level, last: s.level >= s.levels });
  }
  return ev;
}

function nextLevel(s) {
  if (!s || s.phase !== 'clear') return false;
  if (s.level >= s.levels) return false;
  makeBoard(s, s.level + 1);
  return true;
}

// 提示：随机挑一格转错方向的（不在正确朝向上），返回它的下标；没有就 -1
function hintIndex(s) {
  if (!s) return -1;
  const cands = [];
  for (let i = 0; i < s.masks.length; i++) {
    if (i === s.src) continue;
    if (s.masks[i] !== s.base[i]) cands.push(i);
  }
  // 优先挑还没被水灌到的格子，纯随机太容易指到无关的岔路
  const dry = cands.filter(function (i) {
    return !s.wet[i];
  });
  const pool = dry.length ? dry : cands;
  if (!pool.length) return -1;
  return pool[Math.floor(rand(s.rng) * pool.length)];
}

function formatTime(ms) {
  const total = Math.floor((Number(ms) || 0) / 1000);
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return (m < 10 ? '0' + m : String(m)) + ':' + (sec < 10 ? '0' + sec : String(sec));
}

function statsOf(s, timeMs) {
  return {
    timeMs: Math.max(0, Math.round(Number(timeMs) || 0)),
    steps: s.steps,
    level: s.level,
    levels: s.levels,
    won: s.phase === 'won',
  };
}

module.exports = {
  N: N,
  E: E,
  S: S,
  W: W,
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  modeOf: modeOf,
  rotMask: rotMask,
  spanning: spanning,
  flow: flow,
  newGame: newGame,
  rotate: rotate,
  nextLevel: nextLevel,
  layoutBoard: layoutBoard,
  hintIndex: hintIndex,
  formatTime: formatTime,
  statsOf: statsOf,
};
