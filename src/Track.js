// 河道的纯数学部分(不碰 DOM / 渲染)：中心线、坐标换算、全局波浪、机关区域
import * as THREE from 'three';
import { RACE } from './config.js';

const STEP = 0.5;

/* ---------------------------------------------------------------- 波浪 */

// 涌浪：每隔 spacing 米一道，沿 +Z(顺流)推进。speed 高于鸭速，所以是“从背后追上来”
export const SURGE = { spacing: 150, speed: 27, width: 3.6, height: 1.2 };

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

// 赛道走向：[弧长 s, 朝向角(度)] 关键帧，帧间平滑过渡。朝向限制在 ±80° 内，河道不会自交；
// 相邻帧的转角/距离决定弯道半径(最急处约 18 米)
const HEADINGS = [
  [-40, 0], [75, 0],
  [125, 48], [188, -48], [232, 0], [292, 0],                       // S 弯
  [338, 76], [350, 76], [432, -78], [448, -78], [500, 0], [575, 0], // 发卡弯
  [618, 56], [682, -62], [746, 62], [808, -56], [846, 0], [900, 0], // 连续 S 弯
  [946, -76], [958, -76], [1040, 78], [1054, 78], [1104, 0], [1130, 0], // 发卡弯
  [1170, 42], [1226, -42], [1258, 0], [1500, 0]                    // 冲刺前最后一摆
];

function headingDeg(s) {
  let i = 1;
  while (i < HEADINGS.length - 1 && HEADINGS[i][0] < s) i++;
  const [s0, h0] = HEADINGS[i - 1];
  const [s1, h1] = HEADINGS[i];
  const k = THREE.MathUtils.clamp((s - s0) / (s1 - s0), 0, 1);
  return h0 + (h1 - h0) * k * k * (3 - 2 * k);
}

// samples[i] 对应弧长 i * STEP
function buildCenterline(length) {
  const samples = [];
  let x = 0;
  let z = 0;
  for (let s = 0; s <= length + 40; s += STEP) {
    const h = THREE.MathUtils.degToRad(headingDeg(s));
    const t = new THREE.Vector3(Math.sin(h), 0, Math.cos(h));
    const curve = THREE.MathUtils.degToRad(headingDeg(s + 4) - headingDeg(s - 4)) / 8; // 曲率(弧度/米)
    samples.push({ p: new THREE.Vector3(x, 0, z), t, curve });
    x += t.x * STEP;
    z += t.z * STEP;
  }
  return samples;
}

export class Track {
  constructor() {
    this.halfWidth = RACE.halfWidth;
    this.length = RACE.totalLength;
    this.samples = buildCenterline(this.length);
    this.zones = [];
  }

  // 河道坐标(s 沿河, l 横向, 正值在前进方向右侧) → 世界坐标
  toWorld(s, l, out = new THREE.Vector3(), y = 0) {
    const k0 = THREE.MathUtils.clamp(s / STEP, 0, this.samples.length - 1.001);
    const i = Math.floor(k0);
    const k = k0 - i;
    const a = this.samples[i];
    const b = this.samples[i + 1];
    const tx = a.t.x + (b.t.x - a.t.x) * k;
    const tz = a.t.z + (b.t.z - a.t.z) * k;
    return out.set(a.p.x + (b.p.x - a.p.x) * k - tz * l, y, a.p.z + (b.p.z - a.p.z) * k + tx * l);
  }

  headingAt(s) {
    const i = THREE.MathUtils.clamp(Math.round(s / STEP), 0, this.samples.length - 1);
    const t = this.samples[i].t;
    return Math.atan2(t.x, t.z);
  }

  // 曲率：正值表示朝 +heading 方向打弯
  curveAt(s) {
    return this.samples[THREE.MathUtils.clamp(Math.round(s / STEP), 0, this.samples.length - 1)].curve;
  }

  // 巡逻漩涡左右往复
  updateZones(time) {
    for (const zone of this.zones) {
      if (zone.patrol) zone.l = Math.sin(time * zone.patrol.speed + zone.patrol.phase) * zone.patrol.amp;
    }
  }

  // 每局重新随机大漩涡与激流加速带
  generateZones() {
    const types = [...Array(RACE.whirlpools).fill('whirlpool'), ...Array(RACE.rapids).fill('rapid')];
    types.sort(() => Math.random() - 0.5);
    const first = RACE.startS + 55;
    const span = RACE.finishS - 25 - first;
    this.zones = types.map((type, i) => {
      // 分段抖动，避免扎堆重叠
      const s = first + ((i + 0.15 + Math.random() * 0.7) / types.length) * span;
      const halfL = type === 'whirlpool' ? 1.9 + Math.random() * 0.7 : 1.5 + Math.random() * 0.6;
      const halfS = type === 'whirlpool' ? halfL * 1.25 : 7 + Math.random() * 4;
      const l = (Math.random() * 2 - 1) * (this.halfWidth - halfL - 0.3);
      return { type, s, l, halfS, halfL };
    });
    // 巡逻漩涡附近不再放固定机关
    this.zones = this.zones.filter((zone) => RACE.patrols.every((s) => Math.abs(zone.s - s) > 18));
    for (const [i, s] of RACE.patrols.entries()) {
      const halfL = 2.1;
      this.zones.push({
        type: 'whirlpool', s, l: 0, halfS: 2.6, halfL,
        patrol: { amp: this.halfWidth - halfL - 0.2, speed: 1.1 + i * 0.12, phase: Math.random() * 6.28 }
      });
    }
  }

  zoneAt(s, l) {
    for (const z of this.zones) {
      const ds = (s - z.s) / z.halfS;
      if (ds > 1 || ds < -1) continue;
      const dl = (l - z.l) / z.halfL;
      if (ds * ds + dl * dl < 1) return z;
    }
    return null;
  }
}
