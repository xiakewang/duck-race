// 渲染器能力与移动端档位：main 创建渲染器后写入 aniso，其余模块读取
const mobile = matchMedia('(pointer: coarse)').matches;
// iPhone / iPad(含伪装成 Mac 的 iPadOS)：Safari 显存紧张，像素比与阴影贴图都要收紧，防止白屏崩溃
const ua = navigator.userAgent || '';
export const isIOS = /iP(hone|ad|od)/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const gfx = {
  isIOS,
  shadowMapSize: isIOS ? 1024 : 2048, // iOS 阴影贴图上限 1024(当前未启用实时阴影，仅作为安全上限)
  aniso: 4,
  mobile,
  maxDpr: isIOS ? 1.5 : mobile ? 1.75 : 2, // iOS 固定上限 1.5；其余手机固定 1.75(不再动态降分辨率)；桌面上限 2
  far: mobile ? 150 : 220, // 相机远裁剪面
  fog: mobile ? [34, 96] : [42, 118], // 雾起止距离：手机收紧，远处河道/河怪淡出
  cull: mobile ? 100 : 125, // 鸭子渲染距离
  particles: mobile ? 840 : 1400 // 粒子上限(手机约少 40%)
};
