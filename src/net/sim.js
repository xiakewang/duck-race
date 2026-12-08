// 联机赛的确定性规则(纯函数，Worker 做权威模拟，客户端用同一份做本机预测)。
// 一维赛道进度 s + 横向 l；无鸭间碰撞(万人同场没法两两算)。
import { DRIFT, HANDLING, RACE, SKILLS, ITEMS, MONSTER, SPIN, BRAWL_COOLDOWN } from '../config.js';
import { RESCUE } from './rescue.js';

export const NET = {
  startS: 80,
  pace: 17.7,
  idlePace: 0.82,       // 自由漂流只有水流基础推力
  idleAfter: 10,        // 秒无操作 → 自由漂流
  driftDistance: 4800,  // 每日全球大漂流固定里程
  matchDistance: 3600,  // 真人匹配固定里程
  qualify: 0.8,         // 完赛率达到 80% 即可领奖
  grace: 45,            // 首位冲线后再等这么久收场
  countdown: 3,
  lobby: { first: 15, extend: 2, max: 30, lockAt: 50, lock: 5 },
  matchMin: 10,         // 真人匹配凑满这么多人才开始倒计时
  matchLobby: { first: 20, extend: 2, max: 45, lockAt: 100, lock: 5 },
  near: 60,             // AOI：每人只下发最近 60 名对手的完整状态
  farMax: 4000          // 远景轻量坐标上限(超过则等距抽样)
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const smoothstep = (x, a, b) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export const finishS = (distance) => NET.startS + distance;

// 房间名 → 玩法：g* 大漂流，mc*/mb* 真人匹配(经典/大乱斗)，p* 好友房
export const roomMode = (name) => (name[0] === 'g' ? 'drift' : name.startsWith('mc') ? 'classic' : name.startsWith('mb') ? 'brawl' : 'private');
export function rulesOf(mode) {
  const brawl = mode === 'drift' || mode === 'brawl';
  return {
    auto: mode === 'drift',                          // 零操作：自然漂流 + 自动放技能
    ranked: mode === 'classic' || mode === 'brawl',
    brawl,                                           // 道具箱更密、冲刺冷却更短、鸭子互相弹开
    boxSpacing: brawl ? 55 : 90,
    turboCooldown: SKILLS.turbo.cooldown * (brawl ? BRAWL_COOLDOWN : 1),
    shockCooldown: SKILLS.shock.cooldown * (brawl ? BRAWL_COOLDOWN : 1)
  };
}
// 大漂流里没人操控：让鸭子在水里轻轻摆动(前后端同一公式)
export const wander = (pid, t) => Math.sin(t * 0.45 + pid * 2.399) * 0.2;

// 道具箱开出的联机道具
const ONLINE_ITEMS = [
  ['ink', 0.13], ['nitro', 0.13], ['shockwave', 0.1], ['shield', 0.09], ['soap', 0.09], ['zap', 0.09],
  ['bomb', 0.08], ['giant', 0.07], ['freeze', 0.07], ['bait', 0.06], ['hook', 0.06], ['swap', 0.03]
];
export function rollOnlineItem(random = Math.random) {
  let r = random();
  return ONLINE_ITEMS.find(([, weight]) => (r -= weight) < 0)?.[0] ?? 'nitro';
}

// 与 Track.halfAt 一致：冲刺直道略窄
export function halfAt(s, distance) {
  const k = smoothstep(s, NET.startS + distance * 0.855, NET.startS + distance * 0.885);
  return RACE.halfWidth * (1 - (1 - RACE.sprintNarrow) * k);
}

export const createBody = (s = NET.startS, l = 0) => ({
  s, l, vs: 0, vl: 0, boost: 0, boostDur: 1, boostPower: 1, boostMul: 1, turbo: 0, turboCd: 0, nitro: 0, slow: 0, spin: 0, immune: 0, shield: 0, giant: 0, slip: 0, bumped: 0, frozen: 0, shockCd: 0, guard: 0,
  drift: 0, driftT: 0, finished: false, hang: 0, hangCool: 0, impact: 0, impactDrift: false
});

// input: { steer: -1..1, drift: bool }；asleep 时一律视为零输入。返回本步触发的漂移喷射段位(0 表示没有)
export function stepBody(d, input, dt, distance, asleep = false) {
  for (const key of ['boost', 'turbo', 'turboCd', 'nitro', 'slow', 'spin', 'immune', 'shield', 'giant', 'slip', 'bumped', 'frozen', 'shockCd', 'guard', 'hang', 'hangCool']) d[key] = Math.max(0, d[key] - dt);
  const half = halfAt(d.s, distance) - RACE.duckRadius;
  d.impact = 0; // 本步撞护栏的横向速度(客户端据此判定是否冲出去)
  // 悬在护栏外等救：贴着栏边慢速前进，不接受任何操控
  if (d.hang > 0 && !d.finished) {
    d.drift = d.driftT = d.vl = d.boost = d.turbo = d.nitro = 0;
    d.boostMul = 1;
    d.vs = damp(d.vs, NET.pace * RESCUE.slow, 3, dt);
    d.s += d.vs * dt;
    d.l = clamp(d.l, -half, half);
    return 0;
  }
  // 冰壶：失去操控，只顺着当前速度惯性滑行
  if (d.frozen > 0 && !d.finished) {
    d.drift = d.driftT = 0;
    d.vs *= Math.exp(-0.25 * dt);
    d.vl *= Math.exp(-0.6 * dt);
    d.s += d.vs * dt;
    d.l = clamp(d.l + d.vl * dt, -half, half);
    return 0;
  }
  const steer = asleep ? 0 : clamp(input.steer || 0, -1, 1);
  const drift = !asleep && Boolean(input.drift);
  let level = 0;

  if (!d.drift && drift && Math.abs(steer) > 0.2 && d.spin <= 0 && !d.finished) {
    d.drift = Math.sign(steer);
    d.driftT = 0;
  }
  if (d.drift) {
    if (!drift || d.spin > 0 || d.finished) {
      if (!asleep && d.spin <= 0 && !d.finished && d.driftT >= DRIFT.charge) {
        level = d.driftT >= DRIFT.charge3 ? 3 : d.driftT >= DRIFT.charge2 ? 2 : 1;
        d.boost = d.boostDur = [0, DRIFT.boost, DRIFT.boost2, DRIFT.boost3][level];
        d.boostPower = [0, DRIFT.multiplier, DRIFT.multiplier2, DRIFT.multiplier3][level];
      }
      d.drift = 0;
      d.driftT = 0;
    } else {
      d.driftT += dt;
      const k = Math.sign(steer) === d.drift ? 1 : Math.sign(steer) === -d.drift ? 0.3 : 0.7;
      d.vl = damp(d.vl, d.drift * DRIFT.steer * k, DRIFT.damp, dt);
    }
  }
  if (!d.drift) d.vl = damp(d.vl, d.spin > 0 ? 0 : steer * HANDLING.steerSpeed, asleep ? 2 : 9, dt);

  let target = NET.pace * (1.05 - 0.1 * (d.l / half) ** 2);
  if (asleep) {
    target *= NET.idlePace;
    d.boost = d.turbo = d.nitro = 0;
  }
  let want = 1;
  if (d.turbo > 0) want = SKILLS.turbo.multiplier;
  if (d.nitro > 0) want = Math.max(want, ITEMS.nitro.multiplier);
  if (d.giant > 0) want = Math.max(want, ITEMS.giant.multiplier);
  if (d.boost > 0) want = Math.max(want, 1 + (d.boostPower - 1) * Math.min(1, d.boost / (d.boostDur || 1)));
  d.boostMul = damp(d.boostMul, want, want > d.boostMul ? 7 : 2.2, dt);
  target *= d.boostMul;
  if (d.slow > 0) target *= 0.55;
  if (d.finished) target = Math.max(0, Math.min(6, (finishS(distance) + 60 - d.s) * 0.2));

  d.vs = damp(d.vs, target, 4, dt);
  d.s += d.vs * dt;
  d.l += d.vl * dt;
  if (Math.abs(d.l) > half) {
    d.impact = d.vl * Math.sign(d.l);
    d.impactDrift = Boolean(d.drift);
    if (d.drift) {
      d.drift = 0;
      d.driftT = 0;
      d.vs *= 0.92;
    }
    d.l = Math.sign(d.l) * half;
    d.vl = 0;
  }
  return level;
}

export function useTurbo(d, cooldown = SKILLS.turbo.cooldown) {
  if (d.turboCd > 0 || d.finished || d.frozen > 0) return false;
  d.turbo = SKILLS.turbo.duration;
  d.turboCd = cooldown;
  return true;
}

/* ---------------------------------------------------------------- 道具效果(服务器判定后，客户端对自己套用同一份) */

// 护盾和巨无霸状态下不吃道具
export const hittable = (d) => !d.finished && d.shield <= 0 && d.giant <= 0 && !(d.hang > 0);
export const canSlip = (d) => hittable(d) && d.nitro <= 0 && d.slip <= 0;

export function grow(d) {
  d.giant = ITEMS.giant.duration;
  d.slow = d.spin = 0;
}
// 踩肥皂打滑
export function slipOn(d) {
  d.spin = ITEMS.soap.spin;
  d.slow = ITEMS.soap.slow;
  d.boost = d.turbo = d.drift = d.driftT = 0;
  d.slip = ITEMS.soap.spin + SPIN.immunity;
}
export function zapped(d) {
  d.slow = Math.max(d.slow, ITEMS.zap.duration);
  d.boost = d.turbo = d.drift = d.driftT = 0;
}
// 被巨无霸撞飞：side 为弹开方向
export function bumpedBy(d, side) {
  d.vl += side * 14 * ITEMS.giant.fling;
  d.vs *= 0.5;
  d.boost = d.turbo = d.nitro = d.drift = d.driftT = 0;
  d.spin = Math.max(d.spin, 0.9);
  d.slow = Math.max(d.slow, 1);
  d.bumped = 2;
}

export function useShock(d, cooldown = SKILLS.shock.cooldown) {
  if (d.shockCd > 0 || d.finished || d.frozen > 0) return false;
  d.shockCd = cooldown;
  return true;
}
// 被气浪/爆炸震开：(ds, dl) 是相对爆心的位置，k 是力度，spin 秒内失控
export function blown(d, ds, dl, k, spin) {
  const dist = Math.hypot(ds, dl) || 1;
  d.vs = Math.max(0, d.vs * 0.55 + (ds / dist) * k * 0.7);
  d.vl += (dl / dist || (Math.random() < 0.5 ? -1 : 1)) * k * 1.1;
  d.boost = d.turbo = d.nitro = d.drift = d.driftT = 0;
  d.spin = Math.max(d.spin, spin);
}
export function freeze(d) {
  d.frozen = ITEMS.freeze.duration;
  d.boost = d.turbo = d.nitro = d.drift = d.driftT = 0;
}
export function hooked(d) {
  d.vs = Math.max(0, d.vs - 6);
  d.slow = Math.max(d.slow, 1.2);
  d.boost = d.turbo = 0;
}
// 抓钩拉扯一步：自己往前拽、目标往后拖；拉完给一段小喷
export function hookPull(from, target, t, dt) {
  const { time, pullSelf, pullFoe } = ITEMS.hook;
  if (from && t < time) from.s += Math.max(0, Math.min((target?.s ?? from.s + 20) - from.s - 1.8, pullSelf * dt));
  if (target && t < time) target.s = Math.max(NET.startS, target.s - pullFoe * dt);
  if (from && t >= time && t - dt < time) {
    from.boost = from.boostDur = 1;
    from.boostPower = 1.5;
  }
}
export const BAIT_WARN = 0.45; // 诱饵触手钻出前的预警

/* ---------------------------------------------------------------- 机关(按距离与开赛时间确定) */

export function buildBoxes(distance, spacing = 90) {
  const boxes = [];
  for (let s = NET.startS + 75; s < finishS(distance) - 60; s += spacing) {
    const half = halfAt(s, distance) - 1.2;
    for (let i = 0; i < 4; i++) boxes.push({ s, l: (i / 3 - 0.5) * 2 * half });
  }
  return boxes;
}

const LAIR = { period: 6, warn: 1.2, gap: 230 };
export function buildLairs(distance) {
  const lairs = [];
  const spots = [-0.42, 0.05, 0.42];
  for (let s = NET.startS + 300, i = 0; s < finishS(distance) - 200; s += LAIR.gap, i++) {
    lairs.push({ s, l: spots[(i * 2) % 3] * RACE.halfWidth, phase: (i * 1.7) % LAIR.period });
  }
  return lairs;
}

// 开赛后 t 秒时巢穴的状态：预警 → 触手拍出(cooldown，t 从 0 计) → 潜伏
export function lairState(lair, t) {
  const cycle = (t + lair.phase) % LAIR.period;
  if (cycle < LAIR.warn) return { state: 'warn', t: cycle, warnTime: LAIR.warn };
  if (cycle < LAIR.warn + MONSTER.cooldown) return { state: 'cooldown', t: cycle - LAIR.warn, warnTime: LAIR.warn };
  return { state: 'idle', t: 0, warnTime: LAIR.warn };
}

// (t0, t1] 之间是否拍下
export const lairStrikes = (lair, t0, t1) => Math.floor((t1 + lair.phase - LAIR.warn) / LAIR.period) > Math.floor((t0 + lair.phase - LAIR.warn) / LAIR.period);

export function grab(d, lair) {
  if (d.finished || d.hang > 0 || d.immune > 0 || d.shield > 0 || d.giant > 0 || Math.hypot(d.s - lair.s, d.l - lair.l) > MONSTER.radiusS) return false;
  d.s = Math.max(NET.startS, d.s - 18);
  d.vs = 0;
  d.boost = d.turbo = d.nitro = d.drift = d.driftT = 0;
  d.slow = 1.5;
  d.spin = 1.2;
  d.immune = 4;
  return true;
}
