// 「分数越高越好」类游戏（泡泡龙 / 跑酷 / 推箱子 / 三消 / 星际射击）的排行榜业务层。
//
// 每个游戏**各自一张表、各自一个页面**：
//   bubble_rank / runner_rank / sokoban_rank / match3_rank / shooter_rank
// 三张表的文档形状一样，都是：
//   mode / score / sub / at / ver
//   · score 主维度，越大越前
//   · sub   副维度：泡泡龙记关卡、跑酷记距离、推箱子记总步数
//   副维度的方向不一样（关卡 / 距离越大越好，步数越小越好），所以它单独登记在
//   GAMES[game].subDir，排序和兜底比较都按这张表来，而不是各页自己写一遍。
//
// 与 arcadeRank.js（用时类，asc）分开的原因：那边所有维度都是越小越好，
// 这边主维度越大越好，混在一个模块里要到处 if，反而更容易写错。
//
// 排序：score desc → sub（按 subDir）→ at asc 兜底，同分记录的名次不会抖动。
//
// 几张集合都要在云开发控制台手动新建，权限「所有用户可读，仅创建者可读写」。
// 不建也能玩：排行榜自动降级成本机记录，并在界面上写明是哪张集合出的问题。

const Cloud = require('./cloud.js');

// 一个游戏一张表，名字直接写死，避免运行期拼字符串拼错
const GAMES = {
  bubble: {
    collection: 'bubble_rank',
    name: '泡泡龙',
    subName: '关卡',
    subDir: 'desc',
    subText: function (n) {
      return '第 ' + n + ' 关';
    },
    scoreName: '分数',
  },
  runner: {
    collection: 'runner_rank',
    name: '跑酷',
    subName: '距离',
    subDir: 'desc',
    subText: function (n) {
      return n + ' 米';
    },
    scoreName: '分数',
  },
  sokoban: {
    collection: 'sokoban_rank',
    name: '推箱子',
    subName: '总步数',
    subDir: 'asc',
    subText: function (n) {
      return n > 0 ? n + ' 步' : '—';
    },
    scoreName: '通关',
  },
  match3: {
    collection: 'match3_rank',
    name: '三消',
    subName: '连击',
    subDir: 'desc',
    subText: function (n) {
      return n > 1 ? '×' + n : '—';
    },
    scoreName: '分数',
  },
  shooter: {
    collection: 'shooter_rank',
    name: '星际射击',
    subName: '关卡',
    subDir: 'desc',
    // 第十四版：sub 记关卡（1~16），打通第 16 关额外记 cleared，榜上直接写「通关」
    subText: function (n, row) {
      if (row && row.cleared) return '通关';
      return n > 0 ? '第 ' + n + ' 关' : '—';
    },
    scoreName: '分数',
  },
  td: {
    collection: 'td_rank',
    name: '星港塔防',
    subName: '波次',
    subDir: 'desc',
    // sub 记打到的波次；打通 15 波记 cleared，榜上写「通关」
    subText: function (n, row) {
      if (row && row.cleared) return '通关';
      return n > 0 ? '第 ' + n + ' 波' : '—';
    },
    scoreName: '分数',
  },
  slice: {
    collection: 'slice_rank',
    name: '水果切切',
    subName: '连切',
    subDir: 'desc',
    // sub 记本局最高连切，榜上写成 ×N
    subText: function (n) {
      return n > 1 ? '×' + n : '—';
    },
    scoreName: '分数',
  },
  pulse: {
    collection: 'pulse_rank',
    name: '脉冲节拍',
    subName: '连击',
    subDir: 'desc',
    // sub 记最高连击（不封顶，榜上比连击更直观）
    subText: function (n) {
      return n > 1 ? '×' + n : '—';
    },
    scoreName: '分数',
  },
  sling: {
    collection: 'sling_rank',
    name: '弹弓攻城',
    subName: '关卡',
    subDir: 'desc',
    // sub 记打到第几关
    subText: function (n) {
      return n > 0 ? '第 ' + n + ' 关' : '—';
    },
    scoreName: '分数',
  },
  rune: {
    collection: 'rune_rank',
    name: '符文对决',
    subName: '层数',
    subDir: 'desc',
    // sub 记清掉的层数，同分时层数高的靠前
    subText: function (n) {
      return n > 0 ? '第 ' + n + ' 层' : '—';
    },
    scoreName: '分数',
  },
};

const GAME_ORDER = [
  'bubble',
  'runner',
  'sokoban',
  'match3',
  'shooter',
  'slice',
  'td',
  'pulse',
  'sling',
  'rune',
];
const SCHEMA_VER = 1;
const CLOUD_LIMIT = 50;
const LOCAL_LIMIT = 20;
// 本机降级存储的 key 前缀，和云端表名没有关系
const LOCAL_PREFIX = 'score_rank_v1_';

let lastFail = '';

function noteFail(err) {
  lastFail = err ? String(err) : '';
}

function lastErrorText() {
  return lastFail ? Cloud.explain(lastFail) : '';
}

function metaOf(game) {
  return GAMES[game] || null;
}

function collectionOf(game) {
  const g = GAMES[game];
  return g ? g.collection : '';
}

// combo / fighter 是星际射击第十三版加的扩展字段；cleared 是第十四版（通关标记）；
// dur 是第十八版（局内时长，秒）。老记录没有就按 0 / 空 / false 处理
function normalizeDoc(doc) {
  return {
    id: doc._id || doc.id || '',
    mode: doc.mode || '',
    score: Math.max(0, Math.round(Number(doc.score) || 0)),
    sub: Math.max(0, Math.round(Number(doc.sub) || 0)),
    combo: Math.max(0, Math.round(Number(doc.combo) || 0)),
    fighter: doc.fighter ? String(doc.fighter).slice(0, 1) : '',
    cleared: !!doc.cleared,
    dur: Math.max(0, Math.round(Number(doc.dur) || 0)),
    at: Number(doc.at) || 0,
  };
}

// 副维度的方向：'desc' 者越大越前，'asc' 者越小越前
function subSign(game) {
  const g = GAMES[game];
  return g && g.subDir === 'asc' ? -1 : 1;
}

function orderBy(game) {
  const dir = subSign(game) < 0 ? 'asc' : 'desc';
  return [
    { field: 'score', dir: 'desc' },
    { field: 'sub', dir: dir },
    { field: 'at', dir: 'asc' },
  ];
}

// 按连击排：连击高者在前，同连击看分数
function orderByCombo() {
  return [
    { field: 'combo', dir: 'desc' },
    { field: 'score', dir: 'desc' },
    { field: 'at', dir: 'asc' },
  ];
}

function compareBy(game) {
  const sign = subSign(game);
  return function (a, b) {
    if (b.score !== a.score) return b.score - a.score;
    if (a.sub !== b.sub) return sign * (b.sub - a.sub);
    return a.at - b.at;
  };
}

function compareByCombo() {
  return function (a, b) {
    if ((b.combo || 0) !== (a.combo || 0)) return (b.combo || 0) - (a.combo || 0);
    if (b.score !== a.score) return b.score - a.score;
    return a.at - b.at;
  };
}

function compareSort(game, sort) {
  return sort === 'combo' ? compareByCombo() : compareBy(game);
}

// ---------- 云端 ----------

function whereOf(mode) {
  return { mode: mode, score: Cloud.gt(0), ver: SCHEMA_VER };
}

function fetchCloud(game, mode, limit, sort) {
  const col = collectionOf(game);
  if (!col) {
    noteFail('unknown-game');
    return Promise.resolve(null);
  }
  return Cloud.fetch(col, {
    where: whereOf(mode),
    orderBy: sort === 'combo' ? orderByCombo() : orderBy(game),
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
  const doc = {
    mode: mode,
    score: entry.score,
    sub: entry.sub,
    at: entry.at,
    ver: SCHEMA_VER,
  };
  // 扩展字段只在有值时写入，别的游戏的表结构不受影响
  if (entry.combo) doc.combo = entry.combo;
  if (entry.fighter) doc.fighter = entry.fighter;
  if (entry.cleared) doc.cleared = true;
  if (entry.dur) doc.dur = entry.dur;
  return Cloud.add(col, doc).then(function (res) {
    if (!res.ok) {
      noteFail(res.error);
      return null;
    }
    return res.id;
  });
}

// 各难度的局数：一次 group 拿完，切 tab 不必重复请求
function fetchDoneCloud(game) {
  const col = collectionOf(game);
  if (!col) {
    noteFail('unknown-game');
    return Promise.resolve(null);
  }
  return Cloud.group(col, {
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

function localKey(game, mode) {
  return LOCAL_PREFIX + game + '_' + mode;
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
        return item.score > 0;
      });
  } catch (err) {
    return [];
  }
}

function addLocal(game, mode, entry) {
  const list = readLocal(game, mode);
  list.push(entry);
  list.sort(compareBy(game));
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

// 写入一条成绩 → { rank, source, errorText }
// record: { score, sub, at, dur }
function addRecord(game, mode, record) {
  const entry = {
    mode: mode,
    score: Math.max(0, Math.round(Number(record.score) || 0)),
    sub: Math.max(0, Math.round(Number(record.sub) || 0)),
    combo: Math.max(0, Math.round(Number(record.combo) || 0)),
    fighter: record.fighter ? String(record.fighter).slice(0, 1) : '',
    cleared: !!record.cleared,
    dur: Math.max(0, Math.round(Number(record.dur) || 0)),
    at: Number(record.at) || Date.now(),
  };

  // 0 分不上榜：榜是按分数排的，垫底的 0 分没有意义
  if (entry.score <= 0) {
    return Promise.resolve({ rank: 0, source: 'none' });
  }

  return addCloud(game, mode, entry).then(function (id) {
    if (!id) {
      const local = addLocal(game, mode, entry);
      return { rank: local.rank, source: 'local', errorText: lastErrorText() };
    }
    return fetchCloud(game, mode, CLOUD_LIMIT).then(function (list) {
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

// opts.sort: 'score'（默认，按分数）| 'combo'（按最高连击）
function fetchRows(game, mode, opts) {
  const meta = metaOf(game);
  const sort = opts && opts.sort === 'combo' ? 'combo' : 'score';
  return fetchCloud(game, mode, CLOUD_LIMIT, sort).then(function (list) {
    if (!list) {
      const local = readLocal(game, mode).sort(compareSort(game, sort));
      return { rows: toRows(meta, local, 'local'), source: 'local', errorText: lastErrorText(), sort: sort };
    }
    return { rows: toRows(meta, list, 'cloud'), source: 'cloud', sort: sort };
  });
}

function fetchDone(game, modes) {
  return fetchDoneCloud(game).then(function (counts) {
    if (!counts) return { counts: localDone(game, modes), source: 'local', errorText: lastErrorText() };
    return { counts: counts, source: 'cloud' };
  });
}

function toRows(meta, list, source) {
  const subText = meta ? meta.subText : function (n) {
    return String(n);
  };
  return list.map(function (item, i) {
    return {
      id: (item.id || source + '-' + i) + '-' + item.at,
      rank: i + 1,
      score: item.score,
      scoreText: String(item.score),
      sub: item.sub,
      subText: subText(item.sub, { cleared: !!item.cleared }),
      cleared: !!item.cleared,
      combo: item.combo || 0,
      comboText: item.combo ? '×' + item.combo : '—',
      fighter: item.fighter || '',
      dur: item.dur || 0,
      durText: formatDur(item.dur),
      dateText: formatDate(item.at),
    };
  });
}

// 局内时长：不到一小时写 12:34，超过写 1:02:34；老记录没有时长就写「—」
function formatDur(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (!s) return '—';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return h + ':' + pad2(m) + ':' + pad2(r);
  return m + ':' + pad2(r);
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
  GAMES: GAMES,
  GAME_ORDER: GAME_ORDER,
  SCHEMA_VER: SCHEMA_VER,
  CLOUD_LIMIT: CLOUD_LIMIT,
  LOCAL_LIMIT: LOCAL_LIMIT,
  LOCAL_PREFIX: LOCAL_PREFIX,
  metaOf: metaOf,
  collectionOf: collectionOf,
  orderBy: orderBy,
  compareBy: compareBy,
  compareByCombo: compareByCombo,
  compareSort: compareSort,
  addRecord: addRecord,
  fetchRows: fetchRows,
  fetchDone: fetchDone,
  readLocal: readLocal,
  localDone: localDone,
  normalizeDoc: normalizeDoc,
  lastErrorText: lastErrorText,
  formatDate: formatDate,
  formatDur: formatDur,
  sourceText: sourceText,
};
