// 河道的纯数学部分(不碰 DOM / 渲染)：中心线、坐标换算、全局波浪、机关区域
import { random } from './rng.js';
import * as THREE from 'three';
import { RACE, COURSE } from './config.js';

/* ---------------------------------------------------------------- 波浪 */

// 涌浪：每隔 spacing 米一道，沿 +Z(顺流)推进。speed 高于鸭速，所以是“从背后追上来”
export const SURGE = { spacing: 150, speed: 40, width: 3.6, height: 1.2 };

// [振幅, x 波数, z 波数, 角速度]。JS 与 GLSL 由同一张表生成，鸭子才能严丝合缝贴着水面
const WAVES = [
  [0.085, 0.24, 0.55, -4.2],
  [0.055, 0.9, 0.32, 2.3],
  [0.035, -0.6, 1.35, -7.5]
];

// 0~1：该处涌浪的强度
export function surgeAt(x, z, time) {
  const { spacing, speed, width } = SURGE;
  const phase = z + 0.12 * x - time * speed;
  const d = phase - spacing * Math.floor(phase / spacing) - spacing / 2;
  return Math.exp(-(d * d) / (width * width));
}

export function getWaveHeight(x, z, time) {
  let h = surgeAt(x, z, time) * SURGE.height;
  for (const [a, kx, kz, w] of WAVES) h += a * Math.sin(x * kx + z * kz + time * w);
  return h;
}

const f = (n) => n.toFixed(4);
export const WAVE_GLSL = /* glsl */ `
  float surgeAt(vec2 p, float t) {
    float phase = p.y + 0.12 * p.x - t * ${f(SURGE.speed)};
    float d = mod(phase, ${f(SURGE.spacing)}) - ${f(SURGE.spacing / 2)};
    return exp(-(d * d) / ${f(SURGE.width * SURGE.width)});
  }
  float getWaveHeight(vec2 p, float t) {  // p = 世界坐标 xz
    return surgeAt(p, t) * ${f(SURGE.height)}
      ${WAVES.map(([a, kx, kz, w]) => `+ ${f(a)} * sin(p.x * ${f(kx)} + p.y * ${f(kz)} + t * ${f(w)})`).join('\n      ')};
  }
`;

/* ---------------------------------------------------------------- 赛道 */

// 赛道走向：[弧长 s, 朝向角(度)] 关键帧，帧间平滑过渡(峰值曲率半径约 40 m)。
// 弯道约占全程 70%：高频率大半径连续 S 弯 + 长弧度 C 弯(没有急折角和发卡)，
// 弯与弯之间只留几米短直道；起跑前 3% 与冲刺前 ~14% 是直道。纯确定性生成(不用随机数)，每日全球赛各端一致。
const BEND_UNITS = [
  [[48, 0], [-48, 0], [48, 0], [-48, 0], [0, 0]], // 大半径连续 S 弯(摆幅 ±48°，出弯立刻反打衔接下一个弯)
  [[92, 20], [0, 0]], // 右长弧 C 弯
  [[-45, 0], [45, 0], [-45, 0], [45, 0], [0, 0]], // 左起连续 S 弯
  [[-92, 20], [0, 0]], // 左长弧 C 弯
  [[52, 0], [-52, 0], [52, 0], [0, 0]],
  [[-52, 0], [52, 0], [-52, 0], [0, 0]]
];
const TURN_LEN = 74; // 每弧度所需弧长：峰值曲率 = 1.5 / 74 ≈ 0.020(半径 ≥ 50 m，单个弯 5~6 s，足够攒满紫火)
function buildHeadings() {
  const R = RACE.finishS - RACE.startS;
  const at = (k) => RACE.startS + R * k;
  const frames = [[-40, 0], [at(0.03), 0]];
  const end = at(0.85);
  let s = at(0.03);
  let h = 0;
  const turnLen = (from, to) => (Math.abs(to - from) < 1 ? 0 : Math.max(110, TURN_LEN * THREE.MathUtils.degToRad(Math.abs(to - from))));
  const len = (to) => turnLen(h, to);
  const cost = (unit) => {
    let total = 0;
    let probe = h;
    for (const [to, hold] of unit) {
      total += turnLen(probe, to) + hold;
      probe = to;
    }
    return total;
  };
  // 按循环顺序取下一个放得下的单元；整段都放不下就收尾回直(尾巴上放不下大单元时会用更小的补位)
  for (let u = 0; ; u++) {
    let unit = null;
    for (let k = 0; k < BEND_UNITS.length && !unit; k++) {
      const cand = BEND_UNITS[(u + k) % BEND_UNITS.length];
      if (s + cost(cand) <= end) unit = cand;
    }
    if (!unit) break;
    for (const [to, hold] of unit) {
      s += len(to);
      frames.push([s, to]);
      h = to;
      if (hold) {
        s += hold;
        frames.push([s, to]);
      }
    }
    s += 6; // 弯间短直道
    frames.push([s, h]);
  }
  frames.push([Math.max(s + 30, at(0.86)), 0], [RACE.totalLength + 200, 0]);
  return frames;
}

// 超长赛程的走向：往返折叠(蛇形)。每条直道上做连续 S 弯(绕 0°/180° 摆动)，直道尽头做大半径 U 形回头，
// 回头始终朝 +x 一侧，所以整条河被折进约 10 km × 5 km 的区域，世界坐标不会随赛程变长而飞远(避免远距离浮点抖动)
const LANE = 4200; // 每条直道长度
const UTURN = 760; // 回头弯的弧长(约 R=240 m)
function buildUltraHeadings() {
  const end = RACE.finishS;
  const frames = [[-40, 0], [RACE.startS + 60, 0]];
  let s = RACE.startS + 60;
  let base = 0;
  let laneEnd = s + LANE;
  let i = 0;
  const amps = [52, 62, 56, 68, 58, 64];
  const gaps = [150, 185, 160, 205, 150, 180]; // 更密的大弧度 S 弯 + 频繁的大 C 弯
  while (s < end + 200) {
    const sign = i % 2 ? -1 : 1;
    if (s + gaps[i % gaps.length] > laneEnd) {
      // 回头：base ↔ 180-base，中间经过 90°(朝 +x)
      frames.push([s, base]);
      s += UTURN;
      base = 180 - base;
      frames.push([s, base]);
      s += 80;
      frames.push([s, base]);
      laneEnd = s + LANE;
      i = 0;
      continue;
    }
    if (end - s < 400) {
      // 冲刺直道：终点前 400 m 拉直
      frames.push([s, base], [end + 200, base]);
      break;
    }
    const amp = amps[i % amps.length];
    if (i % 3 === 2) frames.push([s - 40, base + sign * amp], [s + 40, base + sign * amp]); // 大 C 弯
    else frames.push([s, base + sign * amp]);
    s += gaps[i % gaps.length];
    i++;
  }
  if (frames.at(-1)[0] < end + 200) frames.push([end + 260, base]);
  return frames;
}

function headingDeg(s, HEADINGS) {
  let i = 1;
  while (i < HEADINGS.length - 1 && HEADINGS[i][0] < s) i++;
  const [s0, h0] = HEADINGS[i - 1];
  const [s1, h1] = HEADINGS[i];
  const k = THREE.MathUtils.clamp((s - s0) / (s1 - s0), 0, 1);
  return h0 + (h1 - h0) * k * k * (3 - 2 * k);
}

// 中心线采样存进 Float32Array：index i 对应弧长 i * step(普通赛程 0.5 m，超长赛程 1 m)
function buildCenterline(length, ultra) {
  const HEADINGS = ultra ? buildUltraHeadings() : buildHeadings();
  const step = ultra ? 1 : 0.5;
  const n = Math.floor((length + 40) / step) + 1;
  const px = new Float32Array(n);
  const pz = new Float32Array(n);
  const tx = new Float32Array(n);
  const tz = new Float32Array(n);
  const cv = new Float32Array(n);
  // 先沿 s 顺序算一遍朝向(游标只前进，O(n))，再由差分得到曲率
  const heading = new Float32Array(n);
  let cursor = 1;
  for (let i = 0; i < n; i++) {
    const s = i * step;
    while (cursor < HEADINGS.length - 1 && HEADINGS[cursor][0] < s) cursor++;
    const [s0, h0] = HEADINGS[cursor - 1];
    const [s1, h1] = HEADINGS[cursor];
    const k = THREE.MathUtils.clamp((s - s0) / (s1 - s0), 0, 1);
    heading[i] = h0 + (h1 - h0) * k * k * (3 - 2 * k);
  }
  const reach = Math.max(1, Math.round(4 / step));
  let x = 0;
  let z = 0;
  for (let i = 0; i < n; i++) {
    const h = THREE.MathUtils.degToRad(heading[i]);
    px[i] = x;
    pz[i] = z;
    tx[i] = Math.sin(h);
    tz[i] = Math.cos(h);
    const a = heading[Math.min(n - 1, i + reach)];
    const b = heading[Math.max(0, i - reach)];
    cv[i] = THREE.MathUtils.degToRad(a - b) / ((Math.min(n - 1, i + reach) - Math.max(0, i - reach)) * step);
    x += tx[i] * step;
    z += tz[i] * step;
  }
  if (ultra) {
    // 整体平移到包围盒中心：把最大坐标再砍一半
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < n; i += 8) {
      minX = Math.min(minX, px[i]); maxX = Math.max(maxX, px[i]);
      minZ = Math.min(minZ, pz[i]); maxZ = Math.max(maxZ, pz[i]);
    }
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    for (let i = 0; i < n; i++) {
      px[i] -= cx;
      pz[i] -= cz;
    }
  }
  return { px, pz, tx, tz, cv, n, step };
}

export class Track {
  constructor() {
    this.halfWidth = RACE.halfWidth;
    this.rebuild();
    this.zones = [];
    this.patrolZones = [];
    this.maxHalfS = 0;
  }

  // 按当前 RACE 的赛程长度重建中心线(切换赛程时调用，其他模块持有同一个 Track 引用)
  rebuild() {
    this.length = RACE.totalLength;
    this.ultra = COURSE.ultra;
    const line = buildCenterline(this.length, this.ultra);
    Object.assign(this, { px: line.px, pz: line.pz, tx: line.tx, tz: line.tz, cv: line.cv, count: line.n, step: line.step });
    if (this.ultra) {
      this.narrowFrom = RACE.finishS - 220;
      this.narrowTo = RACE.finishS - 150;
    } else {
      this.narrowFrom = RACE.startS + (RACE.finishS - RACE.startS) * 0.855;
      this.narrowTo = RACE.startS + (RACE.finishS - RACE.startS) * 0.885;
    }
  }

  // 该处的河道半宽：冲刺直道略窄
  halfAt(s) {
    const k = THREE.MathUtils.smoothstep(s, this.narrowFrom, this.narrowTo);
    return this.halfWidth * (1 - (1 - RACE.sprintNarrow) * k);
  }

  // 当前赛程所处的段落 0~3
  segmentAt(s) {
    if (this.ultra) return Math.floor(Math.max(0, s - RACE.startS) / 1000) % 4;
    const k = (s - RACE.startS) / (RACE.finishS - RACE.startS);
    return k < 0.2 ? 0 : k < 0.55 ? 1 : k < 0.85 ? 2 : 3;
  }

  // 河道坐标(s 沿河, l 横向, 正值在前进方向右侧) → 世界坐标
  toWorld(s, l, out = new THREE.Vector3(), y = 0) {
    const k0 = THREE.MathUtils.clamp(s / this.step, 0, this.count - 1.001);
    const i = Math.floor(k0);
    const k = k0 - i;
    const tx = this.tx[i] + (this.tx[i + 1] - this.tx[i]) * k;
    const tz = this.tz[i] + (this.tz[i + 1] - this.tz[i]) * k;
    return out.set(this.px[i] + (this.px[i + 1] - this.px[i]) * k - tz * l, y, this.pz[i] + (this.pz[i + 1] - this.pz[i]) * k + tx * l);
  }

  #index(s) {
    return THREE.MathUtils.clamp(Math.round(s / this.step), 0, this.count - 1);
  }

  headingAt(s) {
    const i = this.#index(s);
    return Math.atan2(this.tx[i], this.tz[i]);
  }

  // 曲率：正值表示朝 +heading 方向打弯
  curveAt(s) {
    return this.cv[this.#index(s)];
  }

  // 巡逻漩涡左右往复
  updateZones(time) {
    for (const zone of this.patrolZones) zone.l = Math.sin(time * zone.patrol.speed + zone.patrol.phase) * zone.patrol.amp;
  }

  // 机关按 s 排序并记下巡逻漩涡，zoneAt 用二分查找(超长赛程有上万个机关)
  indexZones() {
    this.zones.sort((a, b) => a.s - b.s);
    this.patrolZones = this.zones.filter((z) => z.patrol);
    this.maxHalfS = this.zones.reduce((m, z) => Math.max(m, z.halfS), 0);
  }

  // 区间 [s0, s1) 内的机关
  zonesIn(s0, s1) {
    const list = this.zones;
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].s < s0) lo = mid + 1;
      else hi = mid;
    }
    const out = [];
    for (let i = lo; i < list.length && list[i].s < s1; i++) out.push(list[i]);
    return out;
  }

  // 每局重新随机大漩涡与激流加速带：按赛道分段给不同密度，同类机关按间距均匀摊开
  generateZones() {
    if (this.ultra) return this.#generateUltraZones();
    const R = RACE.finishS - RACE.startS;
    const at = (k) => RACE.startS + R * k;
    const zones = [];
    const W = this.halfWidth / 6.5; // 横向分布范围随河宽等比例放大
    const jitter = (i, n) => (i + 0.2 + random() * 0.6) / n;
    const rapid = (s, l) => zones.push({ type: 'rapid', s, l, halfS: 7 + random() * 4, halfL: 1.5 + random() * 0.6 });
    const whirl = (s, l) => {
      const halfL = 1.9 + random() * 0.7;
      zones.push({ type: 'whirlpool', s, l: l ?? (random() * 2 - 1) * (this.halfWidth - halfL - 0.3), halfS: halfL * 1.25, halfL });
    };
    const spread = (from, to, count, fn) => {
      for (let i = 0; i < count; i++) fn(at(from) + jitter(i, count) * (at(to) - at(from)), i);
    };
    // A 起跑段：只有零星激流，给起跑一点小助推
    spread(0.06, 0.2, Math.round(R / 400), (s) => rapid(s, (random() * 2 - 1) * 4 * W));
    // 全程弯道：加速涡轮带放在弯心内侧(漂移切内线的奖励)，漩涡反过来放在弯外侧(被甩出去就挨罚)
    spread(0.04, 0.85, Math.round((R * 0.8) / 22), (s) => {
      const bend = this.curveAt(s);
      if (Math.abs(bend) > 0.008) rapid(s, -Math.sign(bend) * (2.6 + random() * 1.8) * W);
    });
    const outerWhirl = (s) => {
      const bend = this.curveAt(s);
      whirl(s, Math.abs(bend) > 0.008 ? Math.sign(bend) * (2.4 + random() * 2.2) * W : undefined);
    };
    spread(0.24, 0.52, Math.round(((R * 0.28) / 110) * RACE.density), outerWhirl);
    // 深渊激流段：漩涡密集
    spread(0.55, 0.85, Math.round(((R * 0.3) / 26) * RACE.density), outerWhirl);
    spread(0.55, 0.85, Math.round((R * 0.3) / 70), (s) => rapid(s, (random() * 2 - 1) * 4.5 * W));
    // D 冲刺直道：连续加速带，三条道交错
    spread(0.86, 0.985, Math.round((R * 0.125) / 18), (s, i) => rapid(s, ((i % 3) - 1) * 3.2 * W));
    this.zones = zones;
    // 巡逻漩涡附近不再放固定机关
    this.zones = this.zones.filter((zone) => RACE.patrols.every((s) => Math.abs(zone.s - s) > 18));
    for (const [i, s] of RACE.patrols.entries()) {
      const halfL = 2.1;
      this.zones.push({
        type: 'whirlpool', s, l: 0, halfS: 2.6, halfL,
        patrol: { amp: this.halfWidth - halfL - 0.2, speed: 1.1 + i * 0.12, phase: random() * 6.28 }
      });
    }
    this.indexZones();
  }

  // 超长赛程：每 1000 m 一个循环(平缓 → 激流 → 漩涡阵)，其间每 ~700 m 一个横向巡逻漩涡
  #generateUltraZones() {
    const zones = [];
    const W = this.halfWidth / 6.5;
    const rapid = (s, l) => zones.push({ type: 'rapid', s, l, halfS: 7 + random() * 4, halfL: 1.5 + random() * 0.6 });
    const whirl = (s) => {
      const halfL = 1.9 + random() * 0.7;
      zones.push({ type: 'whirlpool', s, l: (random() * 2 - 1) * (this.halfWidth - halfL - 0.3), halfS: halfL * 1.25, halfL });
    };
    const from = RACE.startS + 120;
    const to = RACE.finishS - 220;
    for (let block = 0, b0 = from; b0 < to; block++, b0 += 1000) {
      const kind = block % 3;
      const n = (count) => Math.max(1, Math.round(count * RACE.density));
      for (let i = 0; i < 3; i++) rapid(b0 + 60 + random() * 300 + i * 310, (random() * 2 - 1) * 4 * W);
      if (kind === 1) for (let i = 0; i < n(3); i++) whirl(b0 + 120 + (i + random() * 0.7) * 280);
      if (kind === 2) for (let i = 0; i < n(7); i++) whirl(b0 + 80 + (i + random() * 0.7) * 125);
      // 激流带放在弯心内侧抄近道
      for (let s = b0 + 40; s < b0 + 1000 && s < to; s += 90) {
        const bend = this.curveAt(s);
        if (Math.abs(bend) > 0.006) rapid(s, -Math.sign(bend) * (2.4 + random() * 1.6) * W);
      }
      if (b0 + 500 < to) {
        const halfL = 2.1;
        zones.push({
          type: 'whirlpool', s: b0 + 420 + random() * 120, l: 0, halfS: 2.6, halfL,
          patrol: { amp: this.halfWidth - halfL - 0.2, speed: 1.1 + random() * 0.4, phase: random() * 6.28 }
        });
      }
    }
    // 终点前 300 m 连续加速带
    for (let s = RACE.finishS - 300, i = 0; s < RACE.finishS - 12; s += 18, i++) rapid(s, ((i % 3) - 1) * 3.2 * W);
    this.zones = zones;
    this.indexZones();
  }

  zoneAt(s, l) {
    const list = this.zones;
    let lo = 0;
    let hi = list.length;
    const from = s - this.maxHalfS;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].s < from) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < list.length; i++) {
      const z = list[i];
      if (z.s - s > this.maxHalfS) break;
      const ds = (s - z.s) / z.halfS;
      if (ds > 1 || ds < -1) continue;
      const dl = (l - z.l) / z.halfL;
      if (ds * ds + dl * dl < 1) return z;
    }
    return null;
  }
}
