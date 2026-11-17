const C = require('../../../utils/columns.js');
const Rank = require('../../../utils/columnsRank.js');
const Safe = require('../../../utils/safe.js');

const MODE_NAMES = {
  classic: '经典模式',
  fun: '娱乐模式',
  crazy: '疯狂模式',
};

const ROWS = C.ROWS;
const COLS = C.COLS;
// 「下一个」预览里每颗宝石的边长
const NEXT_UNIT = 20;
// 与首页可选速度保持一致
const SPEED_VALUES = [1, 1.2, 1.5, 2];

function pad2(n) {
  return n < 10 ? '0' + n : '' + n;
}

function formatTime(ms) {
  const total = Math.floor(ms / 1000);
  return pad2(Math.floor(total / 60)) + ':' + pad2(total % 60);
}

// 单颗宝石画成圆（和俄罗斯方块的方块形态区分开）；落地的一组成一粒胶囊，
// 见下面的 drawCapsule
// 七彩停靠点直接取核心模块的配色表：换配色只改 utils/columns.js 一处，
// 否则这里会悄悄留一套旧色（彩虹球跟普通球对不上）
const RAINBOW_STOPS = C.RAINBOW_STOPS;

function drawGem(ctx, x, y, size, value) {
  const cx = x + size / 2;
  const cy = y + size / 2;
  const r = Math.max(2, size * 0.42);
  const rainbow = C.isRainbow(value);

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  if (rainbow) {
    // 彩虹球：斜向线性渐变拼七色（比 conic-gradient 稳，各端 WebView 都认）
    // 拿不到渐变对象时退回兜底色，别让一颗宝石把整局画崩
    let grad = null;
    if (typeof ctx.createLinearGradient === 'function') {
      grad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    }
    if (grad && typeof grad.addColorStop === 'function') {
      for (let i = 0; i < RAINBOW_STOPS.length; i++) {
        grad.addColorStop(i / (RAINBOW_STOPS.length - 1), RAINBOW_STOPS[i]);
      }
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = C.gemColor(value);
    }
  } else {
    ctx.fillStyle = C.gemColor(value);
  }
  ctx.fill();

  // 左上高光
  ctx.beginPath();
  ctx.arc(cx - r * 0.3, cy - r * 0.32, r * 0.34, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fill();

  // 描边压暗，颗颗分明；彩虹改用亮边，跟普通宝石区分开
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = rainbow ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.30)';
  ctx.lineWidth = rainbow ? 1.5 : 1;
  ctx.stroke();
}

// 圆角矩形路径（Canvas 2D 的 roundRect 不是所有基础库都有，手画）
function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

// ---------- 胶囊：一组两颗画成一粒 ----------
//
// 两颗一组的宝石不再是两个独立的圆，而是一粒胶囊：外轮廓是一个长圆角矩形，
// 左右（上下）各一半是各自颜色，中间一条接缝，再沿长轴打一条柔光。
// 这样一眼就能看出「它们是一组」，落地后一侧被托住、另一侧悬着时也不会看着奇怪。

const CAPSULE_PAD = 0.08;

// 一颗（半粒）的填充色；彩虹走七色渐变，拿不到渐变对象就退回兜底色
function gemFill(ctx, x, y, w, h, value) {
  if (C.isRainbow(value) && typeof ctx.createLinearGradient === 'function') {
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    if (grad && typeof grad.addColorStop === 'function') {
      for (let i = 0; i < RAINBOW_STOPS.length; i++) {
        grad.addColorStop(i / (RAINBOW_STOPS.length - 1), RAINBOW_STOPS[i]);
      }
      return grad;
    }
  }
  return C.gemColor(value);
}

// 沿长轴的柔光：靠里亮、靠外透
function glossFill(ctx, x, y, w, h, vertical) {
  const solid = 'rgba(255,255,255,0.28)';
  if (typeof ctx.createLinearGradient !== 'function') return solid;
  const g = vertical
    ? ctx.createLinearGradient(x, y, x + w, y)
    : ctx.createLinearGradient(x, y, x, y + h);
  if (!g || typeof g.addColorStop !== 'function') return solid;
  g.addColorStop(0, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.20)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  return g;
}

// 两颗的几何：只有横着或竖着相邻才算一组，其余返回 null
function capsuleGeom(cells, size) {
  if (!cells || cells.length !== 2) return null;
  const a = cells[0];
  const b = cells[1];
  const vertical = a.x === b.x && Math.abs(a.y - b.y) === 1;
  const horizontal = a.y === b.y && Math.abs(a.x - b.x) === 1;
  if (!vertical && !horizontal) return null;

  // first = 上 / 左那颗，second = 下 / 右那颗
  const first = (vertical ? a.y < b.y : a.x < b.x) ? a : b;
  const second = first === a ? b : a;

  const pad = Math.max(1, size * CAPSULE_PAD);
  const x0 = Math.min(a.x, b.x);
  const y0 = Math.min(a.y, b.y);
  const bw = (horizontal ? size * 2 : size) - pad * 2;
  const bh = (vertical ? size * 2 : size) - pad * 2;

  return {
    vertical: vertical,
    first: first,
    second: second,
    x: x0 * size + pad,
    y: y0 * size + pad,
    w: bw,
    h: bh,
    r: Math.min(bw, bh) / 2,
  };
}

function drawCapsule(ctx, cells, size) {
  const g = capsuleGeom(cells, size);
  if (!g) return false;
  // 兜底：拿不到有效颜色值（比如上层只传了坐标）就别硬画 —— 透明填充会让整粒
  // 在深色底上「消失」，这时返回 false，调用方改成逐颗画圆
  if (!C.gemName(g.first.color) || !C.gemName(g.second.color)) return false;
  const rainbow = C.isRainbow(g.first.color) || C.isRainbow(g.second.color);

  roundRectPath(ctx, g.x, g.y, g.w, g.h, g.r);
  ctx.save();
  ctx.clip();

  // 先整粒铺前半颗的颜色，再把后半颗盖上去
  ctx.fillStyle = gemFill(ctx, g.x, g.y, g.w, g.h, g.first.color);
  ctx.fillRect(g.x, g.y, g.w, g.h);
  if (g.vertical) {
    ctx.fillStyle = gemFill(ctx, g.x, g.y + g.h / 2, g.w, g.h / 2, g.second.color);
    ctx.fillRect(g.x, g.y + g.h / 2, g.w, g.h / 2 + 1);
  } else {
    ctx.fillStyle = gemFill(ctx, g.x + g.w / 2, g.y, g.w / 2, g.h, g.second.color);
    ctx.fillRect(g.x + g.w / 2, g.y, g.w / 2 + 1, g.h);
  }

  // 接缝：同色的两颗也能看出是两颗
  ctx.beginPath();
  if (g.vertical) {
    ctx.moveTo(g.x + 1, g.y + g.h / 2);
    ctx.lineTo(g.x + g.w - 1, g.y + g.h / 2);
  } else {
    ctx.moveTo(g.x + g.w / 2, g.y + 1);
    ctx.lineTo(g.x + g.w / 2, g.y + g.h - 1);
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.2)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 高光：一条贴在左上侧的长条，比原来每颗一个小圆点更像胶囊
  let hx, hy, hw, hh;
  if (g.vertical) {
    hw = Math.max(2, g.w * 0.3);
    hh = Math.max(4, g.h * 0.84);
    hx = g.x + g.w * 0.13;
    hy = g.y + g.h * 0.08;
  } else {
    hw = Math.max(4, g.w * 0.88);
    hh = Math.max(2, g.h * 0.3);
    hx = g.x + g.w * 0.06;
    hy = g.y + g.h * 0.13;
  }
  roundRectPath(ctx, hx, hy, hw, hh, Math.min(hw, hh) / 2);
  ctx.fillStyle = glossFill(ctx, hx, hy, hw, hh, g.vertical);
  ctx.fill();
  ctx.restore();

  // 外壳描边：彩虹用亮边，和普通宝石区分开
  roundRectPath(ctx, g.x, g.y, g.w, g.h, g.r);
  ctx.strokeStyle = rainbow ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.34)';
  ctx.lineWidth = rainbow ? 1.5 : 1;
  ctx.stroke();
  return true;
}

// 落点虚影：同样是胶囊轮廓，只是淡
function drawGhostCapsule(ctx, cells, size) {
  const g = capsuleGeom(cells, size);
  if (!g) return;
  ctx.save();
  ctx.globalAlpha = 0.45;
  roundRectPath(ctx, g.x, g.y, g.w, g.h, g.r);
  ctx.strokeStyle = C.gemName(g.first.color)
    ? gemFill(ctx, g.x, g.y, g.w, g.h, g.first.color)
    : 'rgba(190,205,240,0.9)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

// 疯狂模式的石块：灰色岩块 + 顶部亮面 + 两颗石斑，一眼看出「不是宝石」
function drawWall(ctx, x, y, size) {
  const pad = Math.max(1, size * 0.06);
  const w = size - pad * 2;
  const r = Math.max(1.5, size * 0.18);

  roundRectPath(ctx, x + pad, y + pad, w, w, r);
  ctx.fillStyle = '#6b7488';
  ctx.fill();

  // 顶部亮面
  ctx.save();
  roundRectPath(ctx, x + pad, y + pad, w, w, r);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(x + pad, y + pad, w, Math.max(1, w * 0.38));
  ctx.restore();

  // 描边
  roundRectPath(ctx, x + pad, y + pad, w, w, r);
  ctx.strokeStyle = 'rgba(12,16,28,0.75)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 石斑
  ctx.fillStyle = 'rgba(28,34,50,0.38)';
  ctx.beginPath();
  ctx.arc(x + pad + w * 0.34, y + pad + w * 0.64, Math.max(0.6, w * 0.09), 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + pad + w * 0.66, y + pad + w * 0.7, Math.max(0.5, w * 0.07), 0, Math.PI * 2);
  ctx.fill();
}

Page({
  data: {
    mode: 'classic',
    modeName: '经典模式',
    modeHint: '',
    capRight: 100,
    narrow: false,
    speed: 1,
    speedText: '1.0',
    score: 0,
    gems: 0,
    comboText: '',
    // 加倍色：名字 / 色值 / 距离换色的剩余时间
    bonusName: '',
    bonusHex: '',
    bonusLeft: '03:00',
    timeText: '00:00',
    stageFactor: '1.00',
    intervalText: '1000',
    boardW: 0,
    boardH: 0,
    nextCells: [],
    nextW: NEXT_UNIT,
    nextH: NEXT_UNIT * 2,
    hardGlyph: '↓',
    hardCap: '直落到底',
    paused: false,
    over: false,
    overTip: '',
    best: 0,
    finalScore: 0,
    finalGems: 0,
    finalChain: 0,
    finalBonus: 0,
    finalTime: '00:00',
    isNewBest: false,
    rankText: '',
    canvasReady: false,
    saving: false,
    saveTip: '',
    exitOpen: false,
    exitSaving: false,
  },

  onLoad(query) {
    const wanted = query && query.mode;
    const mode = MODE_NAMES[wanted] ? wanted : 'classic';
    let speed = Number(query && query.speed);
    if (SPEED_VALUES.indexOf(speed) < 0) speed = 1;

    this.mode = mode;
    this.speed = speed;
    this.board = C.newBoard();
    this.cellSize = 12;
    this.boardW = 0;
    this.boardH = 0;
    this.score = 0;
    this.gems = 0;
    this.maxChain = 0;
    this.elapsed = 0;
    this.acc = 0;
    this.hudAcc = 0;
    this.lastTs = 0;
    this.paused = false;
    this.over = false;
    this.boost = false;
    this.running = false;
    this.needDraw = true;
    this.piece = null;
    this.next = null;
    this.px = 0;
    this.py = 0;
    this.canvas = null;
    this.ctx = null;
    this.comboTimer = null;
    // 加倍色：本区间的颜色值 / 已经进入第几个区间 / 本局靠加倍色多拿的分
    this.bonusColor = 0;
    this.bonusIndex = 0;
    this.bonusScore = 0;

    let dpr = 2;
    try {
      const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      dpr = info.pixelRatio || 2;
    } catch (err) {
      dpr = 2;
    }
    this.dpr = dpr;
    this.frameBound = this.frame.bind(this);

    const cap = Safe.capsule();
    this.setData({
      mode: mode,
      modeName: MODE_NAMES[mode],
      modeHint: mode === 'fun' ? '开局两行' : mode === 'crazy' ? '10 块石头' : '',
      speed: speed,
      speedText: speed.toFixed(1),
      // 右上角胶囊避让；窄屏再收起次要标签
      capRight: cap.padRight,
      narrow: cap.width < 620,
    });
  },

  onReady() {
    this.measureStage();
  },

  measureStage() {
    wx.createSelectorQuery()
      .in(this)
      .select('.stage')
      .boundingClientRect((rect) => {
        let stageW = rect && rect.width ? rect.width : 0;
        let stageH = rect && rect.height ? rect.height : 0;
        if (!stageW || !stageH) {
          let winW = 667;
          let winH = 375;
          try {
            const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
            winW = info.windowWidth || winW;
            winH = info.windowHeight || winH;
          } catch (err) {
            /* 使用默认值 */
          }
          stageW = winW - 24;
          stageH = winH - 60;
        }
        // 12 列 × 20 行，取长宽都不溢出的最小格宽
        const cell = Math.max(7, Math.floor(Math.min((stageW - 6) / COLS, (stageH - 8) / ROWS)));
        this.cellSize = cell;
        this.boardW = cell * COLS;
        this.boardH = cell * ROWS;
        this.setData({ boardW: this.boardW, boardH: this.boardH }, () => {
          this.initCanvas();
        });
      })
      .exec();
  },

  initCanvas() {
    wx.createSelectorQuery()
      .in(this)
      .select('#board')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res || !res[0] || !res[0].node) {
          this.setData({ canvasReady: false });
          return;
        }
        const canvas = res[0].node;
        const ctx = canvas.getContext('2d');
        canvas.width = this.boardW * this.dpr;
        canvas.height = this.boardH * this.dpr;
        ctx.scale(this.dpr, this.dpr);
        this.canvas = canvas;
        this.ctx = ctx;
        this.setData({ canvasReady: true });
        this.running = true;
        this.resetGame();
        this.frameBound = this.frame.bind(this);
        this.canvas.requestAnimationFrame(this.frameBound);
      });
  },

  // ---------- 游戏流程 ----------

  resetGame() {
    this.board = C.newBoard();
    // 娱乐模式：最下面两行（24 格）整行铺满随机宝石
    if (this.mode === 'fun') C.fillFunRows(this.board);
    // 疯狂模式：底部 10 行里随机撒 10 块不可消的石头
    if (this.mode === 'crazy') C.fillCrazyBoard(this.board);
    this.score = 0;
    this.gems = 0;
    this.maxChain = 0;
    this.elapsed = 0;
    this.acc = 0;
    this.hudAcc = 0;
    this.lastTs = 0;
    this.over = false;
    this.paused = false;
    this.boost = false;
    this.piece = null;
    this.next = C.randomPair();
    this.spawn();
    this.needDraw = true;
    this.clearCombo();
    this.setData({
      over: false,
      paused: false,
      overTip: '',
      score: 0,
      gems: 0,
      comboText: '',
      timeText: '00:00',
      stageFactor: '1.00',
      intervalText: String(Math.round(this.interval())),
      isNewBest: false,
      rankText: '',
      saving: false,
      saveTip: '',
      exitOpen: false,
      exitSaving: false,
    });

    // 第一轮的加倍色也要抽：开局 3 分钟内就有一个颜色是双倍的
    this.bonusColor = 0;
    this.bonusIndex = 0;
    this.bonusScore = 0;
    this.rollBonus(0, true);
  },

  spawn() {
    this.piece = this.next || C.randomPair();
    this.next = C.randomPair();
    this.px = C.spawnX(this.piece);
    this.py = C.spawnY();
    this.acc = 0;
    this.updateNextPreview(this.next);
    this.needDraw = true;
    if (C.collide(this.board, this.piece, this.px, this.py)) {
      this.gameOver('stacked');
    }
  },

  tick() {
    if (!this.piece || this.over) return;
    this.needDraw = true;
    if (!C.collide(this.board, this.piece, this.px, this.py + 1)) {
      this.py++;
    } else {
      this.lock();
    }
  },

  // 落地：写进棋盘 → 补位 + 反复消除（可连锁），加倍色参与计分
  lock() {
    const locked = C.lockPiece(this.board, this.piece, this.px, this.py);
    const result = C.resolve(this.board, this.bonusColor);
    this.piece = null;
    this.needDraw = true;

    if (result.gems > 0) {
      this.gems += result.gems;
      this.score += result.score;
      this.bonusScore += result.bonusScore;
      if (result.chain > this.maxChain) this.maxChain = result.chain;
      // 连锁 / 双倍共用顶部那一条提示：同时发生就并成一句
      const parts = [];
      if (result.chain >= 2) parts.push('连锁 ×' + result.chain);
      if (result.bonusScore > 0) parts.push('双倍 +' + result.bonusScore);
      if (parts.length) this.flashText(parts.join(' · '));
    }

    if (locked.overflow) {
      this.gameOver('stacked');
      return;
    }
    this.spawn();
  },

  // 顶部提示：连锁 / 双倍 / 换加倍色共用同一个位置，后来的顶掉前面的
  flashText(text, ms) {
    this.setData({ comboText: text });
    if (this.comboTimer) clearTimeout(this.comboTimer);
    this.comboTimer = setTimeout(() => {
      this.comboTimer = null;
      this.setData({ comboText: '' });
    }, ms || 1200);
  },

  flashCombo(chain) {
    this.flashText('连锁 ×' + chain);
  },

  // 换成另一种加倍色（每 3 分钟一次）；index 是本局第几个区间，silent 用于开局第一轮
  rollBonus(index, silent) {
    const prev = this.bonusColor;
    this.bonusIndex = index == null ? C.bonusPeriodIndex(this.elapsed) : index;
    this.bonusColor = C.pickBonusColor(Math.random, prev);
    this.updateHud();
    if (!silent) this.flashText('加倍色 → ' + C.gemName(this.bonusColor), 1500);
  },

  // 底部顶起一行（每 3 分钟一次）：棋盘整体上抬，正在下落的这一组也跟着抬
  // 返回 true = 顶起来了；false = 顶部被挤爆，本局已经结束
  riseBoard() {
    const res = C.riseBoard(this.board);
    this.needDraw = true;
    if (res.overflow) {
      this.gameOver('topped');
      return false;
    }
    if (this.piece) {
      // 盘面整体上升了几行，半空中的这一组也同步上抬，否则会跟棋盘错位
      this.py -= res.rows;
      let guard = 0;
      while (C.collide(this.board, this.piece, this.px, this.py) && guard < 4) {
        this.py--;
        guard++;
      }
      if (C.collide(this.board, this.piece, this.px, this.py)) {
        this.gameOver('topped');
        return false;
      }
    }
    return true;
  },

  // 每满 3 分钟：顶起一行 + 换一种加倍色（同一时刻发生，提示并成一句）
  onPeriod(index) {
    if (!this.riseBoard()) return;
    this.rollBonus(index, true);
    this.flashText('顶起 1 行 · 加倍色 → ' + C.gemName(this.bonusColor), 1800);
  },

  clearCombo() {
    if (this.comboTimer) {
      clearTimeout(this.comboTimer);
      this.comboTimer = null;
    }
  },

  // reason: 'topped' = 被每 3 分钟的顶行挤爆，'stacked' = 堆到出生点
  gameOver(reason) {
    if (this.over) return;
    this.over = true;
    this.piece = null;
    this.needDraw = true;
    this.stopRepeat();
    this.stopBoost();
    this.clearCombo();
    const bestInfo = this.saveBest();
    const tip =
      reason === 'topped' ? '盘面被顶出棋盘' : reason === 'stacked' ? '宝石堆到了出生点' : '';
    // 成绩不自动入库，等玩家在弹窗里确认后再写排行榜
    this.setData({
      over: true,
      overTip: tip,
      comboText: '',
      finalScore: this.score,
      finalGems: this.gems,
      finalChain: this.maxChain,
      finalBonus: this.bonusScore,
      finalTime: formatTime(this.elapsed),
      best: bestInfo.best,
      isNewBest: this.score > bestInfo.prev && this.score > 0,
      rankText: '',
      saving: false,
      saveTip: '',
      exitOpen: false,
    });
  },

  // ---------- 成绩保存与退出 ----------

  buildRecord() {
    return {
      score: this.score,
      timeMs: Math.round(this.elapsed),
      speed: this.speed,
      at: Date.now(),
    };
  },

  hasProgress() {
    return this.score > 0 || this.elapsed > 3000;
  },

  requestExit() {
    this.stopRepeat();
    this.stopBoost();
    if (this.over || !this.hasProgress()) {
      this.leavePage();
      return;
    }
    this.paused = true;
    this.lastTs = 0;
    this.needDraw = true;
    this.setData({ paused: true, exitOpen: true, exitSaving: false, saveTip: '' });
  },

  leavePage() {
    this.running = false;
    this.stopRepeat();
    this.clearCombo();
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/columns/index/index' });
      },
    });
  },

  handleSaved(res, done) {
    let title = '';
    if (res && res.source === 'cloud') {
      title = res.rank > 0 ? '已存入云端 · 第 ' + res.rank + ' 名' : '已存入云端排行榜';
    } else if (res && res.source === 'local') {
      title = res.rank > 0 ? '已存本机 · 第 ' + res.rank + ' 名' : '已存到本机';
    } else {
      title = '0 分不入榜';
    }
    this.setData({ saveTip: title });
    wx.showToast({ title: title, icon: 'none', duration: 1400 });
    if (typeof done !== 'function') return;
    setTimeout(done, 700);
  },

  handleSaveFail() {
    this.saving = false;
    this.exitSaving = false;
    this.setData({ saving: false, exitSaving: false, saveTip: '保存失败，请重试' });
    wx.showToast({ title: '保存失败，请重试', icon: 'none' });
  },

  onSaveAndExit() {
    if (this.saving) return;
    this.saving = true;
    this.setData({ saving: true, saveTip: '正在保存…' });
    const self = this;
    Rank.addRecord(this.mode, this.buildRecord())
      .then(function (res) {
        self.saving = false;
        self.setData({ saving: false });
        self.handleSaved(res, function () {
          self.leavePage();
        });
      })
      .catch(function () {
        self.handleSaveFail();
      });
  },

  onDiscardAndExit() {
    this.leavePage();
  },

  onReplay() {
    this.resetGame();
  },

  onExitSave() {
    if (this.exitSaving) return;
    this.exitSaving = true;
    this.setData({ exitSaving: true, saveTip: '正在保存…' });
    const self = this;
    Rank.addRecord(this.mode, this.buildRecord())
      .then(function (res) {
        self.exitSaving = false;
        self.setData({ exitSaving: false });
        self.handleSaved(res, function () {
          self.leavePage();
        });
      })
      .catch(function () {
        self.handleSaveFail();
      });
  },

  onExitDiscard() {
    this.leavePage();
  },

  onExitCancel() {
    this.setData({ exitOpen: false, saveTip: '' });
    this.resumeGame();
  },

  saveBest() {
    const key = 'columns_best_v1_' + this.mode + '_' + this.speed;
    let prev = 0;
    try {
      prev = Number(wx.getStorageSync(key) || 0);
    } catch (err) {
      prev = 0;
    }
    const best = Math.max(prev, this.score);
    if (this.score > prev) {
      try {
        wx.setStorageSync(key, this.score);
      } catch (err) {
        /* 忽略存储失败 */
      }
    }
    return { prev: prev, best: best };
  },

  // ---------- 速度：与俄罗斯方块同一套曲线 ----------

  tier() {
    return C.stageTier(this.elapsed);
  },

  interval() {
    return C.dropInterval(this.tier(), this.speed, this.boost);
  },

  updateHud() {
    this.setData({
      score: this.score,
      gems: this.gems,
      timeText: formatTime(this.elapsed),
      stageFactor: C.stageFactor(this.tier()).toFixed(2),
      intervalText: String(Math.round(this.interval())),
      bonusName: this.bonusColor ? C.gemName(this.bonusColor) : '',
      bonusHex: this.bonusColor ? C.gemColor(this.bonusColor) : '',
      bonusLeft: formatTime(C.bonusRemain(this.elapsed)),
    });
  },

  // 下一个：两颗竖着摆
  updateNextPreview(piece) {
    const cells = [
      { i: 0, color: C.gemColor(piece.a), rainbow: C.isRainbow(piece.a) },
      { i: 1, color: C.gemColor(piece.b), rainbow: C.isRainbow(piece.b) },
    ];
    this.setData({
      nextCells: cells,
      nextW: NEXT_UNIT,
      nextH: NEXT_UNIT * 2,
    });
  },

  // ---------- 操作 ----------

  canAct() {
    return !!this.piece && !this.paused && !this.over && !!this.ctx;
  },

  move(dx) {
    if (!this.canAct()) return;
    if (!C.collide(this.board, this.piece, this.px + dx, this.py)) {
      this.px += dx;
      this.needDraw = true;
    }
  },

  // 旋转：竖 ⇄ 横，并把两颗的上下/左右顺序换过来（4 个朝向循环）
  rotate() {
    if (!this.canAct()) return;
    const next = C.rotatePiece(this.piece);
    for (let i = 0; i < C.KICKS.length; i++) {
      const nx = this.px + C.KICKS[i][0];
      const ny = this.py + C.KICKS[i][1];
      if (!C.collide(this.board, next, nx, ny)) {
        this.piece = next;
        this.px = nx;
        this.py = ny;
        this.needDraw = true;
        return;
      }
    }
  },

  softDrop() {
    if (!this.canAct()) return;
    if (!C.collide(this.board, this.piece, this.px, this.py + 1)) {
      this.py++;
      this.acc = 0;
      this.needDraw = true;
    } else {
      this.lock();
      this.updateHud();
    }
  },

  // ⇓：按住不放 = 常态 3 倍速下落，松手立刻回到正常节奏
  pressDrop() {
    if (!this.canAct()) return;
    this.boost = true;
    this.softDrop();
  },

  releaseDrop() {
    this.boost = false;
  },

  // ↓：一键直落到底，落地立刻结算（补位 + 连锁照常走）
  // 刻意不加分：计分口径一变，榜单的历史成绩就跟着失真
  hardDrop() {
    if (!this.canAct()) return;
    const dist = C.dropDistance(this.board, this.piece, this.px, this.py);
    if (dist > 0) {
      this.py += dist;
      this.needDraw = true;
    }
    this.lock();
    this.updateHud();
    try {
      wx.vibrateShort({ type: 'light' });
    } catch (err) {
      /* 忽略 */
    }
  },

  stopBoost() {
    this.boost = false;
  },

  pressMove(event) {
    const dir = Number(event.currentTarget.dataset.dir) === -1 ? -1 : 1;
    this.move(dir);
    this.stopRepeat();
    this.repeatDelay = setTimeout(() => {
      this.repeatTimer = setInterval(() => {
        this.move(dir);
      }, 90);
    }, 320);
  },

  releaseMove() {
    this.stopRepeat();
  },

  stopRepeat() {
    if (this.repeatDelay) {
      clearTimeout(this.repeatDelay);
      this.repeatDelay = null;
    }
    if (this.repeatTimer) {
      clearInterval(this.repeatTimer);
      this.repeatTimer = null;
    }
  },

  onLeft() {
    this.move(-1);
  },

  onRight() {
    this.move(1);
  },

  onRotate() {
    this.rotate();
  },

  togglePause() {
    if (this.over) return;
    this.stopRepeat();
    this.stopBoost();
    this.paused = !this.paused;
    this.lastTs = 0;
    this.needDraw = true;
    this.setData({ paused: this.paused });
  },

  resumeGame() {
    if (this.over) return;
    this.paused = false;
    this.stopBoost();
    this.lastTs = 0;
    this.needDraw = true;
    this.setData({ paused: false });
  },

  restartGame() {
    this.resetGame();
  },

  goRank() {
    wx.navigateTo({
      url: '/pages/columns/rank/rank?mode=' + this.mode,
    });
  },

  goBack() {
    this.requestExit();
  },

  onShareAppMessage() {
    return {
      title: '我在宝石方块里消了 ' + this.gems + ' 颗，最高连锁 ×' + (this.maxChain || 1),
      path: '/pages/columns/index/index',
    };
  },

  // ---------- 主循环 ----------

  frame(ts) {
    if (!this.running) return;
    const now = typeof ts === 'number' ? ts : Date.now();
    let dt = this.lastTs ? now - this.lastTs : 16;
    this.lastTs = now;
    if (!(dt > 0)) dt = 16;
    if (dt > 200) dt = 200;

    if (!this.paused && !this.over && this.piece) {
      this.elapsed += dt;
      // 每满 3 分钟：底部顶起一行 + 换一次加倍色（只按游戏内时间走，暂停 / 结算都不推进）
      let period = C.bonusPeriodIndex(this.elapsed);
      let guardPeriod = 0;
      while (period !== this.bonusIndex && guardPeriod < 8) {
        guardPeriod++;
        this.onPeriod(this.bonusIndex + 1);
        if (this.over) break;
      }
      this.acc += dt;
      let guard = 0;
      while (this.acc >= this.interval() && guard < 20) {
        this.acc -= this.interval();
        this.tick();
        guard++;
        if (this.over || !this.piece) break;
      }
      this.hudAcc += dt;
      if (this.hudAcc >= 200) {
        this.hudAcc = 0;
        this.updateHud();
      }
    }

    if (this.needDraw) this.draw();

    if (this.canvas) {
      this.rafId = this.canvas.requestAnimationFrame(this.frameBound);
    }
  },

  // ---------- 渲染 ----------

  draw() {
    const ctx = this.ctx;
    if (!ctx) return;
    const cell = this.cellSize;
    const w = this.boardW;
    const h = this.boardH;
    this.needDraw = false;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0a0d19';
    ctx.fillRect(0, 0, w, h);

    // 网格：12 列 × 20 行，线画淡一点就好
    ctx.strokeStyle = 'rgba(110,130,190,0.09)';
    ctx.lineWidth = 1;
    for (let x = 1; x < COLS; x++) {
      ctx.beginPath();
      ctx.moveTo(x * cell + 0.5, 0);
      ctx.lineTo(x * cell + 0.5, h);
      ctx.stroke();
    }
    for (let y = 1; y < ROWS; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y * cell + 0.5);
      ctx.lineTo(w, y * cell + 0.5);
      ctx.stroke();
    }

    for (let y = 0; y < ROWS; y++) {
      const row = this.board[y];
      for (let x = 0; x < COLS; x++) {
        if (!row[x]) continue;
        if (row[x] === C.WALL) {
          drawWall(ctx, x * cell, y * cell, cell);
          continue;
        }
        // 落地后还绑在一起的两颗，画成一粒胶囊；另一颗在这里一并画掉
        const grp = C.linkGroup(this.board, x, y);
        if (grp) {
          if (grp[0].x === x && grp[0].y === y) {
            // 胶囊画不出来（颜色值缺失等）就退回两颗单独的圆，绝不留一块黑
            if (!drawCapsule(ctx, grp, cell)) {
              for (let k = 0; k < grp.length; k++) {
                const q = grp[k];
                drawGem(ctx, q.x * cell, q.y * cell, cell, this.board[q.y][q.x]);
              }
            }
          }
          continue;
        }
        drawGem(ctx, x * cell, y * cell, cell, row[x]);
      }
    }

    if (this.piece) {
      // 落点虚影
      const dist = C.dropDistance(this.board, this.piece, this.px, this.py);
      if (dist > 0) {
        drawGhostCapsule(ctx, C.cellsOf(this.piece, this.px, this.py + dist), cell);
      }
      const cur = C.cellsOf(this.piece, this.px, this.py);
      if (!drawCapsule(ctx, cur, cell)) {
        for (let i = 0; i < cur.length; i++) {
          drawGem(ctx, cur[i].x * cell, cur[i].y * cell, cell, cur[i].color);
        }
      }
    }
    ctx.strokeStyle = 'rgba(168,140,255,0.20)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
  },

  onHide() {
    this.stopRepeat();
    this.stopBoost();
    if (!this.over && !this.paused) {
      this.paused = true;
      this.lastTs = 0;
      this.needDraw = true;
      this.setData({ paused: true });
    }
  },

  onUnload() {
    this.running = false;
    this.stopRepeat();
    this.clearCombo();
    if (this.canvas && this.rafId) {
      try {
        this.canvas.cancelAnimationFrame(this.rafId);
      } catch (err) {
        /* 忽略 */
      }
    }
  },
});
