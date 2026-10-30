const Cloud = require('./utils/cloud.js');

App({
  onLaunch() {
    // 提前初始化云开发，避免第一次保存成绩时才握手。
    // 没有云环境时 init() 直接返回 false，业务层各自降级本机存储，游戏不受影响。
    Cloud.init();
  },

  globalData: {
    appName: '游戏厅',
  },
});
