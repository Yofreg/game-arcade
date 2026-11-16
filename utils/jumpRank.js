// 跳一跳的排行榜业务层：一张表 jump_rank、一个榜单页 pages/jump/rank。
//
// 文档形状：{ score, jumps, mode, at, ver }
//   其他游戏记的是「用时越短越好」，跳一跳记的是「分数越高越好」，
//   排序方向相反，所以单独一个模块，不去改扫雷/迷宫/连连看那套 asc 逻辑。
//
// 榜按模式分开（经典 / 娱乐 / 高手）：查询条件里带 mode，切 tab 只换 mode 不换表。
// 三个模式一命数、板长区间都不同，混在一张榜上比分数没有意义。
//
// 排序：分数 desc → 跳数 desc → 时间 asc 兜底，同分记录的名次不会抖动。
//
// 版本：玩法口径变过（长按 6s→5s、板长上限 1.0→1.2s、新增 0.01s / 50 分档），
// 旧记录是另一套尺子量出来的，所以 SCHEMA_VER 升到 2：旧记录不进新榜，
// 本机降级存储也换成新 key，免得旧成绩一直压在新成绩上面。
//
// 集合要在云开发控制台手动新建（jump_rank，权限「所有用户可读，仅创建者可读写」）。
// 不建也能玩：自动降级成本机记录，并在界面上写明是哪张集合出的问题。

const Cloud = require('./cloud.js');
const Jump = require('./jump.js');

const COLLECTION = 'jump_rank';
const SCHEMA_VER = 2;
const CLOUD_LIMIT = 50;
const LOCAL_LIMIT = 20;
const LOCAL_PREFIX = 'jump_rank_v2_';

let lastFail = '';

function noteFail(err) {
  lastFail = err ? String(err) : '';
}

function lastErrorText() {
  return lastFail ? Cloud.explain(lastFail) : '';
}

function modeOf(mode) {
  return Jump.modeOf(mode);
}

// 本机降级存储：一个模式一个 key，互不覆盖
function localKey(mode) {
  return LOCAL_PREFIX + modeOf(mode);
}

function normalizeDoc(doc) {
  return {
    id: doc._id || doc.id || '',
    mode: doc.mode ? modeOf(doc.mode) : '',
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

// 一张表装三个模式，所以 where 里必须带 mode
function whereOf(mode) {
  return { mode: modeOf(mode), score: Cloud.gt(0), ver: SCHEMA_VER };
}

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

function addCloud(entry) {
  return Cloud.add(COLLECTION, {
    mode: entry.mode,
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

// 单个模式的挑战次数（聚合不带分组字段 → 只有一个 n）
function countCloud(mode) {
  return Cloud.group(COLLECTION, {
    where: { mode: modeOf(mode), ver: SCHEMA_VER },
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

// 三个模式一次拿全：切 tab 时数字已经在了，不用再等一次网络
function countAllCloud() {
  return Cloud.group(COLLECTION, {
    fields: ['mode'],
    where: { ver: SCHEMA_VER },
  }).then(function (res) {
    if (!res.ok) {
      noteFail(res.error);
      return null;
    }
    const out = { total: 0 };
    Jump.MODE_ORDER.forEach(function (key) {
      out[key] = 0;
    });
    (res.list || []).forEach(function (g) {
      const key = g && g.key ? g.key : null;
      const mode = key && key.mode ? key.mode : key;
      if (!mode) return;
      out[mode] = (out[mode] || 0) + (g.n || 0);
      out.total += g.n || 0;
    });
    return out;
  });
}

// ---------- 本机（降级用） ----------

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

function localCounts() {
  const out = { total: 0 };
  Jump.MODE_ORDER.forEach(function (key) {
    out[key] = readLocal(key).length;
    out.total += out[key];
  });
  return out;
}

// ---------- 对外 ----------

// 写入一条成绩 → { rank, source, best, errorText }
function addRecord(record) {
  const entry = {
    mode: modeOf(record && record.mode),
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
      const local = addLocal(entry.mode, entry);
      return { rank: local.rank, source: 'local', errorText: lastErrorText() };
    }
    return fetchCloud(entry.mode, CLOUD_LIMIT).then(function (list) {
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

function fetchRows(mode) {
  const m = modeOf(mode);
  return fetchCloud(m, CLOUD_LIMIT).then(function (list) {
    if (!list) {
      const local = readLocal(m).sort(compare);
      return { rows: toRows(local, 'local'), source: 'local', errorText: lastErrorText() };
    }
    return { rows: toRows(list, 'cloud'), source: 'cloud' };
  });
}

function fetchCount(mode) {
  const m = modeOf(mode);
  return countCloud(m).then(function (total) {
    if (total === null) {
      return { count: readLocal(m).length, mode: m, source: 'local', errorText: lastErrorText() };
    }
    return { count: total, mode: m, source: 'cloud' };
  });
}

// 三个模式各自的挑战次数 + 合计
function fetchCounts() {
  return countAllCloud().then(function (counts) {
    if (!counts) return { counts: localCounts(), source: 'local', errorText: lastErrorText() };
    return { counts: counts, source: 'cloud' };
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
  LOCAL_PREFIX: LOCAL_PREFIX,
  addRecord: addRecord,
  fetchRows: fetchRows,
  fetchCount: fetchCount,
  fetchCounts: fetchCounts,
  readLocal: readLocal,
  localKey: localKey,
  localCounts: localCounts,
  compare: compare,
  orderBy: orderBy,
  whereOf: whereOf,
  modeOf: modeOf,
  normalizeDoc: normalizeDoc,
  lastErrorText: lastErrorText,
  formatDate: formatDate,
  sourceText: sourceText,
};
