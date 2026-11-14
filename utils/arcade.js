// 三个新游戏（扫雷 / 迷宫 / 连连看）的注册表。
//
// 每个游戏有自己的一套页面：难度页 pages/<game>/index、对局页 pages/<game>/game、
// 榜单页 pages/<game>/rank，以及自己的一张排行表（见 arcadeRank.js 的 COLLECTIONS）。
// 这里只收「名字 / 主色 / 难度表 / 难度顺序」这类跨页要用的元信息，
// 免得三份模式表各写一遍；页面与表本身是各自独立的。

const Mines = require('./minesweeper.js');
const Maze = require('./maze.js');
const Link = require('./linklink.js');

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
};

const GAME_ORDER = ['minesweeper', 'maze', 'linklink'];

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
  return g.modes[mode] ? mode : g.order[0];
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
