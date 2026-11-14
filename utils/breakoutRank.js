// 打砖块的排行榜业务层：一张表 breakout_rank、一个榜单页 pages/breakout/rank。
//
// 文档形状：{ mode, score, level, at, ver }
//   扫雷 / 迷宫 / 连连看 / 数独记的是「用时越短越好」，打砖块记的是「分数越高越好」，
//   排序方向相反，所以和 jumpRank 一样单独一个模块，不去改那套 asc 逻辑。
//   和 jump 的区别是这里有三个难度，所以多一个 mode 维度与难度 tab。
//
// 排序：分数 desc → 关卡 desc → 时间 asc 兜底，同分记录的名次不会抖动。
//
// 集合要在云开发控制台手动新建（breakout_rank，权限「所有用户可读，仅创建者可读写」）。
// 不建也能玩：自动降级成本机记录，并在界面上写明是哪张集合出的问题。

const Cloud = require('./cloud.js');

const COLLECTION = 'breakout_rank';
const SCHEMA_VER = 1;
const CLOUD_LIMIT = 50;
const LOCAL_LIMIT = 20;
const LOCAL_PREFIX = 'breakout_rank_v1_';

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
    mode: doc.mode || '',
    score: Math.max(0, Math.round(Number(doc.score) || 0)),
    level: Math.max(0, Math.round(Number(doc.level) || 0)),
    at: Number(doc.at) || 0,
  };
}

function orderBy() {
  return [
    { field: 'score', dir: 'desc' },
    { field: 'level', dir: 'desc' },
    { field: 'at', dir: 'asc' },
  ];
}

function compare(a, b) {
  if (b.score !== a.score) return b.score - a.score;
  if (b.level !== a.level) return b.level - a.level;
  return a.at - b.at;
}

function whereOf(mode) {
  return { mode: mode, score: Cloud.gt(0), ver: SCHEMA_VER };
}

// ---------- 云端 ----------

function fetchCloud(mode, limit) {
  return Cloud.fetch(COLLECTION, {
    where: whereOf(mode),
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

function addCloud(mode, entry) {
  return Cloud.add(COLLECTION, {
    mode: mode,
    score: entry.score,
    level: entry.level,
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

// 全服各难度的局数：一次 group 拿完，切 tab 不必重复请求
function fetchDoneCloud() {
  return Cloud.group(COLLECTION, {
    fields: ['mode'],
    where: { ver: SCHEMA_VER },
  }).then(function (res) {
    if (!res.ok) {
      noteFail(res.error);
      return null;
    }
    const counts = {};
    (res.list || []).forEach(function (g) {
      const key = g && g.key ? g.key : null;
      const mode = key && key.mode ? key.mode : key;
      if (mode) counts[mode] = (counts[mode] || 0) + g.n;
    });
    return counts;
  });
}

// ---------- 本机（降级用，按难度分开存） ----------

function localKey(mode) {
  return LOCAL_PREFIX + mode;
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
        return item.score > 0;
      });
  } catch (err) {
    return [];
  }
}

function addLocal(mode, entry) {
  const list = readLocal(mode);
  list.push(entry);
  list.sort(compare);
  const trimmed = list.slice(0, LOCAL_LIMIT);
  try {
    wx.setStorageSync(localKey(mode), trimmed);
  } catch (err) {
    /* 存不进去也不影响游戏 */
  }
  const index = trimmed.indexOf(entry);
  return { rank: index >= 0 ? index + 1 : 0 };
}

function localDone(modes) {
  const counts = {};
  (modes || []).forEach(function (mode) {
    counts[mode] = readLocal(mode).length;
  });
  return counts;
}

// ---------- 对外 ----------

// 写入一条成绩 → { rank, source, errorText }
function addRecord(mode, record) {
  const entry = {
    mode: mode,
    score: Math.max(0, Math.round(Number(record.score) || 0)),
    level: Math.max(0, Math.round(Number(record.level) || 0)),
    at: Number(record.at) || Date.now(),
  };

  // 0 分不上榜：榜是按分数排的，垫底的 0 分没有意义
  if (entry.score <= 0) {
    return Promise.resolve({ rank: 0, source: 'none' });
  }

  return addCloud(mode, entry).then(function (id) {
    if (!id) {
      const local = addLocal(mode, entry);
      return { rank: local.rank, source: 'local', errorText: lastErrorText() };
    }
    return fetchCloud(mode, CLOUD_LIMIT).then(function (list) {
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

function fetchRows(mode) {
  return fetchCloud(mode, CLOUD_LIMIT).then(function (list) {
    if (!list) {
      const local = readLocal(mode).sort(compare);
      return { rows: toRows(local, 'local'), source: 'local', errorText: lastErrorText() };
    }
    return { rows: toRows(list, 'cloud'), source: 'cloud' };
  });
}

function fetchDone(modes) {
  return fetchDoneCloud().then(function (counts) {
    if (!counts) return { counts: localDone(modes), source: 'local', errorText: lastErrorText() };
    return { counts: counts, source: 'cloud' };
  });
}

function toRows(list, source) {
  return list.map(function (item, i) {
    return {
      id: (item.id || source + '-' + i) + '-' + item.at,
      rank: i + 1,
      scoreText: item.score + ' 分',
      levelText: item.level > 0 ? '第 ' + item.level + ' 关' : '—',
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
  LOCAL_PREFIX: LOCAL_PREFIX,
  addRecord: addRecord,
  fetchRows: fetchRows,
  fetchDone: fetchDone,
  readLocal: readLocal,
  localDone: localDone,
  compare: compare,
  orderBy: orderBy,
  normalizeDoc: normalizeDoc,
  lastErrorText: lastErrorText,
  formatDate: formatDate,
  sourceText: sourceText,
};
