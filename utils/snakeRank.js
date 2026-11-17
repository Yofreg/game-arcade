// 贪吃蛇无尽榜的业务层：一张表 snake_rank、一个榜单页 pages/snake/rank。
//
// 只统计「无尽模式」：经典 / 娱乐到 1000 分就结束，分数天花板一样高，
// 排出来没有意义；无尽模式没有上限，谁撑得久谁在上面。
//
// 文档形状：{ mode: 'endless', score, speed, length, at, ver }
//   排序：分数 desc → 速度 desc（同为 X 分，跑得快的那局更难）→ 时间 asc。
//
// 集合要在云开发控制台手动新建（snake_rank，权限「所有用户可读，仅创建者可读写」）。
// 不建也能玩：自动降级成本机记录，并在界面上写明是哪张集合出的问题。

const Cloud = require('./cloud.js');

const MODE = 'endless';
const COLLECTION = 'snake_rank';
const SCHEMA_VER = 1;
const CLOUD_LIMIT = 50;
const LOCAL_LIMIT = 20;
const LOCAL_PREFIX = 'snake_rank_v1_';

let lastFail = '';

function noteFail(err) {
  lastFail = err ? String(err) : '';
}

function lastErrorText() {
  return lastFail ? Cloud.explain(lastFail) : '';
}

// 目前只有无尽模式上榜，其它模式一律收口到 endless，避免脏数据另开一张榜
function modeOf() {
  return MODE;
}

function localKey() {
  return LOCAL_PREFIX + MODE;
}

function normalizeDoc(doc) {
  return {
    id: doc._id || doc.id || '',
    mode: MODE,
    score: Math.max(0, Math.round(Number(doc.score) || 0)),
    speed: Math.max(0, Number(doc.speed) || 1),
    length: Math.max(0, Math.round(Number(doc.length) || 0)),
    at: Number(doc.at) || 0,
  };
}

function orderBy() {
  return [
    { field: 'score', dir: 'desc' },
    { field: 'speed', dir: 'desc' },
    { field: 'at', dir: 'asc' },
  ];
}

function compare(a, b) {
  if (b.score !== a.score) return b.score - a.score;
  if (b.speed !== a.speed) return b.speed - a.speed;
  return a.at - b.at;
}

// ---------- 云端 ----------

function whereOf() {
  return { mode: MODE, score: Cloud.gt(0), ver: SCHEMA_VER };
}

function fetchCloud(limit) {
  return Cloud.fetch(COLLECTION, {
    where: whereOf(),
    orderBy: orderBy(),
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

function addCloud(entry) {
  return Cloud.add(COLLECTION, {
    mode: MODE,
    score: entry.score,
    speed: entry.speed,
    length: entry.length,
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

function countCloud() {
  return Cloud.group(COLLECTION, {
    where: { mode: MODE, ver: SCHEMA_VER },
  }).then(function (res) {
    if (!res.ok) {
      noteFail(res.error);
      return null;
    }
    let total = 0;
    (res.list || []).forEach(function (g) {
      total += g.n || 0;
    });
    return total;
  });
}

// ---------- 本机（降级用） ----------

function readLocal() {
  try {
    const list = wx.getStorageSync(localKey());
    if (!Array.isArray(list)) return [];
    return list.map(normalizeDoc).filter(function (item) {
      return item.score > 0;
    });
  } catch (err) {
    return [];
  }
}

function addLocal(entry) {
  const list = readLocal();
  list.push(entry);
  list.sort(compare);
  const trimmed = list.slice(0, LOCAL_LIMIT);
  try {
    wx.setStorageSync(localKey(), trimmed);
  } catch (err) {
    /* 存不进去也不影响游戏 */
  }
  const index = trimmed.indexOf(entry);
  return { rank: index >= 0 ? index + 1 : 0 };
}

// ---------- 对外 ----------

// 写入一局无尽成绩 → { rank, source, best, errorText }
function addRecord(record) {
  const entry = {
    score: Math.max(0, Math.round(Number(record && record.score) || 0)),
    speed: Math.max(1, Number(record && record.speed) || 1),
    length: Math.max(0, Math.round(Number(record && record.length) || 0)),
    at: Number(record && record.at) || Date.now(),
  };

  // 0 分不上榜：榜尾挂一堆 0 分没有意义
  if (entry.score <= 0) {
    return Promise.resolve({ rank: 0, source: 'none', best: 0 });
  }

  return addCloud(entry).then(function (id) {
    if (!id) {
      const local = addLocal(entry);
      return { rank: local.rank, source: 'local', best: 0, errorText: lastErrorText() };
    }
    return fetchCloud(CLOUD_LIMIT).then(function (list) {
      if (!list) return { rank: 0, source: 'cloud', errorText: lastErrorText() };
      let rank = 0;
      for (let i = 0; i < list.length; i++) {
        if (list[i].id === id) {
          rank = i + 1;
          break;
        }
      }
      return { rank: rank, source: 'cloud', best: list.length ? list[0].score : entry.score };
    });
  });
}

function fetchRows() {
  return fetchCloud(CLOUD_LIMIT).then(function (list) {
    if (!list) {
      const local = readLocal().sort(compare);
      return { rows: toRows(local, 'local'), source: 'local', errorText: lastErrorText() };
    }
    return { rows: toRows(list, 'cloud'), source: 'cloud' };
  });
}

function fetchCount() {
  return countCloud().then(function (total) {
    if (total === null) {
      return { count: readLocal().length, source: 'local', errorText: lastErrorText() };
    }
    return { count: total, source: 'cloud' };
  });
}

function toRows(list) {
  return list.map(function (item, i) {
    return {
      id: (item.id || 'local-' + i) + '-' + item.at,
      rank: i + 1,
      scoreText: item.score + ' 分',
      lenText: item.length > 0 ? item.length + ' 长' : '—',
      speedText: (item.speed || 1).toFixed(1) + '×',
      dateText: formatDate(item.at),
    };
  });
}

function pad2(n) {
  return n < 10 ? '0' + n : '' + n;
}

function formatDate(at) {
  if (!at) return '';
  const d = new Date(at);
  return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

function sourceText(source) {
  return source === 'cloud' ? '云端排行 · 全部玩家' : '本机排行 · 未连接云开发';
}

module.exports = {
  MODE: MODE,
  COLLECTION: COLLECTION,
  SCHEMA_VER: SCHEMA_VER,
  CLOUD_LIMIT: CLOUD_LIMIT,
  LOCAL_LIMIT: LOCAL_LIMIT,
  LOCAL_PREFIX: LOCAL_PREFIX,
  modeOf: modeOf,
  localKey: localKey,
  addRecord: addRecord,
  fetchRows: fetchRows,
  fetchCount: fetchCount,
  readLocal: readLocal,
  compare: compare,
  orderBy: orderBy,
  whereOf: whereOf,
  normalizeDoc: normalizeDoc,
  lastErrorText: lastErrorText,
  formatDate: formatDate,
  sourceText: sourceText,
};
