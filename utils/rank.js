// 排行榜业务层。
//
// 只关心「成绩怎么排、云端拿不到时怎么用本机兜底」，
// 云开发的初始化 / 超时 / 集合访问全部交给 utils/cloud.js，
// 这里不再出现 wx.cloud、环境 ID 之类的东西。
//
// 云端集合 tetris_rank 需要在云开发控制台新建，
// 权限选「所有用户可读，仅创建者可读写」（否则只能读到自己那条）。

const Cloud = require('./cloud.js');

const COLLECTION = 'tetris_rank';
const CLOUD_LIMIT = 50;
const LOCAL_LIMIT = 20;
const LOCAL_PREFIX = 'tetris_rank_v2_';

const MODE_NAMES = {
  classic: '经典模式',
  casual: '娱乐模式',
  crazy: '疯狂模式',
  funny: '搞笑模式',
};

function modeOf(mode) {
  return MODE_NAMES[mode] ? mode : 'classic';
}

function modeName(mode) {
  return MODE_NAMES[modeOf(mode)];
}

function normalizeDoc(doc) {
  return {
    id: doc._id || '',
    score: Math.max(0, Math.round(Number(doc.score) || 0)),
    timeMs: Math.max(0, Math.round(Number(doc.timeMs) || 0)),
    speed: Number(doc.speed) || 1,
    at: Number(doc.at) || 0,
  };
}

// ---------- 云端 ----------

// 拉某模式（可按倍率过滤）的榜单 → Promise<list|null>，null 表示云端不可用
function fetchCloud(mode, limit, speed) {
  const where = { mode: modeOf(mode), score: Cloud.gt(0) };
  const sp = Number(speed) || 0;
  if (sp > 0) where.speed = sp;
  return Cloud.fetch(COLLECTION, {
    where: where,
    orderBy: [
      { field: 'score', dir: 'desc' },
      { field: 'timeMs', dir: 'asc' },
    ],
    limit: limit || CLOUD_LIMIT,
  }).then(function (res) {
    return res.ok ? res.list.map(normalizeDoc) : null;
  });
}

// 写一条成绩 → Promise<id|null>，null 表示写入失败
function addCloud(mode, entry) {
  return Cloud.add(COLLECTION, {
    mode: modeOf(mode),
    score: entry.score,
    timeMs: entry.timeMs,
    speed: entry.speed,
    at: entry.at,
  }).then(function (res) {
    return res.ok ? res.id : null;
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
        return item.score > 0;
      })
      .sort(compare);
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
    /* 存储失败不影响游戏 */
  }
  const index = trimmed.indexOf(entry);
  return { rank: index >= 0 ? index + 1 : 0, list: trimmed };
}

function compare(a, b) {
  if (b.score !== a.score) return b.score - a.score;
  if (a.timeMs !== b.timeMs) return a.timeMs - b.timeMs;
  return a.at - b.at;
}

// ---------- 对外接口 ----------

// 写入一条成绩 → Promise<{ rank, source }>
function addRecord(mode, record) {
  const entry = {
    score: Math.max(0, Math.round(Number(record.score) || 0)),
    timeMs: Math.max(0, Math.round(Number(record.timeMs) || 0)),
    speed: Number(record.speed) || 1,
    at: Number(record.at) || Date.now(),
  };

  // 0 分不入榜，也不产生云端写入
  if (entry.score <= 0) {
    return Promise.resolve({ rank: 0, source: 'none' });
  }

  return addCloud(mode, entry).then(function (id) {
    if (!id) {
      const local = addLocal(mode, entry);
      return { rank: local.rank, source: 'local' };
    }
    // 刚写的这条在新榜单里排第几
    return fetchCloud(mode, CLOUD_LIMIT).then(function (list) {
      if (!list) return { rank: 0, source: 'cloud' };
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

// 倍速筛选：0 表示不筛选
function filterSpeed(list, speed) {
  const sp = Number(speed) || 0;
  if (!sp) return list;
  return list.filter(function (item) {
    return Number(item.speed) === sp;
  });
}

// 拉取榜单 → Promise<{ rows, source }>
// speed 传 0 / 不传表示全部倍速
function fetchRows(mode, speed) {
  const sp = Number(speed) || 0;
  return fetchCloud(mode, CLOUD_LIMIT, sp).then(function (list) {
    if (!list) {
      return { rows: toRows(filterSpeed(readLocal(mode), sp), 'local'), source: 'local' };
    }
    return { rows: toRows(list, 'cloud'), source: 'cloud' };
  });
}

function toRows(list, source) {
  return list.map(function (item, i) {
    return {
      id: (item.id || source + '-' + i) + '-' + item.at,
      rank: i + 1,
      score: item.score,
      timeText: formatDuration(item.timeMs),
      speedText: Number(item.speed || 1).toFixed(1),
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

module.exports = {
  COLLECTION: COLLECTION,
  LOCAL_LIMIT: LOCAL_LIMIT,
  CLOUD_LIMIT: CLOUD_LIMIT,
  addRecord: addRecord,
  fetchRows: fetchRows,
  filterSpeed: filterSpeed,
  readLocal: readLocal,
  compare: compare,
  formatDuration: formatDuration,
  formatDate: formatDate,
  sourceText: sourceText,
  modeName: modeName,
  MODE_NAMES: MODE_NAMES,
};
