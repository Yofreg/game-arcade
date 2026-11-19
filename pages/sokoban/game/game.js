const Sokoban = require('../../../utils/sokoban.js');
const ScoreRank = require('../../../utils/scoreRank.js');
const Safe = require('../../../utils/safe.js');

const STORAGE = 'sokoban_progress_v1';

function readProgress() {
  try {
    const raw = wx.getStorageSync(STORAGE);
    return raw && typeof raw === 'object' ? raw : {};
  } catch (err) {
    return {};
  }
}

function saveProgress(pack, cleared) {
  const all = readProgress();
  const old = Math.max(0, Math.round(Number(all[pack] && all[pack].cleared) || 0));
  all[pack] = { cleared: Math.max(old, cleared) };
  try {
    wx.setStorageSync(STORAGE, all);
  } catch (err) {
    /* 存不下也不影响本局 */
  }
}

Page({
  data: {
    capRight: 100,
    narrow: false,
    packName: '入门',
    packKey: 'easy',
    levelNo: 1,
    total: 10,
    tiles: [],
    cell: 0,
    boardW: 0,
    boardH: 0,
    playerLeft: 0,
    playerTop: 0,
    movesText: '0',
    pushesText: '0',
    dlgOpen: false,
    dlgTitle: '',
    dlgMoves: 0,
    runCleared: 0,
    runSteps: 0,
    hasNext: true,
    runDone: false,
    dlgRank: '',
    dlgRankOn: false,
  },

  onLoad(query) {
    const pack = Sokoban.PACKS[query && query.pack] ? query.pack : 'easy';
    const total = Sokoban.levelCount(pack);
    const levelNo = Math.max(1, Math.min(total, Math.round(Number(query && query.level) || 1)));

    this.pack = pack;
    this.levelNo = levelNo;
    this.state = Sokoban.newGame(pack, levelNo - 1);
    this.cell = 0;
    this.runCleared = 0;
    this.runSteps = 0;
    this.runDone = false;
    this.submitted = false;
    this.touchStart = null;

    const cap = Safe.capsule();
    this.setData({
      capRight: cap.padRight,
      narrow: cap.width < 620,
      packName: Sokoban.packOf(pack).name,
      packKey: pack,
      levelNo: levelNo,
      total: total,
      hasNext: levelNo < total,
    });
  },

  onReady() {
    this.measure();
  },

  onUnload() {
    // 中途退出也把这次的成绩报上去，别让玩家白打
    this.submitRank(true);
  },

  // ---------- 尺寸与渲染 ----------

  measure() {
    const query = wx.createSelectorQuery().in(this);
    query.select('.stage').boundingClientRect();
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
        w = Math.max(200, winW - 320);
        h = Math.max(160, winH - 60);
      }
      const st = this.state;
      const cell = Math.max(12, Math.floor(Math.min((w - 16) / st.w, (h - 12) / st.h)));
      this.cell = cell;
      this.render(cell);
    });
  },

  render(cell) {
    const st = this.state;
    const c = cell || this.cell;
    this.setData({
      cell: c,
      boardW: st.w * c,
      boardH: st.h * c,
      tiles: Sokoban.tiles(st),
      playerLeft: st.player.x * c,
      playerTop: st.player.y * c,
      movesText: String(st.moves),
      pushesText: String(st.pushes),
      levelNo: st.index + 1,
      hasNext: st.index + 1 < Sokoban.levelCount(st.pack),
    });
  },

  // ---------- 移动 ----------

  pressKey(event) {
    const dir = event.currentTarget.dataset.dir;
    this.go(dir);
  },

  go(dir) {
    if (this.data.dlgOpen) return;
    const map = {
      up: [0, -1],
      down: [0, 1],
      left: [-1, 0],
      right: [1, 0],
    };
    const d = map[dir];
    if (!d) return;
    const res = Sokoban.move(this.state, d[0], d[1]);
    if (!res.moved) return;
    this.render();
    if (res.solved) this.onSolved();
  },

  onTouchStart(event) {
    const touch = (event.touches && event.touches[0]) || null;
    if (!touch) return;
    this.touchStart = { x: Number(touch.clientX) || 0, y: Number(touch.clientY) || 0 };
  },

  onTouchEnd(event) {
    if (!this.touchStart) return;
    const touch = (event.changedTouches && event.changedTouches[0]) || null;
    if (!touch) {
      this.touchStart = null;
      return;
    }
    const dx = (Number(touch.clientX) || 0) - this.touchStart.x;
    const dy = (Number(touch.clientY) || 0) - this.touchStart.y;
    this.touchStart = null;
    if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
    // 横竖哪个方向更大就往哪走
    if (Math.abs(dx) > Math.abs(dy)) this.go(dx > 0 ? 'right' : 'left');
    else this.go(dy > 0 ? 'down' : 'up');
  },

  undo() {
    if (this.data.dlgOpen) return;
    if (Sokoban.undo(this.state)) this.render();
    else wx.showToast({ title: '没有可撤销的步数', icon: 'none' });
  },

  replay() {
    Sokoban.reset(this.state);
    this.setData({ dlgOpen: false, dlgRank: '', dlgRankOn: false });
    this.render();
  },

  // ---------- 过关 ----------

  onSolved() {
    const st = this.state;
    this.runCleared++;
    this.runSteps += st.moves;
    saveProgress(st.pack, st.index + 1);

    const total = Sokoban.levelCount(st.pack);
    const finished = st.index + 1 >= total;
    this.setData({
      dlgOpen: true,
      dlgTitle: finished ? '全部通关！' : '第 ' + (st.index + 1) + ' 关通过',
      dlgMoves: st.moves,
      runCleared: this.runCleared,
      runSteps: this.runSteps,
      runDone: false,
      hasNext: !finished,
    });

    // 打完全部关卡自动上报，中途结束由玩家点「结束挑战」
    if (finished) this.submitRank();
  },

  nextLevel() {
    const st = this.state;
    const total = Sokoban.levelCount(st.pack);
    if (st.index + 1 >= total) return;
    this.loadLevel(st.index + 2);
  },

  prevLevel() {
    const st = this.state;
    if (st.index <= 0) {
      wx.showToast({ title: '已经是第 1 关', icon: 'none' });
      return;
    }
    this.loadLevel(st.index);
  },

  loadLevel(levelNo) {
    this.state = Sokoban.newGame(this.pack, levelNo - 1);
    this.setData({ dlgOpen: false, dlgRank: '', dlgRankOn: false });
    this.measure();
  },

  finishRun() {
    if (!this.submitted) this.submitRank();
    this.setData({ runDone: true, dlgOpen: false });
    wx.showToast({ title: '成绩已上报', icon: 'none' });
    setTimeout(() => {
      this.goBack();
    }, 380);
  },

  submitRank(silent) {
    if (this.submitted || this.runCleared <= 0) return;
    this.submitted = true;
    const pack = this.pack;
    const cleared = this.runCleared;
    const steps = this.runSteps;
    ScoreRank.addRecord('sokoban', pack, { score: cleared, sub: steps })
      .then((res) => {
        if (silent) return;
        const rank = (res && res.rank) || 0;
        let text = '';
        if (!rank) {
          text = '已记录，未进入前 50';
        } else if (res.source === 'cloud') {
          text = '已上传全服榜 · 当前第 ' + rank + ' 名';
        } else {
          text = '已存到本机 · 第 ' + rank + ' 名' + (res.errorText ? '（' + res.errorText + '）' : '');
        }
        this.setData({ dlgRank: text, dlgRankOn: !!rank });
      })
      .catch(() => {
        if (!silent) this.setData({ dlgRank: '成绩上报失败，可稍后在排行榜刷新', dlgRankOn: false });
      });
  },

  // ---------- 导航 ----------

  goRank() {
    wx.navigateTo({ url: '/pages/sokoban/rank/rank?mode=' + this.pack });
  },

  goBack() {
    this.submitRank(true);
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/home/home' });
      },
    });
  },

  onShareAppMessage() {
    return {
      title: '推箱子：第 ' + this.data.levelNo + ' 关，你来试试',
      path: '/pages/sokoban/index/index',
    };
  },
});
