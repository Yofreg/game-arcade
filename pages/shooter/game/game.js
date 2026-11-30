// 第十五版：页面定义整体搬到 def.js，火力测试页（pages/shooter/dps）直接复用同一份渲染，
// 两个页面画出来的飞船 / 陨石 / 子弹 / 大招完全一致。
const pageDef = require('./def.js');

Page(pageDef);
