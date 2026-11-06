const O = require('../../../utils/othello.js');
const Room = require('../../../utils/othelloRoom.js');
const Safe = require('../../../utils/safe.js');

function tip(text) {
  wx.showToast({ title: text, icon: 'none', duration: 1400 });
}

Page({
  data: {
    phase: 'idle', // idle 选建/加入 → waiting 等对手
    code: '',
    color: O.BLACK,
    colorLabel: '执黑（先手）',
    joinCode: '',
    busy: false,
    waitText: '',
    statusText: '',
    capRight: 100,
    narrow: false,
  },

  onLoad() {
    const cap = Safe.capsule();
    this.setData({ capRight: cap.padRight, narrow: cap.width < 620 });
    this.myDocId = '';
    this.joinedRole = '';
    this.waitTimer = null;
    this.waited = 0;
    this.navigated = false;
  },

  onUnload() {
    this.stopWaiting();
    // 还在等对手就退出：把房间删掉，别留垃圾文档
    if (this.myDocId && !this.navigated) {
      Room.leave(this.myDocId);
      this.myDocId = '';
    }
  },

  // ---------- 建房 ----------

  createRoom() {
    if (this.data.busy) return;
    this.setData({ busy: true, statusText: '' });

    Room.createRoom(O.BLACK)
      .then((res) => {
        if (!res.ok) {
          this.setData({ busy: false });
          this.fail(res.error);
          return;
        }
        this.myDocId = res.id;
        this.joinedRole = 'host';
        this.setData({
          busy: false,
          phase: 'waiting',
          code: res.code,
          color: res.color,
          colorLabel: res.color === O.WHITE ? '执白（后手）' : '执黑（先手）',
          statusText: '把房间号发给好友，等对方进来就开始',
        });
        this.startWaiting();
      })
      .catch(() => {
        this.setData({ busy: false });
        this.fail('unknown');
      });
  },

  // ---------- 加入 ----------

  onJoinInput(event) {
    this.setData({ joinCode: String(event.detail.value || '').replace(/\D/g, '').slice(0, 4) });
  },

  joinRoom() {
    if (this.data.busy) return;
    const code = Room.normCode(this.data.joinCode);
    if (!code) {
      tip('请输入 4 位数字房间号');
      return;
    }
    this.setData({ busy: true, statusText: '' });

    Room.joinRoom(code)
      .then((res) => {
        this.setData({ busy: false });
        if (!res.ok) {
          this.fail(res.error);
          return;
        }
        this.myDocId = res.id;
        this.joinedRole = 'guest';
        // 加入成功就是双方都到齐了，直接进对局
        this.enterGame(code, res.id, res.color, 'guest');
      })
      .catch(() => {
        this.setData({ busy: false });
        this.fail('unknown');
      });
  },

  // ---------- 等对手 ----------

  startWaiting() {
    this.stopWaiting();
    this.waited = 0;
    this.setData({ waitText: '已等待 0 秒' });
    this.waitTimer = setInterval(() => {
      this.waited += Math.round(Room.POLL_MS / 1000 * 10) / 10;
      this.setData({ waitText: '已等待 ' + Math.floor(this.waited) + ' 秒' });
      this.checkRoom();
    }, Room.POLL_MS);
    this.checkRoom();
  },

  stopWaiting() {
    if (this.waitTimer) {
      clearInterval(this.waitTimer);
      this.waitTimer = null;
    }
  },

  checkRoom() {
    if (this.data.phase !== 'waiting' || this.busy || this.navigated) return;
    if (this.checking) return;
    this.checking = true;

    Room.fetchRoom(this.data.code)
      .then((res) => {
        this.checking = false;
        if (this.navigated) return;
        if (!res.ok) {
          this.setData({ statusText: '网络不稳，正在重试…' });
          return;
        }
        if (!res.ready) return;
        // 对手到了：自己这一条的 id 以云端为准（防止本地丢失）
        const mine = Room.docOf(res, 'host');
        if (mine && mine._id) this.myDocId = mine._id;
        this.enterGame(this.data.code, this.myDocId, this.data.color, 'host');
      })
      .catch(() => {
        this.checking = false;
        this.setData({ statusText: '网络不稳，正在重试…' });
      });
  },

  enterGame(code, id, color, role) {
    if (this.navigated) return;
    this.navigated = true;
    this.stopWaiting();
    const url =
      '/pages/othello/game/game?mode=online&room=' + code + '&id=' + id + '&color=' + color + '&role=' + role;
    wx.redirectTo({
      url: url,
      fail: () => {
        this.navigated = false;
        tip('进入对局失败，请重试');
        this.startWaiting();
      },
    });
  },

  // ---------- 其他 ----------

  fail(code) {
    wx.showModal({
      title: '开不了房间',
      content: Room.errorText(code),
      showCancel: false,
      confirmText: '知道了',
    });
  },

  copyCode() {
    const code = this.data.code;
    if (!code) return;
    wx.setClipboardData({
      data: code,
      success() {
        tip('房间号已复制，发给好友吧');
      },
      fail() {
        tip('复制失败，手动念给对手吧');
      },
    });
  },

  cancelRoom() {
    this.stopWaiting();
    if (this.myDocId) {
      Room.leave(this.myDocId);
      this.myDocId = '';
    }
    this.setData({ phase: 'idle', code: '', waitText: '', statusText: '' });
  },

  goBack() {
    if (this.data.phase === 'waiting') {
      this.cancelRoom();
    }
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/othello/index/index' });
      },
    });
  },
});
