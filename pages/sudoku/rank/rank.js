const RankPage = require('../../arcade/rankPage.js');

// 数独只有「用时」一个排序维度（失误只做记录），所以把排序表收成一档，
// 页面上的排序 chip 行也一并去掉。
Page(
  RankPage.create('sudoku', {
    sorts: [{ value: 'time', label: '按用时' }],
  })
);
