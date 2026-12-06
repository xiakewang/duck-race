// 渲染器能力与移动端档位：main 创建渲染器后写入 aniso，其余模块读取
const mobile = matchMedia('(pointer: coarse)').matches;
export const gfx = {
  aniso: 4,
  mobile,
  maxDpr: mobile ? 1.75 : 2, // 手机固定 1.75(不再动态降分辨率)，桌面上限 2
  far: mobile ? 150 : 220, // 相机远裁剪面
  fog: mobile ? [34, 96] : [42, 118], // 雾起止距离：手机收紧，远处河道/河怪淡出
  cull: mobile ? 100 : 125, // 鸭子渲染距离
  particles: mobile ? 840 : 1400 // 粒子上限(手机约少 40%)
};
