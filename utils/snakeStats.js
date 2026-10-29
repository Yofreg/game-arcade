// 贪吃蛇通关统计
//
// 两份数据：
//   本机 —— 单 key `snake_wins_v1` 累计，离线也能看，写云端失败时兜底；
//   云端 —— 集合 `snake_wins`，每通关一次写一条 { mode, speed, at }，
//           再用聚合按「模式 × 倍率」分组，得到全服各格局数与总局数。
//
// 接云开发（与排行榜共用同一个环境，只需在控制台做两步，不改代码）：
//   1) 开发者工具里开通云开发并创建环境（rank.js 的 CLOUD_ENV 已在用）；
//   2) 云开发控制台 → 数据库 → 新建集合 snake_wins，
//      权限选「所有用户可读，仅创建者可读写」，
//      选「仅创建者可读写」时只能统计到自己那条，全服数字会偏小。
// 没有云环境时全部自动降级本机，游戏与统计页都不受影响。

const S = require('./snake.js');
const Rank = require('./rank.js');

const KEY = 'snake_wins_v1';
const COLLECTION = 'snake_wins';
const TIMEOUT_MS = 8000;

function cellKey(mode, speed) {
  return String(mode) + '|' + String(Number(speed) || 1);
}

function withTimeout(promise, ms) {
  return new Promise(function (resolve, reject) {
    let done = false;
    const timer = setTimeout(function () {
      if (!done) {
        done = true;
        reject(new Error('timeout'));
      }
    }, ms);
    promise.then(
      function (value) {
        if (!done) {
          done = true;
          clearTimeout(timer);
          resolve(value);
        }
      },
      function (err) {
        if (!done) {
          done = true;
          clearTimeout(timer);
          reject(err);
        }
      }
    );
  });
}

// ---------- 本机 ----------

function emptyData() {
  return { v: 1, cells: {}, last: null };
}

function load() {
  let raw = null;
  try {
    raw = wx.getStorageSync(KEY);
  } catch (err) {
    raw = null;
  }
  if (!raw || typeof raw !== 'object') return emptyData();

  const src = raw.cells && typeof raw.cells === 'object' ? raw.cells : {};
  const cells = {};
  Object.keys(src).forEach(function (k) {
    const n = Math.floor(Number(src[k]));
    if (n > 0) cells[k] = n;
  });

  const last = raw.last && raw.last.mode ? raw.last : null;
  return { v: 1, cells: cells, last: last };
}

function save(data) {
  try {
    wx.setStorageSync(KEY, data);
    return true;
  } catch (err) {
    return false;
  }
}

function winsOf(mode, speed) {
  const data = load();
  return data.cells[cellKey(mode, speed)] || 0;
}

// 通关一次 +1（本机），返回该格最新的局数
function addWin(mode, speed) {
  const data = load();
  const k = cellKey(mode, speed);
  data.cells[k] = (data.cells[k] || 0) + 1;
  data.last = { mode: String(mode), speed: Number(speed) || 1, at: Date.now() };
  save(data);
  return data.cells[k];
}

function totalOf(cells) {
  let sum = 0;
  Object.keys(cells).forEach(function (k) {
    sum += cells[k] || 0;
  });
  return sum;
}

function snapshot() {
  const data = load();
  return { cells: data.cells, last: data.last, total: totalOf(data.cells) };
}

function clear() {
  save(emptyData());
}

// ---------- 云端 ----------

function initCloud() {
  return Rank.initCloud();
}

function database() {
  return wx.cloud.database();
}

// 写一条全服通关记录 → Promise<boolean>，任何失败都静默返回 false
function syncWin(mode, speed) {
  return initCloud()
    .then(function (ok) {
      if (!ok) return false;
      const data = { mode: String(mode), speed: Number(speed) || 1, at: Date.now() };
      return withTimeout(database().collection(COLLECTION).add({ data: data }), TIMEOUT_MS).then(
        function () {
          return true;
        },
        function () {
          return false;
        }
      );
    })
    .catch(function () {
      return false;
    });
}

// 全服统计 → Promise<{ cells, total, last } | null>，null 表示云端不可用
function fetchGlobal() {
  return initCloud()
    .then(function (ok) {
      if (!ok) return null;
      const db = database();
      const $ = db.command.aggregate;
      // 一次聚合拿到全部「模式 × 倍率」分组，比 16 次 count 省事
      const groupQuery = db
        .collection(COLLECTION)
        .aggregate()
        .group({ _id: { mode: '$mode', speed: '$speed' }, n: $.sum(1) })
        .limit(200)
        .end();
      const lastQuery = db.collection(COLLECTION).orderBy('at', 'desc').limit(1).get();

      return Promise.all([withTimeout(groupQuery, TIMEOUT_MS), withTimeout(lastQuery, TIMEOUT_MS)]).then(function (res) {
        const groups = (res[0] && res[0].list) || [];
        const cells = {};
        let total = 0;
        groups.forEach(function (g) {
          const id = (g && g._id) || {};
          if (!S.MODE_NAMES[id.mode]) return; // 只统计当前 4 个模式
          const speed = Number(id.speed);
          if (S.SPEED_VALUES.indexOf(speed) < 0) return; // 只统计 4 档倍率
          const n = Math.floor(Number(g.n) || 0);
          if (n <= 0) return;
          const k = cellKey(id.mode, speed);
          cells[k] = (cells[k] || 0) + n;
          total += n;
        });

        const docs = (res[1] && res[1].data) || [];
        const d = docs[0];
        const lastSpeed = d ? Number(d.speed) : 0;
        const lastOk = d && S.MODE_NAMES[d.mode] && S.SPEED_VALUES.indexOf(lastSpeed) >= 0;
        const last = lastOk ? { mode: d.mode, speed: lastSpeed || 1, at: Number(d.at) || 0 } : null;
        return { cells: cells, total: total, last: last };
      });
    })
    .catch(function () {
      return null;
    });
}

module.exports = {
  KEY: KEY,
  COLLECTION: COLLECTION,
  cellKey: cellKey,
  load: load,
  save: save,
  winsOf: winsOf,
  addWin: addWin,
  totalOf: totalOf,
  snapshot: snapshot,
  clear: clear,
  initCloud: initCloud,
  syncWin: syncWin,
  fetchGlobal: fetchGlobal,
};
