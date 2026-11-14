const RankPage = require('../../arcade/rankPage.js');

// 扫雷自己的榜单页：只读 minesweeper_rank，难度档位来自 utils/minesweeper.js 的三档
Page(RankPage.create('minesweeper'));
