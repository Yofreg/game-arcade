// 右上角胶囊（menu button）占位计算，供各页面顶部避让
// 横屏下胶囊固定在屏幕右上角，页面顶部右侧的内容会被它盖住
function capsule() {
  var rect = null;
  try {
    if (typeof wx !== 'undefined' && wx.getMenuButtonBoundingClientRect) {
      rect = wx.getMenuButtonBoundingClientRect();
    }
  } catch (err) {
    rect = null;
  }

  var win = null;
  try {
    if (typeof wx !== 'undefined') {
      if (wx.getWindowInfo) win = wx.getWindowInfo();
      else if (wx.getSystemInfoSync) win = wx.getSystemInfoSync();
    }
  } catch (err) {
    win = null;
  }
  var width = (win && Number(win.windowWidth)) || 667;

  var valid = rect && Number(rect.width) > 0 && Number(rect.left) > 0;
  if (!valid) {
    // 兜底：小程序胶囊宽约 87px、距屏幕右边约 7px，再留 6px 间隙
    return { padRight: 100, width: width, height: 32, top: 6, bottom: 38 };
  }

  var padRight = Math.max(0, Math.round(width - Number(rect.left)) + 6);
  var height = Math.round(Number(rect.height) || 32);
  return {
    padRight: padRight,
    width: width,
    height: height,
    top: Math.round(Number(rect.top) || 0),
    bottom: Math.round(Number(rect.bottom) || 0),
  };
}

module.exports = {
  capsule: capsule,
};
