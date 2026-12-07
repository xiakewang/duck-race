// 联机近景鸭群的轻量弹性碰撞。只改「画在哪」(pushS / pushL 偏移)，不改里程和横向坐标：
// 服务器的进度、排名、机关判定都不受影响，起跑线再挤也不可能把谁卡住。

export const SOFT = {
  radius: 1.5,     // 两鸭中心的最小间距(米)，约等于放大后的鸭身宽度
  stiffness: 14,   // 推开速度
  relax: 1.2,      // 周围空了之后偏移回零的速度
  maxL: 3.5,       // 对手最多被横向挤开这么远
  maxS: 1.6,       // 前后只做少量错位(一排挤不下时)
  selfMaxL: 0.45,  // 自己几乎不挪：画面要和真实判定位置对得上
  selfShare: 0.15  // 和自己顶在一起时，由对方让开
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ducks: [{ id, s, l, isPlayer, pushS, pushL }]；limitAt(s): 该处允许的最大 |l|
export function separate(ducks, dt, limitAt) {
  const { radius, stiffness, relax, maxL, maxS, selfMaxL, selfShare } = SOFT;
  const keep = Math.exp(-relax * dt);
  for (const duck of ducks) {
    duck.pushS = (duck.pushS || 0) * keep;
    duck.pushL = (duck.pushL || 0) * keep;
  }
  const gain = Math.min(0.5, stiffness * dt);
  for (let i = 0; i < ducks.length; i++) {
    const a = ducks[i];
    for (let j = i + 1; j < ducks.length; j++) {
      const b = ducks[j];
      const ds = b.s + b.pushS - a.s - a.pushS;
      if (ds >= radius || ds <= -radius) continue;
      const dl = b.l + b.pushL - a.l - a.pushL;
      if (dl >= radius || dl <= -radius) continue;
      const d = Math.hypot(ds, dl);
      if (d >= radius) continue;
      // 完全重合时按编号定左右，两只必然往相反方向走
      const side = Math.abs(dl) > 0.02 ? Math.sign(dl) : a.id < b.id ? 1 : -1;
      const push = (radius - d) * gain;
      const wa = a.isPlayer ? selfShare : b.isPlayer ? 1 - selfShare : 0.5;
      const wb = 1 - wa;
      a.pushL -= side * push * wa;
      b.pushL += side * push * wb;
      const along = (d > 0.02 ? ds / d : side) * push * 0.35;
      a.pushS -= along * wa;
      b.pushS += along * wb;
    }
  }
  for (const duck of ducks) {
    const reach = duck.isPlayer ? selfMaxL : maxL;
    duck.pushL = clamp(duck.pushL, -reach, reach);
    duck.pushS = duck.isPlayer ? 0 : clamp(duck.pushS, -maxS, maxS);
    // 不能挤上岸
    const limit = limitAt(duck.s);
    duck.pushL = clamp(duck.l + duck.pushL, -limit, limit) - duck.l;
  }
}
