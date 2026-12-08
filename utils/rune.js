// 符文对决：回合制卡牌爬塔。
//
// 一局 = 连打 3~5 层。每层一场 1v1：玩家 3 点能量、5 张手牌，
// 敌人头顶挂「意图」（攻击 / 重击 / 格挡 / 蓄力），结束回合后敌人按意图行动。
// 护甲只吃到下一回合开始，所以「先格挡再挨打」是核心节奏。
//
// 全部是纯状态推进（没有计时器），点牌 / 结束回合 / 选奖励都是同步函数，
// 方便无头测试，也让页面只需要处理点击。

const CARDS = {
  strike: { id: 'strike', name: '打击', cost: 1, kind: 'attack', dmg: 6, desc: '造成 6 点伤害' },
  heavy: { id: 'heavy', name: '重击', cost: 2, kind: 'attack', dmg: 14, desc: '造成 14 点伤害' },
  jab: { id: 'jab', name: '连刺', cost: 1, kind: 'attack', dmg: 4, hits: 2, desc: '造成 4 点伤害 2 次' },
  pierce: { id: 'pierce', name: '破甲', cost: 1, kind: 'attack', dmg: 8, pierce: true, desc: '无视护甲，造成 8 点伤害' },
  guard: { id: 'guard', name: '格挡', cost: 1, kind: 'skill', block: 6, desc: '获得 6 点护甲' },
  wall: { id: 'wall', name: '铁壁', cost: 2, kind: 'skill', block: 14, desc: '获得 14 点护甲' },
  focus: { id: 'focus', name: '专注', cost: 0, kind: 'skill', draw: 2, desc: '抽 2 张牌' },
  mend: { id: 'mend', name: '治疗', cost: 1, kind: 'skill', heal: 7, desc: '回复 7 点生命' },
  rage: { id: 'rage', name: '狂怒', cost: 1, kind: 'skill', buff: 3, desc: '本回合攻击 +3' },
};

const CARD_ORDER = ['strike', 'heavy', 'jab', 'pierce', 'guard', 'wall', 'focus', 'mend', 'rage'];
const REWARD_POOL = ['heavy', 'jab', 'pierce', 'wall', 'focus', 'mend', 'rage'];

const MODES = {
  easy: {
    key: 'easy',
    name: '见习',
    badge: '3 层',
    label: '3 层 · 44 血',
    desc: '三层小塔，敌人出手轻，够你认全九张牌',
    meta: '初始 44 血 · 每层回 10',
    floors: 3,
    hp: 44,
    enemyHp: 26,
    enemyDmg: 6,
    enemyStep: 6,
    heal: 10,
    handSize: 5,
  },
  normal: {
    key: 'normal',
    name: '老练',
    badge: '4 层',
    label: '4 层 · 40 血',
    desc: '四层，血少一截、敌人更硬，格挡要算准',
    meta: '初始 40 血 · 每层回 8',
    floors: 4,
    hp: 40,
    enemyHp: 30,
    enemyDmg: 7,
    enemyStep: 7,
    heal: 8,
    handSize: 5,
  },
  nightmare: {
    key: 'nightmare',
    name: '噩梦',
    badge: '5 层',
    label: '5 层 · 34 血',
    desc: '五层连战，血薄、敌人手重，全靠构筑撑住',
    meta: '初始 34 血 · 每层回 8',
    floors: 5,
    hp: 34,
    enemyHp: 26,
    enemyDmg: 8,
    enemyStep: 4,
    heal: 8,
    handSize: 5,
  },
};

const MODE_ORDER = ['easy', 'normal', 'nightmare'];

const ENEMIES = [
  { name: '石像鬼', glyph: '鬼' },
  { name: '灰烬术士', glyph: '术' },
  { name: '深渊骑士', glyph: '骑' },
  { name: '熔岩巨像', glyph: '像' },
  { name: '虚空主教', glyph: '主' },
];

const BASE_DECK = ['strike', 'strike', 'strike', 'strike', 'strike', 'guard', 'guard', 'guard', 'guard', 'heavy'];

const SCORE_FLOOR = 400;
const SCORE_WIN = 1500;
const SCORE_HP = 12;

function modeOf(key) {
  return MODES[key] || MODES.normal;
}

function rand(rng) {
  const fn = typeof rng === 'function' ? rng : Math.random;
  return fn();
}

function shuffle(list, rng) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand(rng) * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function makeEnemy(state, floor) {
  const mode = state.modeInfo;
  const e = ENEMIES[Math.min(ENEMIES.length - 1, floor - 1)];
  const hp = mode.enemyHp + (floor - 1) * mode.enemyStep;
  return {
    name: e.name,
    glyph: e.glyph,
    floor: floor,
    hp: hp,
    maxHp: hp,
    block: 0,
    rage: 0,
    intent: null,
  };
}

// 敌人意图：攻击最常见，偶尔重击 / 格挡 / 蓄力
function rollIntent(state) {
  const mode = state.modeInfo;
  const base = mode.enemyDmg + (state.floor - 1) * 2;
  const r = rand(state.rng);
  if (r < 0.55) return { type: 'attack', dmg: base };
  if (r < 0.76) return { type: 'heavy', dmg: Math.round(base * 1.6) };
  if (r < 0.9) return { type: 'defend', block: 6 + state.floor * 2 };
  return { type: 'buff', rage: 3 };
}

function draw(state, n) {
  const got = [];
  for (let i = 0; i < n; i++) {
    if (!state.drawPile.length) {
      if (!state.discard.length) break;
      state.drawPile = shuffle(state.discard, state.rng);
      state.discard = [];
    }
    const card = state.drawPile.pop();
    state.hand.push(card);
    got.push(card);
  }
  return got;
}

function log(state, text) {
  state.log.push(text);
  if (state.log.length > 4) state.log.shift();
}

function startBattle(state) {
  state.enemy = makeEnemy(state, state.floor);
  state.phase = 'player';
  state.block = 0;
  state.buff = 0;
  state.energy = state.maxEnergy;
  state.turn = 1;
  state.hand = [];
  state.discard = [];
  state.drawPile = shuffle(state.deck, state.rng);
  state.enemy.intent = rollIntent(state);
  draw(state, state.handSize);
  state.log = [];
  log(state, '第 ' + state.floor + ' 层 · 遭遇「' + state.enemy.name + '」');
}

function newRun(modeKey, rng) {
  const mode = modeOf(modeKey);
  const state = {
    mode: mode.key,
    modeInfo: mode,
    rng: typeof rng === 'function' ? rng : Math.random,
    floors: mode.floors,
    floor: 1,
    hp: mode.hp,
    maxHp: mode.hp,
    block: 0,
    energy: 3,
    maxEnergy: 3,
    handSize: mode.handSize,
    deck: BASE_DECK.slice(),
    drawPile: [],
    discard: [],
    hand: [],
    enemy: null,
    turn: 1,
    damageDealt: 0,
    cleared: 0,
    phase: 'player', // player | reward | won | lost
    rewards: [],
    log: [],
  };
  startBattle(state);
  return state;
}

function enemyDamage(state, amount, pierce) {
  let left = amount;
  if (!pierce && state.enemy.block > 0) {
    const absorbed = Math.min(state.enemy.block, left);
    state.enemy.block -= absorbed;
    left -= absorbed;
  }
  if (left > 0) {
    state.enemy.hp -= left;
    state.damageDealt += left;
  }
  if (state.enemy.hp <= 0) {
    state.enemy.hp = 0;
    winBattle(state);
  }
}

function winBattle(state) {
  state.cleared = state.floor;
  log(state, '击败「' + state.enemy.name + '」');
  const mode = state.modeInfo;
  if (state.floor >= state.floors) {
    state.phase = 'won';
    state.score = state.damageDealt + state.cleared * SCORE_FLOOR + SCORE_WIN + state.hp * SCORE_HP;
    log(state, '塔顶到了');
    return;
  }
  state.hp = Math.min(state.maxHp, state.hp + mode.heal);
  const pool = shuffle(REWARD_POOL, state.rng);
  state.rewards = pool.slice(0, 3);
  state.phase = 'reward';
  log(state, '回复 ' + mode.heal + ' 点 · 选一张牌');
}

function playCard(state, index) {
  const events = [];
  if (!state || state.phase !== 'player') return events;
  const i = Math.round(Number(index));
  if (!(i >= 0) || i >= state.hand.length) return events;
  const id = state.hand[i];
  const card = CARDS[id];
  if (!card || state.energy < card.cost) return events;

  state.hand.splice(i, 1);
  state.energy -= card.cost;
  events.push({ type: 'play', card: card.id, cost: card.cost });

  if (card.kind === 'attack') {
    const hits = card.hits || 1;
    for (let k = 0; k < hits; k++) {
      if (state.enemy.hp <= 0) break;
      enemyDamage(state, card.dmg + state.buff, !!card.pierce);
    }
    events.push({ type: 'hit', dmg: card.dmg + state.buff, hits: hits, pierce: !!card.pierce });
  } else {
    if (card.block) {
      state.block += card.block;
      events.push({ type: 'block', block: card.block });
    }
    if (card.draw) {
      const got = draw(state, card.draw);
      events.push({ type: 'draw', n: got.length });
    }
    if (card.heal) {
      const before = state.hp;
      state.hp = Math.min(state.maxHp, state.hp + card.heal);
      events.push({ type: 'heal', n: state.hp - before });
    }
    if (card.buff) {
      state.buff += card.buff;
      events.push({ type: 'buff', n: card.buff });
    }
  }

  state.discard.push(id);
  return events;
}

function playerHurt(state, amount) {
  let left = amount;
  if (state.block > 0) {
    const absorbed = Math.min(state.block, left);
    state.block -= absorbed;
    left -= absorbed;
  }
  if (left > 0) {
    state.hp -= left;
    if (state.hp <= 0) {
      state.hp = 0;
      state.phase = 'lost';
      state.score = state.damageDealt + state.cleared * SCORE_FLOOR;
      log(state, '倒在了第 ' + state.floor + ' 层');
    }
  }
  return left;
}

function endTurn(state) {
  const events = [];
  if (!state || state.phase !== 'player') return events;

  // 手牌进弃牌堆，敌人开始行动
  while (state.hand.length) state.discard.push(state.hand.pop());
  state.enemy.block = 0;
  const intent = state.enemy.intent;
  events.push({ type: 'enemy', intent: intent });

  if (intent.type === 'attack' || intent.type === 'heavy') {
    const dmg = intent.dmg + state.enemy.rage;
    state.enemy.rage = 0;
    const lost = playerHurt(state, dmg);
    events.push({ type: 'enemyHit', dmg: dmg, lost: lost });
    log(state, state.enemy.name + ' 造成 ' + dmg + ' 点伤害');
  } else if (intent.type === 'defend') {
    state.enemy.block += intent.block;
    events.push({ type: 'enemyBlock', block: intent.block });
    log(state, state.enemy.name + ' 架起 ' + intent.block + ' 点护甲');
  } else {
    state.enemy.rage += intent.rage;
    events.push({ type: 'enemyBuff', rage: intent.rage });
    log(state, state.enemy.name + ' 蓄力 +' + intent.rage);
  }

  if (state.phase === 'lost') return events;

  // 下一回合：护甲清零、能量回满、抽新手牌
  state.turn += 1;
  state.block = 0;
  state.buff = 0;
  state.energy = state.maxEnergy;
  state.enemy.intent = rollIntent(state);
  draw(state, state.handSize);
  state.phase = 'player';
  events.push({ type: 'turn', turn: state.turn });
  return events;
}

// 战后选牌：三选一，选完直接进下一层
function pickReward(state, index) {
  if (!state || state.phase !== 'reward') return false;
  const i = Math.round(Number(index));
  if (!(i >= 0) || i >= state.rewards.length) return false;
  const id = state.rewards[i];
  state.deck.push(id);
  state.rewards = [];
  state.floor += 1;
  startBattle(state);
  return true;
}

// 跳过奖励（继续爬塔）
function skipReward(state) {
  if (!state || state.phase !== 'reward') return false;
  state.rewards = [];
  state.floor += 1;
  startBattle(state);
  return true;
}

function cardOf(id) {
  return CARDS[id] || null;
}

function statsOf(state) {
  return {
    score: state.score || 0,
    floor: state.floor,
    cleared: state.cleared,
    won: state.phase === 'won',
    hp: state.hp,
    maxHp: state.maxHp,
  };
}

module.exports = {
  CARDS: CARDS,
  CARD_ORDER: CARD_ORDER,
  REWARD_POOL: REWARD_POOL,
  BASE_DECK: BASE_DECK,
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  ENEMIES: ENEMIES,
  SCORE_FLOOR: SCORE_FLOOR,
  SCORE_WIN: SCORE_WIN,
  modeOf: modeOf,
  cardOf: cardOf,
  newRun: newRun,
  playCard: playCard,
  endTurn: endTurn,
  pickReward: pickReward,
  skipReward: skipReward,
  statsOf: statsOf,
};
