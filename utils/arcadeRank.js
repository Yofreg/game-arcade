// 「用时越短越好」类游戏（扫雷 / 迷宫 / 连连看 / 数独）的排行榜业务层。
//
// 每个游戏**各自一张表、各自一个页面**（榜单页在各自的 pages/<game>/rank 下）：
//   minesweeper_rank / maze_rank / linklink_rank / sudoku_rank
// 表分开之后，文档里不再需要 game 字段，只剩：
//   mode / timeMs / steps / at / ver
// （数独把「失误次数」记在 steps 里，列名在它自己的模板上写成「失误」，字段语义按游戏解释。）
//
// 之所以逻辑仍然共用这一个模块：几个游戏记录形状一致、排序规则一致（用时/步数越小越好）、
// 降级策略一致，只是入口多传一个 game，由 collectionOf(game) 决定读写哪张表。
// 表和页面是分开的，但同一套排序 / 降级 / 文案代码不必抄几份，改一处几个页面同时生效。
//
// 排序：主维度 asc → 次维度 asc → at asc 兜底，同分记录的名次不会抖动。
//
// 几张集合都要在云开发控制台手动新建，权限「所有用户可读，仅创建者可读写」。
// 不建也能玩：排行榜自动降级成本机记录，并在界面上写明是哪张集合出的问题。

const Cloud = require('./cloud.js');

// 一个游戏一张表，名字直接写死，避免运行期拼字符串拼错
const COLLECTIONS = {
  minesweeper: 'minesweeper_rank',
  maze: 'maze_rank',
  linklink: 'linklink_rank',
  sudoku: 'sudoku_rank',
  gomoku: 'gomoku_rank',
  pipes: 'pipes_rank',
};

const GAME_ORDER = ['minesweeper', 'maze', 'linklink', 'sudoku', 'gomoku', 'pipes'];
const SCHEMA_VER = 1;
// 玩法大改（记分/难度口径变了）的游戏单独升版本：旧记录不进新榜，本机存档也换 key，
// 否则「旧规则跑出来的成绩」会一直压在新规则的成绩上面。
const VER_OF = { maze: 2, linklink: 2 };

function verOf(game) {
  return VER_OF[game] || SCHEMA_VER;
}
const CLOUD_LIMIT = 50;
const LOCAL_LIMIT = 20;
// 本机降级存储的 key 前缀，和云端表名没有关系；沿用旧前缀是为了保住用户已经攒下的本机记录
const LOCAL_PREFIX = 'arcade_rank_v1_';

const SORT_NAMES = {
  time: '按用时',
  steps: '按步数',
};

const SORTS = ['time', 'steps'];

function collectionOf(game) {
  return COLLECTIONS[game] || '';
}

function sortOf(sort) {
  return sort === 'steps' ? 'steps' : 'time';
}

function normalizeDoc(doc) {
  return {
    id: doc._id || doc.id || '',
    mode: doc.mode || '',
    timeMs: Math.max(0, Math.round(Number(doc.timeMs) || 0)),
    steps: Math.max(0, Math.round(Number(doc.steps) || 0)),
    at: Number(doc.at) || 0,
  };
}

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

let lastFail = '';

function noteFail(err) {
  lastFail = err ? String(err) : '';
}

function lastErrorText() {
  return lastFail ? Cloud.explain(lastFail) : '';
}

// 每张表只存本游戏的记录，所以查询条件里没有 game
function whereOf(game, mode) {
  return { mode: mode, timeMs: Cloud.gt(0), ver: verOf(game) };
}

function fetchCloud(game, mode, sort, limit) {
  const col = collectionOf(game);
  if (!col) {
    noteFail('unknown-game');
    return Promise.resolve(null);
  }
  return Cloud.fetch(col, {
    where: whereOf(game, mode),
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

function addCloud(game, mode, entry) {
  const col = collectionOf(game);
  if (!col) {
    noteFail('unknown-game');
    return Promise.resolve(null);
  }
  return Cloud.add(col, {
    mode: mode,
    timeMs: entry.timeMs,
    steps: entry.steps,
    at: entry.at,
    ver: verOf(game),
  }).then(function (res) {
    if (!res.ok) {
      noteFail(res.error);
      return null;
    }
    return res.id;
  });
}

// 本游戏各难度的完成局数：一次聚合拿全部难度（表里只有本游戏，不必再按 game 过滤）
function fetchDoneCloud(game) {
  const col = collectionOf(game);
  if (!col) {
    noteFail('unknown-game');
    return Promise.resolve(null);
  }
  return Cloud.group(col, {
    fields: ['mode'],
    where: { ver: verOf(game) },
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

// ---------- 本机（降级用，同样按游戏 + 难度分开存） ----------

function localKey(game, mode) {
  const ver = verOf(game);
  return LOCAL_PREFIX + game + '_' + mode + (ver > 1 ? '_v' + ver : '');
}

function readLocal(game, mode) {
  try {
    const list = wx.getStorageSync(localKey(game, mode));
    if (!Array.isArray(list)) return [];
    return list
      .map(function (item) {
        return normalizeDoc(item);
      })
      .filter(function (item) {
        return item.timeMs > 0;
      });
  } catch (err) {
    return [];
  }
}

function addLocal(game, mode, entry) {
  const list = readLocal(game, mode);
  list.push(entry);
  list.sort(compareBy('time'));
  const trimmed = list.slice(0, LOCAL_LIMIT);
  try {
    wx.setStorageSync(localKey(game, mode), trimmed);
  } catch (err) {
    /* 存不进去也不影响游戏 */
  }
  const index = trimmed.indexOf(entry);
  return { rank: index >= 0 ? index + 1 : 0 };
}

function localDone(game, modes) {
  const counts = {};
  (modes || []).forEach(function (mode) {
    counts[mode] = readLocal(game, mode).length;
  });
  return counts;
}

// ---------- 对外 ----------

// 写入一条通关记录 → { rank, source, errorText }
function addRecord(game, mode, record) {
  const entry = {
    mode: mode,
    timeMs: Math.max(0, Math.round(Number(record.timeMs) || 0)),
    steps: Math.max(0, Math.round(Number(record.steps) || 0)),
    at: Number(record.at) || Date.now(),
  };

  // 没耗时不算成绩
  if (entry.timeMs <= 0) {
    return Promise.resolve({ rank: 0, source: 'none' });
  }

  return addCloud(game, mode, entry).then(function (id) {
    if (!id) {
      const local = addLocal(game, mode, entry);
      return { rank: local.rank, source: 'local', errorText: lastErrorText() };
    }
    return fetchCloud(game, mode, 'time', CLOUD_LIMIT).then(function (list) {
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

function fetchRows(game, mode, sort) {
  return fetchCloud(game, mode, sort, CLOUD_LIMIT).then(function (list) {
    if (!list) {
      const local = readLocal(game, mode).sort(compareBy(sort));
      return { rows: toRows(local, 'local'), source: 'local', errorText: lastErrorText() };
    }
    return { rows: toRows(list, 'cloud'), source: 'cloud' };
  });
}

function fetchDone(game, modes) {
  return fetchDoneCloud(game).then(function (counts) {
    if (!counts) return { counts: localDone(game, modes), source: 'local', errorText: lastErrorText() };
    return { counts: counts, source: 'cloud' };
  });
}

function toRows(list, source) {
  return list.map(function (item, i) {
    return {
      id: (item.id || source + '-' + i) + '-' + item.at,
      rank: i + 1,
      timeText: formatDuration(item.timeMs),
      // stepsValue 给需要自己拼文案的页面用（数独写「失误 2」而不是「2 步」）
      stepsValue: item.steps,
      stepsText: item.steps > 0 ? item.steps + ' 步' : '—',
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

function sortName(sort) {
  return SORT_NAMES[sortOf(sort)];
}

function sourceText(source) {
  return source === 'cloud' ? '云端排行 · 全部玩家' : '本机排行 · 未连接云开发';
}

module.exports = {
  COLLECTIONS: COLLECTIONS,
  GAME_ORDER: GAME_ORDER,
  SCHEMA_VER: SCHEMA_VER,
  VER_OF: VER_OF,
  verOf: verOf,
  CLOUD_LIMIT: CLOUD_LIMIT,
  LOCAL_LIMIT: LOCAL_LIMIT,
  SORTS: SORTS,
  SORT_NAMES: SORT_NAMES,
  collectionOf: collectionOf,
  addRecord: addRecord,
  fetchRows: fetchRows,
  fetchDone: fetchDone,
  readLocal: readLocal,
  localDone: localDone,
  compareBy: compareBy,
  orderBy: orderBy,
  normalizeDoc: normalizeDoc,
  lastErrorText: lastErrorText,
  formatDuration: formatDuration,
  formatDate: formatDate,
  sortOf: sortOf,
  sortName: sortName,
  sourceText: sourceText,
};
