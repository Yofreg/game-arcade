// 黑白棋联机房间 —— 只负责「房间怎么建、怎么同步」，不碰 wx.cloud
//
// 权限设计与数据模型（重要）：
//   微信云数据库最常用、最安全的权限是「所有用户可读，仅创建者可读写」。
//   在这种权限下，玩家 A 改不了玩家 B 创建的文档。所以房间不用「一条共享文档」，
//   而是「一人一条」：
//     { room: '4821', role: 'host' | 'guest', color: 1|2,
//       moves: [{ x, y, seq }], at, beat }
//   各自只往自己那条里追加自己的落子（seq = 落子前的总手数），
//   双方读取房间下所有文档、按 seq 合并回放，得到完全一致的棋盘。
//   这样既不需要更高权限，也不存在两边同时写的冲突。
//
// 接云开发需要（控制台两步，不改代码）：
//   1) 开通云开发（环境 ID 在 cloud.js，与排行榜共用）；
//   2) 新建集合 othello_rooms，权限选「所有用户可读，仅创建者可读写」。

const Cloud = require('./cloud.js');
const O = require('./othello.js');

const COLLECTION = 'othello_rooms';
const POLL_MS = 1200; // 轮询间隔：再快意义不大，还费流量
const CODE_TRIES = 4;

function normCode(code) {
  const s = String(code == null ? '' : code).trim();
  return /^\d{4}$/.test(s) ? s : '';
}

function makeCode(rng) {
  const r = typeof rng === 'function' ? rng() : Math.random();
  let v = Number(r);
  if (!(v >= 0 && v < 1)) v = 0;
  return String(1000 + Math.floor(v * 9000));
}

// 找一个没被占用的房间号；云端不可用直接返回 null（上层提示要开云开发）
function findFreeCode(left) {
  const rest = left == null ? CODE_TRIES : left;
  const code = makeCode();
  return Cloud.fetch(COLLECTION, { where: { room: code }, limit: 1 }).then(function (res) {
    if (!res.ok) return null;
    if (!res.list.length) return code;
    if (rest <= 1) return null;
    return findFreeCode(rest - 1);
  });
}

// 建房 → Promise<{ ok, code, id, color }>
function createRoom(color) {
  const myColor = Number(color) === O.WHITE ? O.WHITE : O.BLACK;
  return findFreeCode().then(function (code) {
    if (!code) return { ok: false, error: 'cloud-off' };
    const now = Date.now();
    return Cloud.add(COLLECTION, {
      room: code,
      role: 'host',
      color: myColor,
      moves: [],
      at: now,
      beat: now,
    }).then(function (res) {
      if (!res.ok) return res;
      return { ok: true, code: code, id: res.id, color: myColor };
    });
  });
}

// 进房 → Promise<{ ok, id, color, hostColor }>
// 错误码：bad-code / room-not-found / room-full / cloud-off
function joinRoom(code) {
  const room = normCode(code);
  if (!room) return Promise.resolve({ ok: false, error: 'bad-code' });

  return Cloud.fetch(COLLECTION, { where: { room: room, role: 'host' }, limit: 1 }).then(function (res) {
    if (!res.ok) return res;
    const host = res.list[0];
    if (!host) return { ok: false, error: 'room-not-found' };

    return Cloud.fetch(COLLECTION, { where: { room: room, role: 'guest' }, limit: 1 }).then(function (res2) {
      if (!res2.ok) return res2;
      if (res2.list.length) return { ok: false, error: 'room-full' };

      const hostColor = Number(host.color) === O.WHITE ? O.WHITE : O.BLACK;
      const color = O.opponent(hostColor);
      const now = Date.now();
      return Cloud.add(COLLECTION, {
        room: room,
        role: 'guest',
        color: color,
        moves: [],
        at: now,
        beat: now,
      }).then(function (added) {
        if (!added.ok) return added;
        return { ok: true, id: added.id, color: color, hostColor: hostColor };
      });
    });
  });
}

// 读房间 → Promise<{ ok, host, guest, ready }>
function fetchRoom(code) {
  const room = normCode(code);
  if (!room) return Promise.resolve({ ok: false, error: 'bad-code' });

  return Cloud.fetch(COLLECTION, { where: { room: room }, limit: 10 }).then(function (res) {
    if (!res.ok) return res;
    let host = null;
    let guest = null;
    res.list.forEach(function (d) {
      if (d.role === 'host' && !host) host = d;
      if (d.role === 'guest' && !guest) guest = d;
    });
    return { ok: true, host: host, guest: guest, ready: !!(host && guest) };
  });
}

// 把我这一方的落子整体写回自己那条文档
function pushMoves(id, moves) {
  const list = (moves || []).map(function (m) {
    return { x: m.x, y: m.y, seq: m.seq };
  });
  return Cloud.update(COLLECTION, id, { moves: list, beat: Date.now() });
}

// 退出房间：删掉自己那条，对手轮询时就会发现
function leave(id) {
  return Cloud.remove(COLLECTION, id);
}

// 两边文档 → 按 seq 排好的棋谱
function mergeMoves(host, guest) {
  const out = [];
  [host, guest].forEach(function (doc) {
    if (!doc || doc.moves == null) return;
    const list = Array.isArray(doc.moves) ? doc.moves : [];
    const color = Number(doc.color) === O.WHITE ? O.WHITE : O.BLACK;
    list.forEach(function (m) {
      if (!m) return;
      const seq = Math.floor(Number(m.seq));
      const x = Math.floor(Number(m.x));
      const y = Math.floor(Number(m.y));
      if (!(seq >= 0)) return;
      if (!(x >= 0 && x < O.N && y >= 0 && y < O.N)) return;
      out.push({ x: x, y: y, seq: seq, color: color });
    });
  });
  out.sort(function (a, b) {
    return a.seq - b.seq;
  });
  return out;
}

// 棋谱回放成棋盘：seq 必须与当前手数对得上，否则跳过（重复、脏数据都不会打乱棋局）
function replay(moves) {
  let state = O.createState();
  const list = moves || [];
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    if (state.over) break;
    if (Math.floor(Number(m.seq)) !== state.moves) continue;
    if (!O.isLegal(state.board, m.x, m.y, state.turn)) continue;
    const res = O.applyMove(state, m.x, m.y);
    if (res.ok) state = res.state;
  }
  return state;
}

// 从房间快照里取我 / 对手那一条
function docOf(snapshot, role) {
  if (!snapshot) return null;
  return role === 'guest' ? snapshot.guest : snapshot.host;
}

function rivalOf(snapshot, role) {
  if (!snapshot) return null;
  return role === 'guest' ? snapshot.host : snapshot.guest;
}

function errorText(code) {
  if (code === 'room-not-found') return '房间不存在，检查一下房间号';
  if (code === 'room-full') return '房间已经满员了';
  if (code === 'bad-code') return '请输入 4 位数字房间号';
  if (code === 'cloud-off' || code === 'cloud-not-ready') return '云端不可用，请先开通云开发';
  return '连接失败，请重试';
}

module.exports = {
  COLLECTION: COLLECTION,
  POLL_MS: POLL_MS,
  normCode: normCode,
  makeCode: makeCode,
  createRoom: createRoom,
  joinRoom: joinRoom,
  fetchRoom: fetchRoom,
  pushMoves: pushMoves,
  leave: leave,
  mergeMoves: mergeMoves,
  replay: replay,
  docOf: docOf,
  rivalOf: rivalOf,
  errorText: errorText,
};
