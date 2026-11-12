// 数字合成的通关统计
//
// 两份数据：
//   本机 —— 单 key `game2048_wins_v1`，存各模式通关次数与个人最佳
//           （最高分 / 最高方块），离线也能看，云端失败时兜底；
//   云端 —— 集合 `game2048_wins`，每通关一次写一条 { mode, score, max, at, ver }，
//           再用一次聚合按 mode 分组，得到全服各模式的通关数量。
//
// 云端访问统一走 utils/cloud.js（与排行榜共用环境与初始化），
// 本文件只负责「统计怎么算」和「云端不可用时怎么降级」，不碰 wx.cloud。
//
// 接云开发（控制台一步，不改代码）：
//   云开发控制台 → 数据库 → 新建集合 game2048_wins，
//   权限选「所有用户可读，仅创建者可读写」，
//   选「仅创建者可读写」时只能统计到自己那条，全服数字会偏小。
// 没有云环境时全部自动降级本机，游戏与统计都不受影响。

const Cloud = require('./cloud.js');
const G = require('./game2048.js');

const KEY = 'game2048_wins_v1';
const COLLECTION = 'game2048_wins';
// 模式表（目标数字）如果有变动，就把 ver 加一，旧记录自动不进新榜
const SCHEMA_VER = 1;

function emptyCounts() {
  const counts = {};
  G.MODE_ORDER.forEach(function (mode) {
    counts[mode] = 0;
  });
  return counts;
}

function emptyBest() {
  const best = {};
  G.MODE_ORDER.forEach(function (mode) {
    best[mode] = { score: 0, max: 0 };
  });
  return best;
}

function emptyData() {
  return { v: 1, counts: emptyCounts(), best: emptyBest() };
}

// ---------- 本机 ----------

function load() {
  let raw = null;
  try {
    raw = wx.getStorageSync(KEY);
  } catch (err) {
    raw = null;
  }
  if (!raw || typeof raw !== 'object') return emptyData();

  const data = emptyData();
  const counts = raw.counts && typeof raw.counts === 'object' ? raw.counts : {};
  const best = raw.best && typeof raw.best === 'object' ? raw.best : {};

  G.MODE_ORDER.forEach(function (mode) {
    const n = Math.floor(Number(counts[mode]));
    if (n > 0) data.counts[mode] = n;

    const b = best[mode] && typeof best[mode] === 'object' ? best[mode] : null;
    if (b) {
      data.best[mode] = {
        score: Math.max(0, Math.round(Number(b.score) || 0)),
        max: Math.max(0, Math.round(Number(b.max) || 0)),
      };
    }
  });
  return data;
}

function save(data) {
  try {
    wx.setStorageSync(KEY, data);
    return true;
  } catch (err) {
    return false;
  }
}

function countsOf() {
  return load().counts;
}

function myTotal() {
  const counts = load().counts;
  let sum = 0;
  G.MODE_ORDER.forEach(function (mode) {
    sum += counts[mode] || 0;
  });
  return sum;
}

// 通关一次 +1（本机），返回该模式最新次数
function addWinLocal(mode) {
  const key = G.modeOf(mode);
  const data = load();
  data.counts[key] = (data.counts[key] || 0) + 1;
  save(data);
  return data.counts[key];
}

function bestOf(mode) {
  return load().best[G.modeOf(mode)];
}

// 记录个人最佳：分数与最大方块分别取更好值，返回更新后的两项
function saveBest(mode, score, max) {
  const key = G.modeOf(mode);
  const data = load();
  const prev = data.best[key] || { score: 0, max: 0 };
  const next = {
    score: Math.max(prev.score || 0, Math.round(Number(score) || 0)),
    max: Math.max(prev.max || 0, Math.round(Number(max) || 0)),
  };
  data.best[key] = next;
  save(data);
  return next;
}

function clear() {
  save(emptyData());
}

// ---------- 云端 ----------

let lastFail = '';

function noteFail(err) {
  lastFail = err ? String(err) : '';
}

function lastErrorText() {
  return lastFail ? Cloud.explain(lastFail) : '';
}

// 写一条全服通关记录 → Promise<boolean>
function syncWin(mode, detail) {
  const d = detail || {};
  const data = {
    mode: G.modeOf(mode),
    target: G.targetOf(mode),
    score: Math.max(0, Math.round(Number(d.score) || 0)),
    max: Math.max(0, Math.round(Number(d.max) || 0)),
    at: Number(d.at) || Date.now(),
    ver: SCHEMA_VER,
  };
  return Cloud.add(COLLECTION, data).then(function (res) {
    if (!res.ok) {
      noteFail(res.error);
      return false;
    }
    noteFail('');
    return true;
  });
}

// 全服各模式通关数 → Promise<{ counts, total } | null>，null 表示云端不可用
function fetchGlobal() {
  return Cloud.group(COLLECTION, { fields: ['mode'], where: { ver: SCHEMA_VER } }).then(function (res) {
    if (!res.ok) {
      noteFail(res.error);
      return null;
    }
    noteFail('');
    const counts = emptyCounts();
    let total = 0;
    (res.list || []).forEach(function (g) {
      const key = g && g.key ? g.key : null;
      const mode = key && key.mode ? key.mode : key;
      if (!G.MODES[mode]) return; // 只统计当前三种模式
      const n = Math.floor(Number(g && g.n) || 0);
      if (n <= 0) return;
      counts[mode] += n;
      total += n;
    });
    return { counts: counts, total: total };
  });
}

module.exports = {
  KEY: KEY,
  COLLECTION: COLLECTION,
  SCHEMA_VER: SCHEMA_VER,
  emptyCounts: emptyCounts,
  emptyData: emptyData,
  load: load,
  save: save,
  countsOf: countsOf,
  myTotal: myTotal,
  addWinLocal: addWinLocal,
  bestOf: bestOf,
  saveBest: saveBest,
  clear: clear,
  syncWin: syncWin,
  fetchGlobal: fetchGlobal,
  lastErrorText: lastErrorText,
};
