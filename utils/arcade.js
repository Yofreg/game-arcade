// 街机类游戏（扫雷 / 迷宫 / 连连看 / 打砖块 / 数独 / 泡泡龙 / 跑酷 / 推箱子）的注册表。
//
// 每个游戏有自己的一套页面：难度页 pages/<game>/index、对局页 pages/<game>/game、
// 榜单页 pages/<game>/rank，以及自己的一张排行表（见 arcadeRank.js / breakoutRank.js）。
// 这里只收「名字 / 主色 / 难度表 / 难度顺序」这类跨页要用的元信息，
// 免得几份模式表各写一遍；页面与表本身是各自独立的。

const Mines = require('./minesweeper.js');
const Maze = require('./maze.js');
const Link = require('./linklink.js');
const Break = require('./breakout.js');
const Sudoku = require('./sudoku.js');
const Bubble = require('./bubble.js');
const Runner = require('./runner.js');
const Sokoban = require('./sokoban.js');
const Match3 = require('./match3.js');
const Gomoku = require('./gomoku.js');
const Shooter = require('./shooter.js');
const Slice = require('./slice.js');
const Td = require('./td.js');
const Pulse = require('./pulse.js');
const Sling = require('./sling.js');
const Pipes = require('./pipes.js');
const Rune = require('./rune.js');

const GAMES = {
  minesweeper: {
    key: 'minesweeper',
    name: '扫雷',
    short: 'MINES',
    accent: 'amber',
    unit: '用时',
    modes: Mines.MODES,
    order: Mines.MODE_ORDER,
    path: '/pages/minesweeper/index/index',
    tip: '第一次点开的格子一定不是雷',
  },
  maze: {
    key: 'maze',
    name: '迷宫',
    short: 'MAZE',
    accent: 'violet',
    unit: '用时',
    modes: Maze.MODES,
    order: Maze.MODE_ORDER,
    path: '/pages/maze/index/index',
    tip: '每个迷宫只有一条通路',
  },
  linklink: {
    key: 'linklink',
    name: '连连看',
    short: 'LINK',
    accent: 'mint',
    unit: '用时',
    modes: Link.MODES,
    order: Link.MODE_ORDER,
    path: '/pages/linklink/index/index',
    tip: '拐点不超过两个就能连',
  },
  breakout: {
    key: 'breakout',
    name: '打砖块',
    short: 'BREAK',
    accent: 'sky',
    unit: '分数',
    modes: Break.MODES,
    order: Break.MODE_ORDER,
    defaultMode: 'normal',
    path: '/pages/breakout/index/index',
    tip: '打光一层砖就进下一关',
  },
  sudoku: {
    key: 'sudoku',
    name: '数独',
    short: 'SUDOKU',
    accent: 'lime',
    unit: '用时',
    modes: Sudoku.MODES,
    order: Sudoku.MODE_ORDER,
    defaultMode: 'hard',
    path: '/pages/sudoku/index/index',
    tip: '每行、每列、每宫都不重复',
  },
  bubble: {
    key: 'bubble',
    name: '泡泡龙',
    short: 'BUBBLE',
    accent: 'pink',
    unit: '分数',
    modes: Bubble.MODES,
    order: Bubble.MODE_ORDER,
    defaultMode: 'normal',
    path: '/pages/bubble/index/index',
    tip: '三颗同色连在一起就消',
  },
  runner: {
    key: 'runner',
    name: '跑酷',
    short: 'RUNNER',
    accent: 'mint',
    unit: '分数',
    modes: Runner.MODES,
    order: Runner.MODE_ORDER,
    defaultMode: 'normal',
    path: '/pages/runner/index/index',
    tip: '横杆要滑铲，尖刺要跳；撞一下掉一格血',
  },
  sokoban: {
    key: 'sokoban',
    name: '推箱子',
    short: 'SOKOBAN',
    accent: 'amber',
    unit: '通关',
    modes: Sokoban.PACKS,
    order: Sokoban.MODE_ORDER,
    defaultMode: 'easy',
    path: '/pages/sokoban/index/index',
    tip: '只能推、不能拉',
  },
  match3: {
    key: 'match3',
    name: '三消',
    short: 'MATCH3',
    accent: 'fuchsia',
    unit: '分数',
    modes: Match3.MODES,
    order: Match3.MODE_ORDER,
    defaultMode: 'sprint',
    path: '/pages/match3/index/index',
    tip: '一次交换能连好几层',
  },
  gomoku: {
    key: 'gomoku',
    name: '五子棋',
    short: 'GOMOKU',
    accent: 'wood',
    unit: '用时',
    modes: Gomoku.MODES,
    // 榜单只收三档 AI，双人模式不进 order（否则会多一个永远空着的 tab）
    order: Gomoku.MODE_ORDER,
    defaultMode: 'normal',
    path: '/pages/gomoku/index/index',
    tip: '连成五子即胜，赢了才上榜',
  },
  shooter: {
    key: 'shooter',
    name: '星际射击',
    short: 'SHOOTER',
    accent: 'ice',
    unit: '分数',
    modes: Shooter.MODES,
    order: Shooter.MODE_ORDER,
    defaultMode: 'assault',
    path: '/pages/shooter/index/index',
    tip: '躲弹幕，别撞机',
  },
  slice: {
    key: 'slice',
    name: '水果切切',
    short: 'SLICE',
    accent: 'red',
    unit: '分数',
    modes: Slice.MODES,
    order: Slice.MODE_ORDER,
    defaultMode: 'normal',
    path: '/pages/slice/index/index',
    tip: '一刀连切，小心炸弹',
  },
  td: {
    key: 'td',
    name: '星港塔防',
    short: 'TOWER',
    accent: 'blue',
    unit: '分数',
    modes: Td.MODES,
    order: Td.MODE_ORDER,
    defaultMode: 'normal',
    path: '/pages/td/index/index',
    tip: '漏一艘就少一格耐久',
  },
  pulse: {
    key: 'pulse',
    name: '脉冲节拍',
    short: 'PULSE',
    accent: 'pink',
    unit: '分数',
    modes: Pulse.MODES,
    order: Pulse.MODE_ORDER,
    defaultMode: 'normal',
    path: '/pages/pulse/index/index',
    tip: '音符落到底线时敲对应轨道',
  },
  sling: {
    key: 'sling',
    name: '弹弓攻城',
    short: 'SLING',
    accent: 'lime',
    unit: '分数',
    modes: Sling.MODES,
    order: Sling.MODE_ORDER,
    defaultMode: 'normal',
    path: '/pages/sling/index/index',
    tip: '拉皮筋蓄力，砸碎水晶就过关',
  },
  pipes: {
    key: 'pipes',
    name: '管道工',
    short: 'PIPES',
    accent: 'sky',
    unit: '用时',
    modes: Pipes.MODES,
    order: Pipes.MODE_ORDER,
    defaultMode: 'normal',
    path: '/pages/pipes/index/index',
    tip: '转动管件，把水从入口接到出口',
  },
  rune: {
    key: 'rune',
    name: '符文对决',
    short: 'RUNE',
    accent: 'violet',
    unit: '分数',
    modes: Rune.MODES,
    order: Rune.MODE_ORDER,
    defaultMode: 'normal',
    path: '/pages/rune/index/index',
    tip: '先看敌人意图，再算这回合怎么出牌',
  },
};

const GAME_ORDER = [
  'minesweeper',
  'maze',
  'linklink',
  'breakout',
  'sudoku',
  'bubble',
  'runner',
  'sokoban',
  'match3',
  'gomoku',
  'shooter',
  'slice',
  'td',
  'pulse',
  'sling',
  'pipes',
  'rune',
];

function gameOf(game) {
  return GAMES[game] || null;
}

function gameName(game) {
  const g = gameOf(game);
  return g ? g.name : '';
}

function modeInfo(game, mode) {
  const g = gameOf(game);
  if (!g) return null;
  return g.modes[mode] || g.modes[g.order[0]];
}

function modeName(game, mode) {
  const info = modeInfo(game, mode);
  return info ? info.name : '';
}

function modeOf(game, mode) {
  const g = gameOf(game);
  if (!g) return '';
  return g.modes[mode] ? mode : g.defaultMode || g.order[0];
}

// 排行榜页的 tab：每种难度带上尺寸与全服完成局数
function tabsOf(game, counts) {
  const g = gameOf(game);
  if (!g) return [];
  return g.order.map(function (key) {
    const info = g.modes[key];
    return {
      key: key,
      name: info.name,
      label: info.label,
      count: counts && counts[key] ? counts[key] : 0,
    };
  });
}

module.exports = {
  GAMES: GAMES,
  GAME_ORDER: GAME_ORDER,
  gameOf: gameOf,
  gameName: gameName,
  modeInfo: modeInfo,
  modeName: modeName,
  modeOf: modeOf,
  tabsOf: tabsOf,
};
