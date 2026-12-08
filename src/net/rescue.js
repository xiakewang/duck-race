// 冲出护栏后的「手动救回」(纯函数，单机、联机客户端、Worker 共用)。
// 物理坐标始终停在护栏内沿，“悬在栏外”只是画面偏移(见 Race.updateTransforms)，联机同步不会越界抖动。
export const RESCUE = {
  time: 2.5,       // 抢救窗口(秒)
  hold: 1.1,       // 需要累计反向发力这么久
  decay: 0.5,      // 松手时进度回落速度(倍)
  over: 1.35,      // 画面上悬出护栏多远(米)
  driftInto: 4.5,  // 漂移中撞栏的横向速度超过它就冲出去
  knockInto: 2.5,  // 被撞飞/打转时撞栏的门槛
  slow: 0.6,       // 悬空时只剩这么多水流速度
  cool: 2.5,       // 结束后这段时间内不会再次冲出
  tilt: 24         // 体感救回需要的反向倾角(度)
};

export const startRescue = (side) => ({ side, t: RESCUE.time, progress: 0 });

// input: { axis, pull, pad } 分别是键盘、体感/半屏长按、屏幕救援键的方向(-1/0/1)。返回 'saved' / 'fell' / null
export function stepRescue(rescue, input, dt) {
  const inward = -rescue.side;
  const pulling = input.axis === inward || input.pull === inward || input.pad === inward;
  rescue.pulling = pulling;
  rescue.progress = Math.max(0, rescue.progress + (pulling ? dt : -dt * RESCUE.decay) / RESCUE.hold);
  if (rescue.progress >= 1 - 1e-9) return 'saved';
  rescue.t -= dt;
  return rescue.t <= 0 ? 'fell' : null;
}

// 把结果套到鸭子(单机)或 body(联机)上。half 是该处允许的最大 |l|
export function settleRescue(d, side, saved, half) {
  if (saved) d.vl = -side * 3;
  else {
    d.l = side * half * 0.45;
    d.vl = 0;
    d.vs *= 0.45;
    d.slow = Math.max(d.slow, 1.2);
  }
  d.immune = Math.max(d.immune, 1.2);
}
