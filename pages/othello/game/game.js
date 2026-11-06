const O = require('../../../utils/othello.js');
const Room = require('../../../utils/othelloRoom.js');
const Safe = require('../../../utils/safe.js');

const MODE_TEXT = { ai: '人机对战', local: '同屏双人', online: '联机对战' };
const AI_DELAY = 360; // AI 至少「想」这么久再落子，免得瞬间变盘看不清

function tip(text) {
  wx.showToast({ title: text, icon: 'none', duration: 1100 });
}

Page({
  data: {
    mode: 'ai',
    modeText: '人机对战',
    levelName: '普通',
    online: false,
    roomCode: '',
    cells: [],
    boardPx: 288,
    cellPx: 36,
    black: 2,
    white: 2,
    moves: 0,
    turn: 1,
    turnText: '黑棋落子',
    myTurn: true,
    thinking: false,
    hintsOn: true,
    legalCount: 4,
    passText: '',
    syncText: '',
    over: false,
    oppLeft: false,
    resultTitle: '',
    resultSub: '',
    oppName: 'AI · 普通',
    canUndo: true,
    capRight: 100,
    narrow: false,
  },

  onLoad(query) {
    const q = query || {};
    const mode = MODE_TEXT[q.mode] ? q.mode : 'ai';
    const level = O.LEVELS[q.level] ? q.level : 'normal';

    this.mode = mode;
    this.level = level;
    this.online = mode === 'online';
    this.roomCode = this.online ? Room.normCode(q.room) : '';
    this.role = q.role === 'guest' ? 'guest' : 'host';
    this.myDocId = q.id || '';
    this.myColor = Number(q.color) === O.WHITE ? O.WHITE : O.BLACK;

    this.state = O.createState();
    this.history = []; // 悔棋用的历史快照
    this.myMoves = []; // 联机：我这一方的落子（含 seq）
    this.passText = '';
    this.thinking = false;
    this.aiTimer = null;
    this.pollTimer = null;
    this.pollBusy = false;
    this.polling = false;
    this.pageHidden = false;
    this.forceSync = false;
    this.left = false;

    const cap = Safe.capsule();
    const size = this.measure(cap.width);
    this.setData({
      mode: mode,
      modeText: MODE_TEXT[mode],
      levelName: O.LEVELS[level].name,
      online: this.online,
      roomCode: this.roomCode,
      capRight: cap.padRight,
      narrow: cap.width < 620,
      cellPx: size.cell,
      boardPx: size.cell * O.N,
      oppName: this.opponentName(level),
      canUndo: !this.online,
    });

    this.render();

    if (this.online) {
      if (!this.roomCode) {
        // 房间号丢了就别开一局空棋，直接退回大厅
        tip('房间信息丢失，请重新进入');
        wx.redirectTo({ url: '/pages/othello/index/index' });
        return;
      }
      this.setData({ syncText: '同步中…' });
      this.startPolling();
    } else if (mode === 'ai' && this.state.turn !== this.myColor) {
      this.scheduleAi(); // 玩家执白，AI 先行
    }
  },

  onShow() {
    this.pageHidden = false;
    if (this.online && !this.state.over) this.startPolling();
    // 切后台时 AI 的定时器被清掉了，回来得补上，否则一直停在「思考中」
    if (this.mode === 'ai' && !this.state.over && this.state.turn !== this.myColor && !this.aiTimer) {
      this.scheduleAi();
    }
  },

  onHide() {
    this.pageHidden = true;
    this.stopPolling();
    this.clearAi();
  },

  onUnload() {
    this.stopPolling();
    this.clearAi();
    // 离开房间就把自己那条删掉，对手轮询时会立刻发现
    if (this.online && this.myDocId && !this.left) {
      this.left = true;
      Room.leave(this.myDocId);
    }
  },

  // ---------- 布局与对手 ----------

  // 棋盘边长的上限：既要塞进高度，也要给左右两栏留位置
  measure(width) {
    let w = Number(width) || 667;
    let h = 375;
    try {
      const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      w = info.windowWidth || w;
      h = info.windowHeight || h;
    } catch (err) {
      /* 取不到就按 667×375 兜底 */
    }
    const byHeight = Math.floor((h - 78) / O.N);
    const byWidth = Math.floor((w - 300) / O.N);
    const cell = Math.max(22, Math.min(byHeight, byWidth, 40));
    return { cell: cell, width: w, height: h };
  },

  opponentName(level) {
    if (this.mode === 'ai') return 'AI · ' + O.LEVELS[level].name;
    if (this.mode === 'local') return '玩家 2（同屏）';
    return '对手';
  },

  // ---------- 状态推导 ----------

  isMyTurn() {
    if (this.state.over) return false;
    if (this.mode === 'local') return true; // 同屏双人，两边都能下
    if (this.mode === 'ai') return this.state.turn === this.myColor && !this.thinking;
    return this.state.turn === this.myColor;
  },

  render() {
    const st = this.state;
    const count = O.countDiscs(st.board);
    const myTurn = this.isMyTurn();
    const allLegal = O.legalMoves(st.board, st.turn);
    const mark = {};
    // 提示关掉时只是不画点，可下数量照样算（HUD 要用）
    if (this.data.hintsOn) {
      allLegal.forEach(function (m) {
        mark[m.y * O.N + m.x] = true;
      });
    }
    const lastI = st.last ? st.last.y * O.N + st.last.x : -1;

    const cells = [];
    for (let y = 0; y < O.N; y++) {
      for (let x = 0; x < O.N; x++) {
        const v = st.board[y * O.N + x];
        const i = y * O.N + x;
        cells.push({
          i: i,
          x: x,
          y: y,
          cls: v === O.BLACK ? 'disc-b' : v === O.WHITE ? 'disc-w' : '',
          legal: myTurn && !!mark[i],
          last: lastI === i,
        });
      }
    }

    const patch = {
      cells: cells,
      black: count.black,
      white: count.white,
      moves: st.moves,
      turn: st.turn,
      myTurn: myTurn,
      thinking: this.thinking,
      legalCount: allLegal.length,
      turnText: this.turnText(myTurn),
      passText: this.passText || '',
    };
    if (st.over) {
      const res = O.result(st);
      patch.over = true;
      patch.resultTitle = this.resultTitle(res);
      patch.resultSub = '黑 ' + res.black + ' : ' + res.white + ' 白 · 共 ' + st.moves + ' 手';
    }
    this.setData(patch);
  },

  turnText(myTurn) {
    if (this.state.over) return '终局';
    if (this.mode === 'local') return O.colorName(this.state.turn) + '落子';
    if (this.mode === 'ai') return myTurn ? '轮到你落子' : 'AI 思考中';
    return myTurn ? '轮到你落子' : '等待对手';
  },

  resultTitle(res) {
    if (this.mode === 'local') {
      if (!res.winner) return '平局';
      return (res.winner === O.BLACK ? '黑棋' : '白棋') + '胜';
    }
    if (!res.winner) return '平局';
    return res.winner === this.myColor ? '你赢了' : '你输了';
  },

  // ---------- 落子 ----------

  onTapCell(event) {
    const x = Number(event.currentTarget.dataset.x);
    const y = Number(event.currentTarget.dataset.y);
    this.place(x, y);
  },

  place(x, y) {
    if (this.state.over) return;
    if (!this.isMyTurn()) {
      tip(this.mode === 'online' ? '还没轮到你' : '稍等，对方正在下');
      return;
    }
    const res = this.commit(x, y);
    if (!res) {
      tip('这里下不了');
      return;
    }
    this.afterMove(res);
    if (this.online) this.pushMoves();
  },

  // 落子并记进悔棋栈；不合法返回 null
  commit(x, y) {
    const seq = this.state.moves;
    const res = O.applyMove(this.state, x, y);
    if (!res.ok) return null;
    this.history.push(O.cloneState(this.state));
    if (this.online) this.myMoves.push({ x: x, y: y, seq: seq });
    this.state = res.state;
    return res;
  },

  afterMove(res) {
    if (res.state.passed && !res.state.over) {
      const skipped = O.opponent(res.state.turn);
      this.passText = O.colorName(skipped) + '无处可下，跳过一手';
      tip(this.passText);
    } else {
      this.passText = '';
    }
    this.render();
    if (this.state.over) {
      this.stopPolling();
      return;
    }
    if (this.mode === 'ai' && this.state.turn !== this.myColor) this.scheduleAi();
  },

  // ---------- AI ----------

  clearAi() {
    if (this.aiTimer) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
    this.thinking = false;
  },

  scheduleAi() {
    if (this.mode !== 'ai' || this.state.over) return;
    if (this.aiTimer) return;
    this.thinking = true;
    this.render();
    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      this.aiMove();
    }, AI_DELAY);
  },

  aiMove() {
    if (this.mode !== 'ai' || this.state.over) {
      this.thinking = false;
      this.render();
      return;
    }
    const move = O.chooseMove(this.state.board, this.state.turn, this.level);
    this.thinking = false;
    if (!move) {
      this.render();
      return;
    }
    const res = this.commit(move.x, move.y);
    if (!res) {
      this.render();
      return;
    }
    this.afterMove(res);
  },

  // ---------- 悔棋 / 重开 / 提示 ----------

  undo() {
    if (this.online) return;
    if (!this.state.moves || !this.history.length) {
      tip('还没落子，没得悔');
      return;
    }
    this.clearAi();
    this.state = this.history.pop();
    // AI 模式下要退回到「轮到我」的局面，必要时再退一手
    if (this.mode === 'ai' && this.state.turn !== this.myColor && this.history.length) {
      this.state = this.history.pop();
    }
    this.passText = '';
    this.render();
    // 退成 AI 先行（例如我执白时的开局），就让 AI 重走
    if (this.mode === 'ai' && this.state.turn !== this.myColor) this.scheduleAi();
  },

  restart() {
    if (this.online) return;
    this.clearAi();
    this.state = O.createState();
    this.history = [];
    this.passText = '';
    this.setData({ over: false, resultTitle: '', resultSub: '' });
    this.render();
    if (this.mode === 'ai' && this.state.turn !== this.myColor) this.scheduleAi();
  },

  toggleHints() {
    this.setData({ hintsOn: !this.data.hintsOn });
    this.render();
  },

  // ---------- 联机 ----------

  startPolling() {
    if (!this.online) return;
    this.stopPolling();
    this.polling = true;
    this.pollTimer = setInterval(() => {
      this.pollOnce();
    }, Room.POLL_MS);
    this.pollOnce();
  },

  stopPolling() {
    this.polling = false;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  },

  pollOnce() {
    if (!this.polling || this.pollBusy || this.pageHidden) return;
    this.pollBusy = true;
    Room.fetchRoom(this.roomCode)
      .then((res) => {
        this.pollBusy = false;
        if (!this.polling || this.pageHidden) return;
        if (!res.ok) {
          this.setData({ syncText: '网络不稳，重试中…' });
          return;
        }
        const mine = Room.docOf(res, this.role);
        if (!mine) {
          this.setData({ syncText: '房间已关闭' });
          this.onRivalLeft();
          return;
        }
        if (!this.myDocId && mine._id) this.myDocId = mine._id;
        // 对局页只会在两人到齐后才进来，对手那条没了就是对方退出了
        if (!Room.rivalOf(res, this.role)) {
          this.setData({ syncText: '对手已离开' });
          this.onRivalLeft();
          return;
        }
        const merged = Room.mergeMoves(res.host, res.guest);
        const next = Room.replay(merged);
        // 只有对手确实多走了、或者本地同步失败需要回滚时才覆盖
        if (next.moves > this.state.moves || this.forceSync) {
          this.forceSync = false;
          this.state = next;
          this.setData({ syncText: next.over ? '已结束' : '已同步' });
          this.render();
          if (next.over) this.stopPolling();
        } else {
          this.setData({ syncText: this.state.over ? '已结束' : '已同步' });
        }
      })
      .catch(() => {
        this.pollBusy = false;
        this.setData({ syncText: '网络不稳，重试中…' });
      });
  },

  pushMoves() {
    if (!this.myDocId) {
      this.setData({ syncText: '房间信息丢失' });
      return;
    }
    const snapshot = this.myMoves.slice();
    Room.pushMoves(this.myDocId, snapshot).then((res) => {
      if (res.ok) {
        this.setData({ syncText: '已同步' });
        return;
      }
      // 写云端失败：撤掉这一手，否则对手永远看不到，两边棋盘就岔了
      this.myMoves = snapshot.slice(0, -1);
      this.forceSync = true;
      this.setData({ syncText: '同步失败，已撤回这一手' });
      tip('同步失败，请重新落子');
      this.pollOnce();
    });
  },

  onRivalLeft() {
    this.stopPolling();
    this.setData({
      over: true,
      oppLeft: true,
      resultTitle: '对手已离开',
      resultSub: '这一局没法继续了，回大厅再开一局吧',
    });
  },

  copyCode() {
    if (!this.roomCode) return;
    wx.setClipboardData({
      data: this.roomCode,
      success() {
        tip('房间号已复制');
      },
      fail() {
        tip('复制失败，手动告诉对手吧');
      },
    });
  },

  // ---------- 退出 ----------

  goBack() {
    const finish = () => {
      if (this.online && this.myDocId) {
        this.left = true;
        Room.leave(this.myDocId);
      }
      wx.navigateBack({
        fail() {
          wx.redirectTo({ url: '/pages/othello/index/index' });
        },
      });
    };

    if (this.state.over || !this.state.moves) {
      finish();
      return;
    }
    wx.showModal({
      title: '退出这一局？',
      content: this.online ? '离开后房间会关闭，对手也会退出。' : '当前对局不会保存。',
      confirmText: '退出',
      cancelText: '继续下',
      success(res) {
        if (res.confirm) finish();
      },
    });
  },

  onShareAppMessage() {
    return {
      title: '黑白棋 8×8：来和我下一盘',
      path: '/pages/othello/index/index',
    };
  },
});
