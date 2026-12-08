const Rune = require('../../../utils/rune.js');
const ScoreRank = require('../../../utils/scoreRank.js');
const Safe = require('../../../utils/safe.js');

const STORAGE_BEST = 'rune_best_v1';

const INTENT_TEXT = {
  attack: { label: '攻击', kind: 'atk' },
  heavy: { label: '重击', kind: 'heavy' },
  defend: { label: '格挡', kind: 'def' },
  buff: { label: '蓄力', kind: 'buff' },
};

function readAll() {
  try {
    const raw = wx.getStorageSync(STORAGE_BEST);
    return raw && typeof raw === 'object' ? raw : {};
  } catch (err) {
    return {};
  }
}

function saveBest(mode, record) {
  const all = readAll();
  const old = all[mode] || { score: 0, floor: 0 };
  all[mode] = {
    score: Math.max(old.score || 0, record.score),
    floor: Math.max(old.floor || 0, record.cleared),
  };
  try {
    wx.setStorageSync(STORAGE_BEST, all);
  } catch (err) {
    /* 存不下也不影响本局 */
  }
}

// 卡面分三类着色：攻击 / 护甲 / 技巧
function kindOf(card) {
  if (card.kind === 'attack') return 'atk';
  if (card.block) return 'blk';
  return 'skl';
}

function viewCard(id, state, index) {
  const card = Rune.cardOf(id);
  if (!card) return null;
  // 毛玻璃色块用 kind 决定；描述里把数值写全，免得回头查表
  let desc = card.desc;
  if (card.kind === 'attack' && state.buff) {
    desc = desc + '（含狂怒 +' + state.buff + '）';
  }
  return {
    i: index,
    id: id,
    name: card.name,
    cost: card.cost,
    desc: desc,
    kind: kindOf(card),
    afford: state.phase === 'player' && state.energy >= card.cost,
  };
}

Page({
  data: {
    capRight: 100,
    modeName: '老练',
    floor: 1,
    floors: 4,
    turn: 1,
    hp: 40,
    maxHp: 40,
    hpPct: 100,
    block: 0,
    energy: 3,
    pips: [true, true, true],
    score: 0,
    hand: [],
    log: [],
    drawCount: 0,
    discardCount: 0,
    enemy: { glyph: '鬼', name: '', hp: 0, maxHp: 0, pct: 100, block: 0, rage: 0 },
    intentLabel: '—',
    intentKind: 'atk',
    intentValue: '',
    foeHit: false,
    hitText: '',
    hitOn: false,
    hitWarn: false,
    rewardOpen: false,
    rewardCards: [],
    rewardHeal: 0,
    resultOpen: false,
    won: false,
    dlgScore: 0,
    dlgFloor: '',
    dlgDamage: 0,
    dlgRank: '',
    dlgRankOn: false,
  },

  onLoad(query) {
    const mode = Rune.MODES[query && query.mode] ? query.mode : 'normal';
    this.mode = mode;
    this.state = null;
    this.recorded = false;
    this.hitTimer = null;
    this.shakeTimer = null;

    this.setData({
      capRight: Safe.capsule().padRight,
      modeName: Rune.modeOf(mode).name,
      rewardOpen: false,
      resultOpen: false,
    });

    this.newRun();
  },

  onUnload() {
    if (this.hitTimer) clearTimeout(this.hitTimer);
    if (this.shakeTimer) clearTimeout(this.shakeTimer);
  },

  newRun() {
    this.recorded = false;
    this.state = Rune.newRun(this.mode, Math.random);
    this.setData({ rewardOpen: false, resultOpen: false, dlgRank: '', dlgRankOn: false, hitOn: false });
    this.sync();
  },

  // 把引擎状态整块搬到 data 上。回合制没有帧循环，改一次状态就重画一次
  sync() {
    const s = this.state;
    if (!s) return;

    const hand = [];
    for (let i = 0; i < s.hand.length; i++) {
      const v = viewCard(s.hand[i], s, i);
      if (v) hand.push(v);
    }

    const e = s.enemy || { name: '', glyph: '', hp: 0, maxHp: 1, block: 0, rage: 0 };
    const info = INTENT_TEXT[(e.intent && e.intent.type) || 'attack'] || INTENT_TEXT.attack;
    let intentValue = '';
    if (e.intent) {
      if (e.intent.type === 'attack' || e.intent.type === 'heavy') {
        intentValue = String(e.intent.dmg + (e.rage || 0));
      } else if (e.intent.type === 'defend') {
        intentValue = '盾 ' + e.intent.block;
      } else {
        intentValue = '+' + e.intent.rage;
      }
    }

    const pips = [];
    for (let i = 0; i < s.maxEnergy; i++) pips.push(i < s.energy);

    // 日志可能是同一句话重复出现（比如两次「回复 N 点」），带上下标当 key
    const logs = s.log.slice(-3).map(function (text, i) {
      return { i: i, t: text };
    });

    this.setData({
      floor: s.floor,
      floors: s.floors,
      turn: s.turn,
      hp: s.hp,
      maxHp: s.maxHp,
      hpPct: Math.max(0, Math.round((s.hp / Math.max(1, s.maxHp)) * 100)),
      block: s.block,
      energy: s.energy,
      pips: pips,
      score: s.damageDealt + (s.cleared || 0) * Rune.SCORE_FLOOR,
      hand: hand,
      log: logs,
      drawCount: s.drawPile.length,
      discardCount: s.discard.length,
      enemy: {
        glyph: e.glyph,
        name: e.name,
        hp: e.hp,
        maxHp: e.maxHp,
        pct: Math.max(0, Math.round((e.hp / Math.max(1, e.maxHp)) * 100)),
        block: e.block,
        rage: e.rage,
      },
      intentLabel: info.label,
      intentKind: info.kind,
      intentValue: intentValue,
    });
  },

  // ---------- 出牌 ----------

  tapCard(event) {
    const i = Number(event.currentTarget.dataset.i);
    this.playAt(i);
  },

  playAt(i) {
    const s = this.state;
    if (!s || s.phase !== 'player') return;
    const card = Rune.cardOf(s.hand[i]);
    if (!card) return;
    if (s.energy < card.cost) {
      this.floatText('能量不够', true);
      return;
    }

    const before = s.enemy.hp;
    const events = Rune.playCard(s, i);
    if (!events.length) return;

    let dealt = 0;
    let blocked = 0;
    for (let k = 0; k < events.length; k++) {
      const ev = events[k];
      if (ev.type === 'hit') dealt += ev.dmg * ev.hits;
      if (ev.type === 'block') blocked = ev.block;
    }
    // 实际伤害按血条差值算，护甲吃掉的也算在里面
    const real = Math.max(0, before - s.enemy.hp);
    if (real > 0) {
      this.shakeFoe();
      this.floatText('-' + real, false);
    } else if (blocked > 0) {
      this.floatText('+' + blocked + ' 护甲', false);
    } else if (dealt > 0) {
      this.floatText('被护甲挡住', true);
    }

    this.sync();
    this.afterPhase();
  },

  onEndTurn() {
    const s = this.state;
    if (!s || s.phase !== 'player') return;
    const events = Rune.endTurn(s);
    let hit = 0;
    for (let i = 0; i < events.length; i++) {
      if (events[i].type === 'enemyHit') hit = events[i].lost;
    }
    if (hit > 0) {
      this.shakeFoe();
      this.floatText('-' + hit + ' 生命', true);
    }
    this.sync();
    this.afterPhase();
  },

  // 一局可能在「出牌」或「结束回合」里结束，也可能进入选牌阶段，统一在这里收口
  afterPhase() {
    const s = this.state;
    if (!s) return;
    if (s.phase === 'reward') {
      const cards = [];
      for (let i = 0; i < s.rewards.length; i++) {
        const v = viewCard(s.rewards[i], s, i);
        if (v) cards.push(v);
      }
      this.setData({
        rewardOpen: true,
        rewardCards: cards,
        rewardHeal: s.modeInfo.heal,
      });
      return;
    }
    if (s.phase === 'won' || s.phase === 'lost') {
      this.finish(s.phase === 'won');
    }
  },

  // ---------- 战后选牌 ----------

  pickReward(event) {
    const i = Number(event.currentTarget.dataset.i);
    this.setData({ rewardOpen: false });
    if (!Rune.pickReward(this.state, i)) {
      this.sync();
      return;
    }
    this.sync();
  },

  skipReward() {
    this.setData({ rewardOpen: false });
    Rune.skipReward(this.state);
    this.sync();
  },

  // ---------- 反馈动画 ----------

  floatText(text, warn) {
    if (this.hitTimer) clearTimeout(this.hitTimer);
    this.setData({ hitText: text, hitOn: true, hitWarn: !!warn });
    this.hitTimer = setTimeout(() => {
      this.setData({ hitOn: false });
    }, 620);
  },

  shakeFoe() {
    if (this.shakeTimer) clearTimeout(this.shakeTimer);
    this.setData({ foeHit: false });
    this.shakeTimer = setTimeout(() => {
      this.setData({ foeHit: true });
      this.shakeTimer = setTimeout(() => {
        this.setData({ foeHit: false });
      }, 180);
    }, 16);
  },

  // ---------- 结算 ----------

  finish(won) {
    const s = this.state;
    const st = Rune.statsOf(s);
    this.setData({
      resultOpen: true,
      won: won,
      dlgScore: st.score,
      dlgFloor: st.cleared + ' / ' + s.floors,
      dlgDamage: s.damageDealt,
      dlgRank: '',
      dlgRankOn: false,
    });

    if (this.recorded) return;
    this.recorded = true;
    saveBest(this.mode, { score: st.score, cleared: st.cleared });

    ScoreRank.addRecord('rune', this.mode, { score: st.score, sub: st.cleared })
      .then((res) => {
        const rank = (res && res.rank) || 0;
        let text = '';
        if (!rank) text = st.score > 0 ? '已记录，未进入前 50' : '0 分不进榜';
        else if (res.source === 'cloud') text = '已上传全服榜 · 当前第 ' + rank + ' 名';
        else text = '已存到本机 · 第 ' + rank + ' 名' + (res.errorText ? '（' + res.errorText + '）' : '');
        this.setData({ dlgRank: text, dlgRankOn: !!rank });
      })
      .catch(() => {
        this.setData({ dlgRank: '成绩上报失败，可稍后在排行榜刷新', dlgRankOn: false });
      });
  },

  // ---------- 导航 ----------

  replay() {
    this.newRun();
  },

  goRank() {
    wx.navigateTo({ url: '/pages/rune/rank/rank?mode=' + this.mode });
  },

  goBack() {
    const s = this.state;
    const running = s && s.phase === 'player' && (s.floor > 1 || s.damageDealt > 0);
    if (running && !this.data.resultOpen) {
      wx.showModal({
        title: '结束这一局？',
        content: '当前进度不会保存，确定退出吗？',
        success: (res) => {
          if (res.confirm) this.exit();
        },
      });
      return;
    }
    this.exit();
  },

  exit() {
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/home/home' });
      },
    });
  },

  onShareAppMessage() {
    return {
      title: '符文对决：三张牌一回合，你能爬到塔顶吗？',
      path: '/pages/rune/index/index',
    };
  },
});
