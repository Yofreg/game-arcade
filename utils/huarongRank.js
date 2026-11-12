// 数字华容道排行榜业务层。
//
// 结构与 utils/columnsRank.js 一致（云端优先、失败降级本机），差异在排序维度：
// 华容道没有「分」，只有「步数」和「用时」，两者都是越小越好，所以榜单支持
// 两种排序：按用时 / 按步数，另一个字段做次级比较，保证顺序稳定。
//
// 云端集合 huarong_rank 需要在云开发控制台新建，
// 权限选「所有用户可读，仅创建者可读写」（否则只能读到自己那条）。
// 文档字段：mode / steps / timeMs / at / ver
//
// ver 是难度表版本的标记：3 种难度时 easy 是 4 × 4，改成 4 种后 easy 变成 3 × 3，
// 旧记录挂在同名 mode 上会串档，所以写入带 ver=2、查询也只认 ver=2。

const Cloud = require('./cloud.js');

const COLLECTION = 'huarong_rank';
const SCHEMA_VER = 2;
const CLOUD_LIMIT = 50;
const LOCAL_LIMIT = 20;
const LOCAL_PREFIX = 'huarong_rank_v2_';

const MODE_NAMES = {
  easy: '简单模式',
  normal: '普通模式',
  hard: '困难模式',
  hell: '地狱模式',
};

const MODE_ORDER = ['easy', 'normal', 'hard', 'hell'];

const SORT_NAMES = {
  time: '按用时',
  steps: '按步数',
};

const SORTS = ['time', 'steps'];

function modeOf(mode) {
  return MODE_NAMES[mode] ? mode : 'easy';
}

function modeName(mode) {
  return MODE_NAMES[modeOf(mode)];
}

function sortOf(sort) {
  return sort === 'steps' ? 'steps' : 'time';
}

function normalizeDoc(doc) {
  return {
    id: doc._id || '',
    steps: Math.max(0, Math.round(Number(doc.steps) || 0)),
    timeMs: Math.max(0, Math.round(Number(doc.timeMs) || 0)),
    at: Number(doc.at) || 0,
  };
}

// 主排序字段在前，另一个字段兜底
function orderBy(sort) {
  if (sortOf(sort) === 'steps') {
    return [
      { field: 'steps', dir: 'asc' },
      { field: 'timeMs', dir: 'asc' },
    ];
  }
  return [
    { field: 'timeMs', dir: 'asc' },
    { field: 'steps', dir: 'asc' },
  ];
}

function compareBy(sort) {
  const key = sortOf(sort);
  return function (a, b) {
    const first = key === 'steps' ? a.steps - b.steps : a.timeMs - b.timeMs;
    if (first !== 0) return first;
    const second = key === 'steps' ? a.timeMs - b.timeMs : a.steps - b.steps;
    if (second !== 0) return second;
    return a.at - b.at;
  };
}

// ---------- 云端 ----------

// 最近一次云端失败的原因（翻译成中文短句），用于界面上告知用户到底是
// 集合没建、权限不对还是超时——只显示「未连接云开发」没法排查。
let lastFail = '';

function noteFail(err) {
  lastFail = err ? String(err) : '';
}

function lastErrorText() {
  return lastFail ? Cloud.explain(lastFail) : '';
}

function fetchCloud(mode, sort, limit) {
  return Cloud.fetch(COLLECTION, {
    where: { mode: modeOf(mode), steps: Cloud.gt(0), ver: SCHEMA_VER },
    orderBy: orderBy(sort),
    limit: limit || CLOUD_LIMIT,
  }).then(function (res) {
    if (!res.ok) {
      noteFail(res.error);
      return null;
    }
    noteFail('');
    return res.list.map(normalizeDoc);
  });
}

function addCloud(mode, entry) {
  return Cloud.add(COLLECTION, {
    mode: modeOf(mode),
    steps: entry.steps,
    timeMs: entry.timeMs,
    at: entry.at,
    ver: SCHEMA_VER,
  }).then(function (res) {
    if (!res.ok) {
      noteFail(res.error);
      return null;
    }
    return res.id;
  });
}

// 全服各模式的完成局数：一次聚合拿全部模式
function fetchDoneCloud() {
  return Cloud.group(COLLECTION, { fields: ['mode'], where: { ver: SCHEMA_VER } }).then(function (res) {
    if (!res.ok) {
      noteFail(res.error);
      return null;
    }
    const counts = { easy: 0, normal: 0, hard: 0, hell: 0 };
    (res.list || []).forEach(function (g) {
      const key = g && g.key ? g.key : null;
      const mode = key && key.mode ? key.mode : key;
      if (counts[mode] != null) counts[mode] += g.n;
    });
    return counts;
  });
}

// ---------- 本机存储（降级用） ----------

function localKey(mode) {
  return LOCAL_PREFIX + modeOf(mode);
}

function readLocal(mode) {
  try {
    const list = wx.getStorageSync(localKey(mode));
    if (!Array.isArray(list)) return [];
    return list
      .map(function (item) {
        return normalizeDoc(item);
      })
      .filter(function (item) {
        return item.steps > 0;
      })
      .sort(compareBy('time'));
  } catch (err) {
    return [];
  }
}

function addLocal(mode, entry) {
  const list = readLocal(mode);
  list.push(entry);
  list.sort(compareBy('time'));
  const trimmed = list.slice(0, LOCAL_LIMIT);
  try {
    wx.setStorageSync(localKey(mode), trimmed);
  } catch (err) {
    /* 存储失败不影响游戏 */
  }
  const index = trimmed.indexOf(entry);
  return { rank: index >= 0 ? index + 1 : 0, list: trimmed };
}

function localDone() {
  const counts = {};
  Object.keys(MODE_NAMES).forEach(function (mode) {
    counts[mode] = readLocal(mode).length;
  });
  return counts;
}

// ---------- 对外接口 ----------

// 写入一条完成记录 → Promise<{ rank, source }>
function addRecord(mode, record) {
  const entry = {
    steps: Math.max(0, Math.round(Number(record.steps) || 0)),
    timeMs: Math.max(0, Math.round(Number(record.timeMs) || 0)),
    at: Number(record.at) || Date.now(),
  };

  // 没走一步就「完成」只可能是没打乱，不算成绩
  if (entry.steps <= 0) {
    return Promise.resolve({ rank: 0, source: 'none' });
  }

  return addCloud(mode, entry).then(function (id) {
    if (!id) {
      const local = addLocal(mode, entry);
      return { rank: local.rank, source: 'local', errorText: lastErrorText() };
    }
    return fetchCloud(mode, 'time', CLOUD_LIMIT).then(function (list) {
      if (!list) return { rank: 0, source: 'cloud', errorText: lastErrorText() };
      let rank = 0;
      for (let i = 0; i < list.length; i++) {
        if (list[i].id === id) {
          rank = i + 1;
          break;
        }
      }
      return { rank: rank, source: 'cloud' };
    });
  });
}

function fetchRows(mode, sort) {
  return fetchCloud(mode, sort, CLOUD_LIMIT).then(function (list) {
    if (!list) {
      const local = readLocal(mode).sort(compareBy(sort));
      return { rows: toRows(local, 'local'), source: 'local', errorText: lastErrorText() };
    }
    return { rows: toRows(list, 'cloud'), source: 'cloud' };
  });
}

// 全服各模式完成局数；云端不可用时退回本机（本机只统计自己这台）
function fetchDone() {
  return fetchDoneCloud().then(function (counts) {
    if (!counts) return { counts: localDone(), source: 'local', errorText: lastErrorText() };
    return { counts: counts, source: 'cloud' };
  });
}

function toRows(list, source) {
  return list.map(function (item, i) {
    return {
      id: (item.id || source + '-' + i) + '-' + item.at,
      rank: i + 1,
      steps: item.steps,
      timeText: formatDuration(item.timeMs),
      stepsText: item.steps + ' 步',
      dateText: formatDate(item.at),
    };
  });
}

function pad2(n) {
  return n < 10 ? '0' + n : '' + n;
}

function formatDuration(ms) {
  const total = Math.floor((ms || 0) / 1000);
  return pad2(Math.floor(total / 60)) + ':' + pad2(total % 60);
}

function formatDate(at) {
  if (!at) return '';
  const d = new Date(at);
  return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

function sourceText(source) {
  return source === 'cloud' ? '云端排行 · 全部玩家' : '本机排行 · 未连接云开发';
}

function sortName(sort) {
  return SORT_NAMES[sortOf(sort)];
}

module.exports = {
  COLLECTION: COLLECTION,
  LOCAL_LIMIT: LOCAL_LIMIT,
  CLOUD_LIMIT: CLOUD_LIMIT,
  MODE_NAMES: MODE_NAMES,
  MODE_ORDER: MODE_ORDER,
  SORT_NAMES: SORT_NAMES,
  SORTS: SORTS,
  addRecord: addRecord,
  fetchRows: fetchRows,
  fetchDone: fetchDone,
  readLocal: readLocal,
  localDone: localDone,
  compareBy: compareBy,
  orderBy: orderBy,
  lastErrorText: lastErrorText,
  normalizeDoc: normalizeDoc,
  modeName: modeName,
  modeOf: modeOf,
  sortOf: sortOf,
  sortName: sortName,
  formatDuration: formatDuration,
  formatDate: formatDate,
  sourceText: sourceText,
};
