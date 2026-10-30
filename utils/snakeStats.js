// 贪吃蛇通关统计
//
// 两份数据：
//   本机 —— 单 key `snake_wins_v1` 累计，离线也能看，写云端失败时兜底；
//   云端 —— 集合 `snake_wins`，每通关一次写一条 { mode, speed, at }，
//           再用聚合按「模式 × 倍率」分组，得到全服各格局数与总局数。
//
// 云端访问统一走 utils/cloud.js（与排行榜共用同一个环境与初始化），
// 本文件只负责「统计怎么算」和「云端不可用时怎么降级」，不碰 wx.cloud。
//
// 接云开发（只需在控制台做两步，不改代码）：
//   1) 开发者工具里开通云开发并创建环境（环境 ID 在 cloud.js）；
//   2) 云开发控制台 → 数据库 → 新建集合 snake_wins，
//      权限选「所有用户可读，仅创建者可读写」，
//      选「仅创建者可读写」时只能统计到自己那条，全服数字会偏小。
// 没有云环境时全部自动降级本机，游戏与统计页都不受影响。

const S = require('./snake.js');
const Cloud = require('./cloud.js');

const KEY = 'snake_wins_v1';
const COLLECTION = 'snake_wins';

function cellKey(mode, speed) {
  return String(mode) + '|' + String(Number(speed) || 1);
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

// 写一条全服通关记录 → Promise<boolean>，任何失败都静默返回 false
function syncWin(mode, speed) {
  const data = { mode: String(mode), speed: Number(speed) || 1, at: Date.now() };
  return Cloud.add(COLLECTION, data).then(function (res) {
    return res.ok;
  });
}

// 全服统计 → Promise<{ cells, total, last } | null>，null 表示云端不可用
function fetchGlobal() {
  // 一次聚合拿到全部「模式 × 倍率」分组，比 16 次 count 省事；
  // 同时取最新一条作为「最近一次通关」
  const grouped = Cloud.group(COLLECTION, { fields: ['mode', 'speed'], limit: 200 });
  const latest = Cloud.fetch(COLLECTION, { orderBy: [{ field: 'at', dir: 'desc' }], limit: 1 });

  return Promise.all([grouped, latest])
    .then(function (res) {
      if (!res[0] || !res[0].ok) return null; // 连分组都拿不到，交给调用方降级本机
      const cells = {};
      let total = 0;
      res[0].list.forEach(function (g) {
        const id = g && g.key ? g.key : {};
        if (!S.MODE_NAMES[id.mode]) return; // 只统计当前 4 个模式
        const speed = Number(id.speed);
        if (S.SPEED_VALUES.indexOf(speed) < 0) return; // 只统计 4 档倍率
        const n = Math.floor(Number(g.n) || 0);
        if (n <= 0) return;
        const k = cellKey(id.mode, speed);
        cells[k] = (cells[k] || 0) + n;
        total += n;
      });

      // 最近一条单独取，失败了不影响上面的统计
      const docs = res[1] && res[1].ok ? res[1].list : [];
      const d = docs[0];
      const lastSpeed = d ? Number(d.speed) : 0;
      const lastOk = d && S.MODE_NAMES[d.mode] && S.SPEED_VALUES.indexOf(lastSpeed) >= 0;
      const last = lastOk ? { mode: d.mode, speed: lastSpeed || 1, at: Number(d.at) || 0 } : null;
      return { cells: cells, total: total, last: last };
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
  syncWin: syncWin,
  fetchGlobal: fetchGlobal,
};
