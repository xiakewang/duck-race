// 出界规则(纯函数，单机、联机客户端、Worker 共用)：寻常蹭栏弹回河道；
// 漂移或被撞得太猛就翻出护栏，当场落水并复位回赛道
export const OUT = {
  driftInto: 4.5,  // 漂移中撞栏的横向速度超过它就冲出去
  knockInto: 2.5,  // 被撞飞/打转时撞栏的门槛
  over: 1.35,      // 落水水花在护栏外多远(米)
  cool: 2.5        // 复位后这段时间内不会再次冲出
};

// 落水复位，套到鸭子(单机)或 body(联机)上。half 是该处允许的最大 |l|
export function fallBack(d, side, half) {
  d.l = side * half * 0.45;
  d.vl = 0;
  d.vs *= 0.45;
  d.slow = Math.max(d.slow, 1.2);
  d.immune = Math.max(d.immune, 1.2);
}
