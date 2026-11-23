const M3 = require('../../../utils/match3.js');
const ScoreRank = require('../../../utils/scoreRank.js');
const Safe = require('../../../utils/safe.js');

const STORAGE_BEST = 'match3_best_v1';
const GAME = 'match3';

// 动画节拍：交换后停一下再消，每一层连锁之间留出看清的时间
const SWAP_MS = 110;
const STEP_MS = 170;

function readAll() {
  try {
    const raw = wx.getStorageSync(STORAGE_BEST);
    return raw && typeof raw === 'object' ? raw : {};
  } catch (err) {
    return {};
  }
}

function saveBest(mode, record) {
  const all = readAll();
  const old = all[mode] || { score: 0, combo: 0 };
  all[mode] = {
    score: Math.max(old.score || 0, record.score),
    combo: Math.max(old.combo || 0, record.combo),
  };
  try {
    wx.setStorageSync(STORAGE_BEST, all);
  } catch (err) {
    /* 存不下也不影响本局 */
  }
}

Page({
  data: {
    capRight: 100,
    narrow: false,
    modeName: '冲刺',
    modeBadge: '60 秒',
    iceOn: false,
    cells: [],
    cellPx: 40,
    boardPx: 320,
    score: 0,
    combo: 0,
    leftLabel: '剩余',
    leftText: '01:00',
    flash: '',
    paused: false,
    dlgOpen: false,
    dlgScore: 0,
    dlgCombo: 0,
    dlgGems: 0,
    dlgIce: 0,
    dlgRank: '',
    dlgRankOn: false,
  },

  onLoad(query) {
    const mode = M3.MODES[query && query.mode] ? query.mode : 'sprint';
    const info = M3.MODES[mode];
    const cap = Safe.capsule();

    this.mode = mode;
    this.state = null;
    this.cellPx = 40;
    this.sel = -1;
    this.busy = false;
    this.over = false;
    this.paused = false;
    this.timer = null;
    this.lastHud = {};
    this.startedAt = 0;
    this.elapsedBase = 0;

    this.setData({
      capRight: cap.padRight,
      narrow: cap.width < 620,
      modeName: info.name,
      modeBadge: info.badge,
      iceOn: !!info.ice,
      leftLabel: info.timeMs > 0 ? '剩余' : '步数',
      leftText: info.timeMs > 0 ? '01:00' : String(info.moves),
    });
  },

  onReady() {
    this.measure();
  },

  onUnload() {
    this.stopTimer();
  },

  onHide() {
    if (!this.over && !this.paused) this.pause();
  },

  // ---------- 尺寸 ----------

  measure() {
    const query = wx.createSelectorQuery().in(this);
    query.select('.board-wrap').boundingClientRect();
    query.exec((res) => {
      const rect = res && res[0];
      let w = rect && rect.width ? rect.width : 0;
      let h = rect && rect.height ? rect.height : 0;
      if (!w || !h) {
        let winW = 667;
        let winH = 375;
        try {
          const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
          winW = info.windowWidth || winW;
          winH = info.windowHeight || winH;
        } catch (err) {
          /* 用默认值 */
        }
        w = Math.max(220, winW - 300);
        h = Math.max(220, winH - 56);
      }
      this.build(Math.min(w, h));
    });
  },

  // 正方形棋盘：取容器宽高里较小的一边，能放下几格就几格
  build(boxPx) {
    const cell = Math.max(22, Math.floor(Math.min(360, boxPx) / M3.COLS));
    this.cellPx = cell;
    this.setData({ cellPx: cell, boardPx: cell * M3.COLS }, () => {
      this.resetGame();
    });
  },

  // ---------- 渲染 ----------

  // grid / ice 缺省就用当前状态；fresh 是这一层刚补进来的格子，统一播一次「弹入」
  paint(grid, ice, fresh, sel) {
    const s = this.state;
    if (!s) return;
    const g = grid || s.grid;
    const ic = ice || s.ice;
    const cell = this.cellPx;
    const popSet = fresh || null;
    const selIdx = typeof sel === 'number' ? sel : this.sel;
    const cells = [];
    for (let i = 0; i < M3.CELLS; i++) {
      const r = Math.floor(i / M3.COLS);
      const c = i % M3.COLS;
      cells.push({
        i: i,
        color: g[i],
        ice: ic[i],
        l: c * cell,
        t: r * cell,
        fresh: popSet ? !!popSet[i] : false,
        sel: selIdx === i,
      });
    }
    this.setData({ cells: cells });
  },

  syncHud() {
    const s = this.state;
    if (!s) return;
    const patch = {};
    if (this.lastHud.score !== s.score) {
      this.lastHud.score = s.score;
      patch.score = s.score;
    }
    if (this.lastHud.combo !== s.bestCombo) {
      this.lastHud.combo = s.bestCombo;
      patch.combo = s.bestCombo;
    }
    const left = s.timeLimit > 0 ? M3.timeText(s) : String(s.movesLeft);
    if (this.lastHud.left !== left) {
      this.lastHud.left = left;
      patch.leftText = left;
    }
    if (Object.keys(patch).length) this.setData(patch);
  },

  flash(text) {
    this.setData({ flash: text });
    if (this.flashTimer) clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => {
      this.setData({ flash: '' });
    }, 620);
  },

  // ---------- 一局 ----------

  resetGame() {
    this.state = M3.newGame(this.mode, Math.random);
    this.sel = -1;
    this.busy = false;
    this.over = false;
    this.paused = false;
    this.lastHud = {};
    this.elapsedBase = 0;
    this.startedAt = 0;
    this.setData({
      score: 0,
      combo: 0,
      flash: '',
      paused: false,
      dlgOpen: false,
      dlgRank: '',
      dlgRankOn: false,
      leftText: this.state.timeLimit > 0 ? M3.timeText(this.state) : String(this.state.movesLeft),
    });
    this.paint();
    this.startTimer();
  },

  startTimer() {
    this.stopTimer();
    const s = this.state;
    if (!s) return;
    this.startedAt = Date.now();
    if (s.timeLimit > 0) {
      this.timer = setInterval(() => {
        this.clockTick();
      }, 200);
    }
  },

  stopTimer() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  },

  clockTick() {
    if (this.paused || this.over || !this.state || this.busy) return;
    if (M3.tick(this.state, 200)) {
      this.paint();
      this.finish('time');
      return;
    }
    this.syncHud();
  },

  // ---------- 操作 ----------

  onCell(event) {
    if (this.busy || this.over || this.paused || !this.state) return;
    const i = Number(event.currentTarget.dataset.i);
    if (!(i >= 0) || i >= M3.CELLS) return;

    if (this.sel < 0) {
      this.sel = i;
      this.paint(null, null, null, i);
      return;
    }
    if (this.sel === i) {
      this.sel = -1;
      this.paint(null, null, null, -1);
      return;
    }
    if (!M3.isAdjacent(this.sel, i)) {
      this.sel = i;
      this.paint(null, null, null, i);
      return;
    }

    const a = this.sel;
    const b = i;
    this.sel = -1;
    this.paint(null, null, null, -1);
    this.doSwap(a, b);
  },

  doSwap(a, b) {
    const res = M3.trySwap(this.state, a, b);
    if (!res.ok) {
      // 换不出三连：抖一下，不扣步数
      this.flash(res.reason === 'nomatch' ? '这样换不成三颗' : '换不了');
      return;
    }
    this.busy = true;
    if (res.swappedGrid) this.paint(res.swappedGrid, res.swappedIce);
    setTimeout(() => {
      this.playStep(res, 0);
    }, SWAP_MS);
  },

  playStep(res, k) {
    const steps = res.steps;
    if (k >= steps.length) {
      this.paint();
      this.syncHud();
      this.busy = false;
      this.checkOver(res);
      return;
    }
    const step = steps[k];
    const fresh = {};
    for (let i = 0; i < step.cleared.length; i++) fresh[step.cleared[i].i] = true;
    this.paint(step.grid, step.ice, fresh);
    this.syncHud();
    if (step.cascade > 1) this.flash('连锁 ×' + step.cascade + '  +' + step.gained);
    else if (step.broke > 0) this.flash('破冰 +' + step.broke * M3.ICE_SCORE);
    setTimeout(() => {
      this.playStep(res, k + 1);
    }, STEP_MS);
  },

  checkOver(res) {
    const s = this.state;
    if (res.shuffled) this.flash('没路可走了 · 自动重洗');
    if (s.over) {
      this.finish(s.overReason);
      return;
    }
    if (s.movesLeft === 0 && s.timeLimit === 0) {
      this.finish('moves');
    }
  },

  // ---------- 暂停 ----------

  togglePause() {
    if (this.over) return;
    if (this.paused) this.resume();
    else this.pause();
  },

  pause() {
    if (this.over) return;
    this.paused = true;
    this.setData({ paused: true });
  },

  resume() {
    if (this.over) return;
    this.paused = false;
    this.setData({ paused: false });
  },

  replay() {
    this.stopTimer();
    this.setData({ paused: false, dlgOpen: false, dlgRank: '', dlgRankOn: false });
    this.resetGame();
  },

  // ---------- 结算 ----------

  finish(reason) {
    if (this.over) return;
    this.over = true;
    this.busy = false;
    this.stopTimer();
    this.sel = -1;

    const s = this.state;
    saveBest(this.mode, { score: s.score, combo: s.bestCombo });

    this.setData({
      dlgOpen: true,
      paused: false,
      dlgScore: s.score,
      dlgCombo: s.bestCombo,
      dlgGems: s.gems,
      dlgIce: s.ices,
      dlgRank: '',
      dlgRankOn: false,
      leftText: s.timeLimit > 0 ? M3.timeText(s) : String(s.movesLeft),
    });

    ScoreRank.addRecord(GAME, this.mode, { score: s.score, sub: s.bestCombo })
      .then((res) => {
        const rank = (res && res.rank) || 0;
        let text = '';
        if (!rank) {
          text = s.score > 0 ? '已记录，未进入前 50' : '0 分不进榜';
        } else if (res.source === 'cloud') {
          text = '已上传全服榜 · 当前第 ' + rank + ' 名';
        } else {
          text = '已存到本机 · 第 ' + rank + ' 名' + (res.errorText ? '（' + res.errorText + '）' : '');
        }
        this.setData({ dlgRank: text, dlgRankOn: !!rank });
      })
      .catch(() => {
        this.setData({ dlgRank: '成绩上报失败，可稍后在排行榜刷新', dlgRankOn: false });
      });
  },

  // ---------- 导航 ----------

  goRank() {
    wx.navigateTo({ url: '/pages/match3/rank/rank?mode=' + this.mode });
  },

  goBack() {
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/home/home' });
      },
    });
  },

  onShareAppMessage() {
    return {
      title: '三消：一次交换能连几层？',
      path: '/pages/match3/index/index',
    };
  },
});
