// 排行榜：优先走微信云开发数据库，云不可用时自动降级为“本机存储”。
//
// 接入云开发只需要两步（不改代码）：
//   1) 开发者工具里开通「云开发」并创建环境，把环境 ID 填到下面的 CLOUD_ENV；
//   2) 云开发控制台 → 数据库 → 新建集合 tetris_rank，
//      权限选「所有用户可读，仅创建者可读写」（否则只能读到自己那条）。
// CLOUD_ENV 留空表示使用默认环境；没有云开发环境时自动用本机存储，游戏不受影响。

const CLOUD_ENV = 'cloud1-d9gq462g21340e229';
const COLLECTION = 'tetris_rank';
const CLOUD_LIMIT = 50;
const LOCAL_LIMIT = 20;
const LOCAL_PREFIX = 'tetris_rank_v2_';
const TIMEOUT_MS = 8000;

let cloudState = 'idle'; // idle | ready | off
let cloudPromise = null;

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

// ---------- 云开发 ----------

function initCloud() {
  if (cloudState === 'ready') return Promise.resolve(true);
  if (cloudState === 'off') return Promise.resolve(false);
  if (cloudPromise) return cloudPromise;

  cloudPromise = new Promise(function (resolve) {
    const cloud = typeof wx !== 'undefined' && wx ? wx.cloud : null;
    if (!cloud || typeof cloud.init !== 'function') {
      cloudState = 'off';
      resolve(false);
      return;
    }
    try {
      const options = { traceUser: true };
      if (CLOUD_ENV) options.env = CLOUD_ENV;
      cloud.init(options);
      cloudState = 'ready';
      resolve(true);
    } catch (err) {
      cloudState = 'off';
      resolve(false);
    }
  });
  return cloudPromise;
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

function fetchCloud(mode, limit, speed) {
  const db = wx.cloud.database();
  const _ = db.command;
  const where = { mode: modeOf(mode), score: _.gt(0) };
  const sp = Number(speed) || 0;
  if (sp > 0) where.speed = sp;
  const query = db
    .collection(COLLECTION)
    .where(where)
    .orderBy('score', 'desc')
    .orderBy('timeMs', 'asc')
    .limit(limit || CLOUD_LIMIT);
  return withTimeout(query.get(), TIMEOUT_MS).then(function (res) {
    const list = (res && res.data) || [];
    return list.map(normalizeDoc);
  });
}

function addCloud(mode, entry) {
  const db = wx.cloud.database();
  const data = {
    mode: modeOf(mode),
    score: entry.score,
    timeMs: entry.timeMs,
    speed: entry.speed,
    at: entry.at,
  };
  return withTimeout(db.collection(COLLECTION).add({ data: data }), TIMEOUT_MS);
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

  return initCloud().then(function (ok) {
    if (!ok) {
      const local = addLocal(mode, entry);
      return { rank: local.rank, source: 'local' };
    }
    return addCloud(mode, entry).then(function (res) {
      return fetchCloud(mode, CLOUD_LIMIT)
        .then(function (list) {
          let rank = 0;
          for (let i = 0; i < list.length; i++) {
            if (list[i].id === res._id) {
              rank = i + 1;
              break;
            }
          }
          return { rank: rank, source: 'cloud' };
        })
        .catch(function () {
          return { rank: 0, source: 'cloud' };
        });
    }).catch(function () {
      const local = addLocal(mode, entry);
      return { rank: local.rank, source: 'local' };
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
  return initCloud().then(function (ok) {
    if (!ok) {
      return { rows: toRows(filterSpeed(readLocal(mode), sp), 'local'), source: 'local' };
    }
    return fetchCloud(mode, CLOUD_LIMIT, sp).then(
      function (list) {
        return { rows: toRows(list, 'cloud'), source: 'cloud' };
      },
      function () {
        return { rows: toRows(filterSpeed(readLocal(mode), sp), 'local'), source: 'local' };
      }
    );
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
  CLOUD_ENV: CLOUD_ENV,
  COLLECTION: COLLECTION,
  LOCAL_LIMIT: LOCAL_LIMIT,
  CLOUD_LIMIT: CLOUD_LIMIT,
  initCloud: initCloud,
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
