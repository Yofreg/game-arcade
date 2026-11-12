// 云开发 service 层 —— 项目里唯一直接碰 wx.cloud 的地方。
//
// 业务模块（排行榜 rank.js、通关统计 snakeStats.js）只调这里的方法，
// 拿到统一的 { ok, ... } 结果，自己决定降级到本机还是放弃，
// 不必各自处理环境 ID、初始化、超时、db.command、集合访问。
//
// 接云开发（不改代码，只在控制台做两步）：
//   1) 开发者工具里开通「云开发」并创建环境，把环境 ID 填到 CLOUD_ENV；
//   2) 云开发控制台 → 数据库 → 新建集合，
//      权限选「所有用户可读，仅创建者可读写」（否则只能读到自己那条）。
// CLOUD_ENV 留空表示用默认环境；没有云环境时 init() 返回 false，业务层走本机。

const CLOUD_ENV = 'cloud1-d9gq462g21340e229';
const TIMEOUT_MS = 8000;

let state = 'idle'; // idle | ready | off
let booting = null;
// 最近一次失败的操作/集合/原始消息（供界面显示具体原因）
let last = { op: '', collection: '', error: '' };

// ---------- 初始化 ----------

// 幂等：并发/重复调用只会真正 init 一次。
// 初始化失败不缓存（booting 会被清掉），这样控制台补好环境或云端恢复后，
// 下一次业务调用会自动重试，不必重启小程序。
function init() {
  if (state === 'ready') return Promise.resolve(true);
  if (booting) return booting;

  booting = new Promise(function (resolve) {
    const cloud = typeof wx !== 'undefined' && wx ? wx.cloud : null;
    if (!cloud || typeof cloud.init !== 'function') {
      state = 'off';
      last = { op: 'init', collection: '', error: 'cloud-off' };
      resolve(false);
      return;
    }
    try {
      const options = { traceUser: true };
      if (CLOUD_ENV) options.env = CLOUD_ENV;
      cloud.init(options);
      state = 'ready';
      resolve(true);
    } catch (err) {
      state = 'off';
      resolve(false);
    }
  });

  booting.then(function (ok) {
    if (!ok) booting = null;
  });
  return booting;
}

function isReady() {
  return state === 'ready';
}

function status() {
  return state;
}

// 仅供测试：把单例状态清回未初始化
function reset() {
  state = 'idle';
  booting = null;
}

function database() {
  if (state !== 'ready') return null;
  try {
    return wx.cloud.database();
  } catch (err) {
    return null;
  }
}

// ---------- 结果与超时 ----------

function success(extra) {
  const res = { ok: true };
  if (extra) {
    Object.keys(extra).forEach(function (k) {
      res[k] = extra[k];
    });
  }
  return res;
}

function failure(err) {
  let msg = 'unknown';
  if (err) msg = err.message ? String(err.message) : String(err);
  return { ok: false, error: msg };
}

// ---------- 失败原因留档 ----------
// 云端失败一律降级本机，但「为什么失败」如果被吞掉，界面上只剩一句
// 「未连接云开发」，用户没法自查（集合没建？权限不对？超时？）。
// 这里记下最近一次失败的操作、集合和原始消息，业务层可以取出来显示。

function fail(op, collection, err) {
  const res = failure(err);
  last = { op: op || '', collection: collection || '', error: res.error };
  return res;
}

function lastError() {
  return { op: last.op, collection: last.collection, error: last.error };
}

function clearLastError() {
  last = { op: '', collection: '', error: '' };
}

// 把云开发的英文报错/错误码翻成一句能看懂的短句
function explain(err) {
  const msg = err ? String(err) : '';
  if (!msg || msg === 'unknown') return '未知原因';
  if (msg === 'cloud-off') return '未开通云开发';
  if (msg === 'timeout') return '请求超时';
  if (msg === 'missing-id') return '缺少记录 ID';
  // -502005 = 集合不存在（最常见：控制台没建集合）
  if (/-502005|collection[^,;]*not exist|collection does not exist/i.test(msg)) return '集合不存在';
  // -502003 = 没有权限读/写该集合
  if (/-502003|permission denied|permission.*fail|没有权限/i.test(msg)) return '集合权限不足';
  // 环境不存在 / 环境 ID 填错 / 环境已过期
  if (/-501001|-501000|-501002|invalid env|env.*not exist|env.*invalid/i.test(msg)) return '云环境不可用';
  if (/-502001|database request fail/i.test(msg)) return '数据库请求失败';
  if (/network|ERR_|request:fail|timeout of/i.test(msg)) return '网络不通';
  return '云端报错';
}

function withTimeout(promise, ms) {
  const limit = Number(ms) > 0 ? ms : TIMEOUT_MS;
  return new Promise(function (resolve, reject) {
    let done = false;
    const timer = setTimeout(function () {
      if (!done) {
        done = true;
        reject(new Error('timeout'));
      }
    }, limit);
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

// ---------- 查询条件 ----------
// 业务层不碰 db.command，用 gt/lt 等在这里生成条件描述，真正查询时才翻译

const OPS = { gt: 'gt', gte: 'gte', lt: 'lt', lte: 'lte', neq: 'neq', in: 'in' };

function cond(op, value) {
  return { $cloudCond: op, value: value };
}

function gt(v) {
  return cond('gt', v);
}
function gte(v) {
  return cond('gte', v);
}
function lt(v) {
  return cond('lt', v);
}
function lte(v) {
  return cond('lte', v);
}
function neq(v) {
  return cond('neq', v);
}
function inList(v) {
  return cond('in', v);
}

function buildWhere(where) {
  const raw = where || {};
  const keys = Object.keys(raw);
  if (!keys.length) return null;
  const db = database();
  if (!db) return null;
  const _ = db.command;
  const out = {};
  keys.forEach(function (k) {
    const v = raw[k];
    if (v && typeof v === 'object' && v.$cloudCond) {
      // 基础库太老没有这个操作符时直接跳过该条件，
      // 千万别把内部标记对象当成字段值塞进查询
      const fn = _ && OPS[v.$cloudCond] ? _[OPS[v.$cloudCond]] : null;
      if (typeof fn === 'function') out[k] = fn.call(_, v.value);
    } else {
      out[k] = v;
    }
  });
  return Object.keys(out).length ? out : null;
}

// ---------- 通用操作 ----------

// 新增一条 → { ok, id } / { ok:false, error }
function add(collection, data) {
  return init().then(function (on) {
    if (!on) return fail('add', collection, 'cloud-off');
    try {
      const db = database();
      if (!db) return fail('add', collection, 'cloud-off');
      return withTimeout(db.collection(collection).add({ data: data }), TIMEOUT_MS).then(function (res) {
        return success({ id: (res && res._id) || '' });
      }, function (err) {
        return fail('add', collection, err);
      });
    } catch (err) {
      return fail('add', collection, err);
    }
  });
}

// 更新一条（按 _id）→ { ok } / { ok:false, error }
// 联机对局每走一手就更新自己那条房间文档
function update(collection, id, data) {
  return init().then(function (on) {
    if (!on) return fail('update', collection, 'cloud-off');
    if (!id) return fail('update', collection, 'missing-id');
    try {
      const db = database();
      if (!db) return fail('update', collection, 'cloud-off');
      return withTimeout(db.collection(collection).doc(id).update({ data: data }), TIMEOUT_MS).then(function () {
        return success();
      }, function (err) {
        return fail('update', collection, err);
      });
    } catch (err) {
      return fail('update', collection, err);
    }
  });
}

// 删除一条（按 _id）→ { ok } / { ok:false, error }
function remove(collection, id) {
  return init().then(function (on) {
    if (!on) return fail('remove', collection, 'cloud-off');
    if (!id) return fail('remove', collection, 'missing-id');
    try {
      const db = database();
      if (!db) return fail('remove', collection, 'cloud-off');
      return withTimeout(db.collection(collection).doc(id).remove(), TIMEOUT_MS).then(function () {
        return success();
      }, function (err) {
        return fail('remove', collection, err);
      });
    } catch (err) {
      return fail('remove', collection, err);
    }
  });
}

// 查询列表 → { ok, list } / { ok:false, error }
// options: { where, orderBy: [{ field, dir }], limit, skip, timeout }
function fetch(collection, options) {
  const opts = options || {};
  return init().then(function (on) {
    if (!on) return fail('fetch', collection, 'cloud-off');
    try {
      const db = database();
      if (!db) return fail('fetch', collection, 'cloud-off');
      let query = db.collection(collection);
      const where = buildWhere(opts.where);
      if (where) query = query.where(where);
      const orders = opts.orderBy || [];
      orders.forEach(function (o) {
        if (!o || !o.field) return;
        query = query.orderBy(o.field, o.dir === 'asc' ? 'asc' : 'desc');
      });
      if (opts.skip) query = query.skip(opts.skip);
      if (opts.limit) query = query.limit(opts.limit);
      return withTimeout(query.get(), opts.timeout || TIMEOUT_MS).then(function (res) {
        return success({ list: (res && res.data) || [] });
      }, function (err) {
        return fail('fetch', collection, err);
      });
    } catch (err) {
      return fail('fetch', collection, err);
    }
  });
}

// 分组计数 → { ok, list: [{ key, n }] } / { ok:false, error }
// options: { fields: ['mode','speed'], where, limit }，fields 为空表示全表总数
function group(collection, options) {
  const opts = options || {};
  const fields = opts.fields || [];
  return init().then(function (on) {
    if (!on) return fail('group', collection, 'cloud-off');
    try {
      const db = database();
      if (!db) return fail('group', collection, 'cloud-off');
      const $ = db.command.aggregate;
      let id = null;
      if (fields.length) {
        id = {};
        fields.forEach(function (f) {
          id[f] = '$' + f;
        });
      }
      // 先过滤再分组：需要只统计某个版本/某个模式时用得上
      let query = db.collection(collection).aggregate();
      if (opts.where) query = query.match(opts.where);
      query = query.group({ _id: id, n: $.sum(1) });
      if (opts.limit) query = query.limit(opts.limit);
      return withTimeout(query.end(), opts.timeout || TIMEOUT_MS).then(function (res) {
        const list = ((res && res.list) || []).map(function (g) {
          return { key: g && g._id ? g._id : null, n: Math.floor(Number(g && g.n) || 0) };
        });
        return success({ list: list });
      }, function (err) {
        return fail('group', collection, err);
      });
    } catch (err) {
      return fail('group', collection, err);
    }
  });
}

module.exports = {
  CLOUD_ENV: CLOUD_ENV,
  TIMEOUT_MS: TIMEOUT_MS,
  init: init,
  reset: reset,
  isReady: isReady,
  status: status,
  add: add,
  update: update,
  remove: remove,
  fetch: fetch,
  group: group,
  lastError: lastError,
  clearLastError: clearLastError,
  explain: explain,
  gt: gt,
  gte: gte,
  lt: lt,
  lte: lte,
  neq: neq,
  inList: inList,
  withTimeout: withTimeout,
};
