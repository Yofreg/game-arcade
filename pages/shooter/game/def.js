const Shooter = require('../../../utils/shooter.js');
const ScoreRank = require('../../../utils/scoreRank.js');
const Safe = require('../../../utils/safe.js');

const STORAGE_BEST = 'shooter_best_v1';
const GAME = 'shooter';

// 第九版：每种环境一套天色（底色 + 顶部光晕 + 底部地气），背景一眼能分出来
const ENV_SKY = {
  space: {
    base: '#05070e',
    top: 'rgba(56, 189, 248, 0.18)',
    mid: 'rgba(99, 102, 241, 0.08)',
    fade: 'rgba(5, 7, 14, 0)',
    bottom: '',
  },
  meteor: {
    base: '#160a0a',
    top: 'rgba(248, 113, 113, 0.20)',
    mid: 'rgba(127, 29, 29, 0.16)',
    fade: 'rgba(22, 10, 10, 0)',
    bottom: 'rgba(154, 52, 18, 0.16)',
  },
  prairie: {
    base: '#04140d',
    top: 'rgba(74, 222, 128, 0.12)',
    mid: 'rgba(16, 185, 129, 0.07)',
    fade: 'rgba(4, 20, 13, 0)',
    bottom: 'rgba(16, 185, 129, 0.18)',
  },
  ice: {
    base: '#061425',
    top: 'rgba(125, 211, 252, 0.20)',
    mid: 'rgba(59, 130, 246, 0.08)',
    fade: 'rgba(6, 20, 37, 0)',
    bottom: 'rgba(56, 189, 248, 0.08)',
  },
  desert: {
    base: '#140c05',
    top: 'rgba(251, 146, 60, 0.12)',
    mid: 'rgba(180, 83, 9, 0.10)',
    fade: 'rgba(20, 12, 5, 0)',
    bottom: 'rgba(234, 88, 12, 0.14)',
  },
  // 第十四版：里地狱 = 四种环境叠在一起 —— 顶上火星、底下寒光、中间紫红
  hell: {
    base: '#12060b',
    top: 'rgba(248, 113, 113, 0.24)',
    mid: 'rgba(126, 34, 206, 0.14)',
    fade: 'rgba(18, 6, 11, 0)',
    bottom: 'rgba(56, 189, 248, 0.14)',
  },
};

// 手指比飞船低一点，别把机体挡住
const FINGER_LIFT = 18;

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
  const old = all[mode] || { score: 0, stage: 0, cleared: false };
  const stage = Math.max(old.stage || 0, record.stage || 0);
  all[mode] = {
    score: Math.max(old.score || 0, record.score),
    stage: stage,
    // 通关是一次性事件，记到就一直在
    cleared: !!(old.cleared || record.cleared),
  };
  try {
    wx.setStorageSync(STORAGE_BEST, all);
  } catch (err) {
    /* 存不下也不影响本局 */
  }
}

// 关卡文案：第 16 关打完叫「通关」；无尽没有上限，也不会有「通关」
function stageTextOf(stage, cleared, endless) {
  if (cleared) return '通关';
  const raw = Math.round(Number(stage) || 1);
  if (endless) return '第 ' + Math.max(1, raw) + ' 关';
  const n = Math.max(1, Math.min(Shooter.BOSS_STAGES, raw));
  return '第 ' + n + ' 关';
}

// 顶栏那格窄，普通模式用「12/16」省宽度；无尽把关卡数直接写出来
function stageShortOf(stage, cleared, endless) {
  if (cleared) return '通关';
  const raw = Math.round(Number(stage) || 1);
  if (endless) return String(Math.max(1, raw));
  const n = Math.max(1, Math.min(Shooter.BOSS_STAGES, raw));
  return n + '/' + Shooter.BOSS_STAGES;
}

function hudCells(hp, max) {
  const list = [];
  for (let i = 0; i < max; i++) list.push({ i: i, on: i < hp });
  return list;
}

function powerPips(cols, max) {
  const list = [];
  for (let i = 0; i < max; i++) list.push({ i: i, on: i < cols });
  return list;
}

// 道具：P / T 是火力（橙、青），S / H / X 是技能
const DROP_COLOR = {
  P: '#fb923c',
  T: '#2dd4bf',
  X: '#4ade80',
  H: '#67e8f9',
  S: '#fbbf24',
};
const DROP_SOFT = {
  P: 'rgba(251, 146, 60, 0.22)',
  T: 'rgba(45, 212, 191, 0.22)',
  X: 'rgba(74, 222, 128, 0.22)',
  H: 'rgba(103, 232, 249, 0.22)',
  S: 'rgba(251, 191, 36, 0.22)',
};
// 满了再吃，统一折分提示
const DROP_NAME = { P: '主机火力', T: '僚机火力', S: '清屏', H: '护盾', X: '血量' };

// 敌机按等级上色：越高级越凶（琥珀 → 橙 → 粉 → 紫 → 红 → 玫 → 金）
const FOE_COLOR = {
  1: '#fbbf24',
  life: '#10b981',
  blood: '#be123c',
  2: '#fb923c',
  3: '#f472b6',
  4: '#c084fc',
  5: '#f87171',
  6: '#fb7185',
  7: '#fcd34d',
  shield: '#ef4444',
  split: '#fb923c',
  rocker: '#a78bfa',
};

const pageDef = {
  data: {
    capRight: 100,
    narrow: false,
    modeName: '突击',
    modeBadge: '4 格血',
    boardW: 0,
    boardH: 0,
    canvasReady: false,
    score: 0,
    hp: 3,
    maxHp: 3,
    cells: hudCells(3, 3),
    fighter: 'A',
    fighterName: '疾风',
    fighterRole: '快速爆发',
    mainLv: 1,
    mainPips: powerPips(1, Shooter.MAX_MAIN_LV),
    mainText: 'Lv1 · 1 条',
    wing: 'homing',
    wingLv: 1,
    wingName: '跟踪弹',
    wingPips: powerPips(1, Shooter.MAX_WING_LV),
    wingText: '跟踪弹 Lv1',
    shieldText: '',
    ultName: '超载',
    ultMax: 4,
    ultCharges: 1,
    ultLeft: '',
    ultOn: false,
    ultPct: 0,
    ultMode: 'charge',
    rewardOpen: false,
    rewards: [],
    rewardPicks: 0,
    rewardNeed: 1,
    blastText: '',
    envName: '',
    envDesc: '',
    envText: '',
    envStackText: '',
    infoOpen: false,
    info: null,
    wave: 1,
    stage: 1,
    stageText: '第 1 关',
    finalStage: false,
    endless: false,
    timeText: '00:00',
    combo: 0,
    comboTier: 0,
    // 第二十版：流派（连击 500 档第一次选、1000 档可换派；无尽开局就选）
    schoolOpen: false,
    schools: [],
    schoolName: '',
    schoolTier: 0,
    schoolReselect: false,
    schoolId: '',
    flash: '',
    bossWarn: '',
    ultSilent: false,
    paused: false,
    over: false,
    backAsk: false,
    dlgOpen: false,
    dlgScore: 0,
    dlgCombo: 0,
    dlgWave: 0,
    dlgStage: '第 1 关',
    dlgClear: false,
    dlgKills: 0,
    dlgBoss: 0,
    dlgDur: '',
    dlgRank: '',
    dlgRankOn: false,
  },

  onLoad(query) {
    const mode = Shooter.MODES[query && query.mode] ? query.mode : 'assault';
    const info = Shooter.MODES[mode];
    const fighter = Shooter.FIGHTERS[query && query.fighter] ? query.fighter : 'A';
    const fdef = Shooter.FIGHTERS[fighter];
    const wing = Shooter.wingDef(fdef.wing);
    const cap = Safe.capsule();

    this.mode = mode;
    this.fighter = fighter;
    this.state = null;
    this.canvas = null;
    this.ctx = null;
    this.scale = 1;
    this.dpr = 2;
    this.boardW = 0;
    this.boardH = 0;
    this.stageLeft = 0;
    this.stageTop = 0;
    this.stagePadTop = 0;
    this.rafId = 0;
    this.lastTs = 0;
    this.flashUntil = 0;
    this.flashText = '';
    this.paused = false;
    this.over = false;
    this.backAsk = false;
    this.backWasPaused = false;
    this.lastHud = {};
    this.shakeUntil = 0;
    this.hurtUntil = 0;
    this.shockUntil = 0;
    this.shockX = 0;
    this.shockY = 0;
    this.ultGesture = false;
    this.ultCleared = 0; // 开大清掉的敌弹数（和随后的 ult 提示合并显示）
    this.infoWasPaused = false;
    this.bossMsg = '';

    this.setData({
      capRight: cap.padRight,
      narrow: cap.width < 350,
      modeName: info.name,
      modeBadge: info.badge,
      endless: !!info.endless,
      hp: info.hp,
      maxHp: info.hp,
      cells: hudCells(info.hp, info.hp),
      fighter: fighter,
      fighterName: fdef.name,
      fighterRole: fdef.role,
      wing: wing.key,
      wingName: wing.name,
      mainText: this.mainTextFor(1),
      wingText: wing.name + ' Lv1',
      ultName: Shooter.ULT_TABLE[fighter].name,
      ultMax: Shooter.ULT_TABLE[fighter].max,
    });
  },

  // 火力那栏的副标题：几条弹道 + 每秒几发（强化/大招改过射速，这里要跟着变）
  mainTextFor(lv) {
    const st = this.state;
    const rate = st ? Shooter.mainRateNow(st) : Shooter.mainRateOf({ fighter: this.fighter });
    const lanes = Shooter.mainPattern(this.fighter, lv).length;
    return 'Lv' + lv + ' · ' + lanes + ' 条 · ' + this.secText(rate) + 's/发';
  },

  // 毫秒 → 秒，去掉多余的 0（250 → 0.25，200 → 0.2，120 → 0.12）
  secText(ms) {
    return String(+(Math.round(ms) / 1000).toFixed(2));
  },

  onReady() {
    this.measure();
  },

  onUnload() {
    this.stopLoop();
  },

  onHide() {
    if (!this.over && !this.paused && this.state) this.pause();
  },

  // ---------- 尺寸与画布 ----------

  measure() {
    const query = wx.createSelectorQuery().in(this);
    query.select('.stage').boundingClientRect();
    query.exec((res) => {
      const rect = res && res[0];
      let w = rect && rect.width ? rect.width : 0;
      let h = rect && rect.height ? rect.height : 0;
      if (!w || !h) {
        let winW = 667;
        let winH = 375;
        try {
          const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
          winW = info.windowWidth || winW;
          winH = info.windowHeight || winH;
        } catch (err) {
          /* 用默认值 */
        }
        w = Math.max(200, winW - 24);
        h = Math.max(240, winH - 170);
      }
      // 触摸点要换算成画布内坐标，左上角一并记住
      this.stageLeft = rect && typeof rect.left === 'number' ? rect.left : 0;
      this.stageTop = rect && typeof rect.top === 'number' ? rect.top : 0;
      this.layout(w, h);
    });
  },

  // 竖向玩法：世界宽度固定，按宽度定缩放，高度换算成世界高（夹在 280~440）
  layout(stageW, stageH) {
    const scale = stageW / Shooter.WORLD_W;
    const worldH = Math.max(
      Shooter.MIN_WORLD_H,
      Math.min(Shooter.MAX_WORLD_H, stageH / scale)
    );
    this.scale = scale;
    this.worldH = worldH;
    this.boardW = Math.round(stageW);
    this.boardH = Math.round(worldH * scale);
    // 画布在 stage 里垂直居中：手指坐标要先减掉这段留白
    this.stagePadTop = Math.max(0, (stageH - this.boardH) / 2);
    this.setData({ boardW: this.boardW, boardH: this.boardH }, () => {
      this.initCanvas();
    });
  },

  initCanvas() {
    const query = wx.createSelectorQuery().in(this);
    query.select('#space').fields({ node: true, size: true });
    query.exec((res) => {
      if (!res || !res[0] || !res[0].node) {
        this.setData({ canvasReady: false });
        return;
      }
      const canvas = res[0].node;
      const ctx = canvas.getContext('2d');
      let dpr = 2;
      try {
        const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
        dpr = info.pixelRatio || 2;
      } catch (err) {
        dpr = 2;
      }
      this.dpr = dpr;
      canvas.width = this.boardW * dpr;
      canvas.height = this.boardH * dpr;
      this.canvas = canvas;
      this.ctx = ctx;
      this.setData({ canvasReady: true });
      this.resetGame();
      this.frameBound = this.frame.bind(this);
      this.rafId = canvas.requestAnimationFrame(this.frameBound);
    });
  },

  stopLoop() {
    if (this.canvas && this.rafId) {
      try {
        this.canvas.cancelAnimationFrame(this.rafId);
      } catch (err) {
        /* 忽略 */
      }
      this.rafId = 0;
    }
  },

  resetGame() {
    const info = Shooter.MODES[this.mode];
    const fdef = Shooter.fighterOf(this.fighter);
    const wing = Shooter.wingDef(fdef.wing);
    this.state = Shooter.newGame(
      this.mode,
      Shooter.WORLD_W,
      Math.random,
      this.worldH || Shooter.WORLD_H,
      this.fighter
    );
    this.paused = false;
    this.over = false;
    this.backAsk = false;
    this.lastTs = 0;
    this.flashText = '';
    this.flashUntil = 0;
    this.lastHud = {};
    this.shakeUntil = 0;
    this.hurtUntil = 0;
    this.shockUntil = 0;
    this.ultGesture = false;
    this.bossMsg = '';
    const ult = Shooter.ULT_TABLE[this.fighter];
    // 第二十版：火力等级 / 大招上限都以引擎开局状态为准（无尽是满级火力 + 多 5 个大招）
    const st0 = this.state;
    const lv0 = Math.max(1, Math.round(st0.ship.mainLv || 1));
    const wlv0 = Math.max(1, Math.round(st0.ship.wingLv || 1));
    this.setData({
      paused: false,
      over: false,
      backAsk: false,
      bossWarn: '',
      ultSilent: false,
      dlgOpen: false,
      dlgRank: '',
      dlgRankOn: false,
      score: 0,
      hp: info.hp,
      maxHp: info.hp,
      cells: hudCells(info.hp, info.hp),
      mainLv: lv0,
      mainPips: powerPips(lv0, Shooter.MAX_MAIN_LV),
      mainText: this.mainTextFor(lv0),
      wing: wing.key,
      wingLv: wlv0,
      wingName: wing.name,
      wingPips: powerPips(wlv0, Shooter.MAX_WING_LV),
      wingText: wing.name + ' Lv' + wlv0,
      shieldText: '',
      wave: 1,
      stage: 1,
      stageText: '第 1 关',
      finalStage: false,
      timeText: '00:00',
      combo: 0,
      comboTier: 0,
      schoolOpen: false,
      schools: [],
      schoolName: '',
      schoolTier: 0,
      schoolReselect: false,
      schoolId: '',
      flash: '',
      ultName: ult.name,
      ultMax: Shooter.ultMax(st0),
      ultCharges: st0.ultCharges || 0,
      ultLeft: '',
      ultOn: false,
      ultPct: 0,
      ultMode: 'charge',
      rewardOpen: false,
      rewards: [],
      rewardPicks: 0,
      rewardNeed: 1,
      rewardStart: false,
      rewardDone: 0,
      blastText: '',
      envName: '',
      envDesc: '',
      envText: '',
      envStackText: '',
      infoOpen: false,
      info: null,
      endless: !!info.endless,
    });

    // 第十九版：无尽一进对局就锁在「无尽里地狱」，环境标签直接挂上（这一局不会再有切环境的事件）
    if (info.endless) {
      const envNow = Shooter.envOf(this.state);
      const envDesc = envNow ? Shooter.envDescOf(this.state) : '';
      this.setData({
        envName: envNow ? envNow.name : '',
        envDesc: envDesc,
        envText: envNow ? envNow.name + ' · ' + envDesc : '',
        envStackText: '',
      });
    }

    // 第十八版：突击 / 炼狱开局先弹一次强化三选一（打完 BOSS 那套），选完才开打；巡航没有
    // 第十九版：无尽也不弹（限次卡开局已经在 newGame 里全给了）
    const startEv = Shooter.beginStartPick(this.state);
    if (startEv) this.handleEvents([startEv]);

    // 第二十版：无尽开局就挂着 1000 连击，流派在这里弹（普通模式等打到连击 500 / 1000 再弹）
    if (this.state.schoolPending) {
      const st0 = this.state;
      this.handleEvents([
        {
          type: 'school',
          options: st0.schoolPending,
          tier: st0.schoolPickTier || 4,
          reselect: !!st0.school,
          current: st0.school || '',
        },
      ]);
    }
  },

  // ---------- 主循环 ----------

  frame(ts) {
    if (!this.canvas) return;
    this.rafId = this.canvas.requestAnimationFrame(this.frameBound);
    if (!this.lastTs) this.lastTs = ts;
    let dt = ts - this.lastTs;
    this.lastTs = ts;
    if (dt < 0) dt = 0;
    if (dt > 80) dt = 80;

    if (!this.paused && !this.over && this.state) {
      const events = Shooter.step(this.state, dt);
      if (events.length) this.handleEvents(events);
    }
    this.draw();
    this.syncHud();
  },

  flash(text, ms) {
    this.flashText = text;
    this.flashUntil = Date.now() + (ms || 1200);
    this.setData({ flash: text });
  },

  // 第十八版 · 各机专属连击增益（第二十一版挪到 500 档；提示与属性面板共用这一份文案）
  // 第二十版：选过流派就写流派效果 —— 连击档的数值已经被流派盖过（取更强的那份）
  comboMaxTip() {
    const st = this.state;
    const sch = st && Shooter.schoolOf(st);
    if (sch) return sch.name + '：' + sch.desc;
    const key = (st && st.fighter) || 'A';
    if (key === 'A') return '爆炸圈 ' + Shooter.COMBO_A_SPLASH + 'px · 圈内只有 1 个目标时 ×' + Shooter.COMBO_A_SOLO_MUL;
    if (key === 'B') return '歼星过载：1/3 屏宽 · 每 0.1 秒 +' + Shooter.COMBO_B_BEAM_DMG + ' 伤';
    if (key === 'C') return '主机间隔 -' + Shooter.COMBO_C_RATE_CUT / 1000 + ' 秒 · 防爆弹 +' + Shooter.COMBO_WING_DMG.guard + ' 伤';
    return '大散弹变成 ' + Shooter.COMBO_D_CHAIN + ' 连爆炸';
  },

  handleEvents(events) {
    // 逃逸提示可能一帧来好几条，先累计、再合并成一条（并做 1.2 秒节流）
    let escN = 0;
    let escCut = 0;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === 'over') {
        this.finish();
      } else if (ev.type === 'hurt') {
        // 受击感知：抖一下 + 红边 + 短震动，别让人不知道自己挨打了
        this.shakeUntil = Date.now() + 320;
        this.hurtUntil = Date.now() + 460;
        try {
          wx.vibrateShort({ type: 'medium' });
        } catch (err) {
          /* 不支持震动就算了 */
        }
        this.setData({
          hp: ev.left,
          cells: hudCells(ev.left, this.state.ship.maxHp),
          mainLv: ev.mainLv,
          mainPips: powerPips(ev.mainLv, Shooter.MAX_MAIN_LV),
          mainText: this.mainTextFor(ev.mainLv),
          wingLv: ev.wingLv,
          wingPips: powerPips(ev.wingLv, Shooter.MAX_WING_LV),
          wingText: this.data.wingName + ' Lv' + ev.wingLv,
        });
        if (ev.downMain || ev.downWing) {
          const bits = [];
          if (ev.downMain) bits.push('主机 Lv' + ev.mainLv);
          if (ev.downWing) bits.push('僚机 Lv' + ev.wingLv);
          const guard = ev.keepLv ? '250 连击护体 · 只掉 1 级 · ' : '';
          this.flash('受伤 · ' + guard + bits.join(' / ') + ' · ' + ev.shield / 1000 + ' 秒盾', 1800);
        } else if (ev.keepLv) {
          this.flash('受伤 · 250 连击护体 · 只掉 1 级（已在最低级）', 1800);
        }
      } else if (ev.type === 'wave') {
        this.setData({ wave: ev.wave });
      } else if (ev.type === 'bossWarn') {
        if (ev.final) {
          this.flash('最终决战 · ' + Math.round(ev.inMs / 1000) + ' 秒后开始 · 5 个 BOSS 连战', 3200);
        } else {
          const who = ev.name || 'BOSS';
          const extra = ev.double ? '（双 BOSS）' : '';
          this.flash('前方 ' + who + ' 出现' + extra + ' · ' + Math.round(ev.inMs / 1000) + ' 秒后抵达', 2400);
        }
      } else if (ev.type === 'finalBegin') {
        // 最终决战开场：把关卡和 5 个 BOSS 的顺序记下来
        this.bossQueue = ev.queue || [];
        this.setData({ finalStage: true, stageText: stageShortOf(Shooter.BOSS_STAGES, false) });
        this.flash('最终决战 · 5 个 BOSS · 逐个击破', 3000);
      } else if (ev.type === 'boss') {
        const who = ev.name || '母舰';
        let tip = who + ' 来了 · ' + ev.hp + ' 血';
        if (ev.twin) tip += '（双生 · 两架）';
        if (ev.second) tip = '血鬼降临 · ' + ev.hp + ' 血';
        if (ev.final) tip = '最终决战 · ' + who + ' · ' + ev.hp + ' 血';
        this.flash(tip, 2200);
      } else if (ev.type === 'bossIncoming') {
        if (ev.final) {
          this.flash('下一个 · ' + (ev.name || 'BOSS') + ' · ' + Math.round(ev.ms / 1000) + ' 秒后降临', 2800);
        } else {
          this.flash('血鬼降临 · ' + Math.round(ev.ms / 1000) + ' 秒 · 双 BOSS', 2600);
        }
      } else if (ev.type === 'ultMaxUp') {
        this.setData({ ultMax: ev.max });
        this.flash('双 BOSS 击破 · 大招上限 +1 · 现在 ' + ev.max + ' 个', 2400);
      } else if (ev.type === 'doubleClear') {
        this.flash('双 BOSS 全清 · 大招上限 ' + ev.max + ' · 掉了 X', 2600);
      } else if (ev.type === 'stageClear') {
        this.setData({ dlgClear: true, stageText: '通关' });
        this.flash('通关！第 16 关 5 个 BOSS 全清 · +' + ev.score, 3600);
      } else if (ev.type === 'bossMorph') {
        if (ev.bossKey === 'snow') this.flash('雪帝变形 · 1 秒免伤 · 弱点即将转移', 1500);
        else this.flash('双生变形 · 1 秒免伤 · 停火', 1500);
      } else if (ev.type === 'bossMorphEnd') {
        if (ev.bossKey === 'snow') this.flash('雪帝弱点已转移', 1400);
        else this.flash('变形完成 · 体型更小、移速更快', 1600);
      } else if (ev.type === 'comboTier') {
        let tip = '连击 ' + ev.n + ' · ';
        if (ev.tier === 1) tip += '主机伤害 +2';
        else if (ev.tier === 2) tip += '受伤只掉 1 级（主机 / 僚机各半）';
        else if (ev.tier === 3) tip += this.comboMaxTip();
        else tip += '对 BOSS 伤害 +20%';
        this.flash(tip, 2000);
      } else if (ev.type === 'comboReset') {
        if (ev.was >= Shooter.COMBO_TIERS[0]) {
          // 第二十一版：流派跟着千连走 —— 掉档时顺手把「流派也没了」说出来
          const tail = ev.school ? ' · 流派「' + ev.school + '」消失' : '';
          this.flash('敌机逃逸 · 连击清零 · 加成失效' + tail, ev.school ? 2200 : 1600);
        }
      } else if (ev.type === 'schoolLost') {
        // 单独出现（比如以后有别的地方掉档）也要有反馈，和 comboReset 同时出现时以上面那条为准
      } else if (ev.type === 'bossTwin') {
        // 双生：一架倒下，另一架立刻变强，必须让玩家马上知道
        if (ev.buff === 'berserk') this.flash('红 · 狂暴！射速 ×2 · 血 ' + ev.left, 2400);
        else this.flash('蓝 · 沉默！大招被封 · 血 ' + ev.left, 2600);
      } else if (ev.type === 'bossHalf') {
        this.flash((ev.key === 'blue' ? '蓝' : '红') + ' 已击落 · 另一架强化', 1800);
      } else if (ev.type === 'bossPetrify') {
        this.flash('血鬼 · 石化 ' + Math.round(ev.ms / 100) / 10 + ' 秒 · 免伤回血', 1500);
      } else if (ev.type === 'bossKill') {
        // 击落 BOSS 的反馈：金色冲击波 + 重震动 + 提示；紧接着的 bossBlast 会把清屏结果补上
        this.shockX = this.state.W / 2;
        this.shockY = 84;
        this.shockUntil = Date.now() + 760;
        try {
          wx.vibrateShort({ type: 'heavy' });
        } catch (err) {
          /* 不支持震动就算了 */
        }
        this.bossMsg = ev.final
          ? ev.last
            ? (ev.name || '母舰') + '击落 · 最终决战完成'
            : (ev.name || '母舰') + '击落 +' + ev.score + ' · 还剩 ' + ev.left + ' 个'
          : ev.double
            ? (ev.name || '母舰') + '击落 +' + ev.score + ' · 血鬼 3 秒后降临'
            : (ev.name || '母舰') + '击落 +' + ev.score + ' · 下一场 ' + ev.nextHp + ' 血';
        // 无尽：击落的信息（+2 伤害 / 下一关血量）由紧接着的 endlessUp 一次说完，这里不抢话
        if (!this.data.endless) this.flash((ev.name || '母舰') + '击落！', 2200);
      } else if (ev.type === 'endlessUp') {
        // 第十九版：无尽每关的进度 —— 主机伤害 +2、下一关 BOSS 血量
        this.flash(
          '第 ' + ev.stage + ' 关 · ' + (ev.name || '母舰') + '击落 · 主机伤害 +2（累计 +' + ev.dmg + '）· 下一关 ' + ev.nextHp + ' 血',
          3200
        );
      } else if (ev.type === 'bossBlast') {
        // 击落 BOSS 白送的全屏清扫
        const text = '清弹 ' + ev.cleared + ' · 全体 -' + ev.dmg;
        this.setData({ blastText: text });
        this.flash('全屏清扫 · -' + ev.dmg, 2400);
      } else if (ev.type === 'env') {
        // 环境变化：写进顶栏标签，同时把说明挂到强化弹窗里
        const name = ev.name || '';
        const desc = ev.desc || '';
        const stack = ev.stack || 0;
        this.setData({
          envName: name,
          envDesc: desc,
          envText: name ? name + ' · ' + desc : '',
          envStackText: stack > 0 ? ' ×' + (stack + 1) : '',
        });
        if (name) this.flash('环境 · ' + name + (stack > 0 ? ' · 叠加 ×' + (stack + 1) : ''), 2600);
      } else if (ev.type === 'ultClear') {
        // 第十七版：四架开大都会白送一次全屏清弹（没伤害）。
        // 数字先记下，紧跟着的 ult 事件会把它合进同一条提示里，免得被后一条盖掉
        this.ultCleared = ev.killed || 0;
      } else if (ev.type === 'ult') {
        const cleared = this.ultCleared || 0;
        this.ultCleared = 0;
        this.setData({ ultLeft: (ev.ms / 1000).toFixed(1), ultOn: true, ultCharges: ev.charges });
        this.flash(
          '大招 · ' + ev.name + ' · ' + ev.ms / 1000 + ' 秒' + (cleared ? ' · 清弹 ' + cleared + ' 颗' : ''),
          1800
        );
      } else if (ev.type === 'ultCharge') {
        this.setData({ ultCharges: ev.charges, ultMax: ev.max });
        if (ev.boss) this.flash('击落 BOSS · 大招 +1 · ' + ev.charges + '/' + ev.max, 1600);
        else if (ev.charges >= ev.max) this.flash('大招已满 · 右下角释放', 1400);
      } else if (ev.type === 'school') {
        // 第二十版：连击 500 / 1000 档、无尽开局 —— 两派选一个，选完才继续
        // 第二十一版：1000 档再弹一次，已经选过时是「换派」，点当前那派保持不变
        const list = (ev.options || []).map(function (o) {
          return { id: o.id, name: o.name, short: o.short, tag: o.tag, desc: o.desc };
        });
        this.setData({
          schoolOpen: true,
          schools: list,
          schoolTier: ev.tier || 3,
          schoolReselect: !!ev.reselect,
          schoolId: ev.current || '',
        });
      } else if (ev.type === 'reward') {
        const list = (ev.options || []).map(function (o) {
          return { id: o.id, name: o.name, desc: o.desc, tag: o.tag };
        });
        const picks = ev.picks || 1;
        const start = !!ev.start;
        this.setData({
          rewardOpen: true,
          rewards: list,
          rewardPicks: picks,
          rewardNeed: picks,
          rewardStart: start,
          rewardDone: 0,
        });
        // 开局这张弹窗自己说清楚了，不再叠一条飘字（否则压在弹窗上方很乱）
        if (!start && picks > 1) this.flash('母舰击落 · 可连选 ' + picks + ' 张强化', 1800);
      } else if (ev.type === 'rewardEmpty') {
        this.flash('强化都选满了 · 不再弹出', 1800);
      } else if (ev.type === 'escape') {
        // 敌机逃走：扣掉对应的击落分（分数不会掉到 0 以下）
        escN += 1;
        escCut += ev.cut;
      } else if (ev.type === 'bomb') {
        this.flash('清屏自动放 · 全体 -' + ev.dmg);
      } else if (ev.type === 'drop') {
        if (ev.full) {
          this.flash((DROP_NAME[ev.kind] || '道具') + '满了 · +' + ev.score + ' 分');
        } else if (ev.kind === 'P') {
          this.setData({
            mainLv: ev.lv,
            mainPips: powerPips(ev.lv, Shooter.MAX_MAIN_LV),
            mainText: this.mainTextFor(ev.lv),
          });
          this.flash('主机火力 Lv' + ev.lv);
        } else if (ev.kind === 'T') {
          this.setData({
            wingLv: ev.lv,
            wingPips: powerPips(ev.lv, Shooter.MAX_WING_LV),
            wingText: this.data.wingName + ' Lv' + ev.lv,
          });
          this.flash('僚机火力 Lv' + ev.lv);
        } else if (ev.kind === 'X') {
          this.setData({
            hp: this.state.ship.hp,
            cells: hudCells(this.state.ship.hp, this.state.ship.maxHp),
          });
        } else if (ev.kind === 'H') {
          this.flash('护盾自动开 · ' + Shooter.shieldMsOf(this.state) / 1000 + ' 秒无敌');
        }
      }
    }
    if (escN) {
      const now = Date.now();
      if (!this.escAt || now - this.escAt > 1200) {
        this.escAt = now;
        this.flash('敌机逃逸 ×' + escN + ' · -' + escCut + ' 分', 1100);
      }
    }
  },

  syncHud() {
    if (!this.state) return;
    const s = this.state;
    const patch = {};
    if (this.lastHud.score !== s.score) {
      this.lastHud.score = s.score;
      patch.score = s.score;
    }
    if (this.lastHud.hp !== s.ship.hp) {
      this.lastHud.hp = s.ship.hp;
      patch.hp = s.ship.hp;
      patch.cells = hudCells(s.ship.hp, s.ship.maxHp);
    }
    if (this.lastHud.mainLv !== s.ship.mainLv) {
      this.lastHud.mainLv = s.ship.mainLv;
      patch.mainLv = s.ship.mainLv;
      patch.mainPips = powerPips(s.ship.mainLv, Shooter.MAX_MAIN_LV);
      patch.mainText = this.mainTextFor(s.ship.mainLv);
    }
    if (this.lastHud.wingLv !== s.ship.wingLv) {
      this.lastHud.wingLv = s.ship.wingLv;
      patch.wingLv = s.ship.wingLv;
      patch.wingPips = powerPips(s.ship.wingLv, Shooter.MAX_WING_LV);
      patch.wingText = this.data.wingName + ' Lv' + s.ship.wingLv;
    }
    // 强化 / 大招改过射速：副标题里的秒数要跟着刷新
    const rate = Math.round(Shooter.mainRateNow(s));
    if (this.lastHud.mainRate !== rate) {
      this.lastHud.mainRate = rate;
      patch.mainText = this.mainTextFor(s.ship.mainLv);
    }
    if (this.lastHud.wave !== s.wave) {
      this.lastHud.wave = s.wave;
      patch.wave = s.wave;
    }
    // 第十四版：顶栏显示关卡（1~16，打完第 16 关变「通关」）
    const stg = Shooter.stageOf(s);
    if (this.lastHud.stage !== stg || this.lastHud.cleared !== !!s.cleared) {
      this.lastHud.stage = stg;
      this.lastHud.cleared = !!s.cleared;
      patch.stage = stg;
      patch.stageText = stageShortOf(stg, s.cleared, s.endless);
      patch.finalStage = Shooter.isFinalStage(s) && !s.cleared;
    }
    if (this.lastHud.combo !== s.combo) {
      this.lastHud.combo = s.combo;
      patch.combo = s.combo;
      patch.comboTier = Shooter.comboTierOf(s.combo);
    }
    // 第二十版：顶栏挂一枚流派标（选定后才有）
    const schName = Shooter.schoolOf(s) ? Shooter.schoolOf(s).name : '';
    if (this.lastHud.school !== schName) {
      this.lastHud.school = schName;
      patch.schoolName = schName;
    }
    const t = Shooter.formatTime(s.time);
    if (this.lastHud.time !== t) {
      this.lastHud.time = t;
      patch.timeText = t;
    }
    if (this.lastHud.ultCharges !== s.ultCharges) {
      this.lastHud.ultCharges = s.ultCharges;
      patch.ultCharges = s.ultCharges;
    }
    const ultLeft = Shooter.ultLeft(s);
    const ultText = ultLeft > 0 ? ultLeft.toFixed(1) : '';
    if (this.lastHud.ultLeft !== ultText) {
      this.lastHud.ultLeft = ultText;
      patch.ultLeft = ultText;
      patch.ultOn = ultLeft > 0;
    }
    // 按钮上的能量条：攒充能是青色，存满常亮，放的时候走剩余时间（暖色）
    const prog = Shooter.ultProgress(s);
    const pct = Math.round(prog.pct * 100);
    if (this.lastHud.ultPct !== pct || this.lastHud.ultMode !== prog.mode) {
      this.lastHud.ultPct = pct;
      this.lastHud.ultMode = prog.mode;
      patch.ultPct = pct;
      patch.ultMode = prog.mode;
    }
    const shield = Math.ceil(Shooter.shieldLeft(s));
    if (this.lastHud.shield !== shield) {
      this.lastHud.shield = shield;
      patch.shieldText = shield > 0 ? shield + 's' : '';
    }
    // BOSS 预警：最后 15 秒在画布上方挂一条倒计时（类型在预警时就抽好了，直接报名字）
    let warn = '';
    if (!Shooter.bossOf(s)) {
      const left = Math.ceil(s.nextBossAt - s.time);
      if (left > 0 && left <= Shooter.BOSS_WARN_MS / 1000) {
        if (Shooter.isFinalStage(s)) {
          warn = '最终决战 · ' + left + 's';
        } else {
          const who = s.nextBossType ? Shooter.bossTypeOf(s.nextBossType).name : 'BOSS';
          warn = '前方 ' + who + ' · ' + left + 's';
        }
      }
    }
    if (this.lastHud.bossWarn !== warn) {
      this.lastHud.bossWarn = warn;
      patch.bossWarn = warn;
    }
    // 沉默：大招按钮变灰、读数换成「封」
    if (this.lastHud.silence !== s.silence) {
      this.lastHud.silence = s.silence;
      patch.ultSilent = !!s.silence;
    }
    if (this.flashText && Date.now() > this.flashUntil) {
      this.flashText = '';
      patch.flash = '';
    }
    if (Object.keys(patch).length) this.setData(patch);
  },

  // ---------- 绘制 ----------

  draw() {
    const s = this.state;
    const ctx = this.ctx;
    if (!ctx || !s) return;
    const k = this.scale * this.dpr;
    const now = Date.now();
    // 受击抖屏：横向为主、纵向一点点，背景多铺一圈免得露出黑边
    let ox = 0;
    let oy = 0;
    if (this.shakeUntil > now) {
      const amp = 3.4 * ((this.shakeUntil - now) / 320);
      ox = Math.sin(now * 0.085) * amp;
      oy = Math.cos(now * 0.12) * amp * 0.55;
    }
    ctx.setTransform(k, 0, 0, k, ox * k, oy * k);
    const W = s.W;
    const H = s.H;
    const t = s.time;

    // 底色 + 顶部星云（第九版：按环境换天色，见 drawBackdrop）
    this.drawBackdrop(ctx, W, H, t, s.env);

    // 敌方子弹
    for (let i = 0; i < s.ebullets.length; i++) this.drawEnemyBullet(ctx, s.ebullets[i]);

    // 双生：两架之间连一条虚线，看得出「打掉一架另一架会变强」
    const twins = Shooter.bossAll(s);
    if (twins.length === 2 && twins[0].partnerId) {
      ctx.save();
      ctx.strokeStyle = 'rgba(226, 232, 240, ' + (0.16 + Math.sin(t * 4) * 0.07).toFixed(2) + ')';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(twins[0].x, twins[0].y);
      ctx.lineTo(twins[1].x, twins[1].y);
      ctx.stroke();
      ctx.restore();
    }
    // 敌机（Boss 最后画，压在最上面）
    for (let i = 0; i < s.enemies.length; i++) {
      if (!s.enemies[i].boss) this.drawEnemy(ctx, s.enemies[i], t);
    }
    for (let i = 0; i < s.enemies.length; i++) {
      if (s.enemies[i].boss) this.drawBoss(ctx, s.enemies[i], t);
    }

    // 僚机激光：压在敌机上面，才看得出打穿一条线
    for (let i = 0; i < s.beams.length; i++) this.drawBeam(ctx, s.beams[i]);

    // B 的大招：一道巨炮（第十七版起 1/4 屏宽，500 连击 1/3 屏宽），直接盖在敌机上
    if (Shooter.ultActive(s) && s.fighter === 'B') this.drawUltBeam(ctx, s, t);

    // 我方子弹：跟着弹道转，扇形火力才看得出来
    const fdef = Shooter.FIGHTERS[s.fighter] || Shooter.FIGHTERS.A;
    for (let i = 0; i < s.bullets.length; i++) {
      const b = s.bullets[i];
      // C 的防爆弹：平时是旋转星形；大招期间换成另一种（穿透态）样式
      if (b.guard) {
        this.drawGuardBullet(ctx, b, t);
        continue;
      }
      // C 大招期间主机子弹重做：不再是细弹条，改成青白双刃
      if (b.ult && s.fighter === 'C') {
        this.drawUltMainBullet(ctx, b, t);
        continue;
      }
      // D 的扇弹：短圆弹。正中两条水平只隔 9px，画长条会粘成一根
      if (b.orb || b.style === 'orb') {
        this.drawSpreadBullet(ctx, b, t);
        continue;
      }
      if (b.big) {
        // T 散弹的大弹：青色实心球 + 外圈光晕
        ctx.fillStyle = 'rgba(45, 212, 191, 0.28)';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * 2.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#5eead4';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ecfeff';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * 0.45, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      // 第七版：四架主机各一套弹型，光看弹幕就能认出是谁
      const style = b.style || fdef.mainStyle;
      if (style === 'lance') {
        this.drawLanceBullet(ctx, b, t, fdef);
        continue;
      }
      if (style === 'slab') {
        this.drawSlabBullet(ctx, b, t, fdef);
        continue;
      }
      if (style === 'needle') {
        this.drawNeedleBullet(ctx, b, t, fdef);
        continue;
      }
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.atan2(b.vy, b.vx) + Math.PI / 2);
      // 外发光比弹芯略长一点，看起来才有尾迹；颜色跟着战机走
      ctx.fillStyle = b.soft || fdef.mainSoft;
      ctx.fillRect(-1.8, -10, 3.6, 14);
      ctx.fillStyle = b.color || fdef.mainColor;
      ctx.fillRect(-1.1, -8, 2.2, 10);
      // 大招期间：加一层白芯 + 更长的拖尾，火力拉满的感觉
      if (b.ult) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.fillRect(-2.4, -14, 4.8, 20);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-0.9, -9, 1.8, 13);
      }
      ctx.restore();
    }

    // 跟踪弹
    for (let i = 0; i < s.missiles.length; i++) this.drawMissile(ctx, s.missiles[i]);

    // 掉落
    for (let i = 0; i < s.drops.length; i++) this.drawDrop(ctx, s.drops[i], t);

    // 粒子
    for (let i = 0; i < s.particles.length; i++) {
      const p = s.particles[i];
      const a = Math.max(0, p.life / p.max);
      // 溅射命中：一圈向外扩的环（不是实心粒子）
      if (p.ring) {
        const q = 1 - a;
        // 第十八版修订：500 档的爆炸圈沿用普通小圈的画法（半透明填充 + 一圈实线），
        // 只把颜色换成金红、亮度提一档 —— 一眼能认出「这发是双倍」，又不会像选中框。
        const rad = p.r * (0.32 + 0.68 * q);
        const fillA = a * (p.hot ? 0.22 : 0.14);
        const lineA = Math.min(1, a * (p.hot ? 1.25 : 1.15));
        // 500 档圈：淡金色底 + 金红描边（普通圈就是单一淡粉）
        ctx.fillStyle = (p.hot ? 'rgba(255, 190, 88,' : p.color) + fillA.toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = p.color + lineA.toFixed(2) + ')';
        ctx.lineWidth = (p.hot ? 1 : 0.7) + a * 1.9;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
        ctx.stroke();
        continue;
      }
      ctx.fillStyle = p.color + a.toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.6 + a * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }

    // D 的大招：全屏落雨（伤害在逻辑层按 0.1 秒结算，这里只管好看）
    if (Shooter.ultActive(s) && s.fighter === 'D') this.drawRain(ctx, s, t);

    // 飞船
    this.drawShip(ctx, s, t);

    // 击落 BOSS 的冲击波：几圈金色扩散环，从母舰位置铺开
    if (this.shockUntil > now) {
      const p0 = 1 - (this.shockUntil - now) / 760;
      for (let i = 0; i < 3; i++) {
        const p = p0 - i * 0.14;
        if (p <= 0 || p >= 1) continue;
        ctx.strokeStyle = 'rgba(253, 230, 138, ' + (0.85 * (1 - p)).toFixed(2) + ')';
        ctx.lineWidth = 3.4 * (1 - p) + 0.6;
        ctx.beginPath();
        ctx.arc(this.shockX, this.shockY, 12 + p * W * 0.85, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Boss 血条：双生会一次画两条
    const bosses = Shooter.bossAll(s);
    const barBottom = bosses.length ? this.drawBossBars(ctx, bosses, W, t) : 0;

    // 提示语
    if (this.flashText) {
      ctx.font = '600 13px sans-serif';
      ctx.textAlign = 'center';
      let fy = bosses.length ? Math.max(46, barBottom + 15) : 30;
      // 雪帝整面冰墙铺满屏宽、又比别的 BOSS 站得低，提示语会正好压在冰墙上：
      // 挪到墙体下沿外面，别把弱点挡住
      for (let i = 0; i < bosses.length; i++) {
        const b = bosses[i];
        if (b.bossKey === 'snow') fy = Math.max(fy, b.y + b.h / 2 + 18);
      }
      // BOSS 在场时提示语会压在机身上，垫一层薄暗底保证读得清
      if (bosses.length) {
        const tw = Math.min(W - 20, ctx.measureText(this.flashText).width);
        ctx.fillStyle = 'rgba(3, 7, 18, 0.55)';
        ctx.fillRect(W / 2 - tw / 2 - 6, fy - 12, tw + 12, 17);
      }
      ctx.fillStyle = 'rgba(186, 240, 255, 0.94)';
      ctx.fillText(this.flashText, W / 2, fy, W - 12);
    }

    // 受击红边：中间透、四周红，一眼就知道刚挨了一下
    if (this.hurtUntil > now) {
      const a = 0.55 * ((this.hurtUntil - now) / 460);
      const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.22, W / 2, H / 2, Math.max(W, H) * 0.72);
      vg.addColorStop(0, 'rgba(248, 113, 113, 0)');
      vg.addColorStop(1, 'rgba(248, 113, 113, ' + a.toFixed(2) + ')');
      ctx.fillStyle = vg;
      ctx.fillRect(-24, -24, W + 48, H + 48);
    }
  },

  // ---------- 第九版：环境天色 ----------
  // 一种环境一套底色 + 飘落物：陨石雨 火星上浮 / 大草原 草籽萤火 / 冰与雪 斜落雪 / 干沙漠 横吹沙粒。
  // 全是固定伪随机的图元，不建数组，60 帧下开销可以忽略。
  drawBackdrop(ctx, W, H, t, env) {
    // 第十九版：无尽里地狱沿用里地狱的天色与四套飘落物
    const endlessHell = env === 'endlessHell';
    const sky = ENV_SKY[env] || (endlessHell ? ENV_SKY.hell : ENV_SKY.space);
    ctx.fillStyle = sky.base;
    ctx.fillRect(-24, -24, W + 48, H + 48);

    const neb = ctx.createRadialGradient(W * 0.5, -30, 8, W * 0.5, -30, H * 1.05);
    neb.addColorStop(0, sky.top);
    neb.addColorStop(0.45, sky.mid);
    neb.addColorStop(1, sky.fade);
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, W, H);

    // 底部地气：草原的青绿、沙漠的沙尘，越往下越浓
    if (sky.bottom) {
      const g = ctx.createLinearGradient(0, H * 0.58, 0, H);
      g.addColorStop(0, 'rgba(0, 0, 0, 0)');
      g.addColorStop(1, sky.bottom);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    if (env === 'prairie') this.drawSpores(ctx, W, H, t);
    else if (env === 'ice') this.drawSnow(ctx, W, H, t);
    else if (env === 'desert') this.drawSand(ctx, W, H, t);
    else if (env === 'hell' || endlessHell) {
      // 里地狱 / 无尽里地狱：四种环境同时生效，飘落物也是三套一起上
      this.drawStars(ctx, W, H, t, 0.16, 14, 0.16);
      this.drawEmbers(ctx, W, H, t);
      this.drawSnow(ctx, W, H, t);
      this.drawSand(ctx, W, H, t);
    } else if (env === 'meteor') {
      // 陨石雨：星星稀一点、偏红，再往上飘火星
      this.drawStars(ctx, W, H, t, 0.16, 16, 0.18);
      this.drawEmbers(ctx, W, H, t);
    } else {
      this.drawStars(ctx, W, H, t, 0.28, 26, 0.28);
      this.drawStars(ctx, W, H, t, 0.62, 16, 0.5);
    }
  },

  // 大草原：草籽 / 萤火，慢慢往上飘，左右有点摆动
  drawSpores(ctx, W, H, t) {
    for (let i = 0; i < 26; i++) {
      const x = ((i * 61.7) % W + Math.sin(t * 0.7 + i * 1.7) * 5 + W) % W;
      const y = H - ((i * 47.3 + t * 16) % (H + 24));
      const a = 0.16 + ((i * 3) % 4) * 0.05;
      ctx.fillStyle = 'rgba(134, 239, 172, ' + a.toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(x, y, i % 6 === 0 ? 1.5 : 1, 0, Math.PI * 2);
      ctx.fill();
    }
  },

  // 冰与雪：雪花斜着落，偶尔一颗四角冰晶闪一下
  drawSnow(ctx, W, H, t) {
    for (let i = 0; i < 30; i++) {
      const y = ((i * 39.1 + t * 44) % (H + 30)) - 18;
      const x = (i * 57.3 + y * 0.18) % W;
      const a = 0.20 + ((i * 5) % 5) * 0.06;
      ctx.fillStyle = 'rgba(224, 242, 254, ' + a.toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(x, y, i % 7 === 0 ? 1.8 : 1.1, 0, Math.PI * 2);
      ctx.fill();
      if (i % 9 === 0) {
        // 冰晶：一个很小的十字，慢慢明灭
        const g = 0.22 + 0.16 * (0.5 + 0.5 * Math.sin(t * 2 + i));
        ctx.fillStyle = 'rgba(191, 219, 254, ' + g.toFixed(2) + ')';
        ctx.fillRect(x - 3, y - 0.5, 6, 1);
        ctx.fillRect(x - 0.5, y - 3, 1, 6);
      }
    }
  },

  // 干沙漠：沙粒被风横着吹过去，靠下的更亮一点（贴着地面）
  drawSand(ctx, W, H, t) {
    for (let i = 0; i < 26; i++) {
      const y = ((i * 53.9) % H + ((t * (22 + (i % 3) * 6)) % 40)) % H;
      const x = ((i * 71.3 + t * (52 + (i % 4) * 9)) % (W + 40)) - 20;
      const a = 0.10 + (y / H) * 0.12 - (i % 3) * 0.02;
      ctx.fillStyle = 'rgba(253, 186, 116, ' + a.toFixed(2) + ')';
      ctx.fillRect(x, y, i % 4 === 0 ? 7 : 4, 1);
    }
  },

  // 陨石雨：火星从下往上慢慢飘，带一点点余烬的拖尾
  drawEmbers(ctx, W, H, t) {
    for (let i = 0; i < 22; i++) {
      const x = ((i * 67.9) % W + Math.sin(t * 1.3 + i * 2.1) * 4 + W) % W;
      const y = H - ((i * 43.7 + t * 30) % (H + 20));
      const a = 0.14 + ((i * 5) % 5) * 0.05;
      ctx.fillStyle = 'rgba(251, 146, 60, ' + a.toFixed(2) + ')';
      ctx.fillRect(x, y, 1, i % 4 === 0 ? 4 : 2);
      if (i % 5 === 0) {
        // 亮一点的火星头
        ctx.fillStyle = 'rgba(254, 215, 170, ' + (a + 0.16).toFixed(2) + ')';
        ctx.fillRect(x - 1, y + 2, 3, 1);
      }
    }
  },

  drawStars(ctx, W, H, t, speed, count, alpha) {
    const span = H + 30;
    for (let i = 0; i < count; i++) {
      const x = (i * 73.7) % W;
      const y = ((i * 41.3 + t * speed * 60) % span) - 20;
      ctx.fillStyle = 'rgba(226, 232, 240, ' + (alpha * (0.4 + ((i * 7) % 6) / 10)).toFixed(2) + ')';
      const r = i % 5 === 0 ? 1.6 : 1;
      ctx.fillRect(x, y, r, r * 2.2);
    }
  },

  // D 的扇弹：一颗短尾圆弹。正中两条 9px 的横向间隔靠这个才看得出来是两发
  drawSpreadBullet(ctx, b, t) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(Math.atan2(b.vy, b.vx) + Math.PI / 2);
    // 短尾：只到 +6，不会顶到下面那颗的弹芯
    ctx.fillStyle = b.soft || 'rgba(253, 186, 116, 0.32)';
    ctx.beginPath();
    ctx.moveTo(-2.4, -1);
    ctx.lineTo(0, 6);
    ctx.lineTo(2.4, -1);
    ctx.closePath();
    ctx.fill();
    // 弹丸：外圈柔光 + 实心圆 + 白芯
    // 柔光收到 r4（原来是 4.6）：正中一对只隔 9px，光圈再大会连成一颗花生
    ctx.fillStyle = b.soft || 'rgba(253, 186, 116, 0.3)';
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = b.color || '#fdba74';
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = b.ult ? '#ffffff' : '#fff7ed';
    ctx.beginPath();
    ctx.arc(0, -0.4, b.ult ? 1.9 : 1.3, 0, Math.PI * 2);
    ctx.fill();
    // 第十版修订：散弹的溅射范围，用一圈淡青细环标出来
    if (b.splash) {
      ctx.strokeStyle = 'rgba(94, 234, 212, 0.3)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(0, 0, b.splash, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  },

  // A 疾风：细光针。又细又短，一串打出去像缝纫机
  drawNeedleBullet(ctx, b, t, fdef) {
    const col = b.color || (fdef && fdef.mainColor) || '#67e8f9';
    const soft = b.soft || (fdef && fdef.mainSoft) || 'rgba(103, 232, 249, 0.42)';
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(Math.atan2(b.vy, b.vx) + Math.PI / 2);
    // 尾迹：短短的
    ctx.fillStyle = soft;
    ctx.fillRect(-1.4, -6, 2.8, 10);
    // 针身：前尖后窄的细菱形
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, -9.4);
    ctx.lineTo(1.25, -3.2);
    ctx.lineTo(0.8, 4);
    ctx.lineTo(-0.8, 4);
    ctx.lineTo(-1.25, -3.2);
    ctx.closePath();
    ctx.fill();
    // 一丝白芯
    ctx.fillStyle = '#f0fdff';
    ctx.fillRect(-0.45, -6.4, 0.9, 8);
    if (b.ult) {
      // 超载：针身外面罩一层白光，密度翻倍的感觉
      ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.fillRect(-2.2, -12, 4.4, 18);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-0.7, -8.4, 1.4, 11);
    }
    ctx.restore();
  },

  // B 冷锋：长枪刃。最长的一条，带侧翼刻度，一眼看出是穿透弹
  drawLanceBullet(ctx, b, t, fdef) {
    const col = b.color || (fdef && fdef.mainColor) || '#ede9fe';
    const soft = b.soft || (fdef && fdef.mainSoft) || 'rgba(196, 181, 253, 0.55)';
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(Math.atan2(b.vy, b.vx) + Math.PI / 2);
    // 长光柱
    ctx.fillStyle = soft;
    ctx.fillRect(-1.9, -12, 3.8, 22);
    // 刃身：细长的六边梭形
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(1.5, -7);
    ctx.lineTo(1.1, 8);
    ctx.lineTo(-1.1, 8);
    ctx.lineTo(-1.5, -7);
    ctx.closePath();
    ctx.fill();
    // 尖端白点 + 一道中线
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(1.1, -10.5);
    ctx.lineTo(-1.1, -10.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fillRect(-0.4, -9, 0.8, 15);
    // 两侧稳定翼：穿透弹的辨识点
    ctx.fillStyle = 'rgba(237, 233, 254, 0.8)';
    ctx.fillRect(-3.2, -3.4, 1.7, 1.2);
    ctx.fillRect(1.5, -3.4, 1.7, 1.2);
    ctx.fillRect(-2.6, 2.2, 1.3, 1);
    ctx.fillRect(1.3, 2.2, 1.3, 1);
    if (b.ult) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.fillRect(-2.8, -18, 5.6, 30);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-0.7, -12, 1.4, 20);
    }
    ctx.restore();
  },

  // C 磐石：钝头厚弹。短、宽、圆头，还带一圈护环——和 A/B 的细长完全两种手感
  drawSlabBullet(ctx, b, t, fdef) {
    const col = b.color || (fdef && fdef.mainColor) || '#6ee7b7';
    const soft = b.soft || (fdef && fdef.mainSoft) || 'rgba(110, 231, 183, 0.42)';
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(Math.atan2(b.vy, b.vx) + Math.PI / 2);
    // 外光
    ctx.fillStyle = soft;
    ctx.fillRect(-3.3, -6.4, 6.6, 12.4);
    // 弹体：圆头厚块
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(-2.8, 5);
    ctx.lineTo(-2.8, -2.6);
    ctx.quadraticCurveTo(-2.8, -5.6, 0, -5.6);
    ctx.quadraticCurveTo(2.8, -5.6, 2.8, -2.6);
    ctx.lineTo(2.8, 5);
    ctx.closePath();
    ctx.fill();
    // 腰线护环
    ctx.fillStyle = 'rgba(6, 78, 59, 0.5)';
    ctx.fillRect(-2.8, 1, 5.6, 1.5);
    // 白芯
    ctx.fillStyle = '#ecfdf5';
    ctx.fillRect(-0.95, -3.6, 1.9, 5.2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.fillRect(-2, -5.2, 4, 1);
    ctx.restore();
  },

  // 防爆弹：四角星 + 会呼吸的圈，和主机的细长弹条完全两种画法
  // C 的大招期间（穿透态）重做：六边形能量核 + 旋转外环 + 拖尾，颜色也从琥珀换成青白
  drawGuardBullet(ctx, b, t) {
    if (b.ult) {
      const spin = t * 4.4 + b.x * 0.12;
      ctx.save();
      ctx.translate(b.x, b.y);
      // 拖尾
      ctx.fillStyle = 'rgba(125, 211, 252, 0.32)';
      ctx.fillRect(-1.6, 2, 3.2, 14);
      // 旋转的六边形外环：和平时那种圆润的琥珀星形明显不同
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.8)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + spin;
        const px = Math.cos(ang) * (b.r + 4.6);
        const py = Math.sin(ang) * (b.r + 4.6);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      // 六边形能量核
      ctx.rotate(spin * 0.6);
      const R = b.r + 1.4;
      ctx.fillStyle = 'rgba(34, 211, 238, 0.9)';
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 - Math.PI / 2;
        const px = Math.cos(ang) * R;
        const py = Math.sin(ang) * R;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f0fdfa';
      ctx.beginPath();
      ctx.arc(0, 0, b.r * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }
    const pulse = 1 + Math.sin(t * 11 + b.x * 0.25) * 0.14;
    ctx.save();
    ctx.translate(b.x, b.y);
    // 第十版修订：每吞一颗敌弹，外面多套一圈暖色环，最多显示 4 圈
    const ab = b.absorb || 0;
    if (ab) {
      ctx.strokeStyle = 'rgba(254, 215, 170, 0.6)';
      ctx.lineWidth = 0.9;
      const rings = Math.min(ab, 3);
      for (let i = 0; i < rings; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, (b.r + 4.5 + i * 1.7) * pulse, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, (b.r + 3) * pulse, 0, Math.PI * 2);
    ctx.stroke();

    ctx.rotate(t * 3.6 + b.x * 0.06);
    const R = b.r + 1.8;
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const rad = i % 2 === 0 ? R : R * 0.4;
      const px = Math.cos(ang) * rad;
      const py = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fffbeb';
    ctx.beginPath();
    ctx.arc(0, 0, b.r * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  },

  // C 大招期间的主机弹：上下对称的青白双刃 + 环，看起来像「穿透长矛」
  drawUltMainBullet(ctx, b, t) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(Math.atan2(b.vy, b.vx) + Math.PI / 2);
    // 外光
    ctx.fillStyle = 'rgba(110, 231, 183, 0.4)';
    ctx.fillRect(-2.6, -16, 5.2, 24);
    // 双刃
    ctx.fillStyle = '#5eead4';
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.lineTo(2.6, -1);
    ctx.lineTo(0, 5);
    ctx.lineTo(-2.6, -1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f0fdfa';
    ctx.fillRect(-0.9, -10, 1.8, 12);
    // 穿透环
    const spin = t * 8 + b.y * 0.2;
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.78)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, 0, 4.6, 1.9, spin, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  },

  // B 的大招：一道「贯通炮」。伤害宽度就是 ±W/6，所以用两条硬边线把这个宽度画实，
  // 柱体本身压透一点（里面的敌机还看得见），中轴加白芯、往里滚能量环、炮口带冲击环。
  // 第十八版：500 档不是把同一门炮画宽就完事，而是换成「过载裂变」形态 ——
  // 金白配色 + 斜向等离子流 + 边界刻度齿 + 双层炮口冲击环，一眼能认出是过载状态。
  drawUltBeam(ctx, s, t) {
    const x = s.ship.x;
    const half = Shooter.beamHalfW(s); // 第十七版：判定半宽 W/8（1000 连击 W/6）
    const bottom = s.ship.y - s.ship.h / 2;
    const top = 0;
    const h = Math.max(1, bottom - top);
    const pulse = 0.88 + Math.sin(t * 24) * 0.12;
    // 第二十二版修复：500 连击（第 3 档）就该切成金白过载，原来写成 >= 4 要 1000 才变
    const combo = Shooter.comboTierOf(s.combo) >= 3;
    const C = combo
      ? { halo: '253, 224, 71', body: '251, 191, 36', deep: '120, 53, 15', core: '255, 250, 235' }
      : { halo: '139, 92, 246', body: '147, 100, 250', deep: '91, 33, 182', core: '233, 213, 255' };

    ctx.save();

    // 1) 外侧柔光：只比判定宽 7px，出了这两条边线就不算伤害
    const halo = ctx.createLinearGradient(x - half - 7, 0, x + half + 7, 0);
    halo.addColorStop(0, 'rgba(' + C.halo + ', 0)');
    halo.addColorStop(0.16, 'rgba(' + C.halo + ', ' + (combo ? 0.26 : 0.16) + ')');
    halo.addColorStop(0.5, 'rgba(' + C.core + ', ' + (combo ? 0.28 : 0.22) + ')');
    halo.addColorStop(0.84, 'rgba(' + C.halo + ', ' + (combo ? 0.26 : 0.16) + ')');
    halo.addColorStop(1, 'rgba(' + C.halo + ', 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(x - half - 7, top, (half + 7) * 2, h);

    // 2) 柱体：压透，敌机在里面也能看出轮廓
    const body = ctx.createLinearGradient(x - half, 0, x + half, 0);
    body.addColorStop(0, 'rgba(' + C.deep + ', 0.38)');
    body.addColorStop(0.18, 'rgba(' + C.body + ', 0.28)');
    body.addColorStop(0.5, 'rgba(' + C.core + ', ' + (combo ? 0.26 : 0.20) + ')');
    body.addColorStop(0.82, 'rgba(' + C.body + ', 0.28)');
    body.addColorStop(1, 'rgba(' + C.deep + ', 0.38)');
    ctx.fillStyle = body;
    ctx.fillRect(x - half, top, half * 2, h);

    // 3) 过载专属：斜向能量流。裁在柱体里往上冲，像过载的等离子
    if (combo) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - half, top, half * 2, h);
      ctx.clip();
      ctx.lineWidth = 2.4;
      const step = 28;
      const flow = (t * 560) % step;
      for (let i = -1; i < (h + 60) / step + 2; i++) {
        const yy = i * step - flow;
        ctx.strokeStyle = 'rgba(255, 246, 205, ' + (0.07 + 0.045 * Math.sin(i * 1.9 + t * 7)).toFixed(3) + ')';
        ctx.beginPath();
        ctx.moveTo(x - half, yy);
        ctx.lineTo(x + half, yy - half * 1.15);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4) 往上滚的能量环：能看出这几秒一直在输出（千连更密、更快）
    const ringN = combo ? 6 : 7;
    const ringStep = combo ? 62 : 46;
    for (let i = 0; i < ringN; i++) {
      const y = ((i * ringStep + t * (combo ? 640 : 430)) % (h + 46)) - 14;
      const a = (combo ? 0.07 : 0.08) + 0.09 * Math.sin((y / h) * Math.PI);
      ctx.fillStyle = 'rgba(' + C.core + ', ' + a.toFixed(2) + ')';
      ctx.fillRect(x - half * 0.92, y, half * 1.84, combo ? 2.8 : 2.2);
    }

    // 5) 中轴白芯（细，不挡视线；千连粗一档）
    const cw = half * (combo ? 0.20 : 0.12);
    const core = ctx.createLinearGradient(x - cw, 0, x + cw, 0);
    core.addColorStop(0, 'rgba(255, 255, 255, 0)');
    core.addColorStop(0.5, 'rgba(255, 255, 255, ' + (0.78 * pulse).toFixed(2) + ')');
    core.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = core;
    ctx.fillRect(x - cw, top, cw * 2, h);

    // 6) 伤害边界：先铺一条柔光，再压一条实线，边缘就「亮」而不糊
    if (combo) {
      ctx.strokeStyle = 'rgba(253, 224, 71, ' + (0.5 * pulse).toFixed(2) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - half + 1.6, bottom);
      ctx.lineTo(x - half + 1.6, top);
      ctx.moveTo(x + half - 1.6, bottom);
      ctx.lineTo(x + half - 1.6, top);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(' + C.body + ', 0.45)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x - half, bottom);
    ctx.lineTo(x - half, top);
    ctx.moveTo(x + half, bottom);
    ctx.lineTo(x + half, top);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, ' + (0.94 * pulse).toFixed(2) + ')';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x - half, bottom);
    ctx.lineTo(x - half, top);
    ctx.moveTo(x + half, bottom);
    ctx.lineTo(x + half, top);
    ctx.stroke();

    // 6b) 过载专属：边线外侧的刻度齿往上流动 —— 把「宽了多少」画出来
    if (combo) {
      const tick = 20;
      const toff = (t * 300) % tick;
      ctx.strokeStyle = 'rgba(253, 224, 71, ' + (0.55 * pulse).toFixed(2) + ')';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let y = bottom - toff; y > top; y -= tick) {
        ctx.moveTo(x - half, y);
        ctx.lineTo(x - half - 5, y);
        ctx.moveTo(x + half, y);
        ctx.lineTo(x + half + 5, y);
      }
      ctx.stroke();
    }

    // 7) 炮口：白热光团 + 一圈往外扩的冲击环 + 两侧炮翼（千连更大，多一圈反向环）
    const gr = combo ? 26 : 19;
    const glow = ctx.createRadialGradient(x, bottom, 1, x, bottom, gr);
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    glow.addColorStop(0.42, 'rgba(' + C.core + ', 0.5)');
    glow.addColorStop(1, 'rgba(' + C.halo + ', 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, bottom, gr, 0, Math.PI * 2);
    ctx.fill();

    const ph = (t % 0.5) / 0.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, ' + (0.46 * (1 - ph)).toFixed(2) + ')';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(x, bottom, half * (0.35 + ph * 0.8), 5 + ph * 13, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (combo) {
      const ph2 = ((t + 0.25) % 0.5) / 0.5;
      ctx.strokeStyle = 'rgba(253, 224, 71, ' + (0.5 * (1 - ph2)).toFixed(2) + ')';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(x, bottom, half * (0.2 + ph2 * 0.55), 3 + ph2 * 8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = combo ? 'rgba(253, 224, 71, 0.62)' : 'rgba(196, 181, 253, 0.5)';
    [-1, 1].forEach(function (dir) {
      ctx.beginPath();
      ctx.moveTo(x + dir * half * 0.7, bottom - 1);
      ctx.lineTo(x + dir * half, bottom + 5);
      ctx.lineTo(x + dir * (half + 6), bottom + 2);
      ctx.lineTo(x + dir * half * 0.78, bottom - 4);
      ctx.closePath();
      ctx.fill();
    });

    ctx.restore();
  },

  // D 的大招：斜着落下的雨点，铺满整屏
  drawRain(ctx, s, t) {
    const W = s.W;
    const H = s.H;
    ctx.save();
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 46; i++) {
      const x = (i * 53.7 + t * 70) % (W + 40) - 20;
      const y = ((i * 97.3 + t * 780) % (H + 60)) - 30;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 3, y + 16);
      ctx.stroke();
    }
    ctx.restore();
  },

  // W 激光：从机头一直顶到屏幕上方，越靠上越淡
  drawBeam(ctx, b) {
    const a = Math.max(0, b.life / b.max);
    const grad = ctx.createLinearGradient(0, b.y, 0, 0);
    grad.addColorStop(0, 'rgba(216, 180, 254, ' + (0.95 * a).toFixed(2) + ')');
    grad.addColorStop(0.55, 'rgba(167, 139, 250, ' + (0.6 * a).toFixed(2) + ')');
    grad.addColorStop(1, 'rgba(167, 139, 250, ' + (0.18 * a).toFixed(2) + ')');
    ctx.fillStyle = grad;
    ctx.fillRect(b.x - 3.4, 0, 6.8, b.y);
    ctx.fillStyle = 'rgba(250, 245, 255, ' + (0.85 * a).toFixed(2) + ')';
    ctx.fillRect(b.x - 1.2, 0, 2.4, b.y);
  },

  // Q 跟踪弹：小导弹，跟着速度方向转
  // A 的大招期间重做：白热弹体 + 青色螺旋尾焰 + 旋转导引环，和常态粉色小弹区分开
  drawMissile(ctx, m) {
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(Math.atan2(m.vy, m.vx) + Math.PI / 2);
    if (m.ult) {
      // 双股尾焰，随时间抖动
      const flick = 1 + Math.sin(m.t * 34) * 0.18;
      ctx.fillStyle = 'rgba(103, 232, 249, 0.5)';
      ctx.beginPath();
      ctx.moveTo(-2.4, 2);
      ctx.lineTo(0, 14 * flick);
      ctx.lineTo(2.4, 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(224, 242, 254, 0.9)';
      ctx.beginPath();
      ctx.moveTo(-1.2, 2);
      ctx.lineTo(0, 10 * flick);
      ctx.lineTo(1.2, 2);
      ctx.closePath();
      ctx.fill();
      // 弹体
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(3.2, 0);
      ctx.lineTo(0, 3.4);
      ctx.lineTo(-3.2, 0);
      ctx.closePath();
      ctx.fill();
      // 导引环
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, -1, 6.4, 2.2, m.t * 9, 0, Math.PI * 2);
      ctx.stroke();
      // 第十二版修订：不再在弹体外面套一圈会呼吸的爆炸半径预览环（30px 太大，
      // 一串 8 枚飞出去像套了满屏粉圈），范围只在命中炸开时用扩散环显示
      ctx.restore();
      return;
    }
    ctx.fillStyle = 'rgba(251, 113, 133, 0.3)';
    ctx.fillRect(-1.8, 2, 3.6, 13);
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(3.4, 3);
    ctx.lineTo(0, 1.2);
    ctx.lineTo(-3.4, 3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffe4e6';
    ctx.fillRect(-1, -3.4, 2, 4.2);
    ctx.restore();
  },

  drawEnemyBullet(ctx, b) {
    if (b.big) {
      ctx.fillStyle = 'rgba(248, 113, 113, 0.22)';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(252, 165, 165, 0.95)';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(254, 226, 226, 0.9)';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.fillStyle = 'rgba(248, 113, 113, 0.95)';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(254, 202, 202, 0.5)';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r * 0.5, 0, Math.PI * 2);
    ctx.fill();
  },

  // 四架战机各有自己的轮廓：箭形 / 长枪 / 盾形 / 后掠翼
  drawShip(ctx, s, t) {
    const ship = s.ship;
    const x = ship.x;
    const y = ship.y;
    const fdef = Shooter.fighterOf(s.fighter);
    const col = fdef.color;
    const accent = fdef.accent;
    const invuln = Shooter.isInvuln(s);
    const shielded = Shooter.shieldLeft(s) > 0;

    // 尾焰
    const flick = 0.7 + Math.sin(t * 26) * 0.25;
    ctx.fillStyle = fdef.soft.replace('0.22', '0.55');
    ctx.beginPath();
    ctx.moveTo(x - 5, y + 9);
    ctx.lineTo(x + 5, y + 9);
    ctx.lineTo(x, y + 11 + 10 * flick);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(253, 224, 71, 0.72)';
    ctx.beginPath();
    ctx.moveTo(x - 2.4, y + 9);
    ctx.lineTo(x + 2.4, y + 9);
    ctx.lineTo(x, y + 9 + 7 * flick);
    ctx.closePath();
    ctx.fill();

    const blink = invuln && !shielded ? 0.45 + 0.55 * Math.abs(Math.sin(t * 14)) : 1;
    ctx.globalAlpha = blink;
    ctx.fillStyle = col;
    ctx.beginPath();
    if (fdef.shape === 'lance') {
      // B 冷锋：细长机身 + 前伸的长炮管
      ctx.moveTo(x, y - 18);
      ctx.lineTo(x + 3.4, y - 4);
      ctx.lineTo(x + 13, y + 6);
      ctx.lineTo(x + 5, y + 7);
      ctx.lineTo(x, y + 11);
      ctx.lineTo(x - 5, y + 7);
      ctx.lineTo(x - 13, y + 6);
      ctx.lineTo(x - 3.4, y - 4);
    } else if (fdef.shape === 'shield') {
      // C 磐石：宽厚的六边形盾体
      ctx.moveTo(x, y - 14);
      ctx.lineTo(x + 9, y - 6);
      ctx.lineTo(x + 12, y + 6);
      ctx.lineTo(x + 6, y + 11);
      ctx.lineTo(x - 6, y + 11);
      ctx.lineTo(x - 12, y + 6);
      ctx.lineTo(x - 9, y - 6);
    } else if (fdef.shape === 'swept') {
      // D 裂空：后掠翼
      ctx.moveTo(x, y - 16);
      ctx.lineTo(x + 5, y + 1);
      ctx.lineTo(x + 16, y + 10);
      ctx.lineTo(x + 6, y + 8);
      ctx.lineTo(x, y + 11);
      ctx.lineTo(x - 6, y + 8);
      ctx.lineTo(x - 16, y + 10);
      ctx.lineTo(x - 5, y + 1);
    } else {
      // A 疾风：窄箭形，前缘薄
      ctx.moveTo(x, y - 15);
      ctx.lineTo(x + 6, y + 3);
      ctx.lineTo(x + 11, y + 9);
      ctx.lineTo(x + 3, y + 7);
      ctx.lineTo(x, y + 10);
      ctx.lineTo(x - 3, y + 7);
      ctx.lineTo(x - 11, y + 9);
      ctx.lineTo(x - 6, y + 3);
    }
    ctx.closePath();
    ctx.fill();

    // 座舱 / 中线高光
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(x, y - 12);
    ctx.lineTo(x + 2.8, y + 1);
    ctx.lineTo(x - 2.8, y + 1);
    ctx.closePath();
    ctx.fill();

    // 机翼上的武器舱（僚机炮口就在这儿）
    ctx.fillStyle = fdef.soft.replace('0.22', '0.95');
    ctx.fillRect(x - 12, y - 1, 3.4, 6);
    ctx.fillRect(x + 8.6, y - 1, 3.4, 6);
    ctx.globalAlpha = 1;

    // 火力等级：机尾的小亮点，几条弹道就亮几个
    const lv = ship.mainLv || 1;
    for (let i = 0; i < lv; i++) {
      const px = x - ((lv - 1) * 2.6) / 2 + i * 2.6;
      ctx.fillStyle = 'rgba(253, 224, 71, 0.95)';
      ctx.fillRect(px - 0.9, y + 8.4, 1.8, 1.8);
    }

    // 僚机吊舱：挂在两翼，颜色跟着僚机；等级用舱下的小点表示
    const wing = ship.wing ? Shooter.wingDef(ship.wing) : null;
    if (wing) {
      const wlv = ship.wingLv || 1;
      for (let side = -1; side <= 1; side += 2) {
        const px = x + side * 13;
        ctx.fillStyle = wing.color;
        ctx.globalAlpha = 0.92;
        ctx.beginPath();
        ctx.moveTo(px, y - 6);
        ctx.lineTo(px + side * 4, y + 1);
        ctx.lineTo(px, y + 4);
        ctx.lineTo(px - side * 4, y + 1);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
        for (let k = 0; k < wlv; k++) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
          ctx.fillRect(px - 2 + k * 2.4, y + 5.6, 1.6, 1.6);
        }
      }
    }

    // 大招光环：套一圈本机色的旋转刻线，状态一眼可见
    if (Shooter.ultActive(s)) {
      const ring = 20 + Math.sin(t * 9) * 1.6;
      ctx.strokeStyle = fdef.soft.replace('0.22', '0.9');
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(x, y - 1, ring, 0, Math.PI * 2);
      ctx.stroke();
      ctx.save();
      ctx.translate(x, y - 1);
      ctx.rotate(t * 4.2);
      ctx.fillStyle = accent;
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        ctx.fillRect(-1, -ring - 3, 2, 5);
      }
      ctx.restore();
    }

    // 护盾泡：青色是 H 的 5 秒盾，暖色是挨打后自动的 2.5 秒盾
    if (shielded) {
      const itemShield = s.ship.shieldUntil > s.time;
      ctx.strokeStyle = itemShield ? 'rgba(103, 232, 249, 0.85)' : 'rgba(253, 186, 116, 0.9)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(x, y - 2, 19, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = itemShield ? 'rgba(34, 211, 238, 0.12)' : 'rgba(251, 146, 60, 0.14)';
      ctx.fill();
    }
  },

  drawEnemy(ctx, e, t) {
    if (e.rock) {
      this.drawRock(ctx, e, t);
      return;
    }
    const x = e.x;
    const y = e.y;
    const hit = e.hitAt && t - e.hitAt < 0.12;
    const minion = !!e.minion;
    // 裂机分裂出来的小机：换成品红系，和正常普通机一眼分开
    const col = minion ? '#f0abfc' : FOE_COLOR[e.type] || FOE_COLOR[1];
    ctx.save();
    if (e.special) {
      // 特殊敌机：盾机 / 裂机 / 陨机各有轮廓
      this.drawSpecial(ctx, e, t);
    } else if (e.type === 1) {
      // 侦察机：小菱形
      ctx.fillStyle = hit ? '#fecaca' : col;
      ctx.beginPath();
      ctx.moveTo(x, y + 9);
      ctx.lineTo(x + 9, y);
      ctx.lineTo(x, y - 9);
      ctx.lineTo(x - 9, y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(69, 26, 3, 0.85)';
      ctx.beginPath();
      ctx.arc(x, y, 2.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.type === 2) {
      // 截击机：向下的箭头
      ctx.fillStyle = hit ? '#fecaca' : col;
      ctx.beginPath();
      ctx.moveTo(x, y + 11);
      ctx.lineTo(x + 10, y - 9);
      ctx.lineTo(x + 3, y - 5);
      ctx.lineTo(x - 3, y - 5);
      ctx.lineTo(x - 10, y - 9);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(120, 53, 15, 0.8)';
      ctx.fillRect(x - 1.2, y - 2, 2.4, 7);
    } else if (e.type === 3) {
      // 重型机：六边形 + 两根炮管
      ctx.fillStyle = hit ? '#fecaca' : col;
      ctx.beginPath();
      ctx.moveTo(x, y - 11);
      ctx.lineTo(x + 11, y - 4);
      ctx.lineTo(x + 11, y + 6);
      ctx.lineTo(x, y + 12);
      ctx.lineTo(x - 11, y + 6);
      ctx.lineTo(x - 11, y - 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(80, 7, 36, 0.75)';
      ctx.fillRect(x - 8, y - 6, 3, 10);
      ctx.fillRect(x + 5, y - 6, 3, 10);
      ctx.fillStyle = 'rgba(255, 228, 230, 0.9)';
      ctx.beginPath();
      ctx.arc(x, y - 1, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.type === 4) {
      // 战舰：宽体梯形 + 侧翼
      ctx.fillStyle = hit ? '#fecaca' : col;
      ctx.beginPath();
      ctx.moveTo(x - 13, y - 9);
      ctx.lineTo(x + 13, y - 9);
      ctx.lineTo(x + 9, y + 13);
      ctx.lineTo(x - 9, y + 13);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(59, 7, 100, 0.7)';
      ctx.fillRect(x - 16, y - 4, 4, 9);
      ctx.fillRect(x + 12, y - 4, 4, 9);
      ctx.fillStyle = 'rgba(233, 213, 255, 0.9)';
      ctx.fillRect(x - 4, y - 5, 8, 9);
    } else if (e.type === 5) {
      // 要塞：大方块 + 两侧挂舱
      ctx.fillStyle = hit ? '#fecaca' : col;
      ctx.beginPath();
      ctx.moveTo(x - 15, y - 12);
      ctx.lineTo(x + 15, y - 12);
      ctx.lineTo(x + 17, y + 10);
      ctx.lineTo(x + 6, y + 16);
      ctx.lineTo(x - 6, y + 16);
      ctx.lineTo(x - 17, y + 10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(69, 10, 10, 0.7)';
      ctx.fillRect(x - 21, y - 6, 5, 12);
      ctx.fillRect(x + 16, y - 6, 5, 12);
      ctx.fillStyle = 'rgba(254, 226, 226, 0.92)';
      ctx.fillRect(x - 6, y - 6, 12, 8);
      ctx.fillStyle = 'rgba(69, 10, 10, 0.6)';
      ctx.fillRect(x - 6, y - 2, 12, 2);
    } else if (e.type === 6) {
      // 重装舰：双层装甲 + 四个炮口（打的是大型弹）
      ctx.fillStyle = hit ? '#fecaca' : col;
      ctx.beginPath();
      ctx.moveTo(x - 18, y - 14);
      ctx.lineTo(x + 18, y - 14);
      ctx.lineTo(x + 20, y + 8);
      ctx.lineTo(x + 10, y + 16);
      ctx.lineTo(x - 10, y + 16);
      ctx.lineTo(x - 20, y + 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(76, 5, 25, 0.75)';
      ctx.fillRect(x - 15, y - 10, 30, 5);
      ctx.fillRect(x - 23, y - 3, 5, 14);
      ctx.fillRect(x + 18, y - 3, 5, 14);
      ctx.fillStyle = 'rgba(255, 228, 230, 0.92)';
      for (let i = -1; i <= 1; i += 2) {
        ctx.fillRect(x + i * 9 - 2, y + 1, 4, 4);
        ctx.fillRect(x + i * 9 - 1.4, y + 8, 2.8, 4);
      }
    } else {
      // 主宰舰：最宽，顶部尖刺 + 金边
      ctx.fillStyle = hit ? '#fecaca' : col;
      ctx.beginPath();
      ctx.moveTo(x, y - 18);
      ctx.lineTo(x + 12, y - 10);
      ctx.lineTo(x + 21, y - 2);
      ctx.lineTo(x + 19, y + 12);
      ctx.lineTo(x + 8, y + 17);
      ctx.lineTo(x - 8, y + 17);
      ctx.lineTo(x - 19, y + 12);
      ctx.lineTo(x - 21, y - 2);
      ctx.lineTo(x - 12, y - 10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(120, 53, 15, 0.75)';
      ctx.fillRect(x - 16, y - 6, 32, 6);
      ctx.fillStyle = 'rgba(254, 243, 199, 0.95)';
      ctx.beginPath();
      ctx.moveTo(x, y - 16);
      ctx.lineTo(x + 4, y - 4);
      ctx.lineTo(x - 4, y - 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(120, 53, 15, 0.6)';
      ctx.fillRect(x - 24, y - 1, 4, 10);
      ctx.fillRect(x + 20, y - 1, 4, 10);
    }
    // 分裂出来的小机：外面套一圈点阵，和正常普通机分清（颜色也换了）
    if (minion) {
      ctx.fillStyle = 'rgba(240, 171, 252, 0.9)';
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + t * 0.8;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * (e.w / 2 + 3), y + Math.sin(a) * (e.h / 2 + 3), 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // 血条：2 级以上、掉过血才画
    if (e.maxHp > 20 && e.hp < e.maxHp) {
      const bw = e.w;
      const by = y - e.h / 2 - 5;
      ctx.fillStyle = 'rgba(51, 65, 85, 0.92)';
      ctx.fillRect(x - bw / 2 - 1, by - 1, bw + 2, 4);
      ctx.fillStyle = '#f87171';
      ctx.fillRect(x - bw / 2, by, (bw * e.hp) / e.maxHp, 2);
    }
    ctx.restore();
  },

  // 特殊敌机：盾机 / 裂机 / 陨机 / 命机 / 血机
  drawSpecial(ctx, e, t) {
    const x = e.x;
    const y = e.y;
    const hit = e.hitAt && t - e.hitAt < 0.12;

    if (e.type === 'shield') {
      const on = !!e.shieldOn;
      // 开盾：外面套一圈红色六边形力场
      if (on) {
        const pulse = 0.7 + Math.sin(t * 7) * 0.2;
        ctx.strokeStyle = 'rgba(251, 113, 133, ' + (0.62 + 0.28 * pulse).toFixed(2) + ')';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2 + t * 0.5;
          const px = x + Math.cos(ang) * (e.w / 2 + 5);
          const py = y + Math.sin(ang) * (e.h / 2 + 5);
          if (!i) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = 'rgba(248, 113, 113, 0.18)';
        ctx.fill();
      }
      // 机身：开盾红色、关盾蓝色
      ctx.fillStyle = hit && !on ? '#fecaca' : on ? '#ef4444' : '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(x, y - 13);
      ctx.lineTo(x + 12, y - 5);
      ctx.lineTo(x + 12, y + 6);
      ctx.lineTo(x, y + 14);
      ctx.lineTo(x - 12, y + 6);
      ctx.lineTo(x - 12, y - 5);
      ctx.closePath();
      ctx.fill();
      // 舱内的盾形标记
      ctx.fillStyle = on ? 'rgba(254, 226, 226, 0.95)' : 'rgba(224, 242, 254, 0.92)';
      ctx.beginPath();
      ctx.moveTo(x, y - 7);
      ctx.lineTo(x + 6, y - 4);
      ctx.lineTo(x + 6, y + 2);
      ctx.lineTo(x, y + 7);
      ctx.lineTo(x - 6, y + 2);
      ctx.lineTo(x - 6, y - 4);
      ctx.closePath();
      ctx.fill();
      // 刚切状态的白光
      if (e.flipAt) {
        const p = (t - e.flipAt) / 0.4;
        if (p >= 0 && p < 1) {
          ctx.strokeStyle = 'rgba(255, 255, 255, ' + (0.85 * (1 - p)).toFixed(2) + ')';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(x, y, 14 + p * 16, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      return;
    }

    if (e.type === 'split') {
      // 两半机身被一条发光裂缝劈开
      const sep = 2.4 + Math.sin(t * 6) * 0.9;
      ctx.fillStyle = hit ? '#fecaca' : '#fb923c';
      ctx.beginPath();
      ctx.moveTo(x - 13, y - sep);
      ctx.lineTo(x + 13, y - sep);
      ctx.lineTo(x + 9, y - 13 - sep);
      ctx.lineTo(x - 9, y - 13 - sep);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - 12, y + sep);
      ctx.lineTo(x + 12, y + sep);
      ctx.lineTo(x + 8, y + 13 + sep);
      ctx.lineTo(x - 8, y + 13 + sep);
      ctx.closePath();
      ctx.fill();
      // 裂缝：先铺一层暖光，再压一条白芯
      const glow = 0.55 + Math.sin(t * 9) * 0.25;
      ctx.strokeStyle = 'rgba(253, 186, 116, ' + glow.toFixed(2) + ')';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x - 14, y);
      ctx.lineTo(x - 5, y - 1.6);
      ctx.lineTo(x + 2, y + 1.4);
      ctx.lineTo(x + 14, y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 247, 237, 0.95)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      // 两侧的分裂核
      ctx.fillStyle = 'rgba(255, 237, 213, 0.95)';
      ctx.beginPath();
      ctx.arc(x - 7, y - 5, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x + 7, y + 5, 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (e.type === 'rocker') {
      // 陨机：厚甲机身，中间嵌着一块岩石，底部是投石口
      ctx.fillStyle = hit ? '#fecaca' : '#a78bfa';
      ctx.beginPath();
      ctx.moveTo(x - 16, y - 12);
      ctx.lineTo(x + 16, y - 12);
      ctx.lineTo(x + 14, y + 8);
      ctx.lineTo(x + 6, y + 14);
      ctx.lineTo(x - 6, y + 14);
      ctx.lineTo(x - 14, y + 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(49, 46, 129, 0.75)';
      ctx.fillRect(x - 16, y - 10, 32, 4);
      // 岩石核心
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.moveTo(x - 6, y - 4);
      ctx.lineTo(x + 1, y - 7);
      ctx.lineTo(x + 7, y - 2);
      ctx.lineTo(x + 5, y + 5);
      ctx.lineTo(x - 3, y + 6);
      ctx.lineTo(x - 7, y + 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.beginPath();
      ctx.arc(x - 1, y, 1.8, 0, Math.PI * 2);
      ctx.fill();
      // 投石口
      ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
      ctx.fillRect(x - 3.4, y + 11, 6.8, 3.2);
      return;
    }

    if (e.type === 'life') {
      // 命机：青色菱形 + 一圈圈外扩的加速波纹（全场普通敌机开火更快）
      // 同时画两道错开半个周期的环，任何时刻都有一圈在机身外面
      for (let k = 0; k < 2; k++) {
        const p = (t * 0.85 + k * 0.5) % 1;
        ctx.strokeStyle = 'rgba(52, 211, 153, ' + (0.62 * (1 - p)).toFixed(2) + ')';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, 14 + p * 15, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = hit ? '#d1fae5' : '#10b981';
      ctx.beginPath();
      ctx.moveTo(x, y - 13);
      ctx.lineTo(x + 12, y);
      ctx.lineTo(x, y + 13);
      ctx.lineTo(x - 12, y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(6, 78, 59, 0.8)';
      ctx.beginPath();
      ctx.moveTo(x, y - 7);
      ctx.lineTo(x + 6, y);
      ctx.lineTo(x, y + 7);
      ctx.lineTo(x - 6, y);
      ctx.closePath();
      ctx.fill();
      // 中心一枚向上的加速箭头
      ctx.fillStyle = 'rgba(209, 250, 229, 0.96)';
      ctx.beginPath();
      ctx.moveTo(x, y - 5.6);
      ctx.lineTo(x + 3.2, y - 0.6);
      ctx.lineTo(x + 1.1, y - 0.6);
      ctx.lineTo(x + 1.1, y + 4.4);
      ctx.lineTo(x - 1.1, y + 4.4);
      ctx.lineTo(x - 1.1, y - 0.6);
      ctx.lineTo(x - 3.2, y - 0.6);
      ctx.closePath();
      ctx.fill();
      return;
    }

    if (e.type === 'blood') {
      // 血机：绯红圆舱 + 白十字，外圈绿光说明正在给全场回血
      const pulse = 0.5 + Math.sin(t * 5) * 0.28;
      ctx.strokeStyle = 'rgba(74, 222, 128, ' + (0.26 + 0.32 * pulse).toFixed(2) + ')';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(x, y, 15 + pulse * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = hit ? '#fecdd3' : '#be123c';
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(76, 5, 25, 0.6)';
      ctx.beginPath();
      ctx.arc(x, y, 9.6, 0, Math.PI * 2);
      ctx.fill();
      // 白十字
      ctx.fillStyle = 'rgba(255, 241, 242, 0.96)';
      ctx.fillRect(x - 2.5, y - 7.6, 5, 15.2);
      ctx.fillRect(x - 7.6, y - 2.5, 15.2, 5);
      return;
    }
  },

  // 陨石：不规则的多边形岩块，慢慢往下飘
  // 半径分横向 rx / 纵向 ry 两套算：对局的陨石 w === h 还是圆的，
  // 火力测试页把 w 拉到两倍，画出来就是一块压扁的宽岩
  drawRock(ctx, e, t) {
    const hit = e.hitAt && t - e.hitAt < 0.12;
    const rx = (e.w || 2) / 2;
    const ry = (e.h || 2) / 2;
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(e.rot || 0);
    ctx.beginPath();
    for (let i = 0; i < e.shape.length; i++) {
      const p = e.shape[i];
      const px = Math.cos(p.a) * rx * p.r * 1.18;
      const py = Math.sin(p.a) * ry * p.r * 1.18;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = hit ? '#f8fafc' : '#64748b';
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // 岩面上的坑
    ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.7;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * rx * 0.4, Math.sin(a) * ry * 0.4, Math.min(rx, ry) * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // 陨石的血条，掉过血才画
    if (e.hp < e.maxHp) {
      const bw = e.w;
      const by = e.y - e.h / 2 - 5;
      ctx.fillStyle = 'rgba(51, 65, 85, 0.92)';
      ctx.fillRect(e.x - bw / 2 - 1, by - 1, bw + 2, 4);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(e.x - bw / 2, by, (bw * Math.max(0, e.hp)) / e.maxHp, 2);
    }
  },

  // ---------- BOSS 绘制（第十三版：五型 + 双生/雪帝变形）----------
  // 体型都从 e.w / e.h 算，所以「双生小一号、爆裂最大、雪帝铺满全屏」只改数据就够
  drawBoss(ctx, e, t) {
    const hit = e.hitAt && t - e.hitAt < 0.12;
    const petrified = e.petrifyUntil > t;
    ctx.save();
    const key = e.bossKey || 'snow';
    if (key === 'snow') this.drawBossSnow(ctx, e, t, hit);
    else if (key === 'twin') this.drawBossTwin(ctx, e, t, hit);
    else if (key === 'rock') this.drawBossRock(ctx, e, t, hit);
    else if (key === 'burst') this.drawBossBurst(ctx, e, t, hit);
    else this.drawBossBlood(ctx, e, t, hit, petrified);
    // 石化：机体本身换成石灰色（各类型自己的绘制里已经处理），这里加一圈石灰光、
    // 几道裂纹和上升的绿色回血光点，一眼看出这 1.5 秒打不动
    if (petrified) {
      const w = e.w;
      const h = e.h;
      ctx.strokeStyle = 'rgba(231, 229, 228, ' + (0.3 + Math.sin(t * 6) * 0.1).toFixed(2) + ')';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(e.x, e.y, w * 0.54, h * 0.56, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(68, 64, 60, 0.9)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(e.x - w * 0.22, e.y - h * 0.3);
      ctx.lineTo(e.x - w * 0.06, e.y - h * 0.04);
      ctx.lineTo(e.x - w * 0.2, e.y + h * 0.12);
      ctx.moveTo(e.x + w * 0.16, e.y - h * 0.26);
      ctx.lineTo(e.x + w * 0.05, e.y + h * 0.02);
      ctx.lineTo(e.x + w * 0.24, e.y + h * 0.2);
      ctx.stroke();
      // 回血：几粒绿色光点往上飘
      for (let i = 0; i < 3; i++) {
        const p = ((t * 0.9 + i * 0.33) % 1);
        ctx.fillStyle = 'rgba(74, 222, 128, ' + (0.65 * (1 - p)).toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(e.x - 12 + i * 12, e.y + h * 0.1 - p * h * 0.9, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  },

  // 雪帝：一堵铺满全屏的冰墙，不移动。只有金色「弱点」那一段吃伤害，
  // 每 6 秒整面墙变形 1 秒（抖动 + 白光），变形后弱点换位置。
  drawBossSnow(ctx, e, t, hit) {
    const x = e.x;
    const y = e.y;
    const w = e.w || 240;
    const h = e.h || 66;
    const left = x - w / 2;
    const right = x + w / 2;
    const top = y - h / 2;
    const bot = y + h / 2;
    const morphing = e.morphUntil > t;
    const pulse = 0.6 + Math.sin(t * 3.2) * 0.4;
    ctx.save();
    // 冰墙主体
    ctx.fillStyle = hit ? '#dbeafe' : '#0b2239';
    ctx.beginPath();
    ctx.moveTo(left, top + 7);
    ctx.lineTo(right, top + 7);
    ctx.lineTo(right, bot - 8);
    ctx.lineTo(right - 10, bot);
    ctx.lineTo(left + 10, bot);
    ctx.lineTo(left, bot - 8);
    ctx.closePath();
    ctx.fill();
    // 内层寒气：上亮下暗，像一整块厚冰
    const body = ctx.createLinearGradient(0, top, 0, bot);
    body.addColorStop(0, 'rgba(125, 211, 252, 0.34)');
    body.addColorStop(0.45, 'rgba(56, 189, 248, 0.14)');
    body.addColorStop(1, 'rgba(8, 18, 34, 0.62)');
    ctx.fillStyle = body;
    ctx.fillRect(left + 1, top + 7, w - 2, h - 15);
    // 顶部一排冰刺
    const n = 12;
    const cell = w / n;
    ctx.fillStyle = hit ? '#f0f9ff' : '#155e75';
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const px = left + cell * i;
      const tall = 6 + ((i * 37) % 5) * 2.4;
      ctx.moveTo(px, top + 8);
      ctx.lineTo(px + cell * 0.5, top - tall);
      ctx.lineTo(px + cell, top + 8);
      ctx.closePath();
    }
    ctx.fill();
    // 竖向冰棱
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < n; i++) {
      const px = left + cell * i;
      ctx.moveTo(px, top + 9);
      ctx.lineTo(px + (i % 2 ? 3 : -3), bot - 2);
    }
    ctx.stroke();
    // 没有被弱点打开的两段：压一层暗甲，让金色缺口一眼可见
    if (e.weak) {
      const wx0 = Math.max(left, e.weak.x0);
      const wx1 = Math.min(right, e.weak.x1);
      ctx.fillStyle = 'rgba(6, 16, 30, 0.5)';
      if (wx0 > left) ctx.fillRect(left, top + 7, wx0 - left, h - 15);
      if (wx1 < right) ctx.fillRect(wx1, top + 7, right - wx1, h - 15);
      // 弱点：金色凹槽 + 呼吸光
      ctx.fillStyle = 'rgba(251, 191, 36, ' + (0.16 + 0.14 * pulse).toFixed(2) + ')';
      ctx.fillRect(wx0, top + 5, wx1 - wx0, h - 12);
      const wg = ctx.createLinearGradient(0, top, 0, bot);
      wg.addColorStop(0, 'rgba(253, 230, 138, 0.5)');
      wg.addColorStop(0.5, 'rgba(251, 146, 60, 0.3)');
      wg.addColorStop(1, 'rgba(251, 191, 36, 0.08)');
      ctx.fillStyle = wg;
      ctx.fillRect(wx0 + 1, top + 6, wx1 - wx0 - 2, h - 14);
      ctx.strokeStyle = 'rgba(253, 230, 138, ' + (0.7 + 0.25 * pulse).toFixed(2) + ')';
      ctx.lineWidth = 1.3;
      ctx.strokeRect(wx0 + 0.5, top + 5.5, wx1 - wx0 - 1, h - 13);
      // 中心雪花：三条交叉线慢慢转
      const cx = (wx0 + wx1) / 2;
      ctx.save();
      ctx.translate(cx, y);
      ctx.rotate(t * 1.1);
      ctx.strokeStyle = 'rgba(255, 247, 214, ' + (0.75 + 0.2 * pulse).toFixed(2) + ')';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3;
        ctx.moveTo(Math.cos(a) * 9, Math.sin(a) * 9);
        ctx.lineTo(-Math.cos(a) * 9, -Math.sin(a) * 9);
      }
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 251, 235, 0.95)';
      ctx.beginPath();
      ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.font = '700 6.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255, 243, 199, 0.95)';
      ctx.fillText('弱点', cx, bot - 5);
    }
    // 外轮廓：一圈冷白，保证暗背景下能看清墙体边界
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.5)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(left, top + 7);
    ctx.lineTo(right, top + 7);
    ctx.stroke();
    // 变形：整面墙抖一下 + 白光扫过
    if (morphing) {
      const q = 1 - (e.morphUntil - t) / (Shooter.MORPH_MS / 1000);
      ctx.fillStyle = 'rgba(224, 242, 254, ' + (0.14 + 0.16 * Math.abs(Math.sin(t * 18))).toFixed(2) + ')';
      ctx.fillRect(left, top - 4, w, h + 4);
      ctx.strokeStyle = 'rgba(240, 249, 255, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const ly = top + ((h + 8) / 5) * i + Math.sin(t * 22 + i) * 2;
        ctx.moveTo(left, ly);
        ctx.lineTo(right, ly);
      }
      ctx.stroke();
      // 变形进度条：贴着墙体底部，1 秒内从 0 长到满
      ctx.fillStyle = 'rgba(8, 18, 34, 0.8)';
      ctx.fillRect(left + 2, bot - 3, w - 4, 2);
      ctx.fillStyle = 'rgba(224, 242, 254, 0.9)';
      ctx.fillRect(left + 2, bot - 3, (w - 4) * Math.max(0, Math.min(1, q)), 2);
    }
    ctx.restore();
  },

  // 血鬼：现有母舰的盾形舰体 + 胸口红核
  drawBossBlood(ctx, e, t, hit, petrified) {
    const x = e.x;
    const y = e.y;
    const hw = (e.w || 92) / 2;
    const hh = (e.h || 58) / 2;
    ctx.fillStyle = petrified ? '#78716c' : hit ? '#fecaca' : '#475569';
    ctx.beginPath();
    ctx.moveTo(x - hw, y - hh * 0.55);
    ctx.lineTo(x + hw, y - hh * 0.55);
    ctx.lineTo(x + hw * 0.83, y + hh * 0.62);
    ctx.lineTo(x + hw * 0.39, y + hh * 0.97);
    ctx.lineTo(x - hw * 0.39, y + hh * 0.97);
    ctx.lineTo(x - hw * 0.83, y + hh * 0.62);
    ctx.closePath();
    ctx.fill();
    // 装甲高光 + 两侧炮台
    ctx.fillStyle = petrified ? 'rgba(214, 211, 209, 0.7)' : 'rgba(148, 163, 184, 0.9)';
    ctx.fillRect(x - hw * 0.65, y - hh * 0.41, hw * 1.3, hh * 0.21);
    ctx.fillStyle = petrified ? '#57534e' : '#334155';
    ctx.fillRect(x - hw * 0.96, y - hh * 0.07, hw * 0.26, hh * 0.62);
    ctx.fillRect(x + hw * 0.7, y - hh * 0.07, hw * 0.26, hh * 0.62);
    if (!petrified) {
      const pulse = 0.7 + Math.sin(t * 5) * 0.3;
      ctx.fillStyle = 'rgba(248, 113, 113, ' + (0.35 * pulse).toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(x, y + hh * 0.07, hw * 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(x, y + hh * 0.07, hw * 0.17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(254, 226, 226, 0.95)';
      ctx.beginPath();
      ctx.arc(x, y + hh * 0.07, hw * 0.07, 0, Math.PI * 2);
      ctx.fill();
    }
    // 顶部金边
    ctx.fillStyle = petrified ? 'rgba(168, 162, 158, 0.8)' : 'rgba(251, 191, 36, 0.85)';
    ctx.fillRect(x - hw, y - hh * 0.66, e.w || 92, 2);
  },

  // 双生：红是一枚下指的尖晶，蓝是对称的六边舱；颜色区分主色，比血鬼小一号
  drawBossTwin(ctx, e, t, hit) {
    const x = e.x;
    const y = e.y;
    const hw = (e.w || 68) / 2;
    const hh = (e.h || 46) / 2;
    const red = e.twinKey !== 'blue';
    const base = red ? '#7f1d1d' : '#1e3a8a';
    const edge = red ? '#f87171' : '#60a5fa';
    const soft = red ? 'rgba(248, 113, 113, ' : 'rgba(96, 165, 250, ';
    ctx.fillStyle = hit ? (red ? '#fecaca' : '#dbeafe') : base;
    ctx.beginPath();
    if (red) {
      // 红：下指尖晶，正面窄、尾部一个尖
      ctx.moveTo(x, y + hh);
      ctx.lineTo(x + hw, y - hh * 0.2);
      ctx.lineTo(x + hw * 0.55, y - hh * 0.85);
      ctx.lineTo(x - hw * 0.55, y - hh * 0.85);
      ctx.lineTo(x - hw, y - hh * 0.2);
    } else {
      // 蓝：六边舱，横向更宽
      ctx.moveTo(x - hw * 0.6, y + hh * 0.9);
      ctx.lineTo(x + hw * 0.6, y + hh * 0.9);
      ctx.lineTo(x + hw, y);
      ctx.lineTo(x + hw * 0.6, y - hh * 0.9);
      ctx.lineTo(x - hw * 0.6, y - hh * 0.9);
      ctx.lineTo(x - hw, y);
    }
    ctx.closePath();
    ctx.fill();
    // 侧翼
    ctx.fillStyle = red ? '#991b1b' : '#1e40af';
    ctx.fillRect(x - hw * 0.94, y - hh * 0.38, hw * 0.2, hh * 0.52);
    ctx.fillRect(x + hw * 0.74, y - hh * 0.38, hw * 0.2, hh * 0.52);
    // 核心：狂暴时跳得更快，沉默时换成冷白
    const rate = e.berserk ? 12 : 5;
    const pulse = 0.7 + Math.sin(t * rate) * 0.3;
    ctx.fillStyle = soft + (0.34 * pulse).toFixed(2) + ')';
    ctx.beginPath();
    ctx.arc(x, y, hw * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = e.silence ? '#e2e8f0' : edge;
    ctx.beginPath();
    ctx.arc(x, y + hh * 0.04, hw * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.beginPath();
    ctx.arc(x, y + hh * 0.04, hw * 0.08, 0, Math.PI * 2);
    ctx.fill();
    // 狂暴：机身外一圈抖动的红环；沉默：一圈静止的冰蓝环
    if (e.berserk) {
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(x, y, hw * (1.05 + Math.sin(t * 9) * 0.06), 0, Math.PI * 2);
      ctx.stroke();
    } else if (e.silence) {
      ctx.strokeStyle = 'rgba(191, 219, 254, 0.7)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(x, y, hw * 1.12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // 变形 1 秒（免伤 + 停火）：一层白光 + 外圈进度弧，和雪帝用同一套语言
    if (e.morphUntil > t) {
      const q = 1 - (e.morphUntil - t) / (Shooter.MORPH_MS / 1000);
      ctx.fillStyle = 'rgba(226, 232, 240, ' + (0.12 + 0.18 * Math.abs(Math.sin(t * 18))).toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(x, y, hw * 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, hw * 1.42, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(240, 249, 255, 0.9)';
      ctx.beginPath();
      ctx.arc(x, y, hw * 1.42, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, Math.min(1, q)));
      ctx.stroke();
    }
  },

  // 陨神：一块带熔岩的碎星，外圈三块绕飞的小石头
  drawBossRock(ctx, e, t, hit) {
    const x = e.x;
    const y = e.y;
    const hw = (e.w || 66) / 2;
    const hh = (e.h || 48) / 2;
    ctx.fillStyle = hit ? '#fde68a' : '#3a2f2a';
    ctx.beginPath();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const r = 0.86 + Math.sin(i * 2.7 + (e.phase || 0)) * 0.12;
      const px = x + Math.cos(a) * hw * r;
      const py = y + Math.sin(a) * hh * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    // 熔岩外壳：一圈橙红描边，和普通灰蓝陨石分开
    ctx.strokeStyle = 'rgba(251, 146, 60, ' + (0.6 + Math.sin(t * 3.4) * 0.2).toFixed(2) + ')';
    ctx.lineWidth = 2;
    ctx.stroke();
    // 熔岩裂缝
    ctx.strokeStyle = 'rgba(251, 146, 60, ' + (0.55 + Math.sin(t * 4) * 0.2).toFixed(2) + ')';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x - hw * 0.5, y - hh * 0.3);
    ctx.lineTo(x - hw * 0.1, y + hh * 0.05);
    ctx.lineTo(x + hw * 0.2, y - hh * 0.18);
    ctx.moveTo(x - hw * 0.05, y + hh * 0.1);
    ctx.lineTo(x + hw * 0.05, y + hh * 0.55);
    ctx.stroke();
    // 核心
    const pulse = 0.65 + Math.sin(t * 6) * 0.35;
    ctx.fillStyle = 'rgba(249, 115, 22, ' + (0.32 * pulse).toFixed(2) + ')';
    ctx.beginPath();
    ctx.arc(x, y + hh * 0.05, hw * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fb923c';
    ctx.beginPath();
    ctx.arc(x, y + hh * 0.05, hw * 0.2, 0, Math.PI * 2);
    ctx.fill();
    // 绕飞的三块碎石
    for (let i = 0; i < 3; i++) {
      const a = t * 1.6 + (i * Math.PI * 2) / 3;
      const rx = x + Math.cos(a) * hw * 1.35;
      const ry = y + Math.sin(a) * hh * 0.85;
      ctx.fillStyle = 'rgba(120, 113, 108, 0.95)';
      ctx.beginPath();
      ctx.arc(rx, ry, 2.6 + (i % 2), 0, Math.PI * 2);
      ctx.fill();
    }
  },

  // 爆裂：最大的宽体母舰，下沿一排机库，正往外放小机
  drawBossBurst(ctx, e, t, hit) {
    const x = e.x;
    const y = e.y;
    const hw = (e.w || 112) / 2;
    const hh = (e.h || 70) / 2;
    ctx.fillStyle = hit ? '#fed7aa' : '#3f3f46';
    ctx.beginPath();
    ctx.moveTo(x - hw, y - hh * 0.45);
    ctx.lineTo(x + hw, y - hh * 0.45);
    ctx.lineTo(x + hw * 0.92, y + hh * 0.3);
    ctx.lineTo(x + hw * 0.55, y + hh * 0.55);
    ctx.lineTo(x - hw * 0.55, y + hh * 0.55);
    ctx.lineTo(x - hw * 0.92, y + hh * 0.3);
    ctx.closePath();
    ctx.fill();
    // 上甲板
    ctx.fillStyle = 'rgba(113, 113, 122, 0.9)';
    ctx.fillRect(x - hw * 0.9, y - hh * 0.62, hw * 1.8, hh * 0.18);
    // 六个机库舱口：橙色呼吸，越亮说明下一次召唤越近
    const soon = e.summonAt > 0 ? Math.max(0, 1 - e.summonAt / 5) : 0;
    for (let i = 0; i < 6; i++) {
      const px = x - hw * 0.72 + (i * hw * 1.44) / 5;
      const py = y + hh * 0.62;
      ctx.fillStyle = 'rgba(39, 39, 42, 1)';
      ctx.fillRect(px - 4.6, py - 3, 9.2, 6);
      ctx.fillStyle = 'rgba(251, 146, 60, ' + (0.25 + soon * 0.55 + Math.sin(t * 6 + i) * 0.1).toFixed(2) + ')';
      ctx.fillRect(px - 3.4, py - 1.8, 6.8, 3.6);
    }
    // 主核 + 两侧副核
    const pulse = 0.65 + Math.sin(t * 5) * 0.35;
    ctx.fillStyle = 'rgba(251, 146, 60, ' + (0.3 * pulse).toFixed(2) + ')';
    ctx.beginPath();
    ctx.arc(x, y - hh * 0.02, hw * 0.26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(x, y - hh * 0.02, hw * 0.12, 0, Math.PI * 2);
    ctx.fill();
    for (let s = -1; s <= 1; s += 2) {
      ctx.fillStyle = 'rgba(251, 191, 36, 0.8)';
      ctx.beginPath();
      ctx.arc(x + s * hw * 0.52, y + hh * 0.06, hw * 0.055, 0, Math.PI * 2);
      ctx.fill();
    }
  },

  // BOSS 血条：单架一条；双生两条（红在上、蓝在下），各带名字与状态标签
  drawBossBars(ctx, list, W, t) {
    const pad = 14;
    const barW = W - pad * 2;
    const rowH = list.length > 1 ? 21 : 24;
    const bh = list.length > 1 ? 6 : 8;
    let bottom = 12;
    for (let i = 0; i < list.length; i++) {
      const boss = list[i];
      const y = 13 + i * rowH;
      const petrified = boss.petrifyUntil > t;
      const morphing = boss.morphUntil > t;
      const isRed = boss.twinKey !== 'blue';
      let c0 = '#f87171';
      let c1 = '#fb923c';
      if (boss.bossKey === 'snow') {
        c0 = '#38bdf8';
        c1 = '#e0f2fe';
      } else if (boss.bossKey === 'twin') {
        c0 = isRed ? '#f87171' : '#3b82f6';
        c1 = isRed ? '#fca5a5' : '#93c5fd';
      } else if (boss.bossKey === 'rock') {
        c0 = '#fb923c';
        c1 = '#fcd34d';
      } else if (boss.bossKey === 'burst') {
        c0 = '#f97316';
        c1 = '#fbbf24';
      }
      // 名字（+ 双生的红/蓝）
      let name = boss.bossName || '母舰';
      if (boss.twinKey) name += ' · ' + (isRed ? '红' : '蓝');
      ctx.font = '700 9px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(226, 232, 240, 0.95)';
      ctx.fillText(name, pad, y + 7);
      // 状态标签
      let tag = '';
      let tagCol = '';
      if (boss.berserk) {
        tag = '狂暴';
        tagCol = 'rgba(248, 113, 113, 0.95)';
      } else if (boss.silence) {
        tag = '沉默';
        tagCol = 'rgba(147, 197, 253, 0.95)';
      } else if (morphing) {
        tag = '变形';
        tagCol = 'rgba(125, 211, 252, 0.95)';
      } else if (petrified) {
        tag = '石化';
        tagCol = 'rgba(214, 211, 209, 0.95)';
      }
      if (tag) {
        const nx = pad + ctx.measureText(name).width + 5;
        ctx.font = '700 7.5px sans-serif';
        ctx.fillStyle = tagCol;
        ctx.fillText('·' + tag, nx, y + 7);
      }
      // 血量读数
      ctx.font = '600 9px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(254, 226, 226, 0.95)';
      ctx.fillText(Math.max(0, Math.ceil(boss.hp)) + ' / ' + boss.maxHp, pad + barW, y + 7);

      const by = y + 9;
      ctx.fillStyle = 'rgba(51, 65, 85, 0.85)';
      ctx.fillRect(pad, by, barW, bh);
      const pct = Math.max(0, boss.hp) / boss.maxHp;
      const grad = ctx.createLinearGradient(pad, 0, pad + barW, 0);
      grad.addColorStop(0, petrified ? '#a8a29e' : c0);
      grad.addColorStop(1, petrified ? '#d6d3d1' : c1);
      ctx.fillStyle = grad;
      ctx.fillRect(pad, by, barW * pct, bh);
      // 雪帝：血条下方标出弱点那一段（金色），弱点在哪一眼就知道
      if (boss.weak && !morphing) {
        const full = boss.w || W;
        const wx0 = pad + barW * Math.max(0, boss.weak.x0) / full;
        const wx1 = pad + barW * Math.min(full, boss.weak.x1) / full;
        ctx.fillStyle = 'rgba(253, 230, 138, 0.95)';
        ctx.fillRect(wx0, by + bh + 1, Math.max(2, wx1 - wx0), 2);
      }
      bottom = by + bh;
    }
    return bottom;
  },

  // 掉落：P / T 是火力道具（方块），S / H / X 是技能道具（圆球），一眼分清两类
  drawDrop(ctx, d, t) {
    const pulse = 0.75 + Math.sin(t * 8 + d.t) * 0.25;
    const soft = DROP_SOFT[d.kind] || DROP_SOFT.P;
    const col = DROP_COLOR[d.kind] || DROP_COLOR.P;
    const isPower = d.kind === 'P' || d.kind === 'T';
    ctx.save();
    ctx.fillStyle = soft;
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r * 1.5 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col;
    if (isPower) {
      const rr = d.r * 0.92;
      ctx.fillRect(d.x - rr, d.y - rr, rr * 2, rr * 2);
    } else {
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r * 0.86, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#0b1120';
    ctx.font = '700 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(d.kind, d.x, d.y + 0.5);
    ctx.restore();
  },

  // ---------- 操作 ----------

  onTouchStart(event) {
    this.trackTouch(event, true);
  },

  onTouchMove(event) {
    this.trackTouch(event, false);
  },

  onTouchEnd() {
    this.ultGesture = false;
  },

  // 大招圆钮的判定区（舞台坐标，单位 px）：按钮本身可能被画布盖住收不到 tap，
  // 所以按下时直接在这个矩形里判一次——命中了就放大招，而且这一手不再拖飞船
  ultZone() {
    const size = this.data.narrow ? 46 : 52;
    const margin = this.data.narrow ? 6 : 8;
    const stageH = this.boardH + this.stagePadTop * 2;
    return {
      left: this.boardW - margin - size,
      top: stageH - margin - size,
      size: size,
    };
  },

  inUltZone(x, y) {
    const z = this.ultZone();
    const pad = 6; // 手指按偏一点也算
    return x >= z.left - pad && x <= z.left + z.size + pad && y >= z.top - pad && y <= z.top + z.size + pad;
  },

  trackTouch(event, isStart) {
    if (!this.state || this.over || this.paused) return;
    const touch = (event.touches && event.touches[0]) || (event.changedTouches && event.changedTouches[0]);
    if (!touch) return;
    const x = (Number(touch.clientX) || 0) - this.stageLeft;
    const y = (Number(touch.clientY) || 0) - this.stageTop;
    if (isStart) {
      this.ultGesture = this.boardW > 0 && this.inUltZone(x, y);
      if (this.ultGesture) {
        this.useUlt();
        return;
      }
    } else if (this.ultGesture) {
      return; // 这一手是按大招，别把飞船拽过去
    }
    Shooter.moveTo(this.state, x / this.scale, (y - this.stagePadTop - FINGER_LIFT) / this.scale);
  },

  // 大招：手势层判定为主（见 trackTouch），WXML 上的 tap 只是兜底
  useUlt() {
    if (!this.state || this.over || this.paused) return;
    if (this.state.rewardPending) return;
    if (this.state.silence) {
      this.flash('被沉默 · 击落蓝机才能解封', 1400);
      return;
    }
    const events = Shooter.useUlt(this.state);
    if (events.length) this.handleEvents(events);
  },

  // 强化三选一（打完 BOSS，或开局这一次）
  pickReward(event) {
    if (!this.state || !this.state.rewardPending) return;
    const id = event.currentTarget.dataset.id;
    const start = !!this.data.rewardStart;
    const def = Shooter.chooseReward(this.state, id);
    if (!def) return;
    this.lastTs = 0;
    // 第十版：一次能给 2 张时，选完第一张不关窗，收掉这张继续选
    const rest = this.state.rewardPending;
    if (rest && rest.length) {
      const list = rest.map(function (o) {
        return { id: o.id, name: o.name, desc: o.desc, tag: o.tag };
      });
      this.setData({
        rewards: list,
        rewardPicks: this.state.rewardPicks,
        rewardDone: (this.state.startCards || []).length,
        blastText: '',
      });
      // 弹窗还开着的时候，飘字会压在遮罩上，很乱；开局这次把进度写进弹窗说明里
      if (!start) {
        this.flash('强化 · ' + def.name + ' · 还能选 ' + this.state.rewardPicks + ' 张', 1800);
      }
      return;
    }
    this.setData({
      rewardOpen: false,
      rewards: [],
      rewardPicks: 0,
      rewardStart: false,
      rewardDone: 0,
      blastText: '',
    });
    // 选卡期间退到后台会被 onHide 暂停；选完直接把暂停收掉，回到战场
    if (this.paused) this.resume();
    this.flash((start ? '出发强化 · ' : '强化 · ') + def.name + (start ? ' · 开打' : ''), 1800);
  },

  // ---------- 属性面板 ----------

  // 右上角「属性」：暂停一下，把主机 / 僚机 / 大招的实时数值和本局拿到的强化列出来
  openInfo() {
    if (this.over || !this.state) return;
    if (this.data.schoolOpen) return; // 选流派时先别叠属性层
    this.infoWasPaused = this.paused;
    if (!this.paused) this.pause();
    this.setData({ infoOpen: true, info: this.buildInfo() });
  },

  closeInfo() {
    if (!this.data.infoOpen) return;
    this.setData({ infoOpen: false });
    if (!this.over && !this.infoWasPaused) this.resume();
  },

  buildInfo() {
    const st = this.state;
    if (!st) return null;
    const d = Shooter.statsOf(st);
    if (!d) return null;
    const sec = this.secText;
    const blocks = [];
    // 第十四版：关卡进度（1~16，第 16 关是 5 个 BOSS 连战）
    {
      const rows = [
        { k: '进度', v: d.cleared ? '已通关' : d.endless ? '第 ' + d.stage + ' 关（无上限）' : '第 ' + d.stage + ' / ' + d.stageMax + ' 关' },
      ];
      if (d.finalStage) {
        const left = (st.stageQueue || []).length;
        rows.push({ k: '决战', v: '5 个 BOSS 连战 · 每个 ' + Shooter.finalBossHp(st) + ' 血（同第 15 关）' });
        rows.push({ k: '剩余', v: left ? left + ' 个' : '已清空' });
        rows.push({ k: '环境', v: '里地狱 · 四环境同时生效' });
      } else {
        const dbl = !d.endless && (st.bossRound + 1) % Shooter.BOSS_DOUBLE_EVERY === 0;
        rows.push({ k: '下一场', v: st.nextBossHp + ' 血' + (dbl ? ' · 双 BOSS' : '') + (d.endless ? ' · 60 秒后' : '') });
      }
      rows.push({
        k: '击破',
        v: d.endless ? '主机伤害 +2（不给强化卡）· 立刻回 1 个大招' : '每击败 1 个 BOSS 立刻回 1 个大招',
      });
      if (st.ultMaxBonus > 0) rows.push({ k: '上限', v: '双 BOSS ×' + st.ultMaxBonus + ' · 大招上限 +' + st.ultMaxBonus });
      blocks.push({ title: '关卡 · ' + (d.cleared ? '通关' : '第 ' + d.stage + ' 关'), rows: rows });
    }
    // 当前环境（第一架 BOSS 之前没有）
    if (d.env) {
      const rows = [{ k: '效果', v: d.env.desc }];
      if (d.hellStacks) {
        // 里地狱 = 四种环境同时生效，数值取各自在本局累计到的等级
        rows.push({
          k: '等级',
          v: d.hellStacks
            .map(function (s) {
              return s.name + ' ×' + s.times;
            })
            .join(' · '),
        });
        rows.push({
          k: d.endless ? '等级' : '次数上限',
          v: d.endless ? '固定四种都 4 级（不随关卡变化）' : '每种环境一局最多 4 次（14 场分下来必是 2~4 次）',
        });
      } else if (d.envStack > 0) {
        rows.push({ k: '叠加', v: '第 ' + (d.envStack + 1) + ' 次（×' + (d.envStack + 1) + '）' });
      }
      blocks.push({
        title: '环境 · ' + d.env.name,
        rows: rows,
      });
    }
    blocks.push(
      {
        title: '主机火力',
        rows: [
          { k: '等级', v: 'Lv ' + d.mainLv + ' / 7' + (d.endless && d.mainLv >= 7 ? '（无尽开局满级）' : '') },
          { k: '射速', v: sec(d.mainRate) + 's / 发' },
          { k: '单发伤害', v: String(d.mainDmg) },
          { k: '弹道', v: d.lanes + ' 条' + (d.gap ? ' · 间隔 ' + d.gap + 'px' : ' · 角度铺开') },
          { k: '特性', v: d.pierce ? (Shooter.isSchool(st, 'b_pierce') || (Shooter.isSchool(st, 'c_endless') && Shooter.ultActive(st)) ? '穿透（不衰减）' : '穿透（每多一架 -2）') : d.eat ? '吃小型敌弹' : '常规' },
        ],
      },
      {
        title: '僚机 · ' + d.wingName,
        rows: (function () {
          const rows = [
            { k: '等级', v: 'Lv ' + d.wingLv + ' / 4' + (d.endless && d.wingLv >= 4 ? '（无尽开局满级）' : '') },
            { k: '间隔', v: sec(d.wingMs) + 's / 轮' },
            { k: '单发伤害', v: String(d.wingDmg) },
            { k: '一轮', v: d.wingCount + ' 发' },
          ];
          if (d.wing === 'shot') rows.push({ k: '命中', v: '溅射 ' + Shooter.WINGS.shot.splash + 'px' + (d.wingChain > 1 ? ' · ' + d.wingChain + ' 连爆' : '') + (d.wingSplash !== Shooter.WINGS.shot.splash ? ' · 半径 ' + d.wingSplash + 'px' : '') });
          if (d.wing === 'guard') rows.push({ k: '特技', v: '每吞 1 颗敌弹 +' + d.guardAbsorb + ' 伤 · 大招并拢 ' + Shooter.GUARD_GAP_ULT + 'px' });
          if (d.wing === 'homing') rows.push({ k: '命中', v: d.wingSplash ? '爆炸 ' + d.wingSplash + 'px' + (d.wingSoloMul > 1 ? ' · 单体 ×' + d.wingSoloMul : '') : '单体命中' });
          return rows;
        })(),
      },
      {
        title: '大招 · ' + d.ultName,
        rows: (function () {
          const rows = [
            { k: '存量', v: d.ultCharges + ' / ' + d.ultMax },
            { k: '上限', v: d.endless ? '比正常模式多 5 个（' + Shooter.ULT_TABLE[d.fighter].max + ' + 5）' : '随双 BOSS 通关 +1' },
            { k: '充能', v: '每 ' + d.ultNeedShown + ' 杀 1 个' },
            { k: '持续', v: d.ultMs / 1000 + ' 秒' },
          ];
          if (d.fighter === 'B') rows.push({ k: '巨炮', v: '全宽 ' + Math.round(d.beamHalf * 2) + 'px · 0.1s/' + d.beamDmg + ' 伤' + (d.combo >= Shooter.COMBO_TIERS[2] ? ' · 500 连击金白过载' : '') });
          if (d.fighter === 'D') rows.push({ k: '落雨', v: '0.1s/' + d.rainDmg + ' 伤' });
          return rows;
        })(),
      }
    );
    // 连击：当前 / 最高 + 四档增益是否生效（500 档是各机专属、1000 档对 BOSS +20%）
    // 第十九版：无尽没有连击这回事，四档加成开局就全挂上、且不会掉
    {
      const t = Shooter.COMBO_TIERS;
      if (d.endless) {
        blocks.push({
          title: '千连 · 常驻',
          rows: [
            { k: String(t[0]), v: '主机子弹 +2 伤' },
            { k: String(t[1]), v: '受伤只掉 1 级（主机 / 僚机各半）' },
            { k: String(t[2]), v: this.comboMaxTip() },
            { k: String(t[3]), v: '对 BOSS +20%' },
            { k: '说明', v: '无尽不计连击，受伤也不会掉' },
          ],
        });
      } else {
        blocks.push({
          title: '连击 · 当前 ' + d.combo,
          rows: [
            { k: '最高', v: String(d.maxCombo) },
            { k: String(t[0]), v: (d.combo >= t[0] ? '已生效 · ' : '') + '主机子弹 +2 伤' },
            { k: String(t[1]), v: (d.combo >= t[1] ? '已生效 · ' : '') + '受伤只掉 1 级（主机 / 僚机各半）' },
            { k: String(t[2]), v: (d.combo >= t[2] ? '已生效 · ' : '') + this.comboMaxTip() },
            { k: String(t[3]), v: (d.combo >= t[3] ? '已生效 · ' : '') + '对 BOSS +20%' },
            { k: '清零', v: '敌机逃逸时（BOSS 不算）' },
          ],
        });
      }
    }
    // 第二十版：流派（打过 1000 连击 / 无尽开局选的那一派）
    if (d.school) {
      blocks.push({
        title: '流派 · ' + d.school.name,
        rows: [
          { k: '效果', v: d.school.desc },
          {
            k: '说明',
            v: st.endless ? '无尽常驻（开局定，整局有效）' : '跟随 500 连击 · 掉档消失 · 1000 连击可换派',
          },
        ],
      });
    }
    // BOSS：场上这一只（或已预警的下一场）的机制，面板里直接能查
    const bossNow = Shooter.bossAll(st);
    const bossKey = bossNow.length ? bossNow[0].bossKey : st.nextBossType;
    if (bossKey) {
      const bdef = Shooter.bossTypeOf(bossKey);
      const rows = [{ k: '机制', v: bdef.desc }];
      if (!st.endless && (st.bossDouble || (!bossNow.length && (st.bossRound + 1) % Shooter.BOSS_DOUBLE_EVERY === 0))) {
        rows.push({ k: '本场', v: '双 BOSS · 第一只倒下 3 秒后血鬼降临' });
      }
      blocks.push({ title: 'BOSS · ' + bdef.name, rows: rows });
    }
    // 第十八版：这一局出发前挑的开局强化卡（突击 1 张 / 炼狱 2 张），单独标一行，
    // 免得和下面「BOSS 强化」的汇总混在一起
    const starterNames = (st.startCards || []).map(function (id) {
      const def = Shooter.rewardById(id);
      return def ? def.name : id;
    });
    return {
      fighter: d.fighter + ' · ' + d.fighterName,
      role: d.role,
      blocks: blocks,
      bonus: d.bonus,
      starterText: st.endless
        ? '无尽 · 开局火力满级（主机 7 / 僚机 4）· 限次强化卡全给（无限叠的不给）· 开局选流派'
        : starterNames.length
          ? '开局卡：' + starterNames.join(' · ')
          : '',
    };
  },

  // 第二十版：选流派（连击 500 / 1000 档、无尽开局）—— 选完弹窗关掉继续打
  // 第二十一版：普通模式里连击掉档会清掉流派，重新打上来再弹
  // 第二十一版：500 档选一次，1000 档再弹一次可换派
  pickSchool(event) {
    const id = event.currentTarget.dataset.id;
    const st = this.state;
    if (!id || !st) return;
    const before = st.school;
    const def = Shooter.chooseSchool(st, id);
    if (!def) return;
    this.lastHud = {}; // 流派改了一堆数值，HUD 整表重刷一次
    this.setData({
      schoolOpen: false,
      schools: [],
      schoolName: def.name,
      schoolReselect: false,
      schoolId: def.id,
    });
    this.syncHud();
    this.setData({ ultMax: Shooter.ultMax(st) });
    // 选流派期间退到后台会被 onHide 暂停；选完直接把暂停收掉
    if (this.paused) this.resume();
    this.flash((before && before !== id ? '流派切换 · ' : '流派 · ') + def.name + ' · ' + def.desc, 2800);
    try {
      wx.vibrateShort({ type: 'light' });
    } catch (err) {
      /* 不支持震动就算了 */
    }
  },

  togglePause() {
    if (this.over) return;
    // 三选一 / 开局选卡 / 选流派时战场本来就停着，这时点暂停只会把暂停层叠在弹窗下面
    if (this.data.rewardOpen || this.data.schoolOpen) return;
    if (this.paused) this.resume();
    else this.pause();
  },

  pause() {
    if (this.over) return;
    this.paused = true;
    this.setData({ paused: true });
  },

  resume() {
    if (this.over) return;
    this.paused = false;
    this.lastTs = 0;
    this.setData({ paused: false });
  },

  replay() {
    this.setData({ paused: false, dlgOpen: false, dlgRank: '', dlgRankOn: false });
    this.resetGame();
  },

  // ---------- 结算 ----------

  finish() {
    if (this.over) return;
    this.over = true;
    const s = this.state;
    const stage = Shooter.stageOf(s);
    const cleared = !!s.cleared;
    saveBest(this.mode, { score: s.score, stage: stage, cleared: cleared });

    this.setData({
      dlgOpen: true,
      paused: false,
      over: true,
      rewardOpen: false,
      rewards: [],
      rewardPicks: 0,
      schoolOpen: false,
      schools: [],
      bossWarn: '',
      dlgScore: s.score,
      dlgCombo: s.maxCombo || 0,
      dlgWave: s.wave,
      dlgStage: stageTextOf(stage, cleared, s.endless),
      dlgClear: cleared,
      dlgKills: s.kills,
      dlgBoss: s.bossKills,
      // 第十八版：这一局真正在打的时间（选卡 / 暂停不算），榜上的「时长」就是它
      dlgDur: ScoreRank.formatDur(Math.round(s.time || 0)),
      dlgRank: '',
      dlgRankOn: false,
    });

    ScoreRank.addRecord(GAME, this.mode, {
      score: s.score,
      sub: stage,
      cleared: cleared,
      combo: s.maxCombo || 0,
      fighter: this.fighter,
      // 第十八版：局内时长（秒）。选卡 / 暂停期间 s.time 不走，记的就是真正在打的时间
      dur: Math.round(s.time || 0),
    })
      .then((res) => {
        const rank = (res && res.rank) || 0;
        let text = '';
        if (!rank) {
          text = s.score > 0 ? '已记录，未进入前 50' : '0 分不进榜';
        } else if (res.source === 'cloud') {
          text = '已上传全服榜 · 当前第 ' + rank + ' 名';
        } else {
          text = '已存到本机 · 第 ' + rank + ' 名' + (res.errorText ? '（' + res.errorText + '）' : '');
        }
        this.setData({ dlgRank: text, dlgRankOn: !!rank });
      })
      .catch(() => {
        this.setData({ dlgRank: '成绩上报失败，可稍后在排行榜刷新', dlgRankOn: false });
      });
  },

  // ---------- 导航 ----------

  goRank() {
    wx.navigateTo({ url: '/pages/shooter/rank/rank?mode=' + this.mode });
  },

  // 左上角返回：先弹二次确认，免得打了一半误触退出
  askBack() {
    if (this.backAsk) return;
    this.backAsk = true;
    this.backWasPaused = this.paused; // 本来就暂停着的话，取消后还是暂停
    if (!this.over && this.state && !this.paused) this.pause();
    this.setData({ backAsk: true });
  },

  cancelBack() {
    if (!this.backAsk) return;
    this.backAsk = false;
    this.setData({ backAsk: false });
    if (!this.over && !this.backWasPaused) this.resume();
  },

  // 真的退出：暂停弹窗、结算都走这里
  goBack() {
    this.backAsk = false;
    this.setData({ backAsk: false });
    wx.navigateBack({
      fail() {
        wx.redirectTo({ url: '/pages/home/home' });
      },
    });
  },

  onShareAppMessage() {
    return {
      title: '星际射击：四架战机各配僚机，能扛到第几架 BOSS？',
      path: '/pages/shooter/index/index',
    };
  },
};

module.exports = pageDef;
