const RankPage = require('../../arcade/rankPage.js');

// 管道工自己的榜单页：只读 pipes_rank，按用时 / 旋转次数排
Page(RankPage.create('pipes'));
