const Gomoku = require('../../../utils/gomoku.js');
const ArcadeRank = require('../../../utils/arcadeRank.js');
const Safe = require('../../../utils/safe.js');

const STORAGE_BEST = 'gomoku_best_v1';
const GAME = 'gomoku';

function readAll() {
  try {
    const raw = wx.getStorageSync(STORAGE_BEST);
    return raw && typeof raw === 'object' ? raw : {};
  } catch (err) {
    return {};
  }
}

function saveBest(mode, ms, moves) {
  const all = readAll();
  const old = all[mode];
  // 只记赢下来的一局，取「手数少 → 用时短」
  if (old && old.moves > 0 && (old.moves < moves || (old.moves === moves && old.ms <= ms))) return;
  all[mode] = { ms: ms, moves: moves };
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
    modeName: '老练',
    modeBadge: 'AI 二档',
    duo: false,
    cells: [],
    boardPx: 330,
    gridStyle: '',
    moves: 0,
    timeText: '00:00',
    turnText: '轮到你落子',
    turnTone: 'me',
    aiThinking: false,
    canUndo: false,
    over: false,
    dlgOpen: false,
    dlgResult: '',
    dlgTone: 'win',
    dlgMoves: 0,
    dlgTime: '',
    dlgRank: '',
    dlgRankOn: false,
  },

  onLoad(query) {
    const mode = Gomoku.MODES[query && query.mode] ? query.mode : 'normal';
    const info = Gomoku.MODES[mode];
    const cap = Safe.capsule();

    this.mode = mode;
    this.state = null;
    this.aiColor = info.ai > 0 ? Gomoku.WHITE : Gomoku.EMPTY;
    this.humanColor = Gomoku.BLACK;
    this.over = false;
    this.aiThinking = false;
    this.aiTimer = null;
    this.clockTimer = null;
    this.startedAt = 0;
    this.elapsedBase = 0;

    this.setData({
      capRight: cap.padRight,
      narrow: cap.width < 620,
      modeName: info.name,
      modeBadge: info.badge,
      duo: info.ai === 0,
    });
  },

  onReady() {
    this.measure();
  },

  onUnload() {
    this.clearTimers();
  },

  onHide() {
    this.stopClock();
    if (this.aiTimer) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
      this.aiThinking = false;
    }
  },

  onShow() {
    if (this.state && !this.over) {
      this.startClock();
      this.scheduleAi();
    }
  },

  clearTimers() {
    if (this.clockTimer) {
      clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
    if (this.aiTimer) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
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
        w = Math.max(240, winW - 300);
        h = Math.max(240, winH - 56);
      }
      const cell = Math.max(16, Math.floor(Math.min(420, w, h) / Gomoku.SIZE));
      this.cellPx = cell;
      // 网格线画在格子正中，棋子正好落在交叉点上，而不是格子中间
      const half = (cell / 2).toFixed(1);
      const pitch = cell.toFixed(1) + 'px';
      const line = 'linear-gradient(to right, rgba(240,210,164,.26) 0, rgba(240,210,164,.26) 1px, rgba(240,210,164,0) 1px),'
        + 'linear-gradient(to bottom, rgba(240,210,164,.26) 0, rgba(240,210,164,.26) 1px, rgba(240,210,164,0) 1px)';
      const gridStyle = 'background-image:' + line
        + ';background-size:' + pitch + ' ' + pitch + ',' + pitch + ' ' + pitch
        + ';background-position:' + half + 'px ' + half + 'px,' + half + 'px ' + half + 'px;';
      this.setData({ boardPx: cell * Gomoku.SIZE, gridStyle: gridStyle }, () => {
        this.resetGame();
      });
    });
  },

  // ---------- 一局 ----------

  resetGame() {
    this.state = Gomoku.newGame(this.mode, Math.random);
    this.over = false;
    this.aiThinking = false;
    if (this.aiTimer) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
    this.elapsedBase = 0;
    this.startedAt = 0;

    this.setData({
      over: false,
      dlgOpen: false,
      dlgRank: '',
      dlgRankOn: false,
      moves: 0,
      timeText: '00:00',
      canUndo: false,
      aiThinking: false,
    });
    this.paint();
    this.startClock();
    this.syncTurn();
  },

  paint() {
    const s = this.state;
    if (!s) return;
    this.setData({
      cells: Gomoku.cellList(s),
      moves: s.moves.length,
      canUndo: s.moves.length > 0 && !s.over,
    });
  },

  // ---------- 计时 ----------

  startClock() {
    if (this.clockTimer) return;
    if (!this.startedAt) this.startedAt = Date.now();
    this.clockTimer = setInterval(() => {
      this.setData({ timeText: Gomoku.formatTime(this.elapsed()) });
    }, 500);
  },

  stopClock() {
    if (this.startedAt) {
      this.elapsedBase += Date.now() - this.startedAt;
      this.startedAt = 0;
    }
    if (this.clockTimer) {
      clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
  },

  elapsed() {
    if (!this.startedAt) return this.elapsedBase;
    return this.elapsedBase + (Date.now() - this.startedAt);
  },

  // ---------- 落子 ----------

  syncTurn() {
    const s = this.state;
    if (!s) return;
    if (s.over) return;
    if (this.aiThinking) {
      this.setData({ turnText: 'AI 正在想…', turnTone: 'opp' });
      return;
    }
    if (!this.aiColor) {
      this.setData({
        turnText: s.turn === Gomoku.BLACK ? '黑方落子' : '白方落子',
        turnTone: s.turn === Gomoku.BLACK ? 'me' : 'opp',
      });
      return;
    }
    this.setData({
      turnText: s.turn === this.humanColor ? '轮到你落子' : 'AI 回合',
      turnTone: s.turn === this.humanColor ? 'me' : 'opp',
    });
  },

  onCell(event) {
    const s = this.state;
    if (!s || s.over || this.aiThinking) return;
    if (this.aiColor && s.turn !== this.humanColor) return;
    const i = Number(event.currentTarget.dataset.i);
    if (!(i >= 0) || i >= Gomoku.SIZE * Gomoku.SIZE) return;

    const res = Gomoku.place(s, i, s.turn);
    if (!res.ok) return;
    this.paint();
    if (res.over) {
      this.finish(res);
      return;
    }
    this.syncTurn();
    this.scheduleAi();
  },

  scheduleAi() {
    if (!this.aiColor || !this.state || this.state.over) return;
    if (this.state.turn !== this.aiColor) return;
    this.aiThinking = true;
    this.syncTurn();
    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      this.runAi();
    }, 300);
  },

  runAi() {
    const s = this.state;
    if (!s || s.over || s.turn !== this.aiColor) {
      this.aiThinking = false;
      return;
    }
    const mv = Gomoku.chooseMove(s, Math.random);
    this.aiThinking = false;
    if (mv < 0) return;
    const res = Gomoku.place(s, mv, this.aiColor);
    this.paint();
    if (res.over) {
      this.finish(res);
      return;
    }
    this.syncTurn();
  },

  // 悔棋：AI 模式一次退两枚（你 + AI），双人模式退一枚
  undo() {
    const s = this.state;
    if (!s || !s.moves.length || s.over) return;
    let back = 1;
    if (this.aiColor && s.moves.length >= 2) back = 2;
    Gomoku.undo(s, back);
    this.paint();
    this.syncTurn();
  },

  // ---------- 结算 ----------

  finish(res) {
    if (this.over) return;
    this.over = true;
    this.aiThinking = false;
    this.stopClock();
    const s = this.state;
    const ms = this.elapsed();
    const draw = s.winner === Gomoku.DRAW;
    const humanWin = !draw && s.winner === this.humanColor;

    let result = '平局';
    let tone = 'draw';
    if (!draw) {
      if (this.aiColor) {
        result = humanWin ? '你赢了' : 'AI 赢了';
        tone = humanWin ? 'win' : 'lose';
      } else {
        result = s.winner === Gomoku.BLACK ? '黑棋胜' : '白棋胜';
        tone = 'win';
      }
    }

    this.setData({
      over: true,
      dlgOpen: true,
      dlgResult: result,
      dlgTone: tone,
      dlgMoves: s.moves.length,
      dlgTime: Gomoku.formatTime(ms),
      turnText: result,
      turnTone: tone === 'lose' ? 'opp' : 'me',
      canUndo: false,
      dlgRank: '',
      dlgRankOn: false,
    });

    // 只有「人赢 AI」才算成绩；双人、输棋、平局都不记
    if (!this.aiColor || !humanWin) {
      this.setData({
        dlgRank: this.aiColor ? '只看赢棋，输棋不计成绩' : '同屏双人不进榜',
        dlgRankOn: false,
      });
      return;
    }

    saveBest(this.mode, ms, s.moves.length);
    ArcadeRank.addRecord(GAME, this.mode, { timeMs: ms, steps: s.moves.length })
      .then((rankRes) => {
        const rank = (rankRes && rankRes.rank) || 0;
        let text = '';
        if (!rank) {
          text = '已记录，未进入前 50';
        } else if (rankRes.source === 'cloud') {
          text = '已上传全服榜 · 当前第 ' + rank + ' 名';
        } else {
          text = '已存到本机 · 第 ' + rank + ' 名' + (rankRes.errorText ? '（' + rankRes.errorText + '）' : '');
        }
        this.setData({ dlgRank: text, dlgRankOn: !!rank });
      })
      .catch(() => {
        this.setData({ dlgRank: '成绩上报失败，可稍后在排行榜刷新', dlgRankOn: false });
      });
  },

  // ---------- 导航 ----------

  replay() {
    this.setData({ dlgOpen: false });
    this.clearTimers();
    this.resetGame();
  },

  goRank() {
    wx.navigateTo({ url: '/pages/gomoku/rank/rank?mode=' + (this.data.duo ? 'normal' : this.mode) });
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
      title: '五子棋：三档 AI，能赢宗师吗？',
      path: '/pages/gomoku/index/index',
    };
  },
});
