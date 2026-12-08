// 第十五版 · 火力测试页（DPS 实验室）
// 复用对局页的整套渲染（def.js），逻辑层直接用 shooter.js 的真实引擎：
// 一块打不碎的宽陨石靶（横向两倍宽）+ 满级 7/4 的火力 + 按住才开火 + 大招随时补满，
// 用来量「各战机每秒打多少伤害、总共打了多少、其中大招占多少」。
const Shooter = require('../../../utils/shooter.js');
const Safe = require('../../../utils/safe.js');
const def = require('../game/def.js');

const TARGET_HP = 1e9; // 靶子血量：打到手软也打不碎
const TARGET_PAD = 44; // 靶区上沿（世界坐标）
const TARGET_GAP_BELOW = 54; // 最下面一块靶与飞船之间留多少
const TARGET_OPTIONS = [1, 2, 3, 4];
// 靶子横向放大倍数：陨石原尺寸不到 34px，散弹 / 穿透一眼看不准，
// 横向拉成两倍（高度不变，4 块靶照样不叠）
const TARGET_WIDE = 2;
// A 超载 / C 铁壁 本身不放弹幕，只把「正在开火」这件事加强，
// 所以点了大招就替玩家一直按住扳机，否则看着像没反应
const ULT_AUTO_FIRE = { A: 1, C: 1 };
// 卡面短名：卡片只有 80px 宽，写全名会截断，这里统一压到 7 个字以内
const SHORT_NAME = {
  u_rate: '射速 -0.05',
  a_dur: '大招 +1s',
  a_wing: '跟踪弹 +2',
  a_homing: '跟踪 +10',
  b_beam: '歼星 +30',
  b_laser: '激光 -0.5',
  b_ultDur: '歼星 +1s',
  c_dur: '大招 +1s',
  c_guardN: '防爆 +1',
  c_guard: '防爆 -0.25',
  d_dur: '大招 +1s',
  d_rain: '弹雨 +10',
  d_shot: '散弹 -0.1',
};

// 不参与量 DPS 的卡：主机伤害 +2 没有上限（按要求不给选），
// 护盾 +1s / 清屏 +200 只影响护盾与 S 道具清屏，对输出没有意义（第十七版：直接从卡池去掉）
const DPS_SKIP = {
  u_dmg: 1,
  u_shield: 1,
  u_bomb: 1,
};

function fmtNum(n) {
  const v = Math.round(Number(n) || 0);
  if (v < 10000) return String(v);
  return (v / 10000).toFixed(2) + ' 万';
}

Page(
  Object.assign({}, def, {
    data: {
      capRight: 100,
      narrow: false,
      boardW: 0,
      boardH: 0,
      canvasReady: false,
      fighter: 'A',
      fighterName: '疾风',
      fighters: [],
      // 第二十版：流派（无 / 本机两派）
      school: '',
      schools: [],
      ultName: '超载',
      targetCount: 1,
      targetOpts: TARGET_OPTIONS,
      comboOn: false,
      cards: [],
      dpsText: '0.0',
      totalText: '0',
      ultText: '0',
      timeText: '0.0',
      firing: false,
      ultOn: false,
      ultReady: true,
      // 属性看板：hud 是右上角常驻的小表，board 是点开后的大表
      hud: { name: '', rows: [] },
      boardOpen: false,
      board: null,
    },

    onLoad(query) {
      const fighter = Shooter.FIGHTERS[query && query.fighter] ? query.fighter : 'A';
      const fdef = Shooter.FIGHTERS[fighter];
      const cap = Safe.capsule();

      this.mode = 'assault';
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
      this.holding = false;
      this.ms = 0; // 有效输出时长（按住开火 / 大招进行中才走）
      this.uiMs = 0;
      this.targetCount = 1;
      this.comboOn = false; // 第十七版：连击 BUFF 可开关（开着直接按 1000 连击算）
      this.school = ''; // 第二十版：流派（'' = 不带）
      this.taken = {};
      this.ultWasOn = false;
      this.flashText = '';
      this.flashUntil = 0;
      this.shakeUntil = 0;
      this.hurtUntil = 0;
      this.shockUntil = 0;
      this.shockX = 0;
      this.shockY = 0;

      const fighters = Shooter.FIGHTER_ORDER.map(function (key) {
        return { key: key, name: Shooter.FIGHTERS[key].name };
      });

      this.setData({
        capRight: cap.padRight,
        narrow: cap.width < 350,
        fighter: fighter,
        fighterName: fdef.name,
        fighters: fighters,
        school: '',
        schools: this.schoolList(fighter),
        ultName: Shooter.ULT_TABLE[fighter].name,
        cards: this.cardList(),
      });
    },

    onReady() {
      this.measure();
    },

    // 世界高度就按容器实际高度换算（不套对局页 280~440 的夹取），
    // 这样画布正好铺满战场，不会被上下裁掉一截
    layout(stageW, stageH) {
      const scale = stageW / Shooter.WORLD_W;
      const worldH = Math.max(200, Math.round(stageH / scale));
      this.scale = scale;
      this.worldH = worldH;
      this.boardW = Math.round(stageW);
      this.boardH = Math.round(worldH * scale);
      this.stagePadTop = 0;
      this.setData({ boardW: this.boardW, boardH: this.boardH }, () => {
        this.initCanvas();
      });
    },

    onHide() {
      /* 测试页不暂停，切后台时 rAF 自己会停 */
    },

    goBack() {
      wx.navigateBack({
        fail() {
          wx.redirectTo({ url: '/pages/shooter/index/index' });
        },
      });
    },

    noop() {},

    // ---------- 卡面 ----------

    cardList() {
      const uni = (Shooter.REWARDS.universal || []).filter(function (r) {
        return !DPS_SKIP[r.id];
      });
      const own = Shooter.REWARDS[this.fighter] || [];
      const taken = this.taken || {};
      return uni.concat(own).map(function (r) {
        const n = taken[r.id] || 0;
        const max = r.max || 0;
        return {
          id: r.id,
          name: SHORT_NAME[r.id] || r.name,
          n: n,
          max: max,
          on: n > 0,
          full: max > 0 && n >= max,
        };
      });
    },

    refreshCards() {
      this.setData({ cards: this.cardList() });
    },

    pickCard(event) {
      const id = event.currentTarget.dataset.id;
      const st = this.state;
      if (!id || !st) return;
      const list = this.data.cards;
      let card = null;
      for (let i = 0; i < list.length; i++) {
        if (list[i].id === id) {
          card = list[i];
          break;
        }
      }
      if (!card) return;
      if (card.max > 0 && card.n >= card.max) {
        wx.showToast({ title: '已经到上限', icon: 'none', duration: 600 });
        return;
      }
      Shooter.applyReward(st, id);
      this.taken[id] = card.n + 1;
      st.up.taken[id] = this.taken[id];
      this.refreshCards();
      this.refreshHud();
    },

    clearCards() {
      const st = this.state;
      this.taken = {};
      if (st) {
        const up = st.up;
        Object.keys(up).forEach(function (k) {
          if (k === 'taken') up[k] = {};
          else up[k] = 0;
        });
      }
      this.refreshCards();
      this.refreshHud();
    },

    // ---------- 战机 / 靶子 ----------

    // 第二十版：本机的两派（卡面上只写名字，说明放在属性全表里）
    schoolList(fighter) {
      return (Shooter.SCHOOLS[fighter] || []).map(function (s) {
        return { id: s.id, name: s.name, short: s.short, desc: s.desc };
      });
    },

    pickFighter(event) {
      const key = event.currentTarget.dataset.key;
      if (!key || key === this.fighter || !Shooter.FIGHTERS[key]) return;
      this.fighter = key;
      this.taken = {};
      this.school = ''; // 换战机就把流派清掉（每架的流派不一样）
      this.setData({
        fighter: key,
        fighterName: Shooter.FIGHTERS[key].name,
        school: '',
        schools: this.schoolList(key),
        ultName: Shooter.ULT_TABLE[key].name,
        cards: this.cardList(),
      });
      if (this.canvas) this.buildScene();
      this.refreshHud();
    },

    // 第二十版：切流派（再点一下同一个 = 关掉）。数值都是现算的，不用重建场景，
    // 但飞在空中的子弹还带着旧数值，所以顺手清一次账重计。
    // 第二十一版：流派本身挂 1000 连击 —— BUFF 没开就不让选（和真打时的一致）
    pickSchool(event) {
      const id = event.currentTarget.dataset.id || '';
      const st = this.state;
      if (!this.comboOn) {
        wx.showToast({ title: '开 1000 BUFF 才能选流派', icon: 'none', duration: 1000 });
        return;
      }
      const next = id === this.school ? '' : id;
      this.school = next;
      if (st) Shooter.setSchool(st, next);
      this.setData({ school: next });
      this.clearDmg();
      this.refreshHud();
    },

    pickTargets(event) {
      const n = Number(event.currentTarget.dataset.n);
      if (!n || n === this.targetCount) return;
      this.targetCount = n;
      this.setData({ targetCount: n });
      if (!this.state) return;
      this.spawnTargets();
      this.clearDmg();
    },

    // ---------- 连击 BUFF（第十七版）----------
    // 火力测试里没有敌机可打，直接给引擎塞一个连击数：
    // 开着 = 1000 连击（四档全生效：500 档各机专属 + 1000 档对 BOSS +20%），关着 = 0
    toggleCombo() {
      this.comboOn = !this.comboOn;
      // 第二十一版：流派跟着 1000 走 —— 关掉 BUFF 就一起关掉，别量出个假数据
      if (!this.comboOn && this.school) {
        this.school = '';
        if (this.state) Shooter.setSchool(this.state, '');
        this.setData({ school: '' });
      }
      this.applyCombo();
      this.setData({ comboOn: this.comboOn });
      this.refreshHud();
      // 加成变了，之前的读数就不可比了，顺手清账重计
      this.clearDmg();
    },

    applyCombo() {
      const st = this.state;
      const v = this.comboOn ? 1000 : 0;
      if (!st) return;
      st.combo = v;
      st.maxCombo = Math.max(st.maxCombo || 0, v);
      st.comboTier = Shooter.comboTierOf(v);
    },

    // ---------- 场景 ----------

    resetGame() {
      this.buildScene();
    },

    // 一个只有靶子的空场：不刷怪、不换环境、不出 BOSS、飞船不受伤
    buildScene() {
      const w = Shooter.WORLD_W;
      const h = Math.max(200, this.worldH || Shooter.WORLD_H);
      // newGame 会把世界高夹到 280 以上（对局页的最小值），测试页的战场更矮，
      // 建完再按容器实际高度改回来，保证画布正好铺满、飞船不被切
      const st = Shooter.newGame(this.mode, w, Math.random, Shooter.MIN_WORLD_H, this.fighter);
      st.H = h;
      st.holdFire = true; // 要按住「开火」才射击
      st.firing = false;
      st.nextWaveAt = 1e9;
      st.nextBossAt = 1e9;
      st.bossWarned = true;
      st.spawnCd = 1e9;
      st.rockCd = 1e9;
      st.ship.mainLv = Shooter.MAX_MAIN_LV;
      st.ship.wingLv = Shooter.MAX_WING_LV;
      st.ship.hp = 99;
      st.ship.maxHp = 99;
      st.ship.invulnUntil = 1e9;
      st.ship.x = st.W / 2;
      st.ship.y = st.H - 46;
      st.ultCharges = Shooter.ultMax(st);
      st.dmgLog = { total: 0, ult: 0, gun: 0, bomb: 0 };
      this.state = st;
      // 第二十版：重建场景后把当前流派接着挂上（切换战机时 this.school 已经清空）
      // 第二十一版：BUFF 没开时流派不生效（关 BUFF 那一步已经把它清掉了，这里再兜一层）
      if (this.school && this.comboOn) Shooter.setSchool(st, this.school);
      this.applyCombo(); // 第十七版：换战机 / 重建场景后连击开关照旧生效
      this.ms = 0;
      this.holding = false;
      this.ultWasOn = false;
      this.lastTs = 0;
      this.spawnTargets();
      this.setData({ firing: false, ultOn: false });
      this.refreshHud();
      this.syncStats(true);
    },

    spawnTargets() {
      const st = this.state;
      if (!st) return;
      st.enemies = st.enemies.filter(function (e) {
        return !e.rock;
      });
      const n = Math.max(1, this.targetCount || 1);
      const top = TARGET_PAD;
      const bottom = Math.max(top + 26, st.ship.y - TARGET_GAP_BELOW);
      const span = bottom - top;
      const step = n > 1 ? span / (n - 1) : 0;
      // 靶子按可用高度自适应：4 块时不至于贴在一起
      const size = Math.max(20, Math.min(34, n > 1 ? step - 6 : 34));
      const wide = Math.max(size, Math.min(st.W - 10, size * TARGET_WIDE));
      for (let i = 0; i < n; i++) {
        const y = n > 1 ? top + step * i : (top + bottom) / 2;
        const rock = Shooter.spawnRock(st, 'big', st.W / 2, y);
        rock.w = wide;
        rock.h = size;
        rock.vy = 0;
        rock.sway = 0;
        rock.hp = TARGET_HP;
        rock.maxHp = TARGET_HP;
        rock.hitAt = 0;
      }
    },

    // ---------- 属性看板 ----------

    // 右上角那张小表：只放「换卡会变」的四行，压得很紧
    refreshHud() {
      const st = this.state;
      if (!st) return;
      const d = Shooter.statsOf(st);
      if (!d) return;
      const rate = (d.mainRate / 1000).toFixed(2) + 's';
      const wing = (d.wingMs / 1000).toFixed(2) + 's';
      const cards = this.takenCardCount();
      const rows = [
        { k: '主机', v: rate + ' · ' + d.mainDmg },
        { k: '弹道', v: d.lanes + ' 道' + (d.pierce ? ' · 穿透' : '') },
        { k: '僚机', v: wing + ' · ' + d.wingDmg + '×' + d.wingCount },
        { k: '大招', v: d.ultMs / 1000 + 's · ' + d.ultMax },
      ];
      // 第二十版：选了流派就多挂一行，看板一眼能对上
      if (d.school) rows.push({ k: '流派', v: d.school.name });
      this.setData({
        hud: {
          name: d.fighter + ' · ' + d.fighterName + (d.school ? ' · ' + d.school.name : ''),
          rows: rows,
          cards: cards ? cards + ' 张' : '未选',
        },
      });
      if (this.data.boardOpen) this.setData({ board: this.boardOf() });
    },

    takenCardCount() {
      const taken = this.taken || {};
      let n = 0;
      Object.keys(taken).forEach(function (id) {
        n += taken[id] || 0;
      });
      return n;
    },

    // 点开后的全表：主机 / 僚机 / 大招 三块 + 已选强化
    boardOf() {
      const st = this.state;
      if (!st) return null;
      const d = Shooter.statsOf(st);
      if (!d) return null;
      const sec = function (ms) {
        return (Math.round(ms) / 1000).toFixed(2);
      };
      const blocks = [
        {
          title: '主机火力',
          rows: [
            { k: '等级', v: 'Lv ' + d.mainLv + ' / 7' },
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
              { k: '等级', v: 'Lv ' + d.wingLv + ' / 4' },
              { k: '间隔', v: sec(d.wingMs) + 's / 轮' },
              { k: '单发伤害', v: String(d.wingDmg) },
              { k: '一轮', v: d.wingCount + ' 发' },
            ];
            if (d.wing === 'shot') rows.push({ k: '命中', v: '溅射半径 ' + Shooter.WINGS.shot.splash + 'px' + (d.wingChain > 1 ? ' · ' + d.wingChain + ' 连爆（全额）' : '') });
            if (d.wing === 'guard') rows.push({ k: '特技', v: '每吞 1 颗敌弹 +' + d.guardAbsorb + ' 伤' });
            if (d.wing === 'homing') rows.push({ k: '特技', v: '跟踪弹' + (d.wingSplash ? ' · 爆炸 ' + d.wingSplash + 'px' + (d.wingSoloMul > 1 ? ' · 单体 ×' + d.wingSoloMul : '') : ' · 单体') });
            return rows;
          })(),
        },
        {
          title: '大招 · ' + d.ultName,
          rows: (function () {
            const rows = [
              { k: '持续', v: d.ultMs / 1000 + ' 秒' },
              { k: '上限', v: String(d.ultMax) },
              { k: '充能', v: '每 ' + d.ultNeedShown + ' 杀 1 个' },
            ];
            if (d.fighter === 'B') rows.push({ k: '巨炮', v: '全宽 ' + Math.round(d.beamHalf * 2) + 'px · 0.1s/' + d.beamDmg + ' 伤' });
            if (d.fighter === 'D') rows.push({ k: '落雨', v: '0.1s/' + d.rainDmg + ' 伤' });
            rows.push({ k: '说明', v: Shooter.ULT_TABLE[d.fighter].desc });
            return rows;
          })(),
        },
      ];
      if (d.school) {
        blocks.push({
          title: '流派 · ' + d.school.name,
          rows: [
            { k: '效果', v: d.school.desc },
            { k: '说明', v: '和连击自动增益叠加（500 档各机专属、1000 档 BOSS +20%），重叠的取更强的那份' },
          ],
        });
      }
      if (this.comboOn) {
        blocks.push({
          title: '连击 1000 · 已开启',
          rows: [
            { k: '100', v: '主机子弹 +2 伤' },
            { k: '250', v: '受伤只掉 1 级（主机 / 僚机各半）' },
            { k: '500', v: this.comboMaxTip() },
            { k: '1000', v: '对 BOSS +20%' },
          ],
        });
      }
      return {
        fighter: d.fighter + ' · ' + d.fighterName,
        role: d.role,
        blocks: blocks,
        bonus: d.bonus,
        cards: this.takenCardCount(),
      };
    },

    openBoard() {
      if (!this.state) return;
      this.setData({ boardOpen: true, board: this.boardOf() });
    },

    closeBoard() {
      if (!this.data.boardOpen) return;
      this.setData({ boardOpen: false });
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

      const st = this.state;
      if (!st) {
        this.draw();
        return;
      }
      // 无限大招：不在冷却就补满，按钮一点就有
      if (!Shooter.ultActive(st)) {
        st.ultCharges = Shooter.ultMax(st);
        st.ultKills = 0;
      }
      st.firing = this.holding || this.ultFiring(st);
      Shooter.step(st, dt);
      // 靶子不画血条：把上限跟着当前血量走（陨石血条只在「真被打掉」时才出现）
      for (let i = 0; i < st.enemies.length; i++) {
        const e = st.enemies[i];
        if (e.rock) e.maxHp = e.hp;
      }
      if (st.firing || Shooter.ultActive(st)) this.ms += dt;
      // 大招开 / 关会改「穿透」和射速，看板跟着变一次（不是每帧刷）
      const ultOn = Shooter.ultActive(st);
      if (ultOn !== this.ultWasOn) {
        this.ultWasOn = ultOn;
        this.refreshHud();
      }

      this.draw();
      // 开火 / 停火的那一帧一定要刷一次：「射击中」不能等计时攒够 90ms 才变
      this.syncStats(!!this.data.firing !== !!st.firing);
    },

    // A / C 的大招只改射速和弹道，不给弹幕；点一下就让这段时间一直开火
    ultFiring(st) {
      return !!ULT_AUTO_FIRE[st.fighter] && Shooter.ultActive(st);
    },

    // 读数节流到约 10Hz：按「已输出的毫秒」算，不走 Date.now（真机上掉帧也不会跳字）
    syncStats(force) {
      if (!force && this.ms - (this.uiMs || 0) < 90) return;
      this.uiMs = this.ms;
      const st = this.state;
      const log = (st && st.dmgLog) || { total: 0, ult: 0 };
      const sec = this.ms / 1000;
      const dps = sec > 0.3 ? log.total / sec : 0;
      this.setData({
        dpsText: dps >= 10000 ? (dps / 1000).toFixed(1) + 'k' : String(Math.round(dps)),
        totalText: fmtNum(log.total),
        ultText: fmtNum(log.ult),
        timeText: sec.toFixed(1),
        firing: !!(st && (this.holding || this.ultFiring(st))),
        ultOn: !!(st && Shooter.ultActive(st)),
        ultReady: !!(st && !Shooter.ultActive(st) && st.ultCharges > 0),
      });
    },

    // ---------- 操作 ----------

    onFireStart() {
      this.holding = true;
      if (this.state) this.state.firing = true;
      this.setData({ firing: true });
    },

    onFireEnd() {
      this.holding = false;
      if (this.state) this.state.firing = false;
      this.setData({ firing: false });
    },

    onUlt() {
      const st = this.state;
      if (!st) return;
      if (Shooter.ultActive(st)) return;
      st.ultCharges = 1;
      Shooter.useUlt(st);
      this.setData({ ultOn: true });
    },

    clearDmg() {
      const st = this.state;
      this.ms = 0;
      if (st) {
        st.dmgLog = { total: 0, ult: 0, gun: 0, bomb: 0 };
        st.bullets.length = 0;
        st.missiles.length = 0;
        st.beams.length = 0;
        st.particles.length = 0;
      }
      this.syncStats(true);
    },

    onShareAppMessage() {
      return {
        title: '星际射击 · 火力测试：看看哪架战机 DPS 最高',
        path: '/pages/shooter/dps/dps',
      };
    },
  })
);
