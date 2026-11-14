// 跳一跳的排行榜业务层：一张表 jump_rank、一个榜单页 pages/jump/rank。
//
// 文档形状：{ score, jumps, at, ver }
//   其他游戏记的是「用时越短越好」，跳一跳记的是「分数越高越好」，
//   排序方向相反，所以单独一个模块，不去改扫雷/迷宫/连连看那套 asc 逻辑。
//
// 排序：分数 desc → 跳数 desc → 时间 asc 兜底，同分记录的名次不会抖动。
//
// 集合要在云开发控制台手动新建（jump_rank，权限「所有用户可读，仅创建者可读写」）。
// 不建也能玩：自动降级成本机记录，并在界面上写明是哪张集合出的问题。

const Cloud = require('./cloud.js');

const COLLECTION = 'jump_rank';
const SCHEMA_VER = 1;
const CLOUD_LIMIT = 50;
const LOCAL_LIMIT = 20;
const LOCAL_KEY = 'jump_rank_v1';

let lastFail = '';

function noteFail(err) {
  lastFail = err ? String(err) : '';
}

function lastErrorText() {
  return lastFail ? Cloud.explain(lastFail) : '';
}

function normalizeDoc(doc) {
  return {
    id: doc._id || doc.id || '',
    score: Math.max(0, Math.round(Number(doc.score) || 0)),
    jumps: Math.max(0, Math.round(Number(doc.jumps) || 0)),
    at: Number(doc.at) || 0,
  };
}

function orderBy() {
  return [
    { field: 'score', dir: 'desc' },
    { field: 'jumps', dir: 'desc' },
    { field: 'at', dir: 'asc' },
  ];
}

function compare(a, b) {
  if (b.score !== a.score) return b.score - a.score;
  if (b.jumps !== a.jumps) return b.jumps - a.jumps;
  return a.at - b.at;
}

// ---------- 云端 ----------

function fetchCloud(limit) {
  return Cloud.fetch(COLLECTION, {
    where: { score: Cloud.gt(0), ver: SCHEMA_VER },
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
    score: entry.score,
    jumps: entry.jumps,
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

// 全服挑战次数（一张表就是全部，不用再按 game 过滤）
function countCloud() {
  return Cloud.group(COLLECTION, { where: { ver: SCHEMA_VER } }).then(function (res) {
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
    const list = wx.getStorageSync(LOCAL_KEY);
    if (!Array.isArray(list)) return [];
    return list
      .map(function (item) {
        return normalizeDoc(item);
      })
      .filter(function (item) {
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
    wx.setStorageSync(LOCAL_KEY, trimmed);
  } catch (err) {
    /* 存不进去也不影响游戏 */
  }
  const index = trimmed.indexOf(entry);
  return { rank: index >= 0 ? index + 1 : 0 };
}

// ---------- 对外 ----------

// 写入一条成绩 → { rank, source, best, errorText }
function addRecord(record) {
  const entry = {
    score: Math.max(0, Math.round(Number(record.score) || 0)),
    jumps: Math.max(0, Math.round(Number(record.jumps) || 0)),
    at: Number(record.at) || Date.now(),
  };

  // 0 分不上榜：榜是按分数排的，垫底的 0 分没有任何意义
  if (entry.score <= 0) {
    return Promise.resolve({ rank: 0, source: 'none', best: 0 });
  }

  return addCloud(entry).then(function (id) {
    if (!id) {
      const local = addLocal(entry);
      return { rank: local.rank, source: 'local', errorText: lastErrorText() };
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

function toRows(list, source) {
  return list.map(function (item, i) {
    return {
      id: (item.id || source + '-' + i) + '-' + item.at,
      rank: i + 1,
      scoreText: item.score + ' 分',
      jumpsText: item.jumps > 0 ? item.jumps + ' 跳' : '—',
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
  COLLECTION: COLLECTION,
  SCHEMA_VER: SCHEMA_VER,
  CLOUD_LIMIT: CLOUD_LIMIT,
  LOCAL_LIMIT: LOCAL_LIMIT,
  LOCAL_KEY: LOCAL_KEY,
  addRecord: addRecord,
  fetchRows: fetchRows,
  fetchCount: fetchCount,
  readLocal: readLocal,
  compare: compare,
  orderBy: orderBy,
  normalizeDoc: normalizeDoc,
  lastErrorText: lastErrorText,
  formatDate: formatDate,
  sourceText: sourceText,
};
