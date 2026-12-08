const Safe = require('../../utils/safe.js');

const BLOCK = 10; // 小预览格子步长（块本身 9px，留 1px 间隙），右侧详情栏用 BLOCK_LG
const BLOCK_LG = 22; // 详情栏里的大预览：块本身 21px，4×4 的盘面 88px，装进 118 的底板刚好

// 预览用的小图案：手工摆几个格子，比放图片轻，也不会有加载失败
const TETRIS_SHAPE = [
  { x: 1, y: 0, cls: 'pv-tet' },
  { x: 1, y: 1, cls: 'pv-tet' },
  { x: 2, y: 1, cls: 'pv-tet' },
  { x: 2, y: 2, cls: 'pv-tet' },
];

const SNAKE_SHAPE = [
  { x: 1, y: 1, cls: 'pv-body' },
  { x: 1, y: 2, cls: 'pv-body' },
  { x: 1, y: 3, cls: 'pv-body' },
  { x: 2, y: 3, cls: 'pv-body' },
  { x: 3, y: 3, cls: 'pv-head' },
  { x: 3, y: 1, cls: 'pv-food' },
];

// 黑白棋：先铺 4×4 的盘面，再压上开局那四颗子
const OTHELLO_CELLS = [];
for (let y = 0; y < 4; y++) {
  for (let x = 0; x < 4; x++) {
    OTHELLO_CELLS.push({ x: x, y: y, cls: 'pv-ocell' });
  }
}

const OTHELLO_SHAPE = OTHELLO_CELLS.concat([
  { x: 1, y: 1, cls: 'pv-w' },
  { x: 2, y: 2, cls: 'pv-w' },
  { x: 2, y: 1, cls: 'pv-b' },
  { x: 1, y: 2, cls: 'pv-b' },
]);

// 宝石方块：几颗不同色的宝石凑一团，中间那颗是彩虹（万能色）
const COLUMNS_SHAPE = [
  { x: 1, y: 0, cls: 'pv-g-purple' },
  { x: 0, y: 1, cls: 'pv-g-red' },
  { x: 1, y: 1, cls: 'pv-g-rainbow' },
  { x: 2, y: 1, cls: 'pv-g-cyan' },
  { x: 1, y: 2, cls: 'pv-g-green' },
];

// 数字华容道：3×3 的小盘面，右下角留空就是「空格」，琥珀那块表示刚滑进去的
const HUARONG_SHAPE = [
  { x: 0, y: 0, cls: 'pv-hr', label: '1' },
  { x: 1, y: 0, cls: 'pv-hr', label: '2' },
  { x: 2, y: 0, cls: 'pv-hr', label: '3' },
  { x: 0, y: 1, cls: 'pv-hr', label: '4' },
  { x: 1, y: 1, cls: 'pv-hr pv-hr-hot', label: '5' },
  { x: 2, y: 1, cls: 'pv-hr', label: '6' },
  { x: 0, y: 2, cls: 'pv-hr', label: '7' },
  { x: 1, y: 2, cls: 'pv-hr', label: '8' },
];

// 数字合成：4×4 盘面上摆出几档数字，空着的格子就是空格
const GAME2048_GRID = [
  [2, 4, 8, 0],
  [16, 32, 0, 0],
  [64, 128, 0, 0],
  [256, 512, 1024, 0],
];

function tile2048Cls(v) {
  if (v >= 512) return 'pv-2048-d';
  if (v >= 64) return 'pv-2048-c';
  if (v >= 8) return 'pv-2048-b';
  return 'pv-2048-a';
}

const GAME2048_SHAPE = [];
GAME2048_GRID.forEach(function (row, y) {
  row.forEach(function (v, x) {
    if (v) GAME2048_SHAPE.push({ x: x, y: y, cls: tile2048Cls(v) });
  });
});

// 扫雷：3×3 格，一颗旗、一个数字，其余是未翻开的盖子
const MINES_SHAPE = [];
for (let my = 0; my < 3; my++) {
  for (let mx = 0; mx < 3; mx++) {
    MINES_SHAPE.push({ x: mx, y: my, cls: 'pv-ms' });
  }
}
MINES_SHAPE[1] = { x: 1, y: 0, cls: 'pv-ms pv-ms-flag' };
MINES_SHAPE[3] = { x: 0, y: 1, cls: 'pv-ms pv-ms-num', label: '2' };
MINES_SHAPE[7] = { x: 1, y: 2, cls: 'pv-ms pv-ms-open' };

// 迷宫：一条 L 形通路，终点在右下
const MAZE_SHAPE = [
  { x: 0, y: 0, cls: 'pv-mz' },
  { x: 1, y: 0, cls: 'pv-mz' },
  { x: 2, y: 0, cls: 'pv-mz-wall' },
  { x: 0, y: 1, cls: 'pv-mz-wall' },
  { x: 1, y: 1, cls: 'pv-mz' },
  { x: 2, y: 1, cls: 'pv-mz-wall' },
  { x: 0, y: 2, cls: 'pv-mz-wall' },
  { x: 1, y: 2, cls: 'pv-mz' },
  { x: 2, y: 2, cls: 'pv-mz pv-mz-goal' },
];

// 连连看：同色成对，三种色阶各出现两次
const LINK_SHAPE = [
  { x: 0, y: 0, cls: 'pv-lk pv-lk-a' },
  { x: 1, y: 0, cls: 'pv-lk pv-lk-b' },
  { x: 2, y: 0, cls: 'pv-lk pv-lk-c' },
  { x: 0, y: 1, cls: 'pv-lk pv-lk-b' },
  { x: 1, y: 1, cls: 'pv-lk pv-lk-a' },
  { x: 2, y: 1, cls: 'pv-lk pv-lk-c' },
  { x: 0, y: 2, cls: 'pv-lk pv-lk-d' },
  { x: 1, y: 2, cls: 'pv-lk pv-lk-e' },
  { x: 2, y: 2, cls: 'pv-lk pv-lk-d' },
];

// 跳一跳：两块板 + 半空中的小人
const JUMP_SHAPE = [
  { x: 0, y: 2, cls: 'pv-jp-plat' },
  { x: 2, y: 2, cls: 'pv-jp-plat pv-jp-next' },
  { x: 1, y: 1, cls: 'pv-jp-hero' },
];

// 打砖块：一排骨砖、一颗球、一段挡板
const BREAK_SHAPE = [
  { x: 0, y: 0, cls: 'pv-bk pv-bk-a' },
  { x: 1, y: 0, cls: 'pv-bk pv-bk-b' },
  { x: 2, y: 0, cls: 'pv-bk pv-bk-a' },
  { x: 3, y: 0, cls: 'pv-bk pv-bk-b' },
  { x: 1, y: 1, cls: 'pv-bk-ball' },
  { x: 0, y: 2, cls: 'pv-bk-pad' },
  { x: 1, y: 2, cls: 'pv-bk-pad' },
  { x: 2, y: 2, cls: 'pv-bk-pad' },
];

// 数独：4×4 的盘面，填几个数字，空格留黑
const SUDOKU_DEMO = [1, 0, 0, 4, 0, 4, 1, 0, 4, 1, 0, 0, 0, 0, 4, 1];
const SUDOKU_SHAPE = SUDOKU_DEMO.map(function (v, i) {
  return {
    x: i % 4,
    y: Math.floor(i / 4),
    cls: v ? 'pv-sd pv-sd-on' : 'pv-sd',
    label: v ? String(v) : '',
  };
});

// 泡泡龙：六边形排布的一小团泡泡（圆的，靠 pv-bub 的圆角）
const BUBBLE_SHAPE = [
  { x: 1, y: 0, cls: 'pv-bub pv-bub-a' },
  { x: 0, y: 1, cls: 'pv-bub pv-bub-b' },
  { x: 1, y: 1, cls: 'pv-bub pv-bub-c' },
  { x: 2, y: 1, cls: 'pv-bub pv-bub-d' },
  { x: 1, y: 2, cls: 'pv-bub pv-bub-b' },
];

// 跑酷：小人 + 两根尖刺 + 一颗金币
const RUNNER_SHAPE = [
  { x: 0, y: 2, cls: 'pv-run-spike' },
  { x: 2, y: 2, cls: 'pv-run-spike' },
  { x: 1, y: 1, cls: 'pv-run-hero' },
  { x: 3, y: 0, cls: 'pv-run-coin' },
];

// 推箱子：一面墙、一个箱子、一个目标点、一个小人
const SOKOBAN_SHAPE = [
  { x: 0, y: 0, cls: 'pv-sk pv-sk-wall' },
  { x: 1, y: 0, cls: 'pv-sk pv-sk-wall' },
  { x: 2, y: 0, cls: 'pv-sk pv-sk-wall' },
  { x: 3, y: 0, cls: 'pv-sk pv-sk-wall' },
  { x: 2, y: 2, cls: 'pv-sk pv-sk-box' },
  { x: 3, y: 2, cls: 'pv-sk pv-sk-goal' },
  { x: 2, y: 1, cls: 'pv-sk pv-sk-me' },
];

// 三消：五颗不同色的宝石摆成一个能连上的十字
const MATCH3_SHAPE = [
  { x: 1, y: 0, cls: 'pv-g-red' },
  { x: 0, y: 1, cls: 'pv-g-yellow' },
  { x: 1, y: 1, cls: 'pv-g-cyan' },
  { x: 2, y: 1, cls: 'pv-g-purple' },
  { x: 1, y: 2, cls: 'pv-g-green' },
];

// 五子棋：3×3 的盘，斜着一串白子、两颗黑子
const GOMOKU_SHAPE = [];
for (let gy = 0; gy < 3; gy++) {
  for (let gx = 0; gx < 3; gx++) {
    GOMOKU_SHAPE.push({ x: gx, y: gy, cls: 'pv-gm' });
  }
}
GOMOKU_SHAPE[0] = { x: 0, y: 0, cls: 'pv-gm pv-gm-w' };
GOMOKU_SHAPE[4] = { x: 1, y: 1, cls: 'pv-gm pv-gm-w' };
GOMOKU_SHAPE[8] = { x: 2, y: 2, cls: 'pv-gm pv-gm-w' };
GOMOKU_SHAPE[6] = { x: 0, y: 2, cls: 'pv-gm pv-gm-b' };
GOMOKU_SHAPE[3] = { x: 0, y: 1, cls: 'pv-gm pv-gm-b' };

// 星际射击：底下小飞船、上面两架敌机、中间两颗子弹
const SHOOTER_SHAPE = [
  { x: 1, y: 0, cls: 'pv-ss-foe' },
  { x: 2, y: 1, cls: 'pv-ss-foe pv-ss-foe2' },
  { x: 1, y: 1, cls: 'pv-ss-shot' },
  { x: 2, y: 2, cls: 'pv-ss-shot' },
  { x: 1, y: 2, cls: 'pv-ss-ship' },
];

// 水果切切：三颗水果 + 一道斜着切过去的刀光
const SLICE_SHAPE = [
  { x: 0, y: 0, cls: 'pv-sl pv-sl-melon' },
  { x: 2, y: 0, cls: 'pv-sl pv-sl-orange' },
  { x: 1, y: 1, cls: 'pv-sl pv-sl-grape' },
  { x: 3, y: 1, cls: 'pv-sl pv-sl-lemon' },
  { x: 1, y: 2, cls: 'pv-sl-slash' },
  { x: 2, y: 2, cls: 'pv-sl-slash pv-sl-slash2' },
];

// 星港塔防：一条拐弯的航道、两座塔、一艘敌舰、右下角的星港
const TD_SHAPE = [
  { x: 0, y: 2, cls: 'pv-td-path' },
  { x: 1, y: 2, cls: 'pv-td-path' },
  { x: 2, y: 2, cls: 'pv-td-path' },
  { x: 2, y: 1, cls: 'pv-td-path' },
  { x: 3, y: 1, cls: 'pv-td-path' },
  { x: 0, y: 1, cls: 'pv-td-gun' },
  { x: 1, y: 1, cls: 'pv-td-cannon' },
  { x: 2, y: 0, cls: 'pv-td-foe' },
  { x: 3, y: 2, cls: 'pv-td-base' },
];

// 脉冲节拍：四条轨上错落往下掉的音符（金色那颗是金音符）
const PULSE_SHAPE = [
  { x: 0, y: 0, cls: 'pv-pl-note' },
  { x: 2, y: 0, cls: 'pv-pl-note pv-pl-gold' },
  { x: 1, y: 1, cls: 'pv-pl-note' },
  { x: 3, y: 1, cls: 'pv-pl-note' },
  { x: 2, y: 2, cls: 'pv-pl-note' },
  { x: 0, y: 2, cls: 'pv-pl-band' },
];

// 弹弓攻城：皮兜里的铁球、一条弧线、右上角的水晶和底下的木箱
const SLING_SHAPE = [
  { x: 0, y: 2, cls: 'pv-sg-ball' },
  { x: 1, y: 1, cls: 'pv-sg-dot' },
  { x: 2, y: 1, cls: 'pv-sg-dot' },
  { x: 3, y: 0, cls: 'pv-sg-gem' },
  { x: 3, y: 2, cls: 'pv-sg-box' },
  { x: 2, y: 2, cls: 'pv-sg-box' },
];

// 管道工：一道从左上拐到右下出水的通路
const PIPES_SHAPE = [
  { x: 0, y: 0, cls: 'pv-pp-src' },
  { x: 0, y: 1, cls: 'pv-pp-pipe' },
  { x: 1, y: 1, cls: 'pv-pp-pipe' },
  { x: 2, y: 1, cls: 'pv-pp-pipe' },
  { x: 2, y: 2, cls: 'pv-pp-sink' },
];

// 符文对决：上面的敌人、中间的血条、下面三张手牌
const RUNE_SHAPE = [
  { x: 1, y: 0, cls: 'pv-rn-foe' },
  { x: 0, y: 1, cls: 'pv-rn-hp' },
  { x: 1, y: 1, cls: 'pv-rn-hp' },
  { x: 2, y: 1, cls: 'pv-rn-hp pv-rn-hp-off' },
  { x: 0, y: 2, cls: 'pv-rn-card pv-rn-atk' },
  { x: 1, y: 2, cls: 'pv-rn-card pv-rn-blk' },
  { x: 2, y: 2, cls: 'pv-rn-card pv-rn-skl' },
];

// 每个游戏在列表里的位置只由这份表决定；预览图案的列数 / 行数也一起登记
const SHAPES = {
  tetris: [TETRIS_SHAPE, 4, 3],
  columns: [COLUMNS_SHAPE, 3, 3],
  huarong: [HUARONG_SHAPE, 3, 3],
  game2048: [GAME2048_SHAPE, 4, 4],
  snake: [SNAKE_SHAPE, 5, 4],
  othello: [OTHELLO_SHAPE, 4, 4],
  minesweeper: [MINES_SHAPE, 3, 3],
  maze: [MAZE_SHAPE, 3, 3],
  linklink: [LINK_SHAPE, 3, 3],
  jump: [JUMP_SHAPE, 3, 3],
  breakout: [BREAK_SHAPE, 4, 3],
  sudoku: [SUDOKU_SHAPE, 4, 4],
  bubble: [BUBBLE_SHAPE, 3, 3],
  runner: [RUNNER_SHAPE, 4, 3],
  sokoban: [SOKOBAN_SHAPE, 4, 3],
  match3: [MATCH3_SHAPE, 3, 3],
  gomoku: [GOMOKU_SHAPE, 3, 3],
  shooter: [SHOOTER_SHAPE, 3, 3],
  slice: [SLICE_SHAPE, 4, 3],
  td: [TD_SHAPE, 4, 3],
  pulse: [PULSE_SHAPE, 4, 3],
  sling: [SLING_SHAPE, 4, 3],
  pipes: [PIPES_SHAPE, 3, 3],
  rune: [RUNE_SHAPE, 3, 3],
};

function layout(shape, cols, rows, block) {
  const step = block || BLOCK;
  return {
    blocks: shape.map(function (cell, i) {
      return {
        i: i,
        left: cell.x * step,
        top: cell.y * step,
        cls: cell.cls,
        label: cell.label || '',
      };
    }),
    pvW: cols * step,
    pvH: rows * step,
  };
}

// 主题色要按不同透明度用几次（选中底色、描边、光晕），这里统一转成 rgba
function hexRgba(hex, alpha) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
}

const GAME_DEFS = [
  {
    key: 'tetris',
    name: '俄罗斯方块',
    acc: '#22d3ee',
    badge: '24 × 15',
    desc: '经典、娱乐、疯狂三种玩法，各自排行。',
    tag: '3 种模式',
    path: '/pages/tetris/index/index',
    chips: ['经典', '娱乐 3~5 格', '疯狂固定 5 格', '倍数分榜'],
  },
  {
    key: 'columns',
    name: '宝石方块',
    acc: '#a855f7',
    badge: '20 × 12',
    desc: '两颗一组下落，三颗同色即消（彩虹只补位）；每 3 分钟换加倍色并顶起一行。',
    tag: '3 种模式',
    path: '/pages/columns/index/index',
    chips: ['经典', '娱乐两行', '疯狂石头', '每 3 分钟顶行'],
  },
  {
    key: 'huarong',
    name: '数字华容道',
    acc: '#fbbf24',
    badge: '3–6 阶',
    desc: '滑动数字把 1、2、3… 归位，比步数也比用时。',
    tag: '4 种难度',
    path: '/pages/huarong/index/index',
    chips: ['3×3', '4×4', '5×5', '6×6', '步数 / 用时'],
  },
  {
    key: 'game2048',
    name: '数字合成',
    acc: '#fb923c',
    badge: '4 × 4',
    desc: '同数相撞合成两倍，一路合到 4096。',
    tag: '3 种难度',
    path: '/pages/game2048/index/index',
    chips: ['1024', '2048', '4096', '全服通关统计'],
  },
  {
    key: 'snake',
    name: '贪吃蛇',
    acc: '#4ade80',
    badge: '20 × 20',
    desc: '五色种子，1000 分过关；无尽模式没有上限。',
    tag: '3 种模式',
    path: '/pages/snake/index/index',
    chips: ['经典', '娱乐', '无尽', '1/1.2/1.5/2 倍速'],
  },
  {
    key: 'othello',
    name: '黑白棋',
    acc: '#cbd5e1',
    badge: '8 × 8',
    desc: '夹住就翻面，人机三档，也能和好友联机。',
    tag: 'AI / 联机',
    path: '/pages/othello/index/index',
    chips: ['人机对战', '同屏双人', '联机对战'],
  },
  {
    key: 'minesweeper',
    name: '扫雷',
    acc: '#f87171',
    badge: '9–16 阶',
    desc: '首点必安全，数字标出周围雷数，长按插旗。',
    tag: '3 种难度',
    path: '/pages/minesweeper/index/index',
    chips: ['9×9', '12×12', '16×16', '用时榜'],
  },
  {
    key: 'maze',
    name: '迷宫',
    acc: '#818cf8',
    badge: '9–17 阶',
    desc: '迷雾里找齐符文，再从右下角出去。',
    tag: '3 种难度',
    path: '/pages/maze/index/index',
    chips: ['找符文', '视野 2 格', '用时 / 步数'],
  },
  {
    key: 'linklink',
    name: '连连看',
    acc: '#2dd4bf',
    badge: '6–10 列',
    desc: '石块挡路、冰封要连两次的连连看。',
    tag: '3 种难度',
    path: '/pages/linklink/index/index',
    chips: ['石块 / 冰封', '重排 3 次', '用时 / 步数'],
  },
  {
    key: 'jump',
    name: '跳一跳',
    acc: '#fb7185',
    badge: '1–5 秒',
    desc: '按住蓄力，松手起跳，差得越少分越高。三种模式，娱乐只有两条命，高手越跳越窄。',
    tag: '分数榜',
    path: '/pages/jump/index/index',
    chips: ['50 / 30 / 20 / 10 分', '三模式分榜'],
  },
  {
    key: 'breakout',
    name: '打砖块',
    acc: '#38bdf8',
    badge: '3 档',
    desc: '拖动挡板接住小球，打光一层砖就进下一关。',
    tag: '分数榜',
    path: '/pages/breakout/index/index',
    chips: ['轻松', '标准', '挑战', '分数榜'],
  },
  {
    key: 'sudoku',
    name: '数独',
    acc: '#a3e635',
    badge: '4–9 阶',
    desc: '每行每列每宫都不重复，题目保证唯一解。',
    tag: '用时榜',
    path: '/pages/sudoku/index/index',
    chips: ['4×4', '6×6', '9×9', '地狱 18 提示', '用时榜'],
  },
  {
    key: 'bubble',
    name: '泡泡龙',
    acc: '#f472b6',
    badge: '10 × 14',
    desc: '瞄准发射，三颗同色连在一起就消；打空整屏进下一关，压到红线结束。',
    tag: '3 种模式',
    path: '/pages/bubble/index/index',
    chips: ['5/6/7 色', '隔几发顶一行', '悬空掉落', '分数榜'],
  },
  {
    key: 'runner',
    name: '跑酷',
    acc: '#34d399',
    badge: '4 档',
    desc: '自动向前跑，点一下跳、再点一下二段跳，横杆压下来就滑铲；撞一下掉一格血。',
    tag: '分数榜',
    path: '/pages/runner/index/index',
    chips: ['新手 / 普通 / 高手 / 仙人', '4 种道具', '护盾 5 秒', '撞了才掉血'],
  },
  {
    key: 'sokoban',
    name: '推箱子',
    acc: '#d97706',
    badge: '30 关',
    desc: '只能推、不能拉，把每个箱子都推上目标点；三档各 10 关。',
    tag: '进度榜',
    path: '/pages/sokoban/index/index',
    chips: ['2 箱', '3 箱', '4 箱', '撤销 / 重来', '通关数榜'],
  },
  {
    key: 'match3',
    name: '三消',
    acc: '#e879f9',
    badge: '8 × 8',
    desc: '交换相邻宝石，凑够三颗就消；掉落后还能接着连，连锁越深分越高。',
    tag: '分数榜',
    path: '/pages/match3/index/index',
    chips: ['60 秒冲刺', '25 步精算', '冰封 7 色', '连锁倍率'],
  },
  {
    key: 'gomoku',
    name: '五子棋',
    acc: '#e0b071',
    badge: '15 × 15',
    desc: '黑先白后，横竖斜连成五子即胜；三档 AI，也能一台手机两个人下。',
    tag: '对弈 / 用时榜',
    path: '/pages/gomoku/index/index',
    chips: ['机灵', '老练', '宗师', '同屏双人', '赢棋才上榜'],
  },
  {
    key: 'shooter',
    name: '星际射击',
    acc: '#7dd3fc',
    badge: '4 档',
    desc: '竖屏拖动飞船自动开火；四架战机各配僚机与大招，主机七级、僚机四级，撑到 BOSS 出场。',
    tag: '分数榜',
    path: '/pages/shooter/index/index',
    chips: ['巡航 / 突击 / 炼狱 / 无尽', '四架战机 × 固定僚机', '大招 + BOSS 三选一', '七级敌机 + 陨石'],
  },
  {
    key: 'slice',
    name: '水果切切',
    acc: '#ef4444',
    badge: '3 档',
    desc: '水果从桌边抛上来，手指划过就切开；一刀连切分数翻倍，漏果和炸弹各掉一条命。',
    tag: '分数榜',
    path: '/pages/slice/index/index',
    chips: ['悠闲 / 标准 / 狂暴', '连切 ×4', '金果三倍', '炸弹 -1 命'],
  },
  {
    key: 'td',
    name: '星港塔防',
    acc: '#60a5fa',
    badge: '15 波',
    desc: '敌舰沿三道弯的航道冲向星港，建塔、升级、卖塔换布局，守满 15 波。',
    tag: '分数榜',
    path: '/pages/td/index/index',
    chips: ['三座炮塔', '升级 / 卖出', '母舰波', '15 波通关'],
  },
  {
    key: 'pulse',
    name: '脉冲节拍',
    acc: '#ff477e',
    badge: '3 档 BPM',
    desc: '四条轨道上音符往下落，落到判定线时敲对应轨道；Perfect / Great / Good 三档判定，连击不断分越高。',
    tag: '分数榜',
    path: '/pages/pulse/index/index',
    chips: ['慢板 112 / 标准 132 / 狂想 152', '四轨双押', '金音符翻倍', '连击封顶 50'],
  },
  {
    key: 'sling',
    name: '弹弓攻城',
    acc: '#84cc16',
    badge: '3 档关卡',
    desc: '按住铁球往回拉，松手抛出去；箱子有耐久、水晶一碰就碎，拆底座能让整摞塌下来。',
    tag: '分数榜',
    path: '/pages/sling/index/index',
    chips: ['训练 / 标准 / 攻坚', '木箱 / 石头 / 水晶', '抛物线预览', '清关补 1 颗球'],
  },
  {
    key: 'pipes',
    name: '管道工',
    acc: '#06b6d4',
    badge: '3 档盘面',
    desc: '点管件转 90°，把水源从左侧入口一路接到右侧出口；通了立刻开下一关，用时算榜。',
    tag: '用时榜',
    path: '/pages/pipes/index/index',
    chips: ['5×4 / 6×5 / 7×6', '三档各 3~4 关', '水源不可转', '计时从第一次旋转起'],
  },
  {
    key: 'rune',
    name: '符文对决',
    acc: '#a78bfa',
    badge: '3 档塔高',
    desc: '回合制卡牌爬塔：每回合 3 点能量、5 张手牌，敌人先亮意图；清一层选一张牌，血撑到塔顶。',
    tag: '分数榜',
    path: '/pages/rune/index/index',
    chips: ['见习 / 老练 / 噩梦', '九种卡牌', '三选一构筑', '护甲只挡一回合'],
  },
];

// 小预览尺寸也一并留着（列表行太矮放不下图案，但尺寸字段有测试与后续复用），大预览给右侧详情栏
const GAMES = GAME_DEFS.map(function (def, i) {
  const s = SHAPES[def.key];
  const small = layout(s[0], s[1], s[2], BLOCK);
  const big = layout(s[0], s[1], s[2], BLOCK_LG);
  return {
    key: def.key,
    name: def.name,
    badge: def.badge,
    desc: def.desc,
    tag: def.tag,
    path: def.path,
    chips: def.chips,
    acc: def.acc,
    no: (i + 1 < 10 ? '0' : '') + (i + 1),
    // 选中态几处着色都在 js 里拼好，模板里只剩 {{sel === i ? item.xxx : ''}}
    rowSel: 'background:' + hexRgba(def.acc, 0.11) + ';box-shadow:inset 0 0 0 1px ' + hexRgba(def.acc, 0.4) + ';',
    barSel: 'background:' + def.acc + ';',
    txtSel: 'color:' + def.acc + ';',
    soft: hexRgba(def.acc, 0.1),
    line: hexRgba(def.acc, 0.45),
    blocks: small.blocks,
    pvW: small.pvW,
    pvH: small.pvH,
    blocksLg: big.blocks,
    pvWLg: big.pvW,
    pvHLg: big.pvH,
  };
});

const SEL_KEY = 'home_sel_v1';

Page({
  data: {
    games: GAMES,
    sel: 0,
    cur: GAMES[0],
    capRight: 100,
    narrow: false,
  },

  onLoad() {
    const cap = Safe.capsule();
    this.setData({
      capRight: cap.padRight,
      narrow: cap.width < 620,
      sel: 0,
      cur: GAMES[0],
    });
    // 上次看到哪个游戏，回来还停在哪一行（存档只是锦上添花，读不到就算了）
    let saved = null;
    try {
      saved = wx.getStorageSync(SEL_KEY);
    } catch (e) {
      saved = null;
    }
    if (saved) {
      const i = GAMES.findIndex(function (g) {
        return g.key === saved;
      });
      if (i > 0) this.setData({ sel: i, cur: GAMES[i] });
    }
  },

  // 左侧点一行：只换右边的内容，不跳页
  pickGame(event) {
    const ds = (event && event.currentTarget && event.currentTarget.dataset) || {};
    const i = Number(ds.i);
    if (!(i >= 0) || i >= GAMES.length) return;
    if (i === this.data.sel) return;
    this.setData({ sel: i, cur: GAMES[i] });
    try {
      wx.setStorageSync(SEL_KEY, GAMES[i].key);
    } catch (e) {
      // 存不进去不影响使用
    }
  },

  // 右侧按钮：进当前选中的那个游戏
  enterGame() {
    const cur = this.data.cur;
    if (!cur || !cur.path) return;
    wx.navigateTo({
      url: cur.path,
      fail() {
        wx.showToast({ title: '打开失败，请重试', icon: 'none' });
      },
    });
  },

  onShareAppMessage() {
    return {
      title: '游戏厅：二十四个小游戏，音游、弹弓、管道、卡牌都上了',
      path: '/pages/home/home',
    };
  },
});
