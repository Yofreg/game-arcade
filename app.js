const Rank = require('./utils/rank.js');

App({
  onLaunch() {
    // 提前初始化云开发，避免第一次保存成绩时才握手；没有云环境时会自动降级本机存储
    Rank.initCloud();
  },

  globalData: {
    appName: '俄罗斯方块',
  },
});
