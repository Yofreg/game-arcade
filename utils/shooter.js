// 星际射击（Star Shooter）—— 竖屏 · 4 战机 × 固定僚机 · 七级主机 · 四级僚机 · 五道具 · 七级敌机 · 陨石 · BOSS
//
// 坐标沿用「设计像素」：世界宽度固定 240（竖屏一条竖带），高度按容器比例算，
// y 向下为正。不传高度时退回 300，老调用与测试都还能用。
//
// 战机（见图鉴 FIGHTERS，进场前选定，局内不能换）：
//   A 疾风 · 快速爆发：主机 0.25s/发、单发 12（其余 10），弹道间隔 6px；僚机 跟踪弹（1.5s 一轮 2/4/6/8 枚，每枚 40，左右两侧各出一半）
//   B 冷锋 · 激光穿透：主机 0.3s/发，间隔 7px，子弹穿透敌机，但每多穿一架伤害 -2（打空为止）；
//                      僚机 激光（2s 一轮 2/3/4/5 条，每条 50/60/70/80，相隔 11px）
//   C 磐石 · 保护：主机 0.3s/发（第十七版）、单发 12（第二十二版），间隔 8px，
//                  铁壁期间并拢到 7px；不再吃弹（也不会被敌弹打掉）；
//                  僚机 防爆弹（1.75s 一轮 4 枚横向排开，间隔 16px，10/30/60/100（第二十二版），
//                  吞掉一颗小型敌弹这一枚 +20 伤，自己不消失）
//   D 裂空 · 范围：主机 0.25s/发，按 SPREAD_PATTERN 摆角度；
//                  僚机 大散弹（0.9/0.8/0.7/0.6s 一轮，左右各两颗 -4°/+4°，10/20/30/40，
//                  落点炸开半径 20px 的圆）
//
// 主机 1~7 级、僚机 1~4 级，开局都是 1 级。1 级就有 2 条弹道，每升一级 +1 条，7 级共 8 条
// （D 按角度表走，1 级是水平并排 9px 的两条，3/5/7 级正中两条也水平并排 9px）。
//
// 第十一版：穿透主机子弹伤害逐次 -2（B 常态 / C 大招期间都是），打空即停；D 散弹溅射 15px；
//   A 超载跟踪弹溅射 24px；B 歼星重画（带判定宽度的硬边轮廓）；C 充能 30 → 35 架；
//   BOSS 间隔 4 分钟 → 3 分半（210 秒）；同一种环境再次出现时数值按次数叠加。
// 第十四版：BOSS 间隔 2 分半（150 秒）、共 16 关；第 16 关是 5 只 BOSS 的最终决战（血量沿用第 15 关）；
//   H 护盾 5 秒、S 清屏 200 伤；开局送 1 个大招、每击败一只 BOSS 回 1 个、打完双 BOSS 上限 +1。
// 第十六版平衡调整：C 防爆弹间隔 17 → 16px、吞弹 +10 → +20 伤；D 大散弹 0.9/0.8/0.7/0.6 秒
//   一轮、10/20/30/40 伤、溅射 18 → 20px；雪帝弱点 25%~40%、每 6 秒变形一次。
// 第十七版：C 主机射速 0.25 → 0.3 秒；B 歼星 0.1s/80 → 90 伤、判定 1/3 → 1/4 屏宽，
//   B/C/D 开大瞬间全屏清弹；D 弹雨 0.1s/20 → 30 伤；B 强化「歼星 +30 伤 / +1 秒」，
//   D 强化「散弹 -0.1s」上限 2、「弹雨 +10 伤」上限 3；突击 / 炼狱攒大招各多 5 / 10 架；
//   新增 1000 连击（各机专属）：A 跟踪弹常驻 30px（开大 40px）溅射、B 巨炮 1/3 屏宽、
//   C 基础间隔 -0.05 秒（开大在这基础上翻倍）、D 大散弹 3 连爆炸（三圈全额）。
// 第二十二版平衡调整：C 主机单发 10 → 12、防爆弹 20/40/60/80 → 10/30/60/100（低级别更弱、
//   满级更狠）；C 铁壁期间主机弹道间隔 8 → 7px（弹幕更集中）；坚固改为主机 +2 伤（原 +4），
//   吞弹仍 +120，且防爆弹对大型敌弹有 50% 概率吞掉（吞下照样叠 +120）；
//   修复 B 500 连击歼星没切成「金白过载」画法（判定档位写到 1000，500 档一直是紫炮）。
// 第十版修订（平衡性）：C 主机改为不吃弹、防爆弹吞弹 +10 伤；D 大散弹 9px 溅射；
//   A 超载期间跟踪弹 15px 溅射；C 铁壁期间主机与僚机射速翻倍；C 专属强化「大招射速 +1 倍」
//   换成「防爆弹 +1 枚」。
// 第十版：A 单发 12 伤、大招 6 存 30 杀且开启时全屏清弹；C 防爆弹 20/40/60/80、间隔 17px、
//   大招上限 5；D 大招 4 存 35 杀；A/B 的「充能 -5 架」换成跟踪弹 +10 伤 / 歼星 +0.5 秒；
//   每第 3 架 BOSS 的强化可以连选 2 张；大招按钮上沿加充能进度条。
// 第九版：C 的主机射速提到 0.25s/发；B 的大招「歼星」持续时间 2.5 → 3 秒。
// 第七版：四架主机的子弹各有一套画法（FIGHTERS[].mainStyle）——
//   A 细光针 / B 长枪刃 / C 钝头厚弹 / D 短尾圆弹，光看弹幕就能认出是谁在打。
// 另外每击落一架 BOSS，下一阶段随机换一种环境（ENV_TABLE，不会连着重复）：
//   陨石雨 碎的陨石裂成小一级、大草原 普通/特殊敌机 +60 血、
//   冰与雪 普通敌机掉率 -2 个百分点、干沙漠 攒大招要多击落 10 架。
// 第十一版起：同一种环境第二次出现会叠加——大草原 +90/+120 血、冰与雪 -3%/-4%、
//   干沙漠 +15/+20 架、陨石雨 所有陨石 +100/+200 血（见 envStackOf）。
//
// 大招（第三版新增）：见 ULT_TABLE，每击落 N 架敌机攒 1 个，最多存 max 个，
// 右下角按钮释放（点战场右下角那块圆钮 = 点按钮，见 pages/shooter/game）。
// A 超载、B 歼星巨炮、C 铁壁、D 弹雨。
//
// BOSS 掉落之外还会弹一次「强化三选一」（见 REWARDS）：4 个通用 + 3 个本机专属里
// 随机抽 3 张，选一张永久生效（同一项有次数上限）。
// 击落 BOSS 的瞬间还会白送一次「S 级」清屏：敌弹全清 + 全场吃一遍炸弹伤害（bossBlast）。
// 受伤：掉一格血，同时主机、僚机各降 1 级（最低 1 级），并获得 2.5 秒护盾。
// 判定框比机体小一圈（2/3），机翼擦边不算中弹。
// 一轮里的几条弹道前后错开一两像素（中间最靠前），看起来不是一条横线。
//
// 道具分两类，吃到即生效（不用点按钮）：
//   火力类 P 主机 +1 级（满级折 100 分）、T 僚机 +1 级（满级折 100 分）
//   技能类 S 全屏清弹 + 对所有敌机 200 伤害、H 护盾刷满 5 秒（满了折分）、X 回一格血（满血折分）
// 一架敌机最多掉 1 个火力道具 + 1 个技能道具，同类按 P→T / S→H→X 的顺序判定。
// 整局击落的第一架敌机必掉 P（首杀保底）。
//
// 敌机 1~7 级见 ENEMY_TYPES；6、7 级分两轮弹道，6 级是大型弹（我方子弹吃不掉）。
// 第五版起另有五类「特殊敌机」（见 SPECIAL_TYPES，不掉道具）：
//   盾机 每 3 秒切一次开盾/关盾（红色开盾不掉血、蓝色关盾正常受伤，切蓝瞬间打 3 颗大子弹）；
//   裂机 被击落时向 360 度喷 12 颗弹，并分裂成两架 2~3 级普通敌机（分裂出来的只有分数、不掉道具，配色也区别于普通机）；
//   陨机 每 4 秒在自己身下丢一块小陨石；
//   命机 在场时所有普通敌机的开火间隔 -0.5 秒（不叠加）；
//   血机 在场时所有普通敌机每秒回 20 血，自己每秒回 40 血（不叠加、不超过各自上限）。
// 没打掉就飞出屏幕的敌机会扣掉它对应的击落分（分数最低到 0）。
// 陨石（ROCK_TYPES）只会缓慢下落、不横移，撞到掉血，能打碎换分。
// 一关打一场 BOSS（提前 15 秒预警），第十八版起第 1 关的 BOSS 血量与出场时间都按难度分档
// （巡航 90 秒 / 12000 血、突击 120 秒 / 15000、炼狱 150 秒 / 18000，每关再加血量），共 16 关，
// 攻击间隔 3 秒起、每击败一架 -0.2 秒（最快 2 秒），三种弹幕随机。
//
// 所有函数都不碰 wx / DOM，随机来源由调用方传入，方便 node 里复现测试。

const WORLD_W = 240; // 竖屏：宽度固定，高度随容器变
const WORLD_H = 300; // 不传高度时的兜底（也用于测试）
const MIN_WORLD_H = 280;
const MAX_WORLD_H = 440;
const SHIP_W = 22;
const SHIP_H = 26;
const SHIP_START_Y = 250; // 世界高 300 时飞船在这；换算法见 newGame 的 H-50

const BULLET_SPEED = 520;
const BULLET_DMG = 10;
const MAX_MAIN_LV = 7;
const MAX_WING_LV = 4;

const SHIELD_MS = 5000; // 第十四版：H 拾取后护盾 5 秒（原 6 秒），上限也是 5 秒
const SHIELD_FULL_TOL = 0.5; // 剩余时间离满值不到半秒，就当「没得补了」，折分
const AUTO_SHIELD_MS = 2500; // 挨一下之后自动套 2.5 秒护盾
const STAGGER_Y = 1.8; // 一轮里相邻弹道前后错开的像素（中间领先、两边往后）
const HIT_RATIO = 2 / 3; // 受击判定框：宽高都缩到机体的 2/3，擦边不算
const MAIN_RATE_MIN = 120; // 强化把主机射速越压越快，但别压到 0
const ULT_TICK = 0.1; // 大招持续伤害每 0.1 秒结算一次
const PIERCE_FALLOFF = 2; // 第十一版：穿透主机子弹每多穿一架，伤害 -2（打空为止）
const ULT_BEAM_DMG = 100; // 第二十一版：B 歼星巨炮每 0.1 秒 100 伤（原 90）
const ULT_RAIN_DMG = 30; // 第十七版：D 弹雨每 0.1 秒 30 伤（原 20）
// 歼星判定宽度：第十七版从 1/3 屏改成 1/4（半宽 = W/8）；
// 1000 连击再扩回 1/3（半宽 = W/6）
const ULT_BEAM_HALF_DIV = 8;
const ULT_BEAM_HALF_DIV_COMBO = 6;
const BOMB_DMG = 200; // 第十四版：S 清屏初始 200 伤（原 100）
const FULL_SCORE = 100; // 火力道具满了还吃到，折 100 分

// ---------- 僚机（跟着战机走，局内不换类型）----------
const WINGS = {
  homing: {
    key: 'homing',
    name: '跟踪弹',
    short: '导',
    color: '#fb7185',
    soft: 'rgba(251, 113, 133, 0.22)',
    ms: 1500, // 1.5 秒一轮
    n: { 1: 2, 2: 4, 3: 6, 4: 8 },
    dmg: 40,
    speed: 250,
    turn: 5.2, // 每秒最多转多少弧度
    life: 3.2,
    off: 9, // 从机身两侧放出去，不要挤在中线上
  },
  laser: {
    key: 'laser',
    name: '激光',
    short: '激',
    color: '#a78bfa',
    soft: 'rgba(167, 139, 250, 0.22)',
    ms: 2000, // 2 秒一轮
    n: { 1: 2, 2: 3, 3: 4, 4: 5 },
    dmg: { 1: 50, 2: 60, 3: 70, 4: 80 },
    gap: 11, // 光柱相隔 11px
    life: 0.24, // 光柱亮多久（固定值，强化卡不碰这里）
  },
  guard: {
    key: 'guard',
    name: '防爆弹',
    short: '防',
    color: '#fbbf24',
    soft: 'rgba(251, 191, 36, 0.22)',
    ms: 1750, // 1.75 秒一轮
    n: 4,
    dmg: { 1: 10, 2: 30, 3: 60, 4: 100 }, // 第二十二版：20/40/60/80 → 10/30/60/100
    gap: 16, // 四枚横向排开，间隔 16px（第十六版：17 → 16）
    speed: 330,
  },
  shot: {
    key: 'shot',
    name: '大散弹',
    short: '散',
    color: '#2dd4bf',
    soft: 'rgba(45, 212, 191, 0.22)',
    ms: { 1: 900, 2: 800, 3: 700, 4: 600 }, // 第十六版：1.2/1.0/0.8/0.6 → 0.9/0.8/0.7/0.6
    n: 4, // 左右各两颗
    dmg: { 1: 10, 2: 20, 3: 30, 4: 40 }, // 第十六版：15/20/25/30 → 10/20/30/40
    splash: 20, // 第十六版：落点炸开半径 18 → 20px
    deg: [-4, 4], // 每个炮口一颗 -4、一颗 +4
    sides: [-1, 1],
    offs: 11, // 炮口离机身中线的横向距离
  },
};
const WING_ORDER = ['homing', 'laser', 'guard', 'shot'];

// ---------- 战机（进场前选，僚机固定搭配）----------
const FIGHTERS = {
  A: {
    key: 'A',
    name: '疾风',
    role: '快速爆发',
    desc: '射速最快，弹幕窄而密，贴脸压上打。',
    color: '#38bdf8',
    soft: 'rgba(56, 189, 248, 0.22)',
    accent: '#e0f2fe',
    span: 17,
    shape: 'arrow',
    main: { rate: 250, gap: 6, pierce: false, eat: false, spread: false, dmg: 12 }, // 第十版：单发 10 → 12
    mainStyle: 'needle', // 细光针：快、短、亮
    mainColor: '#67e8f9',
    mainSoft: 'rgba(103, 232, 249, 0.42)',
    mainLabel: '0.25s/发 · 8 条 6px · 12 伤',
    wingLabel: '跟踪弹 2/4/6/8 · 40/枚',
    ultLabel: '超载 ×5 · 30 杀',
    wing: 'homing',
  },
  B: {
    key: 'B',
    name: '冷锋',
    role: '激光穿透',
    desc: '子弹能穿过去，排成一列的敌机一起挨打。',
    color: '#a78bfa',
    soft: 'rgba(167, 139, 250, 0.22)',
    accent: '#ede9fe',
    span: 20,
    shape: 'lance',
    main: { rate: 300, gap: 7, pierce: true, eat: false, spread: false },
    mainStyle: 'lance', // 长枪刃：最长的一条，穿透感
    mainColor: '#ede9fe',
    mainSoft: 'rgba(196, 181, 253, 0.55)',
    mainLabel: '0.3s/发 · 8 条 7px · 穿透',
    wingLabel: '激光 2/3/4/5 · 50-80',
    ultLabel: '歼星 ×3 · 40 杀',
    wing: 'laser',
  },
  C: {
    key: 'C',
    name: '磐石',
    role: '保护',
    desc: '防爆弹能吞掉小型敌弹，每吞一颗，那一枚打得更狠。',
    color: '#34d399',
    soft: 'rgba(52, 211, 153, 0.22)',
    accent: '#d1fae5',
    span: 22,
    shape: 'shield',
    main: { rate: 300, gap: 8, pierce: false, eat: false, spread: false, dmg: 12 }, // 第二十二版：单发 10 → 12
    mainStyle: 'slab', // 钝头厚弹：短、宽、有护圈
    mainColor: '#6ee7b7',
    mainSoft: 'rgba(110, 231, 183, 0.42)',
    mainLabel: '0.3s/发 · 8 条 8px · 12 伤',
    wingLabel: '防爆弹 ×4 · 10-100 · 吸弹+20',
    ultLabel: '铁壁 ×5 · 35 杀',
    wing: 'guard',
  },
  D: {
    key: 'D',
    name: '裂空',
    role: '范围',
    desc: '弹道按角度铺开，越高级盖得越宽；散弹落点会炸开一圈。',
    color: '#fb923c',
    soft: 'rgba(251, 146, 60, 0.22)',
    accent: '#ffedd5',
    span: 19,
    shape: 'swept',
    main: { rate: 250, gap: 0, pierce: false, eat: false, spread: true },
    mainStyle: 'orb', // 短尾圆弹：正中两条水平并排 9px
    mainColor: '#fdba74',
    mainSoft: 'rgba(253, 186, 116, 0.42)',
    mainLabel: '0.25s/发 · 8 条 · 角度铺开',
    wingLabel: '大散弹 ×4 · 10-40 · 20px',
    ultLabel: '弹雨 ×4 · 35 杀',
    wing: 'shot',
  },
};
const FIGHTER_ORDER = ['A', 'B', 'C', 'D'];

// D 战机每一级的弹道表：dx 横移、dy 垂直错开、deg 偏角
// 第八版：正中的一对不再上下错开，改成**水平并排 9px**（dx ±4.5），
// 1 级就是并排两条，3/5/7 级的正中一对同理；其余按角度铺开。
const CENTER_L = { deg: 0, dx: -4.5, dy: 0 };
const CENTER_R = { deg: 0, dx: 4.5, dy: 0 };
const SPREAD_PATTERN = {
  1: [{ deg: 0, dx: -4.5, dy: 0 }, { deg: 0, dx: 4.5, dy: 0 }],
  2: [{ deg: -4 }, { deg: 0 }, { deg: 4 }],
  3: [{ deg: -4 }, CENTER_L, CENTER_R, { deg: 4 }],
  4: [{ deg: -8 }, { deg: -4 }, { deg: 0 }, { deg: 4 }, { deg: 8 }],
  5: [{ deg: -8 }, { deg: -4 }, CENTER_L, CENTER_R, { deg: 4 }, { deg: 8 }],
  6: [{ deg: -12 }, { deg: -8 }, { deg: -4 }, { deg: 0 }, { deg: 4 }, { deg: 8 }, { deg: 12 }],
  7: [
    { deg: -12 }, { deg: -8 }, { deg: -4 }, CENTER_L,
    CENTER_R, { deg: 4 }, { deg: 8 }, { deg: 12 },
  ],
};

// ---------- 大招（击落攒充能，右下角按钮放）----------
// kills：攒一个要击落几架敌机；max：最多存几个；ms：持续时间
// 第四版：存量与充能全部上调（A 4/40、B 3/40、C 6/30、D 5/30）
const ULT_TABLE = {
  A: { key: 'A', name: '超载', short: '载', max: 5, kills: 30, ms: 3000, desc: '3 秒射速 ×3，开启时全屏清弹' }, // 第十四版：上限 6 → 5
  B: { key: 'B', name: '歼星', short: '歼', max: 3, kills: 40, ms: 3000, desc: '3 秒合并巨炮，1/4 屏宽 0.1s/100 伤，开启清弹' }, // 第二十一版：90 → 100 伤 / 1/4 屏
  C: { key: 'C', name: '铁壁', short: '壁', max: 5, kills: 35, ms: 4000, desc: '4 秒护盾 + 全穿透 + 主机弹道 7px、防爆弹 14px 并拢，开启清弹' }, // 第二十二版：再加主机弹道 8 → 7px
  D: { key: 'D', name: '弹雨', short: '雨', max: 4, kills: 35, ms: 4000, desc: '4 秒全屏落雨，0.1s/30 伤，开启清弹' }, // 第十七版：20 → 30 伤
};

// ---------- BOSS 强化三选一 ----------
// 4 张通用 + 3 张本机专属，随机抽 3 张给玩家选 1 张；max 是同一项最多能选几次
const REWARDS = {
  universal: [
    { id: 'u_dmg', name: '主机伤害 +2', desc: '每发子弹伤害 +2，可叠加', tag: '通用' },
    { id: 'u_rate', name: '主机射速 -0.05', desc: '主机每发间隔 -0.05 秒', tag: '通用', max: 2 },
    { id: 'u_shield', name: '护盾 +1 秒', desc: 'H 护盾与受伤护盾都 +1 秒，可无限叠加', tag: '通用' }, // 第十八版：取消 5 次上限
    { id: 'u_bomb', name: '清屏 +200', desc: 'S 与击落 BOSS 的清屏伤害 +200，可无限叠加', tag: '通用' }, // 第十八版：取消 4 次上限
  ],
  A: [
    { id: 'a_dur', name: '大招 +1 秒', desc: '超载持续 3 秒起，每选一次 +1 秒，最多 3 次', tag: '疾风', max: 3 }, // 第十二版：加上限 3 次
    { id: 'a_wing', name: '跟踪弹 +2 枚', desc: '每轮多放 2 枚跟踪弹', tag: '疾风', max: 2 },
    { id: 'a_homing', name: '跟踪弹 +10 伤', desc: '每枚跟踪弹伤害 +10', tag: '疾风', max: 2 }, // 第十版：替掉充能 -5 架
  ],
  B: [
    { id: 'b_beam', name: '歼星 +30 伤', desc: '歼星每 0.1 秒伤害 +30，最多 2 次', tag: '冷锋', max: 2 }, // 第十七版：+20 → +30
    { id: 'b_laser', name: '激光 -0.5 秒', desc: '僚机激光间隔 -0.5 秒', tag: '冷锋', max: 2 },
    { id: 'b_ultDur', name: '歼星 +1 秒', desc: '大招持续 +1 秒，3 秒起最长可到 6 秒', tag: '冷锋', max: 3 }, // 第十七版：+0.5 → +1 秒
  ],
  C: [
    { id: 'c_dur', name: '大招 +1 秒', desc: '铁壁持续 4 秒起，每选一次 +1 秒，最多 2 次', tag: '磐石', max: 2 }, // 第十四版：上限 3 → 2
    { id: 'c_guardN', name: '防爆弹 +1 枚', desc: '僚机每轮多放 1 枚防爆弹，最多 2 次', tag: '磐石', max: 2 }, // 第十版修订：替掉「大招射速 +1 倍」
    { id: 'c_guard', name: '防爆弹 -0.25 秒', desc: '僚机防爆弹间隔 -0.25 秒', tag: '磐石', max: 3 },
  ],
  D: [
    { id: 'd_dur', name: '大招 +1 秒', desc: '弹雨持续 4 秒起，每选一次 +1 秒，最多 2 次', tag: '裂空', max: 2 }, // 第十二版：加上限 2 次
    { id: 'd_rain', name: '弹雨 +10 伤', desc: '弹雨每 0.1 秒伤害 +10，最多 3 次', tag: '裂空', max: 3 }, // 第十七版：上限 2 → 3
    { id: 'd_shot', name: '散弹 -0.1 秒', desc: '僚机大散弹间隔 -0.1 秒，最多 2 次', tag: '裂空', max: 2 }, // 第十七版：上限 3 → 2
  ],
};

// ---------- 环境（第七版）----------
// 每击落一架 BOSS，下一阶段随机换一种环境（不会连着两轮同一种），一直持续到下一架 BOSS 倒下。
// 第一架 BOSS 之前是「无环境」。
// 第十一版：*Step 是同一种环境第 2 次出现起每次多加的量（第 2 次 = 基础 + 1 步，第 3 次 = 基础 + 2 步）
const ENV_TABLE = {
  meteor: {
    key: 'meteor',
    name: '陨石雨',
    short: '陨',
    desc: '陨石被击碎时裂出小一级的陨石，最小块不会',
    rockSplit: true,
    rockHp: 0, // 首次不加血
    rockHpStep: 100, // 第二次起每块陨石 +100 血
  },
  prairie: {
    key: 'prairie',
    name: '大草原',
    short: '原',
    desc: '普通敌机与特殊敌机生命 +60（含已在场的）',
    hpBonus: 60,
    hpStep: 30,
  },
  ice: {
    key: 'ice',
    name: '冰与雪',
    short: '冰',
    desc: '普通敌机所有道具掉落概率 -2%（10% 变 8%）',
    dropCut: 0.02,
    dropStep: 0.01,
  },
  desert: {
    key: 'desert',
    name: '干沙漠',
    short: '沙',
    desc: '攒一个大招要多击落 10 架敌机',
    needBonus: 10,
    needStep: 5,
  },
  // 第十四版：第 16 关最终决战的固定环境——四种环境同时生效。
  // 平衡调整：具体数值不再写死，由 hellDefOf() 按本局四种环境**各自累计到的等级**现算，
  // 也就是「之前所有环境的类型 + 等级之和」；这里只留名字与说明。
  hell: {
    key: 'hell',
    name: '里地狱',
    short: '狱',
    desc: '四种环境同时生效（陨石裂块 + 敌机加血 + 掉落下降 + 攒大招更慢），数值取各自累计的等级',
    rockSplit: true,
    rockHp: 0,
    rockHpStep: 0,
    hpBonus: 0,
    hpStep: 0,
    dropCut: 0,
    dropStep: 0,
    needBonus: 0,
    needStep: 0,
  },
  // 第十九版：无尽专用的固定环境 —— 四种环境全部按「第 4 级」（叠 3 层）同时生效，
  // 也就是 陨石 +300 血 / 敌机 +150 血 / 掉落 -5% / 攒大招多 25 架，整局不变。
  // 具体数值同样由 hellDefOf() 现算，这里只留名字与说明。
  endlessHell: {
    key: 'endlessHell',
    name: '无尽里地狱',
    short: '尽',
    desc: '四种环境全部 4 级同时生效（陨石 +300 血 · 敌机 +150 血 · 掉落 -5% · 攒大招多 25 架）',
    rockSplit: true,
    rockHp: 0,
    rockHpStep: 0,
    hpBonus: 0,
    hpStep: 0,
    dropCut: 0,
    dropStep: 0,
    needBonus: 0,
    needStep: 0,
  },
};
const ENV_ORDER = ['meteor', 'prairie', 'ice', 'desert'];
// 第十四版：同一种环境一局最多出现 4 次（第 1~14 场各抽一次，所以到第 16 关时每种必是 2~4 次）
const ENV_MAX_TIMES = 4;

// 陨石雨：碎的这块裂成小一级（cluster → big → small，最小块不再裂）
const ROCK_DOWN = { cluster: 'big', big: 'small' };

const WAVE_MS = 30000; // 第十二版：每 30 秒抬一档难度（原 25 秒）
// 第十五版：刷怪间隔的「到顶波次」按难度分开（巡航 40 / 突击 30 / 炼狱 20）；
// 第十八版又改回统一：三档都是第 25 波压到最低（见 MODES.capWave），
// BOSS 在场时出怪速度再降 20%（间隔 ×1.25）；特殊机概率是第 20 波封顶。
const SPAWN_MIN = 0.62; // 刷怪间隔下限（秒）
const SPAWN_MAX = 2.8; // 刷怪间隔上限（秒）
const BOSS_SPAWN_SLOW = 1.25; // BOSS 战期间间隔 ×1.25 —— 出怪速度降低 20%
const SPECIAL_CAP_WAVE = 20; // 特殊敌机概率到第 20 波封顶 30%
const SPECIAL_BASE = 0.06;
const SPECIAL_CAP = 0.3;
const BOSS_EVERY_MS = 150000; // 第十四版：每 2 分半来一场 BOSS 战（原 3 分钟）
const BOSS_WARN_MS = 15000; // 提前 15 秒预告「前方 BOSS 出现」
const BOSS_BASE_HP = 12000; // 第八版：15000 → 12000
const BOSS_HP_STEP = 3000; // 每打完一轮 +3000（原 5000）
const STAGE_HP_STEP = 10; // 第十八版：每过一场双 BOSS 关，所有敌机 +10 血（陨石不吃，只走环境加血）
const BOSS_FIRE_MS = 3000; // 首轮每 3 秒一轮
const BOSS_FIRE_STEP = 200; // 每打完一轮快 0.2 秒
const BOSS_FIRE_MIN = 2000; // 最快 2 秒一轮
const BOSS_SCORE = 1000;
// 第十三版：每第 3 场 BOSS 战是双 BOSS —— 先打随机的那个，3 秒后血鬼降临
const BOSS_DOUBLE_EVERY = 3;
const BOSS_DOUBLE_DELAY = 3000;
// 第十四版：一共 16 关，第 16 关是最终决战
const BOSS_STAGES = 16;
// 第十四版·平衡调整：第 16 关的 5 只 BOSS 血量不再固定 6 万，直接用「第 15 关」那一档
// （第 15 关出场时 bossRound = 14，所以是 bossHpFor(BOSS_STAGES - 2) = 54000，双生两架平分）
const BOSS_FINAL_COUNT = 5; // 最终决战要打 5 个：雪帝/双生/爆裂/陨神 随机序 + 血鬼收尾
const BOSS_FINAL_DELAY = 3000; // 上一个倒下 3 秒后下一个降临
const CLEAR_SCORE = 10000; // 通关额外奖励

// 第十三版：连击三档（逃逸清零，BOSS 击杀不计数也不清零）
// 第十六版：第二 / 三档门槛抬到 250 / 500（100 不动），第二档改成「受伤只掉一个等级」
const COMBO_TIERS = [100, 250, 500, 1000];
const COMBO_MAIN_DMG = 2; // 100 连击：主机子弹 +2 伤
const COMBO_BOSS_MUL = 0.2; // 1000 连击：对 BOSS 伤害 +20%（第二十一版从 500 档的 +10% 挪上来并翻倍）
const COMBO_HALF_DOWN = 0.5; // 250 连击：受伤时「只降主机」的概率，剩下 50% 只降僚机
// 第十七版 · 1000 连击（各机专属）
const HOMING_SPLASH = 25; // 第二十一版：A 的跟踪弹默认就炸 25px（原 30）
const COMBO_A_SPLASH = 35; // A 500 连击：爆炸圈扩到 35px（第二十一版从 1000 档挪下来，40 → 35）
const COMBO_A_SOLO_MUL = 2; // A 500 连击：爆炸圈里只有 1 个目标时，这发导弹 2 倍伤害
const COMBO_A_RING = 'rgba(255, 100, 40,'; // A 500 连击的爆炸圈 / 火花：金红色调（普通 25px 圈仍是淡粉）
const C_ULT_GAP_CUT = 1; // 第二十二版：C 铁壁期间主机弹道 8 → 7px
const GUARD_GAP_ULT = 14; // 第十八版：C 大招期间 4 枚防爆弹的横向间隔 16 → 14px（更集中）
const COMBO_B_BEAM_DMG = 40; // B 500 连击：歼星每 0.1 秒 +40 伤（第二十一版从 1000 档挪下来）
const COMBO_C_RATE_CUT = 50; // C：每发间隔 -0.05 秒（500 连击起）
const COMBO_D_CHAIN = 3; // D（500 连击起）：大散弹 3 连爆炸（后两圈圆心压在上一圈边上，全额伤害）
const COMBO_D_GAP = 1; // 爆炸圈圆心距 = 半径 → 圆心压在上一圈边上（互相咬合）
const COMBO_WING_DMG = { homing: 0, laser: 0, guard: 20 }; // 500 连击：仅 C 的防爆弹还有固定加伤

// ---------- 第二十版：战机流派 ----------
// 打到 1000 连击（无尽是开局）弹「二选一」，每架战机两派。
// 第二十一版：流派挂在 1000 连击上 —— 掉档就消失，再上 1000 重新选（无尽常驻）。
// 流派和上面的 1000 连击自动增益叠加：数值重叠的地方取更强的那一份（流派写在后面）。
// 第二十一版（流派重调）：A/B 的「+」普遍收小，C 去掉「防爆弹 +2 枚」，
// 歼灭 / 天雨 / 无限 的加伤与加时也各降一档，避免流派把强化卡与千连完全盖掉。
const SCHOOL_MAIN_DMG = 4; // 暴力：主机子弹 +4 伤
const SCHOOL_C_MAIN_DMG = 2; // 坚固：主机子弹 +2 伤（第二十二版从 +4 收到 +2，换成 50% 吞大弹）
const SCHOOL_B_MAIN_DMG = 2; // 穿透：主机子弹 +2 伤（比另两派小，穿透本身另有收益）
const SCHOOL_HOMING_DMG = 10; // 暴力：跟踪弹每枚 +10 伤
const SCHOOL_LASER_DMG = 20; // 穿透：激光每条 +20 伤（第二十一版，原 +10）
const SCHOOL_GUARD_ABSORB = 120; // 坚固：每吞 1 颗敌弹的加伤（第二十一版，原 80；平时是 +20）
const SCHOOL_BEAM_DMG = 40; // 歼灭：歼星每 0.1 秒 +40 伤
const SCHOOL_RAIN_DMG = 30; // 天雨：弹雨每 0.1 秒 +30 伤
const SCHOOL_ULT_MS_SHORT = 2000; // 歼灭：大招持续 +2 秒
const SCHOOL_ULT_MS_LONG = 3000; // 无限 / 天雨：大招持续 +3 秒
const SCHOOL_A_SPLASH = 45; // 扩散：跟踪弹爆炸圈 25 → 45px（第二十一版，原 50）
const SCHOOL_A_SOLO_MUL = 3; // 扩散：圈里只有 1 个目标时 2 → 3 倍伤害
const SCHOOL_D_CHAIN = 4; // 连击：大散弹 3 → 4 连爆
const SCHOOL_D_SPLASH = 25; // 连击：爆炸半径 20 → 25px
const SCHOOL_D_GAP = 1; // 连爆的圆心距仍 = 半径（圈与圈咬合）

const SCHOOLS = {
  A: [
    {
      id: 'a_power',
      fighter: 'A',
      key: 'power',
      name: '暴力',
      short: '暴',
      tag: '疾风',
      desc: '主机伤害 +4，僚机跟踪弹伤害 +10',
    },
    {
      id: 'a_spread',
      fighter: 'A',
      key: 'spread',
      name: '扩散',
      short: '扩',
      tag: '疾风',
      desc: '跟踪弹爆炸圈 45px；圈里只有 1 个目标时，这发造成 3 倍伤害',
    },
  ],
  B: [
    {
      id: 'b_pierce',
      fighter: 'B',
      key: 'pierce',
      name: '穿透',
      short: '穿',
      tag: '冷锋',
      desc: '主机伤害 +2，且穿透不再递减；僚机激光伤害 +20',
    },
    {
      id: 'b_beam',
      fighter: 'B',
      key: 'beam',
      name: '歼灭',
      short: '歼',
      tag: '冷锋',
      desc: '歼星每 0.1 秒伤害 +40，持续时间 +2 秒',
    },
  ],
  C: [
    {
      id: 'c_solid',
      fighter: 'C',
      key: 'solid',
      name: '坚固',
      short: '坚',
      tag: '磐石',
      desc: '主机伤害 +2，防爆弹每吞 1 颗敌弹造成 120 伤，并有 50% 概率吞掉大型敌弹',
    },
    {
      id: 'c_endless',
      fighter: 'C',
      key: 'endless',
      name: '无限',
      short: '∞',
      tag: '磐石',
      desc: '大招持续 +3 秒，且大招期间主机子弹伤害不再递减',
    },
  ],
  D: [
    {
      id: 'd_rain',
      fighter: 'D',
      key: 'rain',
      name: '天雨',
      short: '雨',
      tag: '裂空',
      desc: '大招持续 +3 秒，落雨每 0.1 秒伤害 +30',
    },
    {
      id: 'd_chain',
      fighter: 'D',
      key: 'chain',
      name: '连击',
      short: '链',
      tag: '裂空',
      desc: '大散弹变成 4 连爆，爆炸半径 25px',
    },
  ],
};
const SCHOOL_ORDER = ['A', 'B', 'C', 'D'];
const SCHOOL_INDEX = (function () {
  const map = {};
  SCHOOL_ORDER.forEach(function (k) {
    (SCHOOLS[k] || []).forEach(function (s) {
      map[s.id] = s;
    });
  });
  return map;
})();

// 第十六版：难度不再只靠「格血 + 移速」，敌机 / 陨石按难度加厚，BOSS 再按难度加固定血量
// hpMul 是相对巡航的倍数（突击 1.2 / 炼狱 1.5）；BOSS 血量与出 BOSS 间隔另按难度分档（2026-12 第十八版）
const MODE_HP_MUL = { cruise: 1, assault: 1.2, hell: 1.5 };
const MODE_BOSS_ADD = { cruise: 0, assault: 5000, hell: 10000 };

// 雪帝：在场时所有敌方战机的掉落概率整体 -5 个百分点（10% → 5%，15% → 10%）
const SNOW_DROP_CUT = 0.05;
const MORPH_MS = 1000; // 变形 1 秒：免伤 + 停火

// ---------- BOSS 五型（第十三版：新增雪帝，血鬼改成双 BOSS 的第二只）----------
// 血量与每轮子弹仍走 bossHpFor() / startBossPlan()，这里只管体型、走位和各自的机制。
// 随机出场的是 snow / twin / rock / burst，且不会连着两场同一个类型；
// 血鬼（blood）只在每第 3 场的双 BOSS 里作为第二只出现。
const BOSS_TYPES = {
  snow: {
    key: 'snow',
    name: '雪帝',
    w: 0, // 0 = 铺满整个战场宽度（makeBoss 里按 state.W 填）
    h: 66,
    speed: 10,
    amp: 0,
    fixed: true, // 不移动
    fullWidth: true,
    weakEvery: 6, // 第十六版：每 6 秒变形一次（原 5 秒）
    weakMs: MORPH_MS, // 变形 1 秒（免伤 + 停火）
    weakMin: 0.25, // 弱点占整体宽度的 25% ~ 40%
    weakMax: 0.4,
    dropCut: SNOW_DROP_CUT,
    desc: '铺满全屏、不移动；只有打中弱点才有伤害（弱点占 25%~40%，每 6 秒变形 1 秒）；在场时全场掉落 -5%',
  },
  blood: {
    key: 'blood',
    name: '血鬼',
    w: 92,
    h: 58,
    speed: 16,
    amp: 1, // 左右摆幅系数（1 = 老母舰的整幅）
    petrifyEvery: 10, // 每 10 秒石化一次
    petrifyMs: 1500, // 石化 1.5 秒：免伤 + 停火
    heal: 1000, // 石化期间总共回 1000 血
    desc: '每 10 秒石化 1.5 秒：期间免伤、停火，持续回 1000 血',
  },
  twin: {
    key: 'twin',
    name: '双生',
    w: 68,
    h: 46,
    speed: 18,
    amp: 0.13, // 两架各自只摆一点点，留足间距不会撞在一起
    buffHp: 3000, // 一方倒下，另一方变形后 +3000 血
    morphedW: 0.72, // 变形后体型缩到 72%
    morphedSpd: 1.9, // 变形后摆速 ×1.9（看起来「移速更快」）
    desc: '两架同行；一架倒下不计分（只掉道具），另一架变形 1 秒后变小变快，并获得狂暴 / 沉默',
  },
  rock: {
    key: 'rock',
    name: '陨神',
    w: 66,
    h: 48,
    speed: 40, // 体型小、移速快
    amp: 1.15,
    rockEvery: 4, // 每 4 秒丢一块大陨石或陨石群
    desc: '体型小、移速快，每 4 秒生成一块大陨石或一群陨石',
  },
  burst: {
    key: 'burst',
    name: '爆裂',
    w: 112,
    h: 70,
    speed: 12,
    amp: 0.8,
    summonEvery: 5, // 每 5 秒召出 2 架随机特殊敌机
    summonN: 2,
    desc: '体型最大、走得最慢，每 5 秒召出 2 架随机特殊敌机',
  },
};
const BOSS_ORDER = ['snow', 'twin', 'rock', 'burst'];

// ---------- 第十九版：无尽 ----------
// 无尽没有「第几关到顶」这回事：每 60 秒来一只单 BOSS，随机从五型里抽（含血鬼），
// 血量 20000 + 5000×已通过关数；每过一关所有敌机 +20 血（未乘难度系数，炼狱 ×1.5 → 实际 +30）。
const ENDLESS_BOSS_ORDER = BOSS_ORDER.concat(['blood']); // 雪帝 / 双生 / 陨神 / 爆裂 / 血鬼
const ENDLESS_BOSS_BASE = 20000; // 第一只 20000 血
const ENDLESS_BOSS_STEP = 5000; // 每过一关 +5000
const ENDLESS_BOSS_EVERY = 60000; // 每关 60 秒一场 BOSS
const ENDLESS_STAGE_HP = 20; // 每过 1 关所有敌机 +20 血（原始值，最后再乘难度系数）
const ENDLESS_COMBO = 1000; // 开局直接挂上 1000 连击的档位
const ENDLESS_ENV = 'endlessHell'; // 固定环境：无尽里地狱
const ENDLESS_ENV_STACK = 3; // 四种环境都按「第 4 级」算（首次 + 3 层叠加）
const ENV_TIMES_MAX_UI = 4; // 面板里「×4」用的次数（无尽里地狱四种都是 4 级）
const ENDLESS_BOSS_UP = 2; // 每击败一只 BOSS，主机伤害 +2（不给三选一）
const ENDLESS_ULT_BONUS = 5; // 第二十版：无尽的大招上限比同机型正常模式多 5 个

const MODES = {
  cruise: {
    key: 'cruise',
    name: '巡航',
    badge: '4 格血',
    label: '4 格血',
    desc: '敌机慢、弹幕稀，先熟悉手感。',
    meta: '敌机慢 · 弹幕稀',
    hp: 4,
    mul: 1,
    hpMul: 1, // 第十六版：巡航是基准血量（敌机 / 陨石 ×1）
    bossBase: 12000, // 第十八版：第 1 关 BOSS 血量（每关再 +bossStep）
    bossStep: 3000,
    bossEvery: 90000, // 第十八版：每 90 秒出一次 BOSS
    bossEveryFinal: 120000, // 第 16 关 120 秒
    ultAdd: 0, // 第十七版：攒一个大招要多击落几架（相对巡航）
    startCards: 0, // 第十八版：开局白送的强化卡张数（巡航没有）
    spawn: 1.95,
    capWave: 25, // 第十八版：三档统一到第 25 波压到最低（原按难度 40/30/20）
  },
  assault: {
    key: 'assault',
    name: '突击',
    badge: '4 格血',
    label: '4 格血',
    desc: '标准节奏，二级开始会朝你开火。',
    meta: '敌机 +20% 血 · 攒大招 +5',
    hp: 4,
    mul: 1.15,
    hpMul: 1.2, // 第十六版：敌机 / 陨石血量 ×1.2
    bossBase: 15000, // 第十八版：第 1 关 15000 血，每关 +3500，第 15 关 64000
    bossStep: 3500,
    bossEvery: 120000, // 第十八版：每 120 秒出一次 BOSS
    bossEveryFinal: 150000, // 第 16 关 150 秒
    ultAdd: 5, // 第十七版：攒大招比巡航多 5 架
    startCards: 1, // 第十八版：开局白送 1 张强化卡
    spawn: 1.55,
    capWave: 25, // 第十八版：三档统一到第 25 波压到最低（原按难度 40/30/20）
  },
  hell: {
    key: 'hell',
    name: '炼狱',
    badge: '3 格血',
    label: '3 格血',
    desc: '三格血，弹幕密到没地方站。',
    meta: '敌机 +50% 血 · 攒大招 +10',
    hp: 3,
    mul: 1.35,
    hpMul: 1.5, // 第十六版：敌机 / 陨石血量 ×1.5
    bossBase: 18000, // 第十八版：第 1 关 18000 血，每关 +4500，第 15 关 81000
    bossStep: 4500,
    bossEvery: 150000, // 第十八版：每 150 秒出一次 BOSS
    bossEveryFinal: 180000, // 第 16 关 180 秒
    ultAdd: 10, // 第十七版：攒大招比巡航多 10 架
    startCards: 2, // 第十八版：开局白送 2 张强化卡
    spawn: 1.25,
    capWave: 25, // 第十八版：三档统一到第 25 波压到最低（原按难度 40/30/20）
  },
  // 第十九版：无尽 —— 强度照炼狱（倍率 / 血量 / 出怪都同），但没有通关这回事。
  // 开局把「限次数」的强化卡一次性拿满、直接挂 1000 连击，靠每关 60 秒一只 BOSS 把节奏顶起来。
  // 第二十版：开局火力满级（主机 7 / 僚机 4）、大招上限 +5 个，BOSS 战照常降速 20%。
  endless: {
    key: 'endless',
    name: '无尽',
    badge: '4 格血',
    label: '4 格血',
    desc: '每关 60 秒一只 BOSS，永远打不完。',
    meta: '炼狱强度 · 满级火力 · 千连',
    hp: 4,
    mul: 1.35, // 与炼狱一致
    hpMul: 1.5, // 与炼狱一致
    bossBase: ENDLESS_BOSS_BASE,
    bossStep: ENDLESS_BOSS_STEP,
    bossEvery: ENDLESS_BOSS_EVERY,
    bossEveryFinal: ENDLESS_BOSS_EVERY, // 无尽没有第 16 关，两档同值
    ultAdd: 10, // 与炼狱一致
    startCards: 0, // 不要选卡：限次卡开局直接全给（见 autoTakeLimited）
    spawn: 1.25,
    capWave: 25,
    endless: true, // 标记位：关卡无上限 / 无连击 / 单 BOSS / 满级火力 … 都看它
  },
};

const MODE_ORDER = ['cruise', 'assault', 'hell', 'endless'];

// 掉落分两类：power 是火力道具（P/T），skill 是技能道具（S/H/X）。
// 每类按数组顺序判定、命中一个就停，所以一架最多 1 个火力 + 1 个技能。
const ENEMY_TYPES = {
  1: {
    key: 1,
    name: '侦察机',
    hp: 30,
    w: 20,
    h: 18,
    score: 10,
    speed: 54,
    sway: 26,
    fire: 0,
    shots: 0,
    power: [['P', 0.075], ['T', 0.025]],
    skill: [],
  },
  2: {
    key: 2,
    name: '截击机',
    hp: 60,
    w: 24,
    h: 20,
    score: 30,
    speed: 46,
    sway: 20,
    fire: 2.5,
    shots: 1,
    power: [['P', 0.1], ['T', 0.05]],
    skill: [['S', 0.05]],
  },
  3: {
    key: 3,
    name: '重型机',
    hp: 100,
    w: 28,
    h: 24,
    score: 60,
    speed: 38,
    sway: 16,
    fire: 2.5,
    shots: 3,
    power: [['P', 0.125], ['T', 0.075]],
    skill: [['S', 0.1], ['H', 0.05]],
  },
  4: {
    key: 4,
    name: '战舰',
    hp: 200,
    w: 32,
    h: 28,
    score: 100,
    speed: 32,
    sway: 12,
    fire: 2.5,
    shots: 5,
    power: [['P', 0.15], ['T', 0.1]],
    skill: [['S', 0.1], ['H', 0.1], ['X', 0.05]],
  },
  5: {
    key: 5,
    name: '要塞',
    hp: 300,
    w: 36,
    h: 32,
    score: 150,
    speed: 26,
    sway: 8,
    fire: 2.5,
    shots: 7,
    power: [['P', 0.2], ['T', 0.1]],
    skill: [['S', 0.15], ['H', 0.1], ['X', 0.1]],
  },
  6: {
    key: 6,
    name: '重装舰',
    hp: 450,
    w: 40,
    h: 34,
    score: 210,
    speed: 22,
    sway: 6,
    fire: 2.25,
    shots: 6,
    rounds: 2, // 两轮弹道，每轮 3 颗
    big: true, // 大型弹：吃不掉
    power: [['P', 0.15], ['T', 0.15]],
    skill: [['S', 0.15], ['H', 0.15], ['X', 0.15]],
  },
  7: {
    key: 7,
    name: '主宰舰',
    hp: 600,
    w: 44,
    h: 36,
    score: 280,
    speed: 18,
    sway: 4,
    fire: 2,
    shots: 8,
    rounds: 2, // 两轮弹道，每轮 4 颗
    power: [['P', 0.1], ['T', 0.2]],
    skill: [['S', 0.2], ['H', 0.2], ['X', 0.2]],
  },
  boss: {
    key: 'boss',
    name: '母舰',
    hp: BOSS_BASE_HP,
    w: 92,
    h: 58,
    score: BOSS_SCORE,
    speed: 16,
    sway: 0,
    fire: 3,
    shots: 0,
    boss: true,
    // BOSS 逐个独立判定，不受「一类一个」的限制
    drops: [['P', 1], ['T', 0.25], ['S', 0.25], ['H', 0.25], ['X', 0.25]],
    bossDrop: true,
  },
};

const ENEMY_ORDER = [1, 2, 3, 4, 5, 6, 7];

// ---------- 特殊敌机（第五版）----------
// 夹在普通敌机里刷，体型和血量都比同级普通机厚，但**被打掉不掉任何道具**。
// 没打掉飞出去照样扣它对应的击落分。
const SPECIAL_TYPES = {
  shield: {
    key: 'shield',
    name: '盾机',
    hp: 300, // 第八版：400 → 300
    w: 30,
    h: 28,
    score: 150, // 第七版：100 → 150
    speed: 30,
    sway: 12,
    fire: 0,
    shots: 0,
    special: true,
    mode: 3, // 每 3 秒切一次开盾 / 关盾（第八版：2.5 → 3）
    blueShots: 3, // 切到蓝色（关盾）的瞬间打 3 颗大型弹
  },
  split: {
    key: 'split',
    name: '裂机',
    hp: 300,
    w: 30,
    h: 26,
    score: 150,
    speed: 34,
    sway: 10,
    fire: 0,
    shots: 0,
    special: true,
    splitN: 12, // 爆开时向 360 度喷 12 颗
    splitInto: 2, // 分裂成两架 2~3 级普通敌机
    splitLevels: [2, 3],
  },
  rocker: {
    key: 'rocker',
    name: '陨机',
    hp: 400, // 第八版：500 → 400
    w: 34,
    h: 30,
    score: 150,
    speed: 26,
    sway: 8,
    fire: 0,
    shots: 0,
    special: true,
    rockEvery: 4, // 每 4 秒丢一块小陨石（第八版：3 → 4）
  },
  // 命机：在场时给全场普通敌机加速开火
  life: {
    key: 'life',
    name: '命机',
    hp: 300,
    w: 28,
    h: 28,
    score: 150,
    speed: 30,
    sway: 14,
    fire: 0,
    shots: 0,
    special: true,
    fireBoost: 0.5, // 普通敌机开火间隔 -0.5 秒
  },
  // 血机：在场时给全场普通敌机回血，自己回得更快
  blood: {
    key: 'blood',
    name: '血机',
    hp: 400,
    w: 32,
    h: 30,
    score: 150,
    speed: 24,
    sway: 9,
    fire: 0,
    shots: 0,
    special: true,
    regen: 20, // 普通敌机每秒回 20 血
    selfRegen: 40, // 自己每秒回 40 血
  },
};
const SPECIAL_ORDER = ['shield', 'split', 'rocker', 'life', 'blood'];
// 挂进 ENEMY_TYPES，spawnEnemy / 绘制 / 伤害都按 type 查得到
for (let i = 0; i < SPECIAL_ORDER.length; i++) {
  ENEMY_TYPES[SPECIAL_ORDER[i]] = SPECIAL_TYPES[SPECIAL_ORDER[i]];
}

// 陨石：只会往下飘，不横移；撞到扣血，打碎给分
const ROCK_TYPES = {
  small: { key: 'small', name: '小陨石', hp: 300, score: 100, w: 26, h: 26, vy: 26 },
  big: { key: 'big', name: '大陨石', hp: 700, score: 250, w: 38, h: 38, vy: 20 },
  cluster: { key: 'cluster', name: '陨石群', hp: 1200, score: 500, w: 52, h: 46, vy: 15 },
};
const ROCK_ORDER = ['small', 'big', 'cluster'];

const DROP_KINDS = ['P', 'T', 'S', 'H', 'X'];

// 敌机等级权重的「关键点」：wave → 七个等级的权重（下标 0 对应 1 级，每行合计 1）。
// 第十五版：原先只有 8 行硬表（第 8 波就到顶），现在按关键点线性插值铺成 20 档，
// 让 1~20 波之间每次抬档的跨度变小、曲线更平滑；2/3/4/5/6/7 级分别在第 3/5/7/10/13/16 波登场。
const LEVEL_CAP_WAVE = 20; // 等级权重到第 20 波封顶（原第 8 波）
const WAVE_KEYS = [
  [1, [1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]],
  [3, [0.8, 0.2, 0.0, 0.0, 0.0, 0.0, 0.0]],
  [5, [0.62, 0.25, 0.13, 0.0, 0.0, 0.0, 0.0]],
  [7, [0.5, 0.24, 0.16, 0.1, 0.0, 0.0, 0.0]],
  [10, [0.4, 0.22, 0.18, 0.12, 0.08, 0.0, 0.0]],
  [13, [0.32, 0.2, 0.18, 0.14, 0.1, 0.06, 0.0]],
  [16, [0.26, 0.18, 0.17, 0.15, 0.12, 0.08, 0.04]],
  [20, [0.16, 0.15, 0.16, 0.16, 0.14, 0.12, 0.11]],
];

function buildWaveTable() {
  const out = [];
  for (let w = 1; w <= LEVEL_CAP_WAVE; w++) {
    let lo = WAVE_KEYS[0];
    let hi = WAVE_KEYS[WAVE_KEYS.length - 1];
    for (let i = 0; i < WAVE_KEYS.length - 1; i++) {
      if (w >= WAVE_KEYS[i][0] && w <= WAVE_KEYS[i + 1][0]) {
        lo = WAVE_KEYS[i];
        hi = WAVE_KEYS[i + 1];
        break;
      }
    }
    const span = hi[0] - lo[0] || 1;
    const t = (w - lo[0]) / span;
    const row = [];
    for (let k = 0; k < 7; k++) row.push(lo[1][k] + (hi[1][k] - lo[1][k]) * t);
    out.push(row);
  }
  return out;
}

// 每一档的敌机等级权重（下标 0 对应 1 级）
const WAVE_TABLE = buildWaveTable();

function clamp(v, lo, hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

function modeOf(mode) {
  return MODES[mode] || MODES.assault;
}

// 第十九版：无尽模式（关卡无上限 / 无连击 / 单 BOSS / 不给三选一）
// 第二十版：开局火力满级、大招上限 +5、BOSS 战照常降速 20%
function isEndless(state) {
  return !!(state && state.endless);
}

function fighterOf(key) {
  return FIGHTERS[key] || FIGHTERS.A;
}

function wingDef(kind) {
  return WINGS[kind] || WINGS.homing;
}

function bossHpFor(bossKills) {
  return BOSS_BASE_HP + BOSS_HP_STEP * Math.max(0, bossKills || 0);
}

// 第十八版：BOSS 血量按难度分档（巡航 12000+3000/关、突击 15000+3500、炼狱 18000+4500）
function bossHpIn(state, bossKills) {
  const base = (state && state.bossBase) || BOSS_BASE_HP;
  const step = (state && state.bossStep) || BOSS_HP_STEP;
  return base + step * Math.max(0, bossKills || 0);
}

// 第十八版：出 BOSS 的间隔按难度分（90/120/150 秒，第 16 关 120/150/180 秒）
function bossEveryMs(state) {
  if (!state) return BOSS_EVERY_MS;
  // 无尽没有「第 16 关」这一档，两档同值（都是 60 秒），这里直接返回省的判
  if (isEndless(state)) return state.bossEvery || ENDLESS_BOSS_EVERY;
  const final = (state.bossRound || 0) >= BOSS_STAGES - 1;
  return (final ? state.bossEveryFinal : state.bossEvery) || BOSS_EVERY_MS;
}

// 第十八版：每通过一场双 BOSS 关（第 3、6、9、12、15 关），所有**敌机** +10 血。
// 陨石不吃这一项（它只有「环境加血」，见 spawnRock / setEnv）。
// 第 16 关时 bossRound = 15 → 已经过了 5 场双 BOSS → +50（和文档里的例子一致）
function stageHpBonus(state) {
  if (!state) return 0;
  // 第十九版：无尽是「每过 1 关 +20」（原始值，乘完难度系数炼狱是 +30）；
  // 普通模式仍是「每过一场双 BOSS 关 +10」。只给敌机用，陨石不吃。
  if (isEndless(state)) return Math.max(0, Math.floor(state.bossRound || 0)) * ENDLESS_STAGE_HP;
  return Math.floor((state.bossRound || 0) / BOSS_DOUBLE_EVERY) * STAGE_HP_STEP;
}

// 第 16 关（最终决战）每只 BOSS 的血量：与第 15 关同一档
// （第 15 关出场时 bossRound 已经是 14，见 damageEnemy 里的 nextBossHp = bossHpIn(state, bossRound)）
function finalBossHp(state) {
  return bossHpIn(state, BOSS_STAGES - 2);
}

function bossFireMs(bossKills) {
  return Math.max(BOSS_FIRE_MIN, BOSS_FIRE_MS - BOSS_FIRE_STEP * Math.max(0, bossKills || 0));
}

function bossTypeOf(key) {
  return BOSS_TYPES[key] || BOSS_TYPES.blood;
}

// 随机取一种 BOSS，但绝不和上一场同类型（血鬼不在随机池里）
function pickBossType(state) {
  const random = (state && state.rng) || Math.random;
  const last = state && state.lastBossType;
  // 第十九版：无尽从五型里抽（多了血鬼），普通模式仍是四型
  const order = isEndless(state) ? ENDLESS_BOSS_ORDER : BOSS_ORDER;
  const pool = [];
  for (let i = 0; i < order.length; i++) {
    if (order[i] !== last) pool.push(order[i]);
  }
  const i = Math.floor(random() * pool.length);
  return pool[clamp(i, 0, pool.length - 1)];
}

// ---------- 连击（第十三版）----------
// 每击落一架敌机 +1；BOSS 不计数也不清零；敌机逃逸清零。
// 100 / 250 通用增益；500 档给各机专属；1000 档改成对 BOSS +20%（第二十一版把这两档互换）。
function comboTierOf(n) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  if (v >= COMBO_TIERS[3]) return 4;
  if (v >= COMBO_TIERS[2]) return 3;
  if (v >= COMBO_TIERS[1]) return 2;
  if (v >= COMBO_TIERS[0]) return 1;
  return 0;
}

function comboTier(state) {
  return comboTierOf(state && state.combo);
}

function addCombo(state, events) {
  // 第十九版：无尽没有连击这回事 —— 开局挂上的 1000 档位一直不变
  if (isEndless(state)) return state.combo || 0;
  state.combo = Math.max(0, state.combo || 0) + 1;
  if (state.combo > (state.maxCombo || 0)) state.maxCombo = state.combo;
  const tier = comboTierOf(state.combo);
  if (tier !== (state.comboTier || 0)) {
    state.comboTier = tier;
    (events || []).push({ type: 'comboTier', n: state.combo, tier: tier, need: COMBO_TIERS[tier - 1] });
    // 第二十版：摸到连击档，战场停住弹「流派二选一」
    // 第二十一版：流派跟着连击走 —— 掉档后流派会被清掉，重新打上来会再弹
    // 第二十一版：500 档第一次选，1000 档再弹一次可换派（每档只弹一次，见 schoolPickTier）
    if (tier >= 3) {
      const ev = beginSchoolPick(state);
      if (ev) (events || []).push(ev);
    }
  }
  return state.combo;
}

function resetCombo(state, events) {
  // 第十九版：无尽受伤 / 敌机逃逸都不掉档位
  if (isEndless(state)) return (state && state.combo) || 0;
  if (!state || !state.combo) return 0;
  const was = state.combo;
  state.combo = 0;
  state.comboTier = 0;
  // 第二十一版：流派挂在 1000 连击上 —— 连击清零就一起消失，
  // 下次重新摸到 1000 会再弹一次二选一（选了才有）
  const lost = dropSchool(state, events);
  (events || []).push({ type: 'comboReset', was: was, school: lost ? lost.name : '' });
  return was;
}

// ---------- 第二十版：流派 ----------
// school 只存一个 id（'' = 还没选），所有数值都在用的时候现算 —— 这样
// ① 属性面板不用回写、② 火力测试页可以随便切换流派而不用重建场景。
function schoolOf(state) {
  return (state && state.school && SCHOOL_INDEX[state.school]) || null;
}

function isSchool(state, key) {
  return !!state && state.school === key;
}

// 两派的卡面（页面 / 测试都读这一份）
function schoolOptions(state) {
  const list = (state && SCHOOLS[state.fighter]) || [];
  return list.map(function (s) {
    return { id: s.id, name: s.name, short: s.short, tag: s.tag, desc: s.desc, fighter: s.fighter };
  });
}

// 弹流派选择：500 连击第一次、1000 连击再弹一次（这时可以把流派换成另一派）。
// 同一档只弹一次；已有等待中的弹窗 / 没有可选项都返回 null。
function beginSchoolPick(state) {
  if (!state || state.over || state.schoolPending) return null;
  const tier = comboTierOf(state.combo);
  if (tier < 3) return null;
  if ((state.schoolPickTier || 0) >= tier) return null;
  const options = schoolOptions(state);
  if (!options.length) return null;
  state.schoolPickTier = tier;
  state.schoolPending = options;
  return {
    type: 'school',
    options: options,
    tier: tier,
    reselect: !!state.school,
    current: state.school || '',
  };
}

// 玩家点了一派：挂上，清掉等待状态（掉档后会被 dropSchool 清掉）
function chooseSchool(state, id) {
  if (!state || !state.schoolPending) return null;
  const list = state.schoolPending;
  let def = null;
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === id) {
      def = list[i];
      break;
    }
  }
  if (!def) return null;
  state.school = id;
  state.schoolPending = null;
  return def;
}

// 火力测试页用：随手切流派（'' = 不带流派），不校验「一局一次」
function setSchool(state, id) {
  if (!state) return false;
  if (!id) {
    state.school = '';
    state.schoolPending = null;
    return true;
  }
  const def = SCHOOL_INDEX[id];
  if (!def || def.fighter !== state.fighter) return false;
  state.school = id;
  state.schoolPending = null;
  return true;
}

// 第二十一版：连击掉档 → 流派跟着消失（无尽不适用，它的连击是常驻的）
// 返回被清掉的那一派（用来给页面 / 测试写提示），本来就没有流派就返回 null
function dropSchool(state, events) {
  if (!state || !state.school) return null;
  const def = SCHOOL_INDEX[state.school] || null;
  state.school = '';
  state.schoolPending = null;
  state.schoolPickTier = 0; // 掉档后重新从 500 档开始弹
  if (events) events.push({ type: 'schoolLost', id: def ? def.id : '', name: def ? def.name : '' });
  return def;
}

// ---------- 流派数值（用的时候现算） ----------
function schoolMainDmg(state) {
  if (isSchool(state, 'b_pierce')) return SCHOOL_B_MAIN_DMG;
  if (isSchool(state, 'c_solid')) return SCHOOL_C_MAIN_DMG; // 坚固只 +2（第二十二版）
  return isSchool(state, 'a_power') ? SCHOOL_MAIN_DMG : 0;
}

// 大招持续的加成（毫秒）：歼灭 +2 秒，无限 / 天雨 +3 秒
function schoolUltMs(state) {
  if (isSchool(state, 'b_beam')) return SCHOOL_ULT_MS_SHORT;
  if (isSchool(state, 'c_endless') || isSchool(state, 'd_rain')) return SCHOOL_ULT_MS_LONG;
  return 0;
}

function schoolBeamDmg(state) {
  return isSchool(state, 'b_beam') ? SCHOOL_BEAM_DMG : 0;
}

function schoolRainDmg(state) {
  return isSchool(state, 'd_rain') ? SCHOOL_RAIN_DMG : 0;
}

function schoolHomingDmg(state) {
  return isSchool(state, 'a_power') ? SCHOOL_HOMING_DMG : 0;
}

function schoolLaserDmg(state) {
  return isSchool(state, 'b_pierce') ? SCHOOL_LASER_DMG : 0;
}

// 防爆弹每吞一颗敌弹加多少伤：坚固 80，其余 20
function guardAbsorbOf(state) {
  return isSchool(state, 'c_solid') ? SCHOOL_GUARD_ABSORB : 20;
}

// ---------- 雪帝 ----------
function snowOnField(state) {
  if (!state || !state.enemies) return false;
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (e.boss && e.bossKey === 'snow' && e.hp > 0) return true;
  }
  return false;
}

// 雪帝的弱点：占整体宽度的 25%~40%（读 BOSS_TYPES.snow 的 weakMin / weakMax），位置随机
function rollSnowWeak(state) {
  const random = (state && state.rng) || Math.random;
  const def = BOSS_TYPES.snow;
  const lo = def.weakMin || 0.25;
  const hi = Math.max(lo, def.weakMax || 0.4);
  const w = state.W * (lo + random() * (hi - lo));
  const x0 = random() * (state.W - w);
  return { x0: x0, x1: x0 + w, w: w };
}

// 打在弱点上才有伤害；全屏伤害（炸弹 / 清屏）没有落点，算覆盖到弱点
function snowWeakHit(e, atX) {
  if (!e || e.bossKey !== 'snow' || !e.weak) return true;
  if (typeof atX !== 'number' || !isFinite(atX)) return true;
  return atX >= e.weak.x0 && atX <= e.weak.x1;
}

// ---------- 环境 ----------

function envOf(state) {
  if (!state || !state.env) return null;
  // 里地狱 / 无尽里地狱都是现算出来的（四种环境之和），算过就存进 envDef，每帧不必重算
  if (state.env === 'hell' || state.env === ENDLESS_ENV) {
    if (!state.envDef || state.envDef.key !== state.env) state.envDef = hellDefOf(state, state.env);
    return state.envDef;
  }
  return ENV_TABLE[state.env] || null;
}

// 里地狱 = 之前所有环境的「类型 + 等级」总和：
// 陨石雨 / 大草原 / 冰与雪 / 干沙漠 四种效果同时生效，每种按它在本局累计到的层数取量
// （同一种第 n 次出现 = 基础 + (n - 1) 步，和平时换环境时的叠加口径完全一致）。
// 注意：环境随机换（不会连着重复），第 1~14 场打完各抽一次，第 15 场打完直接切里地狱；
// 且同一种最多出现 4 次（ENV_MAX_TIMES），所以到第 16 关时每种必然出现 2~4 次
// （14 = 4+4+4+2 或 4+4+3+3），层数 1~3 层，取值区间是
// 陨石 +100~+300 血 / 敌机 +90~+150 血 / 掉落 -3%~-5% / 攒大招 +15~+25 架。
// 例：4/4/4/4 不可能（只有 14 次）；4/4/4/2 → 陨石 +300、敌机 +150、掉落 -5%、大招 +15；
//     4/4/3/3 → 陨石 +300、敌机 +150、掉落 -4%、大招 +25。
// key：'hell' 按本局实际次数算；ENDLESS_ENV 固定四环境都按第 4 级（叠 3 层）
function hellDefOf(state, key) {
  const fixed = key === ENDLESS_ENV ? ENDLESS_ENV_STACK : null;
  const stackOf = function (k) {
    if (fixed !== null) return fixed;
    return Math.max(0, envTimesOf(state, k) - 1);
  };
  const m = ENV_TABLE.meteor;
  const p = ENV_TABLE.prairie;
  const i = ENV_TABLE.ice;
  const d = ENV_TABLE.desert;
  const mStack = stackOf('meteor');
  const pStack = stackOf('prairie');
  const iStack = stackOf('ice');
  const dStack = stackOf('desert');
  const base = fixed === null ? ENV_TABLE.hell : ENV_TABLE.endlessHell;
  return {
    key: base.key,
    name: base.name,
    short: base.short,
    rockSplit: !!(m.rockSplit || p.rockSplit || i.rockSplit || d.rockSplit),
    rockHp: (m.rockHp || 0) + (m.rockHpStep || 0) * mStack,
    rockHpStep: 0, // 已经把层数算进总量，不再二次叠加
    hpBonus: (p.hpBonus || 0) + (p.hpStep || 0) * pStack,
    hpStep: 0,
    dropCut: (i.dropCut || 0) + (i.dropStep || 0) * iStack,
    dropStep: 0,
    needBonus: (d.needBonus || 0) + (d.needStep || 0) * dStack,
    needStep: 0,
    stacks: { meteor: mStack, prairie: pStack, ice: iStack, desert: dStack },
  };
}

// 同一种环境第几次出现（1 = 首次）
function envTimesOf(state, key) {
  if (!state || !key || !state.envTimes) return 0;
  return state.envTimes[key] || 0;
}

// 当前环境的叠加层数：首次 0，第二次 1，第三次 2……（第十一版）
function envStackOf(state) {
  if (!state || !state.env) return 0;
  return Math.max(0, envTimesOf(state, state.env) - 1);
}

// 大草原：普通 / 特殊敌机多血（BOSS 与陨石不算），第二次起每层再 +30
function envHpBonus(state) {
  const env = envOf(state);
  if (!env || !env.hpBonus) return 0;
  return env.hpBonus + (env.hpStep || 0) * envStackOf(state);
}

// 冰与雪：普通敌机的道具概率整体 -2 个百分点，第二次起每层再 -1%
function envDropCut(state) {
  const env = envOf(state);
  if (!env || !env.dropCut) return 0;
  return env.dropCut + (env.dropStep || 0) * envStackOf(state);
}

// 干沙漠：攒一个大招要多击落 10 架，第二次起每层再 +5
function envNeedBonus(state) {
  const env = envOf(state);
  if (!env || !env.needBonus) return 0;
  return env.needBonus + (env.needStep || 0) * envStackOf(state);
}

// 陨石雨：第二次起所有陨石 +100 血，每层再加 100
// （里地狱是一次性给 300 血、step 为 0，所以两个都要判真）
function envRockHpBonus(state) {
  const env = envOf(state);
  if (!env || (!env.rockHp && !env.rockHpStep)) return 0;
  return (env.rockHp || 0) + env.rockHpStep * envStackOf(state);
}

// 环境说明（把当前叠加的数值写进去，界面与属性面板都读这一份）
function envDescOf(state) {
  const env = envOf(state);
  if (!env) return '';
  if (env.key === 'meteor') {
    const add = envRockHpBonus(state);
    return add > 0 ? '陨石裂块 · 所有陨石 +' + add + ' 血' : '陨石裂块 · 最小块不裂';
  }
  if (env.key === 'prairie') {
    return '普通/特殊敌机 +' + envHpBonus(state) + ' 血（含已在场）';
  }
  if (env.key === 'ice') {
    return '普通敌机道具概率 -' + Math.round(envDropCut(state) * 100) + '%';
  }
  if (env.key === 'hell' || env.key === ENDLESS_ENV) {
    // 四种环境同时生效：陨石裂块 + 陨石加血 / 敌机加血 / 掉落下降 / 攒大招更慢
    const rock = envRockHpBonus(state);
    return (
      (env.key === ENDLESS_ENV ? '四环境全 4 级 · ' : '') +
      '陨石裂块' +
      (rock > 0 ? ' +' + rock + ' 血' : '') +
      ' · 敌机 +' + envHpBonus(state) + ' 血 · 掉落 -' + Math.round(envDropCut(state) * 100) + '% · 攒大招多 ' + envNeedBonus(state) + ' 架'
    );
  }
  return '攒大招多击落 ' + envNeedBonus(state) + ' 架';
}

// 随机抽下一种环境：不能和当前这种重复（只有一种可选时除外）
// 随机抽下一种环境：不会连着重复；第十四版起同一种最多 4 次，
// 名额用光的不再进池。返回 null = 四种全到上限（第 16 关前碰不到），调用方保持当前环境。
function pickEnv(state, random) {
  const rnd = typeof random === 'function' ? random : (state && state.rng) || Math.random;
  const cur = state && state.env;
  const times = (state && state.envTimes) || {};
  const left = ENV_ORDER.filter(function (k) {
    return (times[k] || 0) < ENV_MAX_TIMES;
  });
  let pool = left.filter(function (k) {
    return k !== cur;
  });
  // 只剩当前这一种还有名额 → 允许它连着来（否则这一场就没环境可换）
  if (!pool.length) pool = left;
  if (!pool.length) return null;
  const i = clamp(Math.floor(rnd() * pool.length), 0, pool.length - 1);
  return pool[i];
}

// 切到某种环境。大草原会顺手把已经在场的普通 / 特殊敌机也加厚，
// 陨石雨第二次起把已经在场的陨石也一起加血
function setEnv(state, key, events) {
  if (!key) return;
  const base = ENV_TABLE[key] || null;
  const prev = state.env || '';
  state.env = base ? base.key : '';
  state.envDef = null; // 里地狱的数值要按最新的 envTimes 重算
  state.envCount = (state.envCount || 0) + 1;
  if (!state.envTimes) state.envTimes = {};
  if (base) state.envTimes[base.key] = (state.envTimes[base.key] || 0) + 1;
  const def = envOf(state);
  if (def && def.hpBonus) {
    // 第十八版：加血总量 = 关卡加血 + 环境加血，先求和再乘难度系数，和生成时口径一致
    const want = envHpBonus(state) + stageHpBonus(state);
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.boss || e.rock || e.hp <= 0) continue; // 已经打掉的别再补血（补成正数会「诈尸」）
      if (want <= (e.addRaw || 0)) continue;
      const oldMax = e.maxHp;
      e.addRaw = want;
      e.maxHp = Math.round(((e.baseRaw || 0) + want) * (e.hpMul || 1));
      e.hp = Math.min(e.maxHp, e.hp + (e.maxHp - oldMax));
      e.envHp = envHpBonus(state);
    }
  }
  if (def && (def.rockHp || def.rockHpStep)) {
    // 陨石只吃环境加血，不吃「每过双 BOSS 关 +10」那项（第十八版修订）
    const add = envRockHpBonus(state);
    if (add > 0) {
      for (let i = 0; i < state.enemies.length; i++) {
        const e = state.enemies[i];
        if (!e.rock || e.hp <= 0) continue;
        if (add <= (e.addRaw || 0)) continue;
        const oldMax = e.maxHp;
        e.addRaw = add;
        e.maxHp = Math.round(((e.baseRaw || 0) + add) * (e.hpMul || 1));
        e.hp = Math.min(e.maxHp, e.hp + (e.maxHp - oldMax));
        e.envRockHp = envRockHpBonus(state);
      }
    }
  }
  (events || []).push({
    type: 'env',
    key: state.env,
    name: def ? def.name : '',
    desc: def ? envDescOf(state) : '',
    stack: def ? envStackOf(state) : 0,
    prev: prev,
  });
  return def;
}

// 主机这一级的弹道表：D 走角度表，其余按 gap 均匀排开（偶数条也居中对称）
// gapDelta：把弹道横向间距再收几像素（第二十二版：C 铁壁期间 -1px，弹幕更集中）
function mainPattern(fighterKey, lv, gapDelta) {
  const f = fighterOf(fighterKey);
  const level = clamp(Math.round(lv || 1), 1, MAX_MAIN_LV);
  if (f.main.spread) return SPREAD_PATTERN[level].slice();
  const n = level + 1; // 1 级 2 条，7 级 8 条
  const gap = Math.max(1, f.main.gap - (gapDelta || 0));
  const list = [];
  for (let i = 0; i < n; i++) {
    list.push({ dx: (i - (n - 1) / 2) * gap, dy: 0, deg: 0 });
  }
  return list;
}

// 当前这一档的等级权重。
// 第十五版：等级表到第 20 波封顶，之后再按「多打一波 / 多打一只 BOSS」把 1 级的份额
// 一点点挪给 6、7 级 —— 也就是到最高波后高级敌机更多、低级敌机更少（1 级保底 2%）。
const BOSS_SHIFT = 0.025; // 每击败一只 BOSS，从 1 级挪走 2.5%（最多 4 只）
const OVER_SHIFT = 0.005; // 每超过封顶波次一波，再挪 0.5%（最多 8 波）
const LOW_FLOOR = 0.02; // 1 级权重的地板

function levelWeights(state) {
  const wave = Math.max(1, Math.round((state && state.wave) || 1));
  const idx = Math.min(WAVE_TABLE.length, wave) - 1;
  const row = WAVE_TABLE[idx].slice();
  const bossShift = Math.min(4, (state && state.bossKills) || 0) * BOSS_SHIFT;
  const overShift = Math.max(0, Math.min(8, wave - LEVEL_CAP_WAVE)) * OVER_SHIFT;
  const cut = Math.min(bossShift + overShift, Math.max(0, row[0] - LOW_FLOOR));
  row[0] -= cut;
  row[5] += cut * 0.5;
  row[6] += cut * 0.5;
  let sum = 0;
  for (let i = 0; i < row.length; i++) sum += row[i];
  if (!sum) sum = 1;
  return row.map(function (v) {
    return v / sum;
  });
}

function pickLevel(state, random) {
  const w = levelWeights(state);
  let roll = random();
  for (let i = 0; i < w.length; i++) {
    if (roll < w[i]) return i + 1;
    roll -= w[i];
  }
  return 1;
}

// width：世界宽度（竖屏固定 WORLD_W）；height：世界高度（按容器比例算，缺省 300）
// fighter：A/B/C/D，缺省 A
function newGame(mode, width, rng, height, fighter) {
  const m = modeOf(mode);
  const f = fighterOf(fighter);
  const random = typeof rng === 'function' ? rng : Math.random;
  const W = Math.max(240, Math.round(Number(width) || 480));
  const H = clamp(Math.round(Number(height) || WORLD_H), MIN_WORLD_H, MAX_WORLD_H);
  const state = {
    mode: m.key,
    W: W,
    H: H,
    mul: m.mul,
    hpMul: m.hpMul || 1, // 第十六版：敌机 / 陨石血量倍率（相对巡航）
    bossBase: m.bossBase || BOSS_BASE_HP, // 第十八版：这一难度第 1 关的 BOSS 血量
    bossStep: m.bossStep || BOSS_HP_STEP, // 每打完一关加多少
    bossEvery: m.bossEvery || BOSS_EVERY_MS, // 第十八版：出 BOSS 的间隔（按难度）
    bossEveryFinal: m.bossEveryFinal || BOSS_EVERY_MS,
    ultAdd: m.ultAdd || 0, // 第十七版：攒大招要多击落几架
    spawnBase: m.spawn,
    spawnCapWave: m.capWave, // 第十五版：这一难度到第几波把出怪间隔压到最低
    rng: random,
    fighter: f.key,
    score: 0,
    kills: 0,
    escaped: 0, // 飞出去没打掉的敌机数（会扣分）
    // 第十三版：连击（击落 +1，BOSS 不计，逃逸清零）
    combo: 0,
    maxCombo: 0,
    comboTier: 0,
    // 第二十版：流派（连击 500 档第一次选、1000 档可再换一次；无尽开局就选）
    school: '',
    schoolPending: null,
    schoolPickTier: 0, // 第二十一版：最近一次弹过流派的档位（掉档清零，见 dropSchool）
    bossKills: 0, // 打掉的 BOSS 总数（双 BOSS 算两只，最终决战 5 个也算 5 只）
    bossRound: 0, // 打完的 BOSS 战轮数：血量 / 射速按这个走，双 BOSS 同一轮不额外加
    // 第十四版：关卡（1~16）。第 16 关是最终决战，stageQueue 是这一关还没打的 BOSS 顺序
    stage: 1,
    stageQueue: [],
    cleared: false,
    time: 0,
    wave: 1,
    nextWaveAt: WAVE_MS / 1000,
    // 环境：第一架 BOSS 之前是空的，之后每打掉一架换一种
    env: '',
    envCount: 0,
    envTimes: {}, // 每种环境出现过几次（第十一版：第二次起数值叠加）
    envDef: null, // 里地狱的现算数值（第十四版·平衡调整：四环境之和）
    ship: {
      x: W / 2,
      // 屏幕越高，飞船就贴在离底 50 的位置
      y: H - (WORLD_H - SHIP_START_Y),
      w: SHIP_W,
      h: SHIP_H,
      hp: m.hp,
      maxHp: m.hp,
      mainLv: 1,
      wingLv: 1,
      wing: f.wing,
      invulnUntil: 0,
      shieldUntil: 0,
      wingCd: 0,
      // 受击判定框：比机体小一圈，机翼擦边不算中弹
      hitW: SHIP_W * HIT_RATIO,
      hitH: SHIP_H * HIT_RATIO,
    },
    bullets: [],
    ebullets: [],
    enemies: [],
    drops: [],
    particles: [],
    missiles: [],
    beams: [],
    fireCd: 0,
    spawnCd: 1.1, // 开局先空一秒，让手指找位置
    rockCd: 18, // 第一块陨石 18 秒后飘下来
    nextId: 1,
    firstP: true, // 整局第一架敌机保底掉 P
    // 大招：charges 存了几个，ultKills 是本轮充能进度，ultUntil 是当前这次的结束时间
    // 第十四版：开局白送 1 个就绪；ultMaxBonus 是「每击败一次双 BOSS +1」攒出来的上限
    ultCharges: 1,
    ultKills: 0,
    ultUntil: 0,
    ultTick: 0,
    ultUsed: 0,
    ultMaxBonus: 0,
    // BOSS 强化：taken 记同一项选过几次
    up: {
      mainDmg: 0,
      mainRate: 0,
      shieldMs: 0,
      bombDmg: 0,
      ultDur: 0,
      ultKills: 0,
      wingExtra: 0,
      homingDmg: 0, // 跟踪弹每枚 +多少伤
      beamDmg: 0,
      laserDmg: 0, // 第二十版：穿透流派给激光的固伤
      ultMax: 0, // 强化卡给的大招上限
      laserMs: 0,
      guardN: 0, // 防爆弹每轮多几枚
      guardMs: 0,
      rainDmg: 0,
      shotMs: 0,
      taken: {},
    },
    rewardPending: null, // 非空时主循环停住，等玩家三选一
    rewardPicks: 0, // 这一次还能选几张（每第 3 架 BOSS 给 2 张）
    bossBlastPending: false, // 击落 BOSS 的那发「S 级」清屏还没结算
    bossId: 0,
    bossType: '', // 场上这一场的类型（snow / twin / rock / burst，双 BOSS 第二只是 blood）
    lastBossType: '', // 上一场随机到的类型，用来避免连着两场同一个
    nextBossType: '', // 预警时就抽好，横幅能提前报出是哪一类
    bossDouble: false, // 这一场是双 BOSS（第 3、6、9… 场）
    pendingBossKey: '', // 双 BOSS 的第二只（血鬼）还没落地
    pendingBossAt: 0, // 血鬼降临的时间点
    silence: false, // 双生的蓝沉默：场上禁放大招
    nextBossAt: (m.bossEvery || BOSS_EVERY_MS) / 1000,
    nextBossHp: m.bossBase || BOSS_BASE_HP,
    bossWarned: false, // 这一轮的 15 秒预警已经发过了
    // 第十八版：开局强化卡（突击 1 张 / 炼狱 2 张 / 巡航 0 张）
    // 开局先弹一次三选一，选到的填进 startCards，见 beginStartPick / chooseReward
    startCards: [],
    startCardMax: m.startCards || 0,
    startPick: false,
    // 第十九版：无尽模式标记（关卡无上限 / 无连击 / 单 BOSS / 不给三选一）
    endless: !!m.endless,
    over: false,
    reason: '',
  };
  // 第十九版：无尽开局 —— 限次强化卡一次拿满、直接挂 1000 连击、环境锁「无尽里地狱」、
  // 第一只 BOSS 的类型也先抽好（预警横幅能报名字）
  if (state.endless) {
    // 第二十版：主机火力（7 级 / 8 条）与僚机火力（4 级）开局就是满级，P / T 吃到直接折分
    state.ship.mainLv = MAX_MAIN_LV;
    state.ship.wingLv = MAX_WING_LV;
    state.combo = ENDLESS_COMBO;
    state.maxCombo = ENDLESS_COMBO;
    state.comboTier = comboTierOf(ENDLESS_COMBO);
    state.env = ENDLESS_ENV;
    state.envCount = 1;
    state.envDef = null;
    state.envTimes = {};
    state.envTimes[ENDLESS_ENV] = 1;
    autoTakeLimited(state);
    state.nextBossType = pickBossType(state);
    // 第二十版：无尽开局就挂 1000 连击，所以流派也在一进对局时就选（页面弹二选一）
    // 第二十一版：无尽一开始就是 1000 档，schoolPickTier 记成 4，之后不会因为升档再弹
    beginSchoolPick(state);
  }
  return state;
}

// 第十九版：无尽开局把所有「有次数上限」的强化卡一次拿满（无限叠的 u_dmg / u_shield / u_bomb 不给）。
// 走的是和 chooseReward 同一条 applyReward，顺便把 taken 记上，属性面板能回查。
function autoTakeLimited(state) {
  const list = REWARDS.universal.concat(REWARDS[state.fighter] || []);
  const got = [];
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (r.max === undefined) continue;
    for (let n = 0; n < r.max; n++) {
      state.up.taken[r.id] = (state.up.taken[r.id] || 0) + 1;
      applyReward(state, r.id);
      got.push(r.id);
    }
  }
  state.autoCards = got;
  return got;
}

// ---------- 飞行与开火 ----------

// 全屏移动：x、y 都跟手，留一点边距别让机体被裁掉
function moveTo(state, x, y) {
  if (!state || state.over) return;
  const s = state.ship;
  const nx = Number(x);
  const hasY = typeof y === 'number' && isFinite(y);
  if (isFinite(nx)) s.x = clamp(nx, s.w / 2 + 5, state.W - s.w / 2 - 5);
  if (hasY) s.y = clamp(y, s.h / 2 + 8, state.H - s.h / 2 - 6);
}

function mainLvOf(state) {
  return state && state.ship ? state.ship.mainLv : 1;
}

function mainRateOf(state) {
  const f = fighterOf(state && state.fighter);
  return f.main.rate;
}

// ---------- 大招 ----------

function ultOf(state) {
  return ULT_TABLE[(state && state.fighter) || 'A'] || ULT_TABLE.A;
}

function ultMax(state) {
  const bonus = (state && state.ultMaxBonus) || 0;
  const up = (state && state.up) || {};
  // 第二十一版：歼灭不再加大招上限；无尽的大招上限比正常模式多 5 个（双 BOSS 攒的 bonus 照样叠在上面）
  const endless = isEndless(state) ? ENDLESS_ULT_BONUS : 0;
  return ultOf(state).max + bonus + (up.ultMax || 0) + endless;
}

// 第十四版：立刻补一个大招（击败 BOSS 的奖励；已经满了就不叠，也不折分）
function grantUlt(state, events) {
  if (!state) return false;
  const max = ultMax(state);
  if ((state.ultCharges || 0) >= max) return false;
  state.ultCharges = (state.ultCharges || 0) + 1;
  (events || []).push({ type: 'ultCharge', charges: state.ultCharges, max: max, boss: true });
  return true;
}

// 第十四版：打完一场双 BOSS（血鬼倒下），大招上限永久 +1
function growUltMax(state, events) {
  state.ultMaxBonus = (state.ultMaxBonus || 0) + 1;
  const max = ultMax(state);
  (events || []).push({ type: 'ultMaxUp', max: max, bonus: state.ultMaxBonus });
  return max;
}

// 第十四版：当前是不是第 16 关（最终决战）
function isFinalStage(state) {
  // 第十九版：无尽永远进不了最终决战（没有通关这回事）
  if (isEndless(state)) return false;
  return !!state && (state.bossRound || 0) >= BOSS_STAGES - 1;
}

// 关卡号：打完 N 场就是第 N+1 关（普通模式封顶 16，无尽没有上限）
function stageOf(state) {
  if (!state) return 1;
  if (isEndless(state)) return Math.max(1, Math.round((state.bossRound || 0) + 1));
  return clamp((state.bossRound || 0) + 1, 1, BOSS_STAGES);
}

// 最终决战的出场顺序：雪帝/双生/陨神/爆裂 随机排，血鬼收尾
function finalQueue(state) {
  const random = (state && state.rng) || Math.random;
  const list = ['snow', 'twin', 'rock', 'burst'];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  list.push('blood');
  return list;
}

// 攒一个要打掉几架（B/A 的强化会把它压低，最低 5 架）
// 第十七版：突击 +5 架、炼狱 +10 架（state.ultAdd，见 newGame）
function ultNeed(state) {
  const up = state && state.up ? state.up : { ultKills: 0 };
  const modeUp = (state && state.ultAdd) || 0;
  // 干沙漠：基础需求上多 10 架（强化卡的 -5 照旧先减）
  return Math.max(5, ultOf(state).kills - (up.ultKills || 0) + envNeedBonus(state) + modeUp);
}

function ultDurMs(state) {
  const up = state && state.up ? state.up : { ultDur: 0 };
  // 第二十版：流派再给一段（歼灭 +2 秒 / 无限 · 天雨 +4 秒）
  return ultOf(state).ms + (up.ultDur || 0) * 1000 + schoolUltMs(state);
}

function ultActive(state) {
  return !!state && state.ultUntil > state.time;
}

function ultLeft(state) {
  if (!ultActive(state)) return 0;
  return state.ultUntil - state.time;
}

// 大招按钮上的能量条：pct 是 0~1 的进度，mode 区分三种画法
// charge = 这一格攒了多少；full = 存量已满；active = 正在放大招（走剩余时间）
function ultProgress(state) {
  if (!state) return { pct: 0, mode: 'charge' };
  if (ultActive(state)) {
    const total = ultDurMs(state) / 1000;
    return { pct: total > 0 ? clamp(ultLeft(state) / total, 0, 1) : 0, mode: 'active' };
  }
  if ((state.ultCharges || 0) >= ultMax(state)) return { pct: 1, mode: 'full' };
  const need = ultNeed(state);
  const got = Math.max(0, state.ultKills || 0);
  return { pct: need > 0 ? clamp(got / need, 0, 1) : 0, mode: 'charge' };
}

// A 的大招：主机、僚机射速都翻 3 倍；C 的大招：射速翻 1 倍
// 第十七版：C 在 500 连击时「基础间隔」-0.05 秒，这个减法是算完强化后的底子；
//   开大招时是在这个最终底子上翻倍（先减 50ms，再 ÷2），不是「翻倍后再减」
function mainRateNow(state) {
  const up = (state && state.up) || { mainRate: 0 };
  let base = mainRateOf(state) - (up.mainRate || 0);
  if (state && state.fighter === 'C' && comboTierOf(state.combo) >= 3) base -= COMBO_C_RATE_CUT;
  if (base < MAIN_RATE_MIN) base = MAIN_RATE_MIN;
  if (ultActive(state)) {
    if (state.fighter === 'A') return base / 3;
    // 第十版修订：铁壁期间射速直接翻倍（在含连击的最终基础上翻倍）
    if (state.fighter === 'C') return base / 2;
  }
  return base;
}

// C 的大招期间：主机与僚机改成穿透，也不再吃弹
function ultPierce(state) {
  return ultActive(state) && state.fighter === 'C';
}

// 释放一个大招：清一个充能，按战机开效果
function useUlt(state) {
  const events = [];
  if (!state || state.over) return events;
  if (state.rewardPending) return events;
  // 双生的蓝沉默：只要它活着，大招就按不出去
  if (state.silence) return events;
  if (ultActive(state)) return events;
  if (!state.ultCharges) return events;
  const t = ultOf(state);
  state.ultCharges -= 1;
  state.ultUsed += 1;
  const ms = ultDurMs(state);
  state.ultUntil = state.time + ms / 1000;
  state.ultTick = ULT_TICK; // 0.1 秒后结算第一跳
  // C：护盾直接盖到这次大招结束
  if (state.fighter === 'C') {
    state.ship.shieldUntil = Math.max(state.ship.shieldUntil, state.ultUntil);
  }
  // 第十七版：四架战机开大瞬间都白送一次全屏清弹（等于没有伤害的 S 道具）
  // （A 从第十版就有；B/C/D 现在补上）
  {
    const cleared = state.ebullets.length;
    state.ebullets.length = 0;
    events.push({ type: 'ultClear', killed: cleared, ms: ms });
  }
  events.push({ type: 'ult', kind: t.key, name: t.name, ms: ms, charges: state.ultCharges });
  return events;
}

// 击落一架敌机累加充能（陨石不算）
// 干沙漠环境下每次只加半格，等于攒大招要击落双倍的敌机
function addUltKill(state, events) {
  const max = ultMax(state);
  if (state.ultCharges >= max) return;
  const need = ultNeed(state);
  state.ultKills += 1;
  while (state.ultKills >= need && state.ultCharges < max) {
    state.ultKills -= need;
    state.ultCharges += 1;
    (events || []).push({ type: 'ultCharge', charges: state.ultCharges, max: max });
  }
}

// B 巨炮的判定半宽：第十七版改成 1/4 屏宽（半宽 W/8），500 连击扩到 1/3（W/6）
// 判定逻辑与绘制（def.js drawUltBeam）都读这一份，免得两边画出不同的宽度
function beamHalfW(state) {
  const W = (state && state.W) || WORLD_W;
  const combo = state && comboTierOf(state.combo) >= 3;
  return W / (combo ? ULT_BEAM_HALF_DIV_COMBO : ULT_BEAM_HALF_DIV);
}

// B 巨炮：以机身中线为轴，左右各 half 扫到就挨打
function ultBeamHit(state, events) {
  const half = beamHalfW(state);
  const dmg = ULT_BEAM_DMG + (state.up.beamDmg || 0) + (comboTierOf(state.combo) >= 3 ? COMBO_B_BEAM_DMG : 0) + schoolBeamDmg(state);
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    if (Math.abs(e.x - state.ship.x) > half + e.w / 2) continue;
    if (damageEnemy(state, e, dmg, events, state.ship.x, 'ult')) state.enemies.splice(i, 1);
  }
}

// D 弹雨：全屏每个目标一起掉血
function ultRainHit(state, events) {
  const dmg = ULT_RAIN_DMG + (state.up.rainDmg || 0) + schoolRainDmg(state);
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    if (damageEnemy(state, e, dmg, events, undefined, 'ult')) state.enemies.splice(i, 1);
  }
}

function tickUlt(state, dt, events) {
  if (!ultActive(state)) return;
  const kind = state.fighter;
  if (kind !== 'B' && kind !== 'D') return;
  state.ultTick -= dt;
  while (state.ultTick <= 0) {
    state.ultTick += ULT_TICK;
    if (state.rewardPending) break;
    if (kind === 'B') ultBeamHit(state, events);
    else ultRainHit(state, events);
  }
}

function spreadDegOf(lv) {
  const level = clamp(Math.round(lv || 1), 1, MAX_MAIN_LV);
  const pat = SPREAD_PATTERN[level];
  let mx = 0;
  for (let i = 0; i < pat.length; i++) mx = Math.max(mx, Math.abs(pat[i].deg || 0));
  return mx;
}

// 主机开火：几级就几条弹道，一起打出去
function shoot(state) {
  const s = state.ship;
  const f = fighterOf(state.fighter);
  const lv = clamp(Math.round(s.mainLv || 1), 1, MAX_MAIN_LV);
  const pat = mainPattern(state.fighter, lv, ultActive(state) && state.fighter === 'C' ? C_ULT_GAP_CUT : 0);
  const nose = s.y - s.h / 2 + 2;
  const mid = (pat.length - 1) / 2;
  const pierce = !!f.main.pierce || ultPierce(state);
  const eat = !!f.main.eat && !ultPierce(state);
  const ult = ultActive(state);
  const base = f.main.dmg || BULLET_DMG; // A 单发 12（第十版），其余 10
  // 100 连击的增益：主机子弹伤害 +2（只加主机，僚机不算）；第二十版的流派再 +4
  const dmg = base + (state.up.mainDmg || 0) + (comboTierOf(state.combo) >= 1 ? COMBO_MAIN_DMG : 0) + schoolMainDmg(state);
  // 第二十版：穿透不再递减 —— B 的「穿透」流派一直生效；C 的「无限」只在铁壁期间生效
  const noFall = isSchool(state, 'b_pierce') || (isSchool(state, 'c_endless') && ult);
  for (let i = 0; i < pat.length; i++) {
    const p = pat[i];
    const rad = ((p.deg || 0) * Math.PI) / 180;
    // 一轮里两侧的弹道各比中间晚一两像素出膛，看着像「中间稍微突出」
    // 减 0.5 是为了让最靠近中线的一对不吃延迟（偶数条时中间两条齐平）
    const lag = Math.max(0, Math.abs(i - mid) - 0.5) * STAGGER_Y;
    state.bullets.push({
      x: s.x + (p.dx || 0),
      y: nose + (p.dy || 0) + lag,
      vx: Math.sin(rad) * BULLET_SPEED,
      vy: -Math.cos(rad) * BULLET_SPEED,
      r: 2.6,
      dmg: dmg,
      pierce: pierce,
      main: true, // 主机弹：穿透时伤害逐次 -2（第十一版）
      noFall: noFall, // 第二十版：流派免除穿透衰减
      eat: eat,
      guard: false,
      big: false,
      ult: ult,
      src: ult && state.fighter === 'A' ? 'ult' : 'gun', // A 超载期间的主机弹算大招伤害
      orb: !!f.main.spread, // D 走扇弹，弹丸画成短圆弹（长条会糊成一条）
      style: f.mainStyle || 'needle', // A 光针 / B 长枪刃 / C 钝头厚弹 / D 圆弹
      color: f.mainColor,
      soft: f.mainSoft,
      hit: null,
    });
  }
  return pat.length;
}

// 火力 / 技能道具共用：已经到上限还吃到，统一折分
function addDropScore(state, kind, events) {
  state.score += FULL_SCORE;
  events.push({ type: 'drop', kind: kind, full: true, score: FULL_SCORE });
}

// P：主机火力 +1 级
function addMainPower(state, events) {
  const s = state.ship;
  if (s.mainLv >= MAX_MAIN_LV) {
    addDropScore(state, 'P', events);
    return;
  }
  s.mainLv += 1;
  events.push({ type: 'drop', kind: 'P', full: false, lv: s.mainLv, lvMax: MAX_MAIN_LV });
}

// T：僚机火力 +1 级
function addWingPower(state, events) {
  const s = state.ship;
  if (s.wingLv >= MAX_WING_LV) {
    addDropScore(state, 'T', events);
    return;
  }
  s.wingLv += 1;
  events.push({ type: 'drop', kind: 'T', full: false, lv: s.wingLv, lvMax: MAX_WING_LV });
}

// H 护盾：拾取即生效，直接把护盾刷新成满 5 秒（已经满了就折分）
function shieldNow(state, events) {
  const list = events || [];
  const s = state.ship;
  const shieldMs = shieldMsOf(state);
  if (shieldLeft(state) >= shieldMs / 1000 - SHIELD_FULL_TOL) {
    addDropScore(state, 'H', list);
    return { full: true, ms: 0 };
  }
  s.shieldUntil = state.time + shieldMs / 1000;
  list.push({ type: 'drop', kind: 'H', shield: shieldMs, auto: true });
  return { full: false, ms: shieldMs };
}

// S 清屏：拾取即放，敌弹全清，敌机（含 Boss、陨石）各吃 200 伤害
function bombNow(state, events) {
  const list = events || [];
  const dmg = BOMB_DMG + (state.up.bombDmg || 0);
  list.push({ type: 'bomb', cleared: state.ebullets.length, dmg: dmg });
  state.ebullets.length = 0;
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    if (damageEnemy(state, e, dmg, list, undefined, 'bomb')) state.enemies.splice(i, 1);
  }
  list.push({ type: 'drop', kind: 'S', auto: true });
  return list;
}

function shipAlive(state) {
  return !!state && state.ship.hp > 0;
}

// 击落 BOSS 的白送清屏：敌弹全清 + 全场吃一遍「S 级」伤害
// （不停在 damageEnemy 里当场结算，是因为那时候 BOSS 还挂在 enemies 里，
//   外层正在从后往前遍历，乱删会把别的敌机漏掉；统一由 step 末尾收尾）
function bossBlast(state, events) {
  const list = events || [];
  const up = state.up || {};
  const dmg = BOMB_DMG + (up.bombDmg || 0);
  const cleared = state.ebullets.length;
  state.ebullets.length = 0;
  list.push({ type: 'bossBlast', cleared: cleared, dmg: dmg });
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    if (e.boss) continue; // 刚被打掉的 BOSS 已经结算过，别再算一次
    if (damageEnemy(state, e, dmg, list, undefined, 'bomb')) state.enemies.splice(i, 1);
  }
  return cleared;
}

function isInvuln(state) {
  return !state || state.time < state.ship.invulnUntil || state.time < state.ship.shieldUntil;
}

// 现在 H 的护盾有多长（强化卡「护盾 +1 秒」会加长）
function shieldMsOf(state) {
  const up = state && state.up ? state.up : null;
  return SHIELD_MS + (up ? up.shieldMs || 0 : 0);
}

// 道具护盾和「受伤自动护盾」都算，取剩余更久的那个
function shieldLeft(state) {
  if (!state) return 0;
  const s = state.ship;
  const until = Math.max(s.shieldUntil || 0, s.invulnUntil || 0);
  const left = until - state.time;
  return left > 0 ? left : 0;
}

// ---------- 僚机 ----------

function wingOf(state) {
  const s = state && state.ship;
  if (!s || !s.wing) return { wing: '', name: '', lv: 0, short: '' };
  const def = wingDef(s.wing);
  return { wing: def.key, name: def.name, lv: s.wingLv || 1, short: def.short };
}

function wingInterval(kind, lv) {
  const w = WINGS[kind];
  if (!w) return 0;
  if (typeof w.ms === 'number') return w.ms;
  return w.ms[clamp(lv || 1, 1, MAX_WING_LV)] || w.ms[1];
}

function wingDamage(kind, lv) {
  const w = WINGS[kind];
  if (!w) return 0;
  if (typeof w.dmg === 'number') return w.dmg;
  return w.dmg[clamp(lv || 1, 1, MAX_WING_LV)] || w.dmg[1];
}

// 500 连击：C 的防爆弹每枚 +20 伤（A/B 分别走单体双倍 / 歼星加伤，不在这里）
function wingComboBonus(state, kind) {
  if (comboTierOf(state.combo) < 3) return 0;
  return COMBO_WING_DMG[kind] || 0;
}

function wingCount(kind, lv) {
  const w = WINGS[kind];
  if (!w) return 0;
  if (typeof w.n === 'number') return w.n;
  return w.n[clamp(lv || 1, 1, MAX_WING_LV)] || w.n[1];
}

// 激光每级那几条光柱的横坐标（相对机身中线），相隔 gap
function laserOffsets(lv) {
  const w = WINGS.laser;
  const n = wingCount('laser', lv);
  const list = [];
  for (let i = 0; i < n; i++) list.push((i - (n - 1) / 2) * w.gap);
  return list;
}

// 第十八版：跟踪弹不追「打不动」的目标 —— 盾机开盾期间、BOSS 石化 / 变形期间都免伤
function untouchableEnemy(e, state) {
  if (!e || e.hp <= 0) return true;
  if (e.shieldOn) return true;
  if (e.boss) {
    const t = state ? state.time : 0;
    if ((e.petrifyUntil || 0) > t) return true;
    if ((e.morphUntil || 0) > t) return true;
  }
  return false;
}

// skipUntouchable = true 时跳过无敌目标（只有跟踪弹这么索敌；
// 激光 / 歼星 / 弹雨仍然是「扫到就打」，打无敌目标只会冒火花）
function nearestEnemy(state, x, y, skipUntouchable) {
  let best = null;
  let bestD = 0;
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (skipUntouchable && untouchableEnemy(e, state)) continue;
    const dx = e.x - x;
    const dy = e.y - y;
    const d = dx * dx + dy * dy;
    if (!best || d < bestD) {
      best = e;
      bestD = d;
    }
  }
  return best;
}

// 激光：竖直光柱，打穿前方同一条线上的所有目标
function fireLaser(state, lv, events) {
  const s = state.ship;
  const w = WINGS.laser;
  const offs = laserOffsets(lv);
  const dmg = wingDamage('laser', lv) + (state.up.laserDmg || 0) + schoolLaserDmg(state);
  const y0 = s.y - s.h / 2;
  const life = w.life;
  for (let i = 0; i < offs.length; i++) {
    const x = clamp(s.x + offs[i], 6, state.W - 6);
    const hit = {};
    for (let k = state.enemies.length - 1; k >= 0; k--) {
      const e = state.enemies[k];
      if (e.y > y0 + 2) continue; // 只打前方的
      if (Math.abs(x - e.x) > e.w / 2 + 3) continue;
      hit[e.id] = 1;
      if (damageEnemy(state, e, dmg, events, x)) state.enemies.splice(k, 1);
    }
    state.beams.push({ x: x, y: y0, life: life, max: life, lv: lv, dmg: dmg, hit: hit });
  }
  events.push({ type: 'wing', kind: 'laser', lv: lv, beams: offs.length, dmg: dmg, life: life });
}

// 跟踪弹：每轮 N 枚，先向两侧铺开再各自拐向最近的目标
function fireHoming(state, lv) {
  const s = state.ship;
  const w = WINGS.homing;
  // 强化卡「跟踪弹 +2 枚」直接加在这一轮里
  const n = wingCount('homing', lv) + (state.up.wingExtra || 0);
  const nose = s.y - s.h / 2 + 2;
  const target = nearestEnemy(state, s.x, nose, true); // 第十八版：不锁定无敌目标
  const ult = ultActive(state);
  // 第十八版：默认 30px 爆炸圈（开不开大一样），500 连击扩到 35px；
  // 500 连击时如果圈里只有 1 个目标，这发导弹造成 2 倍伤害。
  // 第二十版：扩散流派盖过连击档 —— 45px、单体 3 倍；暴力流派则是每枚 +20 伤。
  const comboMax = comboTierOf(state.combo) >= 3;
  const spread = isSchool(state, 'a_spread');
  const splash = spread ? SCHOOL_A_SPLASH : comboMax ? COMBO_A_SPLASH : HOMING_SPLASH;
  const soloMul = spread ? SCHOOL_A_SOLO_MUL : comboMax ? COMBO_A_SOLO_MUL : 1;
  const dmg = w.dmg + (state.up.homingDmg || 0) + schoolHomingDmg(state);
  for (let i = 0; i < n; i++) {
    // 左右交替：i 偶数走左机翼、奇数走右机翼，同侧多枚再依次往外挪
    const side = i % 2 === 0 ? -1 : 1;
    const rank = Math.floor(i / 2);
    const a = side * (0.05 + rank * 0.09);
    state.missiles.push({
      x: s.x + side * w.off + side * rank * 2.4,
      y: nose - rank * 5,
      vx: Math.sin(a) * w.speed,
      vy: -Math.cos(a) * w.speed,
      target: target ? target.id : 0,
      t: 0,
      dmg: dmg,
      r: 3,
      ult: ult,
      splash: splash,
      soloMul: soloMul, // 500 连击：圈里只有 1 个目标时这发 ×2
    });
  }
  return n;
}

// 防爆弹：4 枚横向并排（间隔 16px），碰到小型敌弹直接吃掉，自己继续飞（第十六版）
function fireGuard(state, lv) {
  const s = state.ship;
  const w = WINGS.guard;
  const y = s.y - s.h / 2 + 2;
  const dmg = wingDamage('guard', lv) + wingComboBonus(state, 'guard');
  const count = w.n + (state.up.guardN || 0); // 强化卡「防爆弹 +1 枚」（第二十一版起坚固不再加数量）
  const pierce = ultPierce(state);
  const ult = ultActive(state);
  // 第二十二版：坚固的防爆弹有 50% 概率吞掉大型敌弹（掷骰在 eatEnemyBullets 里，只掷一次）
  const bigEat = isSchool(state, 'c_solid');
  // 第十八版：C 大招期间四枚并拢（16 → 14px），扫过的缝更窄、伤害更集中
  const gap = ult ? GUARD_GAP_ULT : w.gap;
  let n = 0;
  for (let i = 0; i < count; i++) {
    const dx = (i - (count - 1) / 2) * gap;
    state.bullets.push({
      x: s.x + dx,
      y: y,
      vx: 0,
      vy: -w.speed,
      r: 3.4,
      dmg: dmg,
      absorb: 0, // 第十六版：吞一颗小弹，这一枚 +20 伤
      pierce: pierce, // C 的大招期间改成穿透，不再吃弹
      eat: !pierce,
      bigEat: bigEat && !pierce,
      guard: true,
      big: false,
      ult: ult,
      hit: null,
    });
    n += 1;
  }
  return n;
}

// 大散弹：左右两个炮口各两颗，每口 -4 度、+4 度
// 第十八版：500 连击时变成 3 连爆炸（落点之后再接两个圆，圆心压在上一圈边上，三圈都是全额伤害）
function fireShot(state, lv) {
  const s = state.ship;
  const w = WINGS.shot;
  const y = s.y - s.h / 2 + 2;
  const dmg = wingDamage('shot', lv);
  // 第二十版：连击流派 —— 4 连爆、爆炸半径 25px（500 档的 3 连爆被盖过）
  const chainMax = isSchool(state, 'd_chain');
  const chain = chainMax ? SCHOOL_D_CHAIN : comboTierOf(state.combo) >= 3 ? COMBO_D_CHAIN : 1;
  const splash = chainMax ? SCHOOL_D_SPLASH : WINGS.shot.splash;
  let n = 0;
  for (let k = 0; k < w.sides.length; k++) {
    const x = s.x + w.sides[k] * w.offs;
    for (let i = 0; i < w.deg.length; i++) {
      const a = (w.deg[i] * Math.PI) / 180;
      state.bullets.push({
        x: x,
        y: y,
        vx: Math.sin(a) * BULLET_SPEED * 0.8,
        vy: -Math.cos(a) * BULLET_SPEED * 0.8,
        r: 4.4,
        dmg: dmg,
        splash: splash, // 第十六版：落点炸开 20px 的圆；连击流派 24px
        chain: chain, // 第十八版：连爆炸（1 = 只炸一下，3 = 三圈咬合，全额伤害）
        pierce: false,
        eat: false,
        guard: false,
        big: true,
        ult: ultActive(state),
        hit: null,
      });
      n += 1;
    }
  }
  return n;
}

// 僚机这一轮的间隔：强化卡只减「基础间隔」，压一次下限后，大招再拿最终基础间隔做乘法
function wingMsNow(state) {
  const s = state.ship;
  let ms = wingInterval(s.wing, s.wingLv || 1);
  const up = state.up || {};
  if (s.wing === 'laser') ms -= up.laserMs || 0;
  else if (s.wing === 'guard') ms -= up.guardMs || 0;
  else if (s.wing === 'shot') ms -= up.shotMs || 0;
  ms = Math.max(300, ms); // 别被叠成 0
  if (ultActive(state)) {
    if (state.fighter === 'A') ms /= 3;
    else if (state.fighter === 'C') ms /= 2;
  }
  return ms;
}

function tickWing(state, dt, events) {
  const s = state.ship;
  if (!s.wing) return;
  s.wingCd = (s.wingCd || 0) - dt;
  if (s.wingCd > 1e-6) return;
  const lv = clamp(s.wingLv || 1, 1, MAX_WING_LV);
  if (s.wing === 'laser') {
    fireLaser(state, lv, events);
  } else if (s.wing === 'homing') {
    events.push({ type: 'wing', kind: 'homing', lv: lv, n: fireHoming(state, lv) });
  } else if (s.wing === 'guard') {
    events.push({ type: 'wing', kind: 'guard', lv: lv, n: fireGuard(state, lv), dmg: wingDamage('guard', lv) });
  } else if (s.wing === 'shot') {
    events.push({ type: 'wing', kind: 'shot', lv: lv, n: fireShot(state, lv), dmg: wingDamage('shot', lv) });
  }
  s.wingCd = wingMsNow(state) / 1000;
}

// 跟踪弹每帧：限速转向 + 命中判定
function tickMissiles(state, dt, events) {
  const w = WINGS.homing;
  for (let i = state.missiles.length - 1; i >= 0; i--) {
    const m = state.missiles[i];
    m.t += dt;
    let target = null;
    for (let k = 0; k < state.enemies.length; k++) {
      if (state.enemies[k].id === m.target) {
        target = state.enemies[k];
        break;
      }
    }
    // 第十八版：目标如果进入无敌（盾机开盾 / BOSS 石化变形），立刻改锁别的目标
    if (target && untouchableEnemy(target, state)) target = null;
    if (!target) target = nearestEnemy(state, m.x, m.y, true);
    m.target = target ? target.id : 0;

    let cur = Math.atan2(m.vy, m.vx);
    const want = target ? Math.atan2(target.y - m.y, target.x - m.x) : -Math.PI / 2;
    let diff = want - cur;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const maxTurn = w.turn * dt;
    cur += clamp(diff, -maxTurn, maxTurn);
    m.vx = Math.cos(cur) * w.speed;
    m.vy = Math.sin(cur) * w.speed;
    m.x += m.vx * dt;
    m.y += m.vy * dt;

    let hit = false;
    for (let k = state.enemies.length - 1; k >= 0; k--) {
      const e = state.enemies[k];
      if (Math.abs(m.x - e.x) > e.w / 2 + m.r) continue;
      if (Math.abs(m.y - e.y) > e.h / 2 + m.r) continue;
      // 第十八版：1000 连击时，爆炸圈里只有这 1 个目标 → 这发导弹 2 倍伤害
      const hot = (m.soloMul || 1) > 1;
      const solo = hot && countInCircle(state, m.x, m.y, m.splash) <= 1;
      const dealt = solo ? m.dmg * (m.soloMul || 1) : m.dmg;
      const dead = damageEnemy(state, e, dealt, events, m.x);
      if (dead) state.enemies.splice(k, 1);
      // 第十版修订：跟踪弹命中后炸开（第十八版起默认 30px，1000 连击 40px）
      if (m.splash) {
        // 画法跟普通 30px 圈一致，颜色单独走：千连用金红，平时淡粉
        const ringColor = hot ? COMBO_A_RING : 'rgba(251, 113, 133,';
        if (solo) burst(state, m.x, m.y, m.splash, ringColor, hot); // 已按 2 倍结算，这里只画圈
        else splashHit(state, m.x, m.y, m.splash, m.dmg, e.id, ringColor, events, 'gun', hot);
      }
      hit = true;
      break;
    }
    if (hit || m.t > w.life || m.y < -20 || m.x < -20 || m.x > state.W + 20) {
      state.missiles.splice(i, 1);
    }
  }
}

function tickBeams(state, dt, events) {
  const list = events || [];
  for (let i = state.beams.length - 1; i >= 0; i--) {
    const b = state.beams[i];
    b.life -= dt;
    if (b.life <= 0) {
      state.beams.splice(i, 1);
      continue;
    }
    if (!b.dmg) continue;
    // 光柱还亮着：之后飞进这一列的敌机也挨一下（同一根光柱对同一架只算一次）
    b.hit = b.hit || {};
    for (let k = state.enemies.length - 1; k >= 0; k--) {
      const e = state.enemies[k];
      if (b.hit[e.id]) continue;
      if (e.y > b.y + 2) continue;
      if (Math.abs(b.x - e.x) > e.w / 2 + 3) continue;
      b.hit[e.id] = 1;
      if (damageEnemy(state, e, b.dmg, list, b.x)) state.enemies.splice(k, 1);
    }
  }
}

// ---------- 属性面板用的一份当前数值 ----------
// 主机 / 僚机的射速、伤害、弹道，大招存量与充能，以及本局拿到的强化（按选了几次分组）
function statsOf(state) {
  if (!state || !state.ship) return null;
  const f = fighterOf(state.fighter);
  const s = state.ship;
  const up = state.up || {};
  const lv = clamp(Math.round(s.mainLv || 1), 1, MAX_MAIN_LV);
  const wlv = clamp(Math.round(s.wingLv || 1), 1, MAX_WING_LV);
  const pat = mainPattern(state.fighter, lv);
  const w = wingDef(s.wing);
  const ult = ultOf(state);
  const env = envOf(state);
  const bonus = [];
  const taken = up.taken || {};
  Object.keys(taken).forEach(function (id) {
    const def = rewardById(id);
    if (def) bonus.push({ id: id, name: def.name, count: taken[id] });
  });
  return {
    fighter: f.key,
    fighterName: f.name,
    role: f.role,
    mainLv: lv,
    mainRate: mainRateNow(state),
    mainDmg:
      (f.main.dmg || BULLET_DMG) +
      (up.mainDmg || 0) +
      (comboTierOf(state.combo) >= 1 ? COMBO_MAIN_DMG : 0) +
      schoolMainDmg(state),
    combo: state.combo || 0,
    maxCombo: state.maxCombo || 0,
    comboTier: comboTierOf(state.combo),
    stage: stageOf(state), // 第十四版：当前关卡（普通 1~16；无尽没有上限）
    stageMax: isEndless(state) ? 0 : BOSS_STAGES,
    endless: isEndless(state),
    cleared: !!state.cleared,
    finalStage: isFinalStage(state),
    lanes: pat.length,
    gap: f.main.spread ? 0 : Math.max(1, f.main.gap - (ultPierce(state) ? C_ULT_GAP_CUT : 0)),
    pierce: !!f.main.pierce || ultPierce(state),
    eat: !!f.main.eat && !ultPierce(state),
    wing: w.key,
    wingName: w.name,
    wingLv: wlv,
    wingMs: wingMsNow(state),
    wingDmg:
      wingDamage(w.key, wlv) +
      (w.key === 'homing' ? (up.homingDmg || 0) + schoolHomingDmg(state) : 0) +
      (w.key === 'laser' ? (up.laserDmg || 0) + schoolLaserDmg(state) : 0) +
      wingComboBonus(state, w.key),
    wingCount:
      wingCount(w.key, wlv) +
      (w.key === 'homing' ? up.wingExtra || 0 : w.key === 'guard' ? up.guardN || 0 : 0),
    wingSplash:
      w.key === 'shot'
        ? isSchool(state, 'd_chain')
          ? SCHOOL_D_SPLASH
          : WINGS.shot.splash
        : w.key === 'homing'
          ? isSchool(state, 'a_spread')
            ? SCHOOL_A_SPLASH
            : comboTierOf(state.combo) >= 3
              ? COMBO_A_SPLASH
              : HOMING_SPLASH
          : 0,
    wingSoloMul: w.key === 'homing' ? (isSchool(state, 'a_spread') ? SCHOOL_A_SOLO_MUL : comboTierOf(state.combo) >= 3 ? COMBO_A_SOLO_MUL : 1) : 1,
    wingChain: w.key === 'shot' ? (isSchool(state, 'd_chain') ? SCHOOL_D_CHAIN : comboTierOf(state.combo) >= 3 ? COMBO_D_CHAIN : 1) : 1,
    beamHalf: beamHalfW(state),
    beamDmg: ULT_BEAM_DMG + (up.beamDmg || 0) + (comboTierOf(state.combo) >= 3 ? COMBO_B_BEAM_DMG : 0) + schoolBeamDmg(state),
    rainDmg: ULT_RAIN_DMG + (up.rainDmg || 0) + schoolRainDmg(state),
    guardAbsorb: guardAbsorbOf(state),
    school: schoolOf(state)
      ? { id: state.school, name: schoolOf(state).name, short: schoolOf(state).short, desc: schoolOf(state).desc }
      : null,
    ultName: ult.name,
    ultCharges: state.ultCharges || 0,
    ultMax: ultMax(state),
    ultNeed: ultNeed(state),
    // 面板显示的真实需求（已经把干沙漠的 +10 算进去，和 ultNeed 一致）
    ultNeedShown: ultNeed(state),
    ultMs: ultDurMs(state),
    env: env ? { key: env.key, name: env.name, desc: envDescOf(state) } : null,
    envName: env ? env.name : '',
    envDesc: env ? envDescOf(state) : '',
    envStack: env ? envStackOf(state) : 0,
    // 里地狱：四种环境各自在本局出现过几次（面板用它说明「等级之和」怎么来的）
    // 无尽里地狱固定四种都 4 级，所以次数直接写 4（面板照样按「×4」显示）
    hellStacks:
      env && (env.key === 'hell' || env.key === ENDLESS_ENV)
        ? ENV_ORDER.map(function (k) {
            const times = env.key === ENDLESS_ENV ? ENV_TIMES_MAX_UI : envTimesOf(state, k);
            return { key: k, name: ENV_TABLE[k].name, times: times, stack: Math.max(0, times - 1) };
          })
        : null,
    bonus: bonus,
  };
}

// ---------- 生成 ----------

function spawnEnemy(state, type, x) {
  const def = ENEMY_TYPES[type] || ENEMY_TYPES[1];
  const random = state.rng;
  // 第十八版：先叠「基础 + 关卡加血（每场双 BOSS 关 +10）+ 环境加血」，最后再乘难度系数
  // （巡航 ×1 / 突击 ×1.2 / 炼狱 ×1.5）。BOSS 不吃这套，它的血量由 bossHpIn() 单独算。
  const envAdd = def.boss ? 0 : envHpBonus(state);
  const addRaw = def.boss ? 0 : envAdd + stageHpBonus(state);
  const hp = def.boss ? def.hp : Math.round((def.hp + addRaw) * (state.hpMul || 1));
  const e = {
    id: state.nextId++,
    type: def.key,
    level: def.boss ? 8 : def.key,
    boss: !!def.boss,
    rock: false,
    special: !!def.special,
    x: x,
    baseX: x,
    y: -def.h / 2 - 8,
    w: def.w,
    h: def.h,
    hp: hp,
    maxHp: hp,
    envHp: envAdd, // 已经吃到的环境加血，换环境时按差额补
    baseRaw: def.hp, // 未乘难度系数的底血
    addRaw: addRaw, // 已叠加的「关卡 + 环境」加血（未乘难度系数）
    hpMul: state.hpMul || 1, // 换环境补血时要按同一个系数重算
    score: def.score,
    vy: def.speed * state.mul,
    sway: def.sway,
    phase: random() * Math.PI * 2,
    fireAt: def.fire ? enemyFireGap(state, def) * (0.6 + random() * 0.6) : 0,
    burst: null,
    plan: null,
    hitAt: 0,
  };
  // 特殊敌机各自的计时器
  if (def.key === 'shield') {
    e.shieldOn = false; // 先关盾（蓝色），给玩家 3 秒窗口
    e.modeAt = def.mode;
    e.blockAt = 0;
    e.flipAt = 0;
  } else if (def.key === 'rocker') {
    e.rockAt = def.rockEvery;
  }
  state.enemies.push(e);
  return e;
}

// 陨石：不规则的多边形轮廓（只在生成时算一次，之后整体下落，不横移）
// atX / atY 传了就按这个位置生成（陨机丢石头用），不传就从顶上随机飘下来
function spawnRock(state, kind, atX, atY) {
  const key = ROCK_TYPES[kind] ? kind : 'small';
  const def = ROCK_TYPES[key];
  const random = state.rng;
  const W = state.W;
  const pad = def.w / 2 + 10;
  const hasX = typeof atX === 'number' && isFinite(atX);
  const hasY = typeof atY === 'number' && isFinite(atY);
  const x = hasX ? clamp(atX, pad, W - pad) : pad + random() * Math.max(1, W - pad * 2);
  const shape = [];
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = 0.7 + random() * 0.34;
    shape.push({ a: a, r: rr });
  }
  // 第十八版：陨石只叠「环境加血」，最后乘难度系数（不吃「每过双 BOSS 关 +10」）
  const envRock = envRockHpBonus(state);
  const rockAdd = envRock;
  const rockHp = Math.round((def.hp + rockAdd) * (state.hpMul || 1));
  const e = {
    id: state.nextId++,
    type: 'rock',
    kind: key,
    boss: false,
    rock: true,
    special: false,
    x: x,
    baseX: x,
    y: hasY ? atY : -def.h / 2 - 10,
    w: def.w,
    h: def.h,
    hp: rockHp,
    maxHp: rockHp,
    envRockHp: envRock, // 这块石头吃到的环境加血
    baseRaw: def.hp, // 未乘难度系数的底血
    addRaw: rockAdd, // 已叠加的「关卡 + 环境」加血
    hpMul: state.hpMul || 1,
    score: def.score,
    vy: def.vy * Math.min(1.35, state.mul),
    sway: 0,
    phase: 0,
    shape: shape,
    rot: random() * Math.PI * 2,
    spin: (random() - 0.5) * 0.5,
    hitAt: 0,
  };
  state.enemies.push(e);
  return e;
}

// 特殊敌机的出现概率：第 2 波起才有，越往后越常见（最高 30%）
// 第七版整体压了一档：起步 6%、每波 +3.2%，封顶 30%
function specialChance(state) {
  if (!state || state.wave < 2) return 0;
  // 第十五版：第 2 波 6% 起步，线性走到第 20 波封顶 30%（原第 8 波就到顶）
  const w = Math.min(SPECIAL_CAP_WAVE, state.wave);
  const t = (w - 1) / (SPECIAL_CAP_WAVE - 1);
  return Math.min(SPECIAL_CAP, SPECIAL_BASE + (SPECIAL_CAP - SPECIAL_BASE) * t);
}

// 场上还有没有某一类特殊敌机（命机 / 血机的光环只认「有没有」，多架不叠加）
function specialAlive(state, type) {
  const list = (state && state.enemies) || [];
  for (let i = 0; i < list.length; i++) {
    if (list[i].type === type && list[i].hp > 0) return true;
  }
  return false;
}

// 普通敌机的实际开火间隔：命机在场时 -0.5 秒，最快 0.6 秒
function enemyFireGap(state, def) {
  const base = (def && def.fire) || 0;
  if (!base) return 0;
  if (!specialAlive(state, 'life')) return base;
  return Math.max(0.6, base - (SPECIAL_TYPES.life.fireBoost || 0.5));
}

function pickSpecial(state, random) {
  const p = specialChance(state);
  if (!p || random() >= p) return null;
  const i = Math.floor(random() * SPECIAL_ORDER.length);
  return SPECIAL_ORDER[clamp(i, 0, SPECIAL_ORDER.length - 1)];
}

// 当前这一波的基础刷怪间隔（不含 BOSS 减速、不含抖动）：
// 在第 capWave 波正好压到 SPAWN_MIN，之前是缓降的双曲线
function spawnGapFor(state, wave) {
  const cap = Math.max(2, (state && state.spawnCapWave) || LEVEL_CAP_WAVE);
  const w = Math.max(1, wave || 1);
  const base = (state && state.spawnBase) || MODES.assault.spawn;
  const k = (base / SPAWN_MIN - 1) / (cap - 1);
  return clamp(base / (1 + (w - 1) * k), SPAWN_MIN, SPAWN_MAX);
}

function spawnWave(state) {
  const random = state.rng;
  const count = state.wave >= 4 && random() < 0.45 ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const pad = 28;
    const x = pad + random() * Math.max(1, state.W - pad * 2);
    const special = pickSpecial(state, random);
    if (special) spawnEnemy(state, special, x);
    else spawnEnemy(state, pickLevel(state, random), x);
  }
  // 第十五版：BOSS 战期间（含双 BOSS 的 3 秒空档）出怪速度降 20%
  // 第二十版：无尽也降 20%（与正常模式一致）
  const slow = state.bossId || state.pendingBossKey ? BOSS_SPAWN_SLOW : 1;
  const base = spawnGapFor(state, state.wave);
  state.spawnCd = clamp(base * (0.85 + random() * 0.3) * slow, SPAWN_MIN, SPAWN_MAX * BOSS_SPAWN_SLOW);
}

// 陨石刷新：越到后面越密，偶尔一次两块
function spawnRockWave(state) {
  const random = state.rng;
  const roll = random();
  let kind = 'small';
  if (roll < 0.12 + state.wave * 0.012) kind = 'cluster';
  else if (roll < 0.42) kind = 'big';
  spawnRock(state, kind);
  if (state.wave >= 6 && random() < 0.22) spawnRock(state, random() < 0.5 ? 'small' : 'big');
  state.rockCd = clamp(20 - state.wave * 0.8, 9, 20) * (0.85 + random() * 0.5);
}

// 架一架 BOSS：体型、走位、机制计时器都在这里初始化
function makeBoss(state, typeKey, hp, cx) {
  const def = bossTypeOf(typeKey);
  const boss = spawnEnemy(state, 'boss', cx);
  boss.bossKey = def.key;
  boss.bossName = def.name;
  // 雪帝铺满整个战场宽度；其余用表里的固定尺寸
  boss.w = def.fullWidth ? state.W : def.w;
  boss.h = def.h;
  boss.hp = boss.maxHp = hp;
  // 双生是两架，单架不计分（两只都倒下才结算整场 1000 分）
  boss.score = def.key === 'twin' ? 0 : BOSS_SCORE;
  boss.y = -def.h / 2 - 10;
  boss.targetY = def.key === 'snow' ? 92 : 64;
  boss.phase = 0;
  boss.fireAt = 1.6;
  boss.vy = def.speed * state.mul;
  boss.homeX = def.fixed ? state.W / 2 : cx;
  // 摆幅：留出机体半宽，再乘类型系数；最小 10px 免得站着不动
  boss.amp = def.fixed ? 0 : Math.max(10, (state.W / 2 - def.w / 2 - 12) * def.amp);
  boss.swaySpd = def.key === 'rock' ? 0.9 : 0.55;
  boss.petrifyUntil = 0;
  boss.healLeft = 0;
  boss.petrifyCd = def.petrifyEvery || 0;
  boss.rockAt = def.rockEvery || 0;
  boss.summonAt = def.summonEvery || 0;
  boss.berserk = false;
  boss.silence = false;
  // 变形（双生 / 雪帝）：变形 1 秒内免伤 + 停火，结束后再换形态
  boss.morphUntil = 0;
  boss.morphKind = '';
  boss.morphReady = false;
  boss.pendingBuff = '';
  // 雪帝：弱点 + 每 6 秒一次变形
  boss.weak = def.key === 'snow' ? rollSnowWeak(state) : null;
  boss.weakCd = def.weakEvery || 0;
  return boss;
}

// opts.second = true：这是双 BOSS 的第二只（血鬼），不参与「随机类型 / 轮数」的推进
// 第十四版：第 16 关（最终决战）不走随机池 —— 按 stageQueue 的顺序，每只都用第 15 关的血量
function spawnBoss(state, events, typeKey, opts) {
  const second = !!(opts && opts.second);
  const final = isFinalStage(state);
  let key = '';
  let hp = 0;
  if (final) {
    if (!state.stageQueue || !state.stageQueue.length) {
      state.stageQueue = finalQueue(state);
      events.push({ type: 'finalBegin', queue: state.stageQueue.slice(), count: BOSS_FINAL_COUNT });
    }
    key = state.stageQueue[0];
    hp = finalBossHp(state);
    state.bossDouble = false;
    state.bossType = key;
    state.lastBossType = key;
  } else {
    key = BOSS_TYPES[typeKey] ? typeKey : state.nextBossType && BOSS_TYPES[state.nextBossType] ? state.nextBossType : pickBossType(state);
    hp = state.nextBossHp;
    if (!second) {
      // 第十九版：无尽全是单 BOSS，没有「第 3 场双 BOSS」
      state.bossDouble = !isEndless(state) && (state.bossRound + 1) % BOSS_DOUBLE_EVERY === 0;
      state.nextBossType = '';
      state.bossType = key;
      state.lastBossType = key;
    } else {
      state.bossType = key;
    }
  }
  const def = bossTypeOf(key);
  let main;
  if (key === 'twin') {
    // 两架平分血量：红拿奇数多出来的 1 点
    const blueHp = Math.max(1, Math.floor(hp / 2));
    const redHp = Math.max(1, hp - blueHp);
    const red = makeBoss(state, 'twin', redHp, state.W * 0.3);
    red.twinKey = 'red';
    red.tint = 'red';
    const blue = makeBoss(state, 'twin', blueHp, state.W * 0.7);
    blue.twinKey = 'blue';
    blue.tint = 'blue';
    red.partnerId = blue.id;
    blue.partnerId = red.id;
    main = red;
    state.bossId = red.id;
    events.push({ type: 'boss', hp: hp, kills: state.bossKills, bossKey: key, name: def.name, twin: true, double: state.bossDouble, final: final });
  } else {
    main = makeBoss(state, key, hp, state.W / 2);
    state.bossId = main.id;
    events.push({
      type: 'boss',
      hp: hp,
      kills: state.bossKills,
      bossKey: key,
      name: def.name,
      double: state.bossDouble,
      second: second,
      final: final,
    });
  }
  return main;
}

// 敌弹：以「指向玩家」为中线做扇形
function enemyShootFan(state, e, count, spreadDeg, opts) {
  const o = opts || {};
  const s = state.ship;
  const base = Math.atan2(s.y - e.y, s.x - e.x);
  const speed = (o.speed || 108) * state.mul;
  const total = Math.max(1, Math.round(count));
  for (let i = 0; i < total; i++) {
    const off = total === 1 ? 0 : ((-spreadDeg + (2 * spreadDeg * i) / (total - 1)) * Math.PI) / 180;
    const a = base + off;
    state.ebullets.push({
      x: e.x,
      y: e.y + e.h / 2 - 4,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      r: o.r || 3.6,
      big: !!o.big,
    });
  }
}

// Boss 每轮随机三种弹幕之一
function startBossPlan(state, e) {
  const roll = state.rng();
  if (roll < 0.34) {
    // 形式 1：连续三波、每波 5 颗，共 15 颗
    e.plan = { kind: 'waves', left: 3, gap: 0.3, cd: 0, per: 5, spread: 34 };
  } else if (roll < 0.67) {
    // 形式 2：快速连发 12 颗
    e.plan = { kind: 'burst', left: 12, gap: 0.07, cd: 0, per: 1, spread: 0 };
  } else {
    // 形式 3：三轮、每轮 3 颗大型弹，共 9 颗
    e.plan = { kind: 'heavy', left: 3, gap: 0.34, cd: 0, per: 3, spread: 22, big: true };
  }
}

function tickBossPlan(state, e, dt) {
  const plan = e.plan;
  if (!plan) return;
  plan.cd -= dt;
  if (plan.cd > 0) return;
  if (plan.left <= 0) {
    e.plan = null;
    return;
  }
  enemyShootFan(state, e, plan.per, plan.spread, {
    big: plan.big,
    r: plan.big ? 7 : 3.6,
    speed: plan.big ? 88 : 116,
  });
  plan.left -= 1;
  plan.cd = plan.gap;
  if (plan.left <= 0) e.plan = null;
}

// ---------- 伤害与掉落 ----------

function explode(state, x, y, color, count) {
  const random = state.rng;
  for (let i = 0; i < count; i++) {
    const ang = random() * Math.PI * 2;
    const sp = 40 + random() * 140;
    state.particles.push({
      x: x,
      y: y,
      vx: Math.cos(ang) * sp,
      vy: Math.sin(ang) * sp,
      life: 0.35 + random() * 0.35,
      max: 0.7,
      color: color,
      r: 1.4 + random() * 1.8,
    });
  }
}

// 第十二版修订：圆形范围伤害（D 的大散弹 18px、A 大招期间的跟踪弹 30px）
// 以命中点为圆心，敌机按体积给一点宽容（用短边的 40% 当机体半径）
// 圆里有多少个「够得到」的目标（爆炸圈起效的判定口径与 splashHit 一致）
function countInCircle(state, x, y, radius) {
  let n = 0;
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (e.hp <= 0) continue;
    const reach = radius + Math.min(e.w, e.h) * 0.4;
    const dx = e.x - x;
    const dy = e.y - y;
    if (dx * dx + dy * dy <= reach * reach) n += 1;
  }
  return n;
}

function splashHit(state, x, y, radius, dmg, skipId, color, events, src, hot) {
  let hits = 0;
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    if (skipId && e.id === skipId) continue;
    const reach = radius + Math.min(e.w, e.h) * 0.4;
    const dx = e.x - x;
    const dy = e.y - y;
    if (dx * dx + dy * dy > reach * reach) continue;
    hits += 1;
    if (damageEnemy(state, e, dmg, events, x, src)) state.enemies.splice(i, 1);
  }
  burst(state, x, y, radius, color, hot);
  return hits;
}

// 第十七版：D 大散弹的 3 连爆炸。沿弹道方向再补（chain-1）个圆，
// 后一个圆的圆心落在前一个圆的边上（圆心距 = 半径，圈与圈互相咬合）。
// 第十八版：三圈都是满额伤害，第一圈跳过刚被直击的那一架（不重复打同一发），
// 后两圈照打 —— 大体型目标一发全中就是 3 倍。
function splashChain(state, b, dealt, skipId, events) {
  const r = b.splash;
  const gap = r * COMBO_D_GAP;
  splashHit(state, b.x, b.y, r, dealt, skipId, 'rgba(45, 212, 191,', events, b.src);
  const n = Math.max(1, b.chain || 1);
  if (n < 2) return;
  const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1;
  const ux = b.vx / sp;
  const uy = b.vy / sp;
  for (let c = 1; c < n; c++) {
    splashHit(state, b.x + ux * gap * c, b.y + uy * gap * c, r, dealt, 0, 'rgba(45, 212, 191,', events, b.src);
  }
}

// 命中点的一圈扩散环 + 几粒火花；页面层看到 ring 标记就画成空心圆
function burst(state, x, y, radius, color, hot) {  const random = state.rng;
  state.particles.push({
    x: x,
    y: y,
    vx: 0,
    vy: 0,
    life: 0.22,
    max: 0.22,
    color: color,
    r: radius,
    ring: true,
    hot: !!hot, // 1000 连击的爆炸圈：页面层画成双环 + 更亮
  });
  for (let i = 0; i < 4; i++) {
    const ang = random() * Math.PI * 2;
    const sp = 30 + random() * 70;
    state.particles.push({
      x: x,
      y: y,
      vx: Math.cos(ang) * sp,
      vy: Math.sin(ang) * sp,
      life: 0.18 + random() * 0.16,
      max: 0.34,
      color: color,
      r: 1.1 + random() * 1.2,
      ring: false,
    });
  }
}

function dropAt(state, x, y, kind) {
  state.drops.push({ x: x, y: y, vy: 58, kind: kind, r: 9, t: 0 });
}

// 一类道具按表里的顺序逐个判定，命中一个就停（所以每类最多掉一个）
// 冰与雪环境下每条概率都减 2 个百分点；雪帝在场时再整体减 5 个百分点
function rollClass(state, list, cap) {
  if (!list || !list.length) return null;
  if (cap <= 0) return null;
  const cut = envDropCut(state) + (snowOnField(state) ? SNOW_DROP_CUT : 0);
  for (let i = 0; i < list.length; i++) {
    const p = Math.max(0, list[i][1] - cut);
    if (state.rng() < p) return list[i][0];
  }
  return null;
}

function rollDrops(state, e, events) {
  const def = ENEMY_TYPES[e.boss ? 'boss' : e.type] || ENEMY_TYPES[1];
  let n = 0;
  // BOSS：逐个独立判定，P 必掉，其余按概率，掉了几个都可能
  if (def.bossDrop) {
    const list = def.drops || [];
    for (let i = 0; i < list.length; i++) {
      if (state.rng() < list[i][1] || list[i][1] >= 1) {
        const offset = n === 0 ? 0 : (n % 2 ? 1 : -1) * 12 * Math.ceil(n / 2);
        dropAt(state, e.x + offset, e.y, list[i][0]);
        n += 1;
      }
    }
    return n;
  }
  // 普通敌机：火力类一个名额、技能类一个名额
  // 整局第一架被打掉的敌机保底掉 P（state.firstP 在 newGame 里初始化）
  const firstKill = !!state.firstP;
  if (firstKill) state.firstP = false;
  const power = firstKill ? 'P' : rollClass(state, def.power, 1);
  if (power) {
    dropAt(state, e.x, e.y, power);
    n += 1;
  }
  const skill = rollClass(state, def.skill, 1);
  if (skill) {
    const offset = n === 0 ? 0 : 14;
    dropAt(state, e.x + offset, e.y, skill);
    n += 1;
  }
  return n;
}

// ---------- BOSS 强化 ----------

const REWARD_INDEX = (function () {
  const idx = {};
  const groups = [REWARDS.universal, REWARDS.A, REWARDS.B, REWARDS.C, REWARDS.D];
  for (let i = 0; i < groups.length; i++) {
    for (let k = 0; k < groups[i].length; k++) idx[groups[i][k].id] = groups[i][k];
  }
  return idx;
})();

function rewardById(id) {
  return REWARD_INDEX[id] || null;
}

// ---------- 第十八版：开局强化卡 ----------
// 突击开局送 1 张、炼狱送 2 张（巡航 0 张）。卡还是上面这 7 张（4 通用 + 3 本机专属），
// 开局在对局页直接弹「三选一」（跟打完 BOSS 用的是同一套弹窗和 chooseReward）。
function startCardCountOf(mode) {
  const m = MODES[mode] || MODES.assault;
  return Math.max(0, m.startCards || 0);
}

// 开局发牌：把「还得选几张」记进 state，返回一个和 step() 里 reward 同构的事件。
// 巡航（0 张）或者牌都选满了返回 null，页面据此决定弹不弹窗。
function beginStartPick(state) {
  if (!state || state.over) return null;
  const n = startCardCountOf(state.mode);
  if (!n) return null;
  const options = rollRewards(state);
  if (!options.length) return null;
  state.startPick = true;
  state.startCards = [];
  state.rewardPicks = n;
  state.rewardPending = options;
  return { type: 'reward', options: options, picks: n, start: true };
}


// 当前还能抽的牌：通用 + 本机专属，去掉已经选满次数的
function rewardPool(state) {
  const taken = (state.up && state.up.taken) || {};
  const list = REWARDS.universal.concat(REWARDS[state.fighter] || []);
  return list.filter(function (r) {
    const used = taken[r.id] || 0;
    return r.max === undefined || used < r.max;
  });
}

// 从可选的牌里随机抽 3 张（不足 3 张就有几张给几张）
function rollRewards(state) {
  const pool = rewardPool(state);
  const ids = pool.map(function (r) {
    return r.id;
  });
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(state.rng() * (i + 1));
    const tmp = ids[i];
    ids[i] = ids[j];
    ids[j] = tmp;
  }
  return ids.slice(0, 3).map(function (id) {
    return rewardById(id);
  });
}

function applyReward(state, id) {
  const up = state.up;
  if (id === 'u_dmg') up.mainDmg += 2;
  else if (id === 'u_rate') up.mainRate += 50;
  else if (id === 'u_shield') up.shieldMs += 1000;
  else if (id === 'u_bomb') up.bombDmg += 200;
  else if (id === 'a_dur' || id === 'c_dur' || id === 'd_dur') up.ultDur += 1;
  else if (id === 'b_ultDur') up.ultDur += 1;
  else if (id === 'a_kills' || id === 'b_kills') up.ultKills += 5;
  else if (id === 'a_wing') up.wingExtra += 2;
  else if (id === 'a_homing') up.homingDmg += 10;
  else if (id === 'b_beam') up.beamDmg += 30;
  else if (id === 'b_laser') up.laserMs += 500;
  else if (id === 'c_guardN') up.guardN += 1;
  else if (id === 'c_guard') up.guardMs += 250;
  else if (id === 'd_rain') up.rainDmg += 10;
  else if (id === 'd_shot') up.shotMs += 100;
}

// 玩家点了一张牌：记次数、生效、关掉等待状态。返回选中的那张（无效返回 null）
function chooseReward(state, id) {
  const list = state.rewardPending || [];
  let def = null;
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === id) {
      def = list[i];
      break;
    }
  }
  if (!def) return null;
  const taken = state.up.taken;
  const used = taken[id] || 0;
  if (def.max !== undefined && used >= def.max) return null;
  taken[id] = used + 1;
  applyReward(state, id);
  // 开局这一次是「出发前的强化」，单独记一份，属性面板要能回查
  if (state.startPick) (state.startCards || (state.startCards = [])).push(id);
  // 第十版：一次能给 2 张时，选完第一张把这张收走，剩下的接着选
  const left = (state.rewardPicks || 1) - 1;
  state.rewardPicks = left;
  if (left > 0) {
    state.rewardPending = state.rewardPending.filter(function (x) {
      return x.id !== id;
    });
    if (state.rewardPending.length) return def;
  }
  state.rewardPending = null;
  state.rewardPicks = 0;
  state.startPick = false;
  return def;
}

// 裂机爆开：360 度喷 12 颗弹，再分裂成两架 1~2 级普通敌机
function splitOnDeath(state, e, events) {
  const def = SPECIAL_TYPES.split;
  const random = state.rng;
  const n = def.splitN || 12;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (random() - 0.5) * 0.12;
    const speed = 112 * state.mul;
    state.ebullets.push({
      x: e.x,
      y: e.y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      r: 3.6,
      big: false,
    });
  }
  const kids = def.splitInto || 2;
  const levels = [];
  for (let i = 0; i < kids; i++) {
    const lv = random() < 0.5 ? 2 : 3; // 随机 2 级或 3 级
    levels.push(lv);
    const x = clamp(e.x + (i === 0 ? -9 : 9), 12, state.W - 12);
    const child = spawnEnemy(state, lv, x);
    child.y = e.y;
    child.baseX = x;
    // 分裂出来的小机：只有分数、不掉道具，配色也和正常普通机区分
    child.minion = true;
  }
  events.push({ type: 'split', n: kids, bullets: n, levels: levels });
}

// 返回 true 表示这个目标被打掉了
// atX：这一下的落点（子弹 / 溅射 / 光柱的 x）。雪帝只有落点在弱点里才吃伤害；
//      不传（炸弹、清屏这类全屏效果）视为覆盖到弱点。
// src：'gun' 主机/僚机普通火力、'ult' 大招、'bomb' 清屏道具；只有挂了 state.dmgLog 才记账
// （火力测试页用；正常对局没有这个字段，等于零开销）
function damageEnemy(state, e, amount, events, atX, src) {
  // 已经结算过的目标（同一帧里被溅射 / 清屏 / 另一发子弹打掉）不再重复算一次
  if (!e || e.hp <= 0) return false;
  // 盾机开盾期间完全免伤，只留一下火花
  if (e.shieldOn) {
    e.hitAt = state.time;
    e.blockAt = state.time;
    return false;
  }
  // 血鬼石化 / 双生与雪帝变形：同样完全免伤（打上去只弹火花，血条不动）
  if (e.boss && (e.petrifyUntil > state.time || e.morphUntil > state.time)) {
    e.hitAt = state.time;
    e.blockAt = state.time;
    return false;
  }
  // 雪帝：只有打中弱点才算伤害
  if (e.boss && !snowWeakHit(e, atX)) {
    e.hitAt = state.time;
    e.blockAt = state.time;
    return false;
  }
  // 300 连击：对 BOSS 的所有伤害 +10%
  let dmg = amount;
  if (e.boss && comboTierOf(state.combo) >= 4) dmg = amount * (1 + COMBO_BOSS_MUL);
  e.hp -= dmg;
  if (state.dmgLog) {
    state.dmgLog.total += dmg;
    if (src === 'ult') state.dmgLog.ult += dmg;
    else if (src === 'bomb') state.dmgLog.bomb += dmg;
    else state.dmgLog.gun += dmg;
  }
  e.hitAt = state.time;
  if (e.hp > 0) return false;
  if (e.rock) {
    state.score += e.score;
    state.kills += 1;
    explode(state, e.x, e.y, 'rgba(203, 213, 225,', 18);
    events.push({ type: 'kill', kind: 'rock', score: e.score, rock: e.kind });
    // 陨石雨环境：碎掉的这块裂成小一级的陨石（最小块不再裂）
    if (envOf(state) && envOf(state).rockSplit) {
      const down = ROCK_DOWN[e.kind];
      if (down) {
        const kid = spawnRock(state, down, e.x, e.y);
        events.push({ type: 'rockSplit', kind: down, id: kid.id });
      }
    }
    return true;
  }
  const def = ENEMY_TYPES[e.boss ? 'boss' : e.type] || ENEMY_TYPES[1];
  const partner = e.boss ? bossPartner(state, e) : null;
  // 双生：先倒的那架 0 分（只掉道具），两只全灭时一次给整场 1000 分
  let gained = e.boss ? e.score : def.score;
  if (e.boss && e.bossKey === 'twin') gained = partner ? 0 : BOSS_SCORE;
  state.score += gained;
  state.kills += 1;
  if (!e.boss) addCombo(state, events); // 连击：BOSS 不计数，但也不会清零
  addUltKill(state, events); // 击落敌机攒大招（陨石在上面已经返回了）
  if (e.boss) {
    // 双生：先倒下的那架不计整场击落，队友先变形 1 秒，变形完再拿 +3000 血与技能
    if (partner) {
      const bdef = bossTypeOf('twin');
      partner.morphUntil = state.time + MORPH_MS / 1000;
      partner.morphKind = 'twin';
      partner.morphReady = true;
      partner.pendingBuff = e.twinKey === 'blue' ? 'berserk' : 'silence';
      partner.plan = null;
      state.bossId = partner.id;
      events.push({ type: 'bossHalf', left: partner.hp, max: partner.maxHp, key: e.twinKey });
      events.push({ type: 'bossMorph', bossKey: 'twin', ms: MORPH_MS, buff: partner.pendingBuff });
      explode(state, e.x, e.y, 'rgba(251,191,36,', 26);
    } else if (isFinalStage(state)) {
      // 第十四版·最终决战：每打倒一个补一个大招，队列没空就 3 秒后下一个，全清即通关
      state.bossKills += 1;
      state.bossId = 0;
      state.bossType = '';
      grantUlt(state, events);
      state.stageQueue.shift();
      const nextKey = state.stageQueue.length ? state.stageQueue[0] : '';
      explode(state, e.x, e.y, 'rgba(251,191,36,', 34);
      if (nextKey) {
        state.pendingBossKey = nextKey;
        state.pendingBossAt = state.time + BOSS_FINAL_DELAY / 1000;
        events.push({ type: 'bossKill', score: gained, name: e.bossName || '母舰', final: true, left: state.stageQueue.length });
        events.push({
          type: 'bossIncoming',
          key: nextKey,
          name: bossTypeOf(nextKey).name,
          ms: BOSS_FINAL_DELAY,
          final: true,
          left: state.stageQueue.length,
        });
        state.bossBlastPending = true; // 击落即反馈：这一帧末尾补一次「S 级」清屏
      } else {
        // 五个全部倒下：通关，额外加 10000 分后直接结算
        state.cleared = true;
        state.score += CLEAR_SCORE;
        state.bossDouble = false;
        events.push({ type: 'bossKill', score: gained, name: e.bossName || '母舰', final: true, last: true });
        events.push({ type: 'stageClear', stage: BOSS_STAGES, score: CLEAR_SCORE });
        explode(state, e.x, e.y, 'rgba(251,191,36,', 48);
        state.over = true;
        state.reason = 'clear';
        events.push({ type: 'over' });
      }
    } else if (state.bossDouble && e.bossKey !== 'blood' && !state.pendingBossKey) {
      // 双 BOSS 的第一只：正常计分 / 掉落 / S 清屏，血鬼 3 秒后降临；
      // 这一轮还没结束（不弹强化、不换环境，血量和射速也不进阶）
      state.bossKills += 1;
      state.bossId = 0;
      state.bossType = '';
      state.pendingBossKey = 'blood';
      state.pendingBossAt = state.time + BOSS_DOUBLE_DELAY / 1000;
      grantUlt(state, events); // 第十四版：双 BOSS 的第一只也给一个大招
      events.push({ type: 'bossKill', score: gained, nextHp: state.nextBossHp, name: e.bossName || '母舰', double: true });
      events.push({ type: 'bossIncoming', key: 'blood', name: bossTypeOf('blood').name, ms: BOSS_DOUBLE_DELAY });
      explode(state, e.x, e.y, 'rgba(251,191,36,', 34);
      state.bossBlastPending = true; // 击落即反馈：这一帧末尾补一次「S 级」清屏
    } else {
      // 一整场 BOSS 战打完（单 BOSS，或双 BOSS 的血鬼也倒下）
      state.bossKills += 1;
      state.bossRound += 1;
      state.bossDouble = false;
      state.bossId = 0;
      state.bossType = '';
      state.nextBossHp = bossHpIn(state, state.bossRound);
      state.nextBossAt = state.time + bossEveryMs(state) / 1000;
      state.bossWarned = false; // 下一场的 15 秒预警重新计时
      // 第十四版：血鬼倒下 = 一场双 BOSS 打完 —— 上限 +1，再补一个大招，并必掉一个 X
      // 第十九版：无尽里的血鬼是「普通单 BOSS」，不加上限、也不固定掉 X（走普通掉落）
      if (e.bossKey === 'blood' && !isEndless(state)) {
        growUltMax(state, events);
        grantUlt(state, events);
        dropAt(state, e.x, e.y, 'X');
        events.push({ type: 'doubleClear', max: ultMax(state) });
      } else {
        grantUlt(state, events);
      }
      events.push({ type: 'bossKill', score: gained, nextHp: state.nextBossHp, name: e.bossName || '母舰' });
      explode(state, e.x, e.y, 'rgba(251,191,36,', 34);
      if (isEndless(state)) {
        // 第十九版：无尽 —— 每击败一只主机伤害 +2（不给三选一），环境整局不变
        state.up.mainDmg = (state.up.mainDmg || 0) + ENDLESS_BOSS_UP;
        events.push({
          type: 'endlessUp',
          dmg: state.up.mainDmg,
          stage: stageOf(state),
          nextHp: state.nextBossHp,
          name: e.bossName || '母舰',
        });
      } else if (isFinalStage(state)) {
        // 第七版：下一阶段换一种环境（不会和这一轮重复）；第十四版：第 16 关锁死里地狱
        if (state.env !== 'hell') setEnv(state, 'hell', events);
      } else {
        const nextEnv = pickEnv(state, state.rng);
        if (nextEnv) setEnv(state, nextEnv, events);
      }
      // 击落即反馈：这一帧末尾补一次「S 级」清屏（清敌弹 + 全场伤害）
      state.bossBlastPending = true;
      // 打完一场弹一次强化三选一，主循环会停住等选择
      // 第十版：每第 3 场（第 3、6、9… 场）可以连选 2 张
      // 第十六版修复：第 15 关打完也要给（以前为了「决战连战」整段跳过，进决战时一张牌都没有）；
      // 决战里那 5 只仍然不给。牌池抽空（全选满上限）时不弹窗，免得卡住不往下走。
      // 第十九版：无尽不弹三选一（限次卡开局已经全给了，进度就是「每关主机 +2」）。
      state.pendingBossKey = '';
      state.pendingBossAt = 0;
      if (isEndless(state)) {
        state.rewardPending = null;
        state.rewardPicks = 0;
      } else {
        const picks = rollRewards(state);
        if (picks.length) {
          state.rewardPending = picks;
          state.rewardPicks = state.bossRound % 3 === 0 ? 2 : 1;
          events.push({ type: 'reward', options: picks, picks: state.rewardPicks });
        } else {
          state.rewardPending = null;
          state.rewardPicks = 0;
          events.push({ type: 'rewardEmpty' });
        }
      }
    }
    syncSilence(state);
  } else if (e.special) {
    explode(state, e.x, e.y, 'rgba(244, 114, 182,', 16);
    // 裂机：爆开 + 分裂（特殊敌机一个道具都不掉）
    if (e.type === 'split') splitOnDeath(state, e, events);
  } else {
    explode(state, e.x, e.y, 'rgba(251,191,36,', 10);
  }
  events.push({
    type: 'kill',
    kind: e.boss ? 'boss' : e.type,
    score: gained,
    special: !!e.special,
    minion: !!e.minion,
  });
  if (!e.special && !e.minion) rollDrops(state, e, events);
  return true;
}

function applyDrop(state, kind, events) {
  const s = state.ship;
  const list = events || [];
  if (kind === 'P') {
    addMainPower(state, list);
  } else if (kind === 'T') {
    addWingPower(state, list);
  } else if (kind === 'X') {
    if (s.hp < s.maxHp) {
      s.hp += 1;
      list.push({ type: 'drop', kind: 'X', left: s.hp });
    } else {
      addDropScore(state, 'X', list);
    }
  } else if (kind === 'H') {
    shieldNow(state, list);
  } else if (kind === 'S') {
    bombNow(state, list);
  }
}

// 受伤：掉一格血 + 主机、僚机各降一级 + 2.5 秒护盾
// 250 连击的增益（第十六版）：这一下只降一个等级 —— 50% 只降主机、50% 只降僚机（血照掉）
function hurt(state, events) {
  const s = state.ship;
  const shieldMs = AUTO_SHIELD_MS + (state.up.shieldMs || 0);
  s.hp -= 1;
  s.invulnUntil = state.time + shieldMs / 1000;
  const armor = comboTierOf(state.combo) >= 2;
  const mainBefore = s.mainLv;
  const wingBefore = s.wingLv;
  let onlyDown = ''; // 'main' / 'wing'：这一下只降了哪一个
  if (armor) {
    const random = state.rng || Math.random;
    onlyDown = random() < COMBO_HALF_DOWN ? 'main' : 'wing';
    if (onlyDown === 'main') {
      if (s.mainLv > 1) s.mainLv -= 1;
    } else if (s.wingLv > 1) {
      s.wingLv -= 1;
    }
  } else {
    if (s.mainLv > 1) s.mainLv -= 1;
    if (s.wingLv > 1) s.wingLv -= 1;
  }
  events.push({
    type: 'hurt',
    left: s.hp,
    mainLv: s.mainLv,
    wingLv: s.wingLv,
    downMain: mainBefore > s.mainLv,
    downWing: wingBefore > s.wingLv,
    keepLv: armor, // 250 连击起：这一下只掉一个等级
    onlyDown: onlyDown, // 'main' / 'wing' / ''（没护体时两个都降）
    shield: shieldMs,
  });
  explode(state, s.x, s.y, 'rgba(248,113,113,', 14);
  if (s.hp <= 0) {
    s.hp = 0;
    state.over = true;
    state.reason = 'down';
    events.push({ type: 'over' });
  }
}

function overlapsShip(state, e) {
  const s = state.ship;
  // 敌机轮廓也收一点，机翼擦边不算撞上
  return (
    Math.abs(e.x - s.x) < e.w * 0.42 + s.hitW / 2 &&
    Math.abs(e.y - s.y) < e.h * 0.42 + s.hitH / 2
  );
}

// 我方子弹吃小型敌弹。只有防爆弹会吞（吞完自己不消失）
function eatEnemyBullets(state, b, events) {
  if (!b.eat) return false;
  for (let i = state.ebullets.length - 1; i >= 0; i--) {
    const eb = state.ebullets[i];
    if (eb.big) {
      // 大型弹：只有坚固的防爆弹能吞，且只有 50% 概率。骰子结果记在敌弹上，
      // 不然重叠的每一帧都重掷一次，迟早必中（等于 100%）
      if (!b.bigEat) continue;
      if (eb.bigEatOk === undefined) {
        const random = (state && state.rng) || Math.random;
        eb.bigEatOk = random() < 0.5;
      }
      if (!eb.bigEatOk) continue;
    }
    if (Math.abs(eb.x - b.x) > eb.r + b.r + 1.5) continue;
    if (Math.abs(eb.y - b.y) > eb.r + b.r + 1.5) continue;
    explode(state, eb.x, eb.y, 'rgba(148, 233, 200,', 3);
    state.ebullets.splice(i, 1);
    if (!b.guard) {
      events.push({ type: 'eat', by: 'bullet' });
      return true;
    }
    // 每吞一颗敌弹，这一枚防爆弹伤害 +20（坚固流派是 +120，见 guardAbsorbOf；大弹同样算）
    b.absorb = (b.absorb || 0) + 1;
    b.dmg = (b.dmg || 0) + guardAbsorbOf(state);
    events.push({ type: 'absorb', n: b.absorb, dmg: b.dmg });
  }
  return false;
}

// ---------- 主循环 ----------

function step(state, dtMs) {
  if (!state || state.over) return [];
  const events = [];
  if (state.rewardPending) {
    // 三选一没选完，战场先停住；但击落 BOSS 那发清屏一定要补上，不能因为停住就吞掉
    if (state.bossBlastPending) {
      state.bossBlastPending = false;
      bossBlast(state, events);
    }
    return events;
  }
  // 第二十版：流派二选一没选完同样停住战场（无尽是开局就停着等选）
  if (state.schoolPending) {
    if (state.bossBlastPending) {
      state.bossBlastPending = false;
      bossBlast(state, events);
    }
    return events;
  }
  const dt = Math.max(0, Math.min(50, Number(dtMs) || 0)) / 1000;
  if (!dt) return events;
  const random = state.rng;
  state.time += dt;

  // 难度台阶
  while (state.time >= state.nextWaveAt) {
    state.wave += 1;
    state.nextWaveAt += WAVE_MS / 1000;
    events.push({ type: 'wave', wave: state.wave });
  }

  // Boss 到场：提前 15 秒先喊一嗓子，到点再放出来
  // 双 BOSS：第一只倒下后等 3 秒，血鬼再降临（这一段没有场上 BOSS，但也不算空场）
  if (state.pendingBossKey && state.time >= state.pendingBossAt) {
    const key = state.pendingBossKey;
    state.pendingBossKey = '';
    state.pendingBossAt = 0;
    spawnBoss(state, events, key, { second: true });
  }
  if (!state.bossId && !state.pendingBossKey) {
    if (!state.bossWarned && state.time >= state.nextBossAt - BOSS_WARN_MS / 1000) {
      state.bossWarned = true;
      if (isFinalStage(state)) {
        // 第十四版：第 16 关不再是「随机一只」，报最终决战
        events.push({
          type: 'bossWarn',
          inMs: BOSS_WARN_MS,
          hp: finalBossHp(state),
          bossKey: '',
          name: '最终决战',
          double: false,
          final: true,
        });
      } else {
        // 提前 15 秒就把这一场的类型抽好，横幅能直接报出名字
        if (!state.nextBossType) state.nextBossType = pickBossType(state);
        const wdef = bossTypeOf(state.nextBossType);
        const dbl = !isEndless(state) && (state.bossRound + 1) % BOSS_DOUBLE_EVERY === 0;
        events.push({ type: 'bossWarn', inMs: BOSS_WARN_MS, hp: state.nextBossHp, bossKey: wdef.key, name: wdef.name, double: dbl });
      }
    }
    if (state.time >= state.nextBossAt) spawnBoss(state, events);
  }

  // B 的大招期间主机与僚机合并成巨炮，普通子弹全部停掉
  const beamUlt = ultActive(state) && state.fighter === 'B';
  // 火力测试页：holdFire 打开后要按住「开火」才射击（正常对局没有这个字段）
  const holding = !state.holdFire || state.firing;
  if (!beamUlt && holding) {
    // 主机自动开火：射速看战机（A/C/D 0.25 秒，B 0.3 秒），A 的大招再 ×3
    state.fireCd -= dt;
    // 留一点容差：0.25 减若干次浮点 dt 不一定正好落到 0
    if (state.fireCd <= 1e-6) {
      shoot(state);
      state.fireCd = mainRateNow(state) / 1000;
    }
    tickWing(state, dt, events);
  }
  tickUlt(state, dt, events);
  tickMissiles(state, dt, events);
  tickBeams(state, dt, events);

  // 刷敌
  state.spawnCd -= dt;
  if (state.spawnCd <= 0) spawnWave(state);

  // 刷陨石
  state.rockCd -= dt;
  if (state.rockCd <= 0) spawnRockWave(state);

  // 我方子弹
  for (let i = state.bullets.length - 1; i >= 0; i--) {
    const b = state.bullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.y < -14 || b.x < -14 || b.x > state.W + 14) {
      state.bullets.splice(i, 1);
      continue;
    }
    // C 的子弹 / 防爆弹先把拦路的敌弹吃掉
    if (eatEnemyBullets(state, b, events)) state.bullets.splice(i, 1);
  }

  // 血机：每次只算一次「有没有」，多架不叠加（命机是开火时现查）
  const bloodOn = specialAlive(state, 'blood');

  // 敌机 / 陨石移动与开火
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    // 已经被打掉、但这一帧还没被移出数组的（溅射 / 清屏同帧结算），别再动也别再开火
    if (e.hp <= 0) continue;
    if (e.rock) {
      // 陨石：只会往下飘，不横移
      e.y += e.vy * dt;
      e.rot += (e.spin || 0) * dt;
    } else if (e.boss) {
      const def = bossTypeOf(e.bossKey);
      const morphing = e.morphUntil > state.time;
      // 变形刚好走完：换形态（这一帧仍然算冻结，下一帧才开始动 / 开火）
      if (!morphing && e.morphReady) applyBossMorph(state, e, events);
      // 石化 / 变形期间：钉在原地、不开火（血鬼这 1.5 秒里持续回血）
      const frozen = e.petrifyUntil > state.time || morphing;
      if (frozen) {
        if (e.healLeft > 0 && e.hp < e.maxHp) {
          const add = Math.min(e.healLeft, (e.healRate || 0) * dt, e.maxHp - e.hp);
          e.hp += add;
          e.healLeft -= add;
          e.healAt = state.time;
        }
      } else {
        // 石化刚好走完的这一帧：把没回完的零头一次补上，让「回 1000」是实数
        if (e.healLeft > 0 && e.hp < e.maxHp) {
          const rest = Math.min(e.healLeft, e.maxHp - e.hp);
          e.hp += rest;
          e.healLeft -= rest;
          e.healAt = state.time;
        }
        if (e.y < e.targetY) {
          e.y += e.vy * dt;
          if (e.y > e.targetY) e.y = e.targetY;
        } else if (!def.fixed) {
          e.phase += dt * (e.swaySpd || 0.55);
          e.x = (typeof e.homeX === 'number' ? e.homeX : state.W / 2) + Math.sin(e.phase) * (e.amp || 10);
          e.x = clamp(e.x, e.w / 2 + 6, state.W - e.w / 2 - 6);
          e.y = e.targetY + Math.sin(e.phase * 1.7) * 8;
        }
        if (e.plan) tickBossPlan(state, e, dt);
        else {
          e.fireAt -= dt;
          if (e.fireAt <= 0 && e.y > 8) {
            startBossPlan(state, e);
            // 双生的狂暴：射速 ×2（间隔减半）；血量 / 射速按「轮」走，同一轮的双 BOSS 不额外进阶
            e.fireAt = bossFireMs(state.bossRound) / 1000 / (e.berserk ? 2 : 1);
          }
        }
      }

      // 雪帝：每 6 秒变形 1 秒，变形后刷出新弱点（变形中不重新计时）
      if (e.bossKey === 'snow' && !frozen) {
        e.weakCd -= dt;
        if (e.weakCd <= 0) {
          const sdef = bossTypeOf('snow');
          e.morphUntil = state.time + sdef.weakMs / 1000;
          e.morphKind = 'snow';
          e.morphReady = true;
          e.weakCd = Math.max(0.5, sdef.weakEvery - sdef.weakMs / 1000);
          e.plan = null;
          events.push({ type: 'bossMorph', bossKey: 'snow', ms: sdef.weakMs });
        }
      }

      // 血鬼：每 10 秒石化 1.5 秒（免伤 + 停火 + 回 1000 血）
      if (e.bossKey === 'blood') {
        e.petrifyCd -= dt;
        if (e.petrifyCd <= 0 && e.y >= e.targetY - 1 && e.petrifyUntil <= state.time) {
          const pdef = bossTypeOf('blood');
          const psec = pdef.petrifyMs / 1000;
          e.petrifyUntil = state.time + psec;
          e.healLeft = pdef.heal;
          e.healRate = pdef.heal / psec;
          e.petrifyCd = pdef.petrifyEvery;
          e.plan = null;
          events.push({ type: 'bossPetrify', id: e.id, ms: pdef.petrifyMs, heal: pdef.heal });
        }
      }

      // 陨神：每 4 秒丢一块大陨石或一群陨石
      if (e.bossKey === 'rock') {
        e.rockAt -= dt;
        if (e.rockAt <= 0 && e.y > 8) {
          const rdef = bossTypeOf('rock');
          const kind = random() < 0.5 ? 'big' : 'cluster';
          spawnRock(state, kind, e.x, e.y + e.h / 2);
          e.rockAt = rdef.rockEvery;
          events.push({ type: 'bossRock', kind: kind, x: e.x });
        }
      }

      // 爆裂：每 5 秒召 2 架随机特殊敌机
      if (e.bossKey === 'burst') {
        e.summonAt -= dt;
        if (e.summonAt <= 0 && e.y > 8) {
          const sdef = bossTypeOf('burst');
          const n = sdef.summonN || 2;
          for (let k = 0; k < n; k++) {
            const kind = SPECIAL_ORDER[Math.floor(random() * SPECIAL_ORDER.length)];
            const off = (k % 2 === 0 ? -1 : 1) * e.w * 0.42;
            const sx = clamp(e.x + off, 22, state.W - 22);
            const minion = spawnEnemy(state, kind, sx);
            minion.y = e.y + e.h * 0.32;
            events.push({ type: 'bossSummon', kind: kind, x: sx });
          }
          e.summonAt = sdef.summonEvery;
        }
      }
    } else {
      e.y += e.vy * dt;
      // 血机在场：普通敌机每秒回 20 血，血机自己每秒 40（不超上限）
      if (bloodOn && e.hp < e.maxHp && (e.type === 'blood' || !e.special)) {
        const rate = e.type === 'blood' ? SPECIAL_TYPES.blood.selfRegen : SPECIAL_TYPES.blood.regen;
        e.hp = Math.min(e.maxHp, e.hp + rate * dt);
        e.healAt = state.time;
      }
      if (e.sway) {
        e.phase += dt * 2.2;
        e.x = e.baseX + Math.sin(e.phase) * e.sway;
        if (e.x < e.w / 2 + 4) e.x = e.w / 2 + 4;
        if (e.x > state.W - e.w / 2 - 4) e.x = state.W - e.w / 2 - 4;
      }
      // 盾机：每 3 秒在「红色开盾 / 蓝色关盾」之间切一次
      if (e.type === 'shield') {
        e.modeAt -= dt;
        if (e.modeAt <= 0) {
          e.shieldOn = !e.shieldOn;
          e.modeAt = SPECIAL_TYPES.shield.mode;
          e.flipAt = state.time;
          // 切蓝（关盾）的瞬间甩一轮 3 颗大型弹，这 3 秒是玩家的输出窗口
          const volley = e.shieldOn ? 0 : SPECIAL_TYPES.shield.blueShots || 3;
          if (volley && e.y > 0) {
            enemyShootFan(state, e, volley, 24, { big: true, r: 6, speed: 96 });
          }
          events.push({ type: 'shieldMode', on: e.shieldOn, shots: volley });
        }
      } else if (e.type === 'rocker') {
        // 陨机：每 4 秒在自己身下丢一块小陨石
        e.rockAt -= dt;
        if (e.rockAt <= 0 && e.y > 0) {
          e.rockAt = SPECIAL_TYPES.rocker.rockEvery;
          spawnRock(state, 'small', e.x, e.y + e.h / 2);
          events.push({ type: 'rockDrop', x: e.x });
        }
      }
      const def = ENEMY_TYPES[e.type];
      if (def && def.fire) {
        // 两轮弹道的机：一轮打完隔 0.22 秒再来一轮
        if (e.burst) {
          e.burst.cd -= dt;
          if (e.burst.cd <= 0) {
            enemyShootFan(state, e, e.burst.per, e.burst.spread, {
              big: e.burst.big,
              r: e.burst.big ? 6 : 3.6,
            });
            e.burst.left -= 1;
            if (e.burst.left <= 0) e.burst = null;
            else e.burst.cd = 0.22;
          }
        } else {
          e.fireAt -= dt;
          if (e.fireAt <= 0 && e.y > 0) {
            const rounds = def.rounds || 1;
            const per = Math.max(1, Math.round(def.shots / rounds));
            e.burst = {
              left: rounds,
              per: per,
              spread: per <= 1 ? 0 : (per - 1) * 12,
              big: !!def.big,
              cd: 0,
            };
            e.fireAt = enemyFireGap(state, def) * (0.85 + random() * 0.3);
          }
        }
      }
    }

    if (e.y - e.h / 2 > state.H + 24 && !e.boss) {
      state.enemies.splice(i, 1);
      // 逃走的敌机扣掉它对应的击落分（陨石不算敌机，分数最低扣到 0）
      if (!e.rock) {
        const def = ENEMY_TYPES[e.type] || ENEMY_TYPES[1];
        const want = def.score || 0;
        const cut = Math.min(state.score, want);
        state.score -= cut;
        state.escaped += 1;
        resetCombo(state, events); // 第十三版：敌机逃逸，连击清零（加成同时失效）
        events.push({ type: 'escape', kind: e.type, score: want, cut: cut });
      }
      continue;
    }

    // 撞机：扣一血；敌机 / 陨石一起炸掉，Boss 撞不动
    if (!isInvuln(state) && overlapsShip(state, e)) {
      hurt(state, events);
      if (!e.boss) {
        explode(state, e.x, e.y, e.rock ? 'rgba(203, 213, 225,' : 'rgba(248,113,113,', 12);
        state.enemies.splice(i, 1);
      }
      if (state.over) return events;
    }
  }

  // 敌弹
  for (let i = state.ebullets.length - 1; i >= 0; i--) {
    const b = state.ebullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.y > state.H + 16 || b.y < -24 || b.x < -24 || b.x > state.W + 24) {
      state.ebullets.splice(i, 1);
      continue;
    }
    const s = state.ship;
    if (Math.abs(b.x - s.x) < s.hitW / 2 + b.r && Math.abs(b.y - s.y) < s.hitH / 2 + b.r) {
      state.ebullets.splice(i, 1);
      if (!isInvuln(state)) {
        hurt(state, events);
        if (state.over) return events;
      }
    }
  }

  // 我方子弹打敌机 / 陨石
  for (let i = state.bullets.length - 1; i >= 0; i--) {
    const b = state.bullets[i];
    let gone = false;
    if (b.spent) continue; // 穿透伤害已经递减到 0，后续不再结算
    for (let k = state.enemies.length - 1; k >= 0; k--) {
      const e = state.enemies[k];
      if (Math.abs(b.x - e.x) > e.w / 2 + b.r) continue;
      if (Math.abs(b.y - e.y) > e.h / 2 + b.r) continue;
      // 穿透弹对同一架只造成一次伤害
      if (b.pierce) {
        if (!b.hit) b.hit = [];
        if (b.hit.indexOf(e.id) >= 0) continue;
      } else {
        gone = true;
      }
      // 第十一版：穿透的主机子弹每多穿一架伤害 -2，减到 0 就停手
      // 第二十版：带 noFall 的（穿透流派 / 无限流派开大）不递减
      let dealt = b.dmg || BULLET_DMG;
      if (b.pierce && b.main && !b.noFall) {
        const nth = b.hits || 0;
        dealt = dealt - PIERCE_FALLOFF * nth;
        if (dealt <= 0) {
          b.spent = true;
          break;
        }
        b.hits = nth + 1;
      }
      if (b.pierce) b.hit.push(e.id);
      const dead = damageEnemy(state, e, dealt, events, b.x, b.src);
      if (dead) state.enemies.splice(k, 1);
      // 第十版修订：大散弹落点炸开，范围里其他敌机也吃这一发
      // 第十八版：1000 连击时走 3 连爆炸（沿弹道再补两圈，全额伤害）
      if (b.splash) splashChain(state, b, dealt, e.id, events);
      if (gone) break;
    }
    if (gone) state.bullets.splice(i, 1);
  }

  // 掉落
  for (let i = state.drops.length - 1; i >= 0; i--) {
    const d = state.drops[i];
    d.y += d.vy * dt;
    d.t += dt;
    if (d.y > state.H + 16) {
      state.drops.splice(i, 1);
      continue;
    }
    const s = state.ship;
    if (Math.abs(d.x - s.x) < s.w / 2 + d.r && Math.abs(d.y - s.y) < s.h / 2 + d.r) {
      applyDrop(state, d.kind, events);
      state.drops.splice(i, 1);
    }
  }

  // 粒子
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.96;
    p.vy *= 0.96;
  }

  // 这一帧里有 BOSS 倒下：现在它的残骸已经从 enemies 里摘掉了，可以放心清扫全场
  if (state.bossBlastPending) {
    state.bossBlastPending = false;
    bossBlast(state, events);
  }

  return events;
}

// 场上的 BOSS：双生会有两架，按血量从多到少排（血条、HUD 都用这个）
function bossAll(state) {
  const out = [];
  if (!state || !state.enemies) return out;
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (e.boss && e.hp > 0) out.push(e);
  }
  out.sort(function (a, b) {
    return a.id - b.id;
  });
  return out;
}

function bossOf(state) {
  const list = bossAll(state);
  return list.length ? list[0] : null;
}

// 双生的另一架
function bossPartner(state, e) {
  if (!e || !e.boss || !e.partnerId) return null;
  for (let i = 0; i < state.enemies.length; i++) {
    const o = state.enemies[i];
    if (o.id === e.partnerId && o.hp > 0) return o;
  }
  return null;
}

// 变形结束：双生变小变快、补 3000 血并拿到技能；雪帝刷出新弱点
function applyBossMorph(state, e, events) {
  e.morphReady = false;
  if (e.morphKind === 'twin') {
    const def = bossTypeOf('twin');
    const k = def.morphedW || 0.72;
    e.w = Math.max(38, Math.round(e.w * k));
    e.h = Math.max(28, Math.round(e.h * k));
    e.amp = Math.max(10, (state.W / 2 - e.w / 2 - 12) * def.amp);
    e.swaySpd = (e.swaySpd || 0.55) * (def.morphedSpd || 1.9);
    e.vy = (e.vy || 18) * 1.5;
    const buffHp = def.buffHp || 0;
    e.maxHp += buffHp;
    e.hp += buffHp;
    if (e.pendingBuff === 'berserk') {
      e.berserk = true;
      events.push({ type: 'bossTwin', buff: 'berserk', left: e.hp, max: e.maxHp });
    } else if (e.pendingBuff === 'silence') {
      e.silence = true;
      events.push({ type: 'bossTwin', buff: 'silence', left: e.hp, max: e.maxHp });
    }
    e.pendingBuff = '';
    events.push({ type: 'bossMorphEnd', bossKey: 'twin', w: e.w, h: e.h });
    syncSilence(state);
  } else if (e.morphKind === 'snow') {
    const def = bossTypeOf('snow');
    e.weak = rollSnowWeak(state);
    e.weakCd = Math.max(0.5, (def.weakEvery || 6) - (def.weakMs || MORPH_MS) / 1000);
    events.push({ type: 'bossMorphEnd', bossKey: 'snow', x0: e.weak.x0, x1: e.weak.x1 });
  }
  e.morphKind = '';
  e.morphUntil = 0;
}

// 沉默只看「场上还有没有带沉默的 BOSS 活着」：蓝倒下就自动解除
function syncSilence(state) {
  let on = false;
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (e.boss && e.silence && e.hp > 0) {
      on = true;
      break;
    }
  }
  state.silence = on;
  return on;
}

function formatTime(seconds) {
  const total = Math.floor(seconds || 0);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' + s : s);
}

module.exports = {
  WORLD_W: WORLD_W,
  WORLD_H: WORLD_H,
  MIN_WORLD_H: MIN_WORLD_H,
  MAX_WORLD_H: MAX_WORLD_H,
  SHIP_W: SHIP_W,
  SHIP_H: SHIP_H,
  SHIP_START_Y: SHIP_START_Y,
  BULLET_SPEED: BULLET_SPEED,
  BULLET_DMG: BULLET_DMG,
  MAX_MAIN_LV: MAX_MAIN_LV,
  MAX_WING_LV: MAX_WING_LV,
  SHIELD_MS: SHIELD_MS,
  SHIELD_FULL_TOL: SHIELD_FULL_TOL,
  AUTO_SHIELD_MS: AUTO_SHIELD_MS,
  STAGGER_Y: STAGGER_Y,
  HIT_RATIO: HIT_RATIO,
  MAIN_RATE_MIN: MAIN_RATE_MIN,
  ULT_TICK: ULT_TICK,
  PIERCE_FALLOFF: PIERCE_FALLOFF,
  ULT_BEAM_DMG: ULT_BEAM_DMG,
  ULT_RAIN_DMG: ULT_RAIN_DMG,
  ULT_TABLE: ULT_TABLE,
  REWARDS: REWARDS,
  REWARD_INDEX: REWARD_INDEX,
  ENV_TABLE: ENV_TABLE,
  ENV_ORDER: ENV_ORDER,
  ENV_MAX_TIMES: ENV_MAX_TIMES,
  ROCK_DOWN: ROCK_DOWN,
  BOMB_DMG: BOMB_DMG,
  FULL_SCORE: FULL_SCORE,
  FIGHTERS: FIGHTERS,
  FIGHTER_ORDER: FIGHTER_ORDER,
  SPREAD_PATTERN: SPREAD_PATTERN,
  WINGS: WINGS,
  WING_ORDER: WING_ORDER,
  WAVE_MS: WAVE_MS,
  SPAWN_MIN: SPAWN_MIN,
  SPAWN_MAX: SPAWN_MAX,
  BOSS_SPAWN_SLOW: BOSS_SPAWN_SLOW,
  SPECIAL_CAP_WAVE: SPECIAL_CAP_WAVE,
  LEVEL_CAP_WAVE: LEVEL_CAP_WAVE,
  WAVE_TABLE: WAVE_TABLE,
  spawnGapFor: spawnGapFor,
  BOSS_EVERY_MS: BOSS_EVERY_MS,
  BOSS_WARN_MS: BOSS_WARN_MS,
  BOSS_BASE_HP: BOSS_BASE_HP,
  BOSS_HP_STEP: BOSS_HP_STEP,
  BOSS_FIRE_MS: BOSS_FIRE_MS,
  BOSS_FIRE_STEP: BOSS_FIRE_STEP,
  BOSS_FIRE_MIN: BOSS_FIRE_MIN,
  BOSS_SCORE: BOSS_SCORE,
  MODES: MODES,
  MODE_ORDER: MODE_ORDER,
  ENEMY_TYPES: ENEMY_TYPES,
  ENEMY_ORDER: ENEMY_ORDER,
  SPECIAL_TYPES: SPECIAL_TYPES,
  SPECIAL_ORDER: SPECIAL_ORDER,
  ROCK_TYPES: ROCK_TYPES,
  ROCK_ORDER: ROCK_ORDER,
  DROP_KINDS: DROP_KINDS,
  WAVE_TABLE: WAVE_TABLE,
  modeOf: modeOf,
  fighterOf: fighterOf,
  wingDef: wingDef,
  bossHpFor: bossHpFor,
  bossHpIn: bossHpIn,
  bossEveryMs: bossEveryMs,
  stageHpBonus: stageHpBonus,
  STAGE_HP_STEP: STAGE_HP_STEP,
  bossFireMs: bossFireMs,
  envOf: envOf,
  envHpBonus: envHpBonus,
  envDropCut: envDropCut,
  envNeedBonus: envNeedBonus,
  envRockHpBonus: envRockHpBonus,
  envDescOf: envDescOf,
  envStackOf: envStackOf,
  envTimesOf: envTimesOf,
  hellDefOf: hellDefOf,
  pickEnv: pickEnv,
  setEnv: setEnv,
  mainPattern: mainPattern,
  levelWeights: levelWeights,
  pickLevel: pickLevel,
  newGame: newGame,
  moveTo: moveTo,
  step: step,
  shoot: shoot,
  mainLvOf: mainLvOf,
  mainRateOf: mainRateOf,
  mainRateNow: mainRateNow,
  wingMsNow: wingMsNow,
  shieldMsOf: shieldMsOf,
  ultOf: ultOf,
  ultMax: ultMax,
  ultNeed: ultNeed,
  ultDurMs: ultDurMs,
  ultActive: ultActive,
  ultLeft: ultLeft,
  ultProgress: ultProgress,
  ultPierce: ultPierce,
  useUlt: useUlt,
  addUltKill: addUltKill,
  rollRewards: rollRewards,
  rewardPool: rewardPool,
  rewardById: rewardById,
  applyReward: applyReward,
  chooseReward: chooseReward,
  startCardCountOf: startCardCountOf,
  beginStartPick: beginStartPick,
  statsOf: statsOf,
  bossBlast: bossBlast,
  spreadDegOf: spreadDegOf,
  wingOf: wingOf,
  wingInterval: wingInterval,
  wingDamage: wingDamage,
  wingCount: wingCount,
  laserOffsets: laserOffsets,
  spawnEnemy: spawnEnemy,
  spawnWave: spawnWave,
  pickSpecial: pickSpecial,
  specialChance: specialChance,
  specialAlive: specialAlive,
  enemyFireGap: enemyFireGap,
  splitOnDeath: splitOnDeath,
  spawnRock: spawnRock,
  spawnRockWave: spawnRockWave,
  spawnBoss: spawnBoss,
  bossAll: bossAll,
  bossPartner: bossPartner,
  bossTypeOf: bossTypeOf,
  pickBossType: pickBossType,
  syncSilence: syncSilence,
  BOSS_TYPES: BOSS_TYPES,
  BOSS_ORDER: BOSS_ORDER,
  ENDLESS_BOSS_ORDER: ENDLESS_BOSS_ORDER,
  ENDLESS_BOSS_BASE: ENDLESS_BOSS_BASE,
  ENDLESS_BOSS_STEP: ENDLESS_BOSS_STEP,
  ENDLESS_BOSS_EVERY: ENDLESS_BOSS_EVERY,
  ENDLESS_STAGE_HP: ENDLESS_STAGE_HP,
  ENDLESS_COMBO: ENDLESS_COMBO,
  ENDLESS_ENV: ENDLESS_ENV,
  ENDLESS_ENV_STACK: ENDLESS_ENV_STACK,
  ENDLESS_BOSS_UP: ENDLESS_BOSS_UP,
  ENDLESS_ULT_BONUS: ENDLESS_ULT_BONUS,
  isEndless: isEndless,
  autoTakeLimited: autoTakeLimited,
  BOSS_DOUBLE_EVERY: BOSS_DOUBLE_EVERY,
  BOSS_DOUBLE_DELAY: BOSS_DOUBLE_DELAY,
  BOSS_STAGES: BOSS_STAGES,
  finalBossHp: finalBossHp,
  BOSS_FINAL_COUNT: BOSS_FINAL_COUNT,
  BOSS_FINAL_DELAY: BOSS_FINAL_DELAY,
  CLEAR_SCORE: CLEAR_SCORE,
  isFinalStage: isFinalStage,
  stageOf: stageOf,
  finalQueue: finalQueue,
  grantUlt: grantUlt,
  growUltMax: growUltMax,
  COMBO_TIERS: COMBO_TIERS,
  COMBO_MAIN_DMG: COMBO_MAIN_DMG,
  COMBO_BOSS_MUL: COMBO_BOSS_MUL,
  COMBO_HALF_DOWN: COMBO_HALF_DOWN,
  COMBO_A_SPLASH: COMBO_A_SPLASH,
  COMBO_A_SOLO_MUL: COMBO_A_SOLO_MUL,
  COMBO_A_RING: COMBO_A_RING,
  GUARD_GAP_ULT: GUARD_GAP_ULT,
  COMBO_B_BEAM_DMG: COMBO_B_BEAM_DMG,
  HOMING_SPLASH: HOMING_SPLASH,
  COMBO_C_RATE_CUT: COMBO_C_RATE_CUT,
  COMBO_D_CHAIN: COMBO_D_CHAIN,
  COMBO_D_GAP: COMBO_D_GAP,
  COMBO_WING_DMG: COMBO_WING_DMG,
  // 第二十版：流派
  SCHOOLS: SCHOOLS,
  SCHOOL_ORDER: SCHOOL_ORDER,
  SCHOOL_INDEX: SCHOOL_INDEX,
  SCHOOL_MAIN_DMG: SCHOOL_MAIN_DMG,
  SCHOOL_C_MAIN_DMG: SCHOOL_C_MAIN_DMG,
  SCHOOL_B_MAIN_DMG: SCHOOL_B_MAIN_DMG,
  SCHOOL_HOMING_DMG: SCHOOL_HOMING_DMG,
  SCHOOL_LASER_DMG: SCHOOL_LASER_DMG,
  SCHOOL_BEAM_DMG: SCHOOL_BEAM_DMG,
  SCHOOL_RAIN_DMG: SCHOOL_RAIN_DMG,
  SCHOOL_A_SPLASH: SCHOOL_A_SPLASH,
  SCHOOL_A_SOLO_MUL: SCHOOL_A_SOLO_MUL,
  SCHOOL_D_CHAIN: SCHOOL_D_CHAIN,
  SCHOOL_D_SPLASH: SCHOOL_D_SPLASH,
  SCHOOL_GUARD_ABSORB: SCHOOL_GUARD_ABSORB,
  schoolOf: schoolOf,
  isSchool: isSchool,
  schoolOptions: schoolOptions,
  beginSchoolPick: beginSchoolPick,
  chooseSchool: chooseSchool,
  setSchool: setSchool,
  dropSchool: dropSchool,
  schoolMainDmg: schoolMainDmg,
  schoolUltMs: schoolUltMs,
  schoolBeamDmg: schoolBeamDmg,
  schoolRainDmg: schoolRainDmg,
  schoolHomingDmg: schoolHomingDmg,
  schoolLaserDmg: schoolLaserDmg,
  guardAbsorbOf: guardAbsorbOf,
  beamHalfW: beamHalfW,
  ULT_BEAM_DMG: ULT_BEAM_DMG,
  ULT_RAIN_DMG: ULT_RAIN_DMG,
  MODE_HP_MUL: MODE_HP_MUL,
  MODE_BOSS_ADD: MODE_BOSS_ADD,
  SNOW_DROP_CUT: SNOW_DROP_CUT,
  MORPH_MS: MORPH_MS,
  comboTierOf: comboTierOf,
  comboTier: comboTier,
  addCombo: addCombo,
  resetCombo: resetCombo,
  snowOnField: snowOnField,
  rollSnowWeak: rollSnowWeak,
  snowWeakHit: snowWeakHit,
  applyBossMorph: applyBossMorph,
  shieldNow: shieldNow,
  bombNow: bombNow,
  applyDrop: applyDrop,
  addMainPower: addMainPower,
  addWingPower: addWingPower,
  damageEnemy: damageEnemy,
  hurt: hurt,
  rollDrops: rollDrops,
  isInvuln: isInvuln,
  shieldLeft: shieldLeft,
  bossOf: bossOf,
  shipAlive: shipAlive,
  formatTime: formatTime,
};
