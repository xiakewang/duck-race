// 河道的纯数学部分(不碰 DOM / 渲染)：中心线、坐标换算、全局波浪、机关区域
import { random } from './rng.js';
import * as THREE from 'three';
import { RACE } from './config.js';

const STEP = 0.5;

/* ---------------------------------------------------------------- 波浪 */

// 涌浪：每隔 spacing 米一道，沿 +Z(顺流)推进。speed 高于鸭速，所以是“从背后追上来”
export const SURGE = { spacing: 150, speed: 54, width: 3.6, height: 1.2 };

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

// 赛道走向：[弧长 s, 朝向角(度)] 关键帧，帧间平滑过渡。朝向限制在 ±80° 内，河道不会自交。
// 按赛程长度分段生成：0~20% 宽阔起跑段 → 20~55% 连续 S 弯漂移段 → 55~85% 深渊激流段(几处发卡) → 85~100% 冲刺直道
function buildHeadings() {
  const R = RACE.finishS - RACE.startS;
  const at = (k) => RACE.startS + R * k;
  const frames = [[-40, 0], [at(0.08), 0]];
  // 起跑段：一个舒缓的小 S，让人先适应
  frames.push([at(0.12), 28], [at(0.165), -28], [at(0.2), 0]);
  // 连续 S 弯：间距约 80 m，幅度错落，适合持续漂移
  const amps = [50, 62, 56, 68, 52, 64, 58, 70];
  const sStart = at(0.21);
  const sEnd = at(0.53);
  const bends = Math.max(3, Math.round((sEnd - sStart) / 82));
  for (let i = 0; i < bends; i++) {
    const s = sStart + ((i + 0.5) / bends) * (sEnd - sStart);
    frames.push([s, (i % 2 ? -1 : 1) * amps[i % amps.length]]);
  }
  frames.push([at(0.555), 0], [at(0.58), 0]);
  // 激流段：平缓大摆 + 每隔一段一个发卡弯(长平台保证弯心半径)
  const rStart = at(0.6);
  const rEnd = at(0.83);
  const swings = Math.max(3, Math.round((rEnd - rStart) / 105));
  for (let i = 0; i < swings; i++) {
    const s = rStart + ((i + 0.5) / swings) * (rEnd - rStart);
    const hairpin = i % 3 === 1;
    frames.push([s - (hairpin ? 6 : 0), (i % 2 ? -1 : 1) * (hairpin ? 76 : 44)]);
    if (hairpin) frames.push([s + 6, (i % 2 ? -1 : 1) * 76]);
  }
  // 冲刺直道
  frames.push([at(0.86), 0], [RACE.totalLength + 200, 0]);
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

// samples[i] 对应弧长 i * STEP
function buildCenterline(length) {
  const HEADINGS = buildHeadings();
  const samples = [];
  let x = 0;
  let z = 0;
  for (let s = 0; s <= length + 40; s += STEP) {
    const h = THREE.MathUtils.degToRad(headingDeg(s, HEADINGS));
    const t = new THREE.Vector3(Math.sin(h), 0, Math.cos(h));
    const curve = THREE.MathUtils.degToRad(headingDeg(s + 4, HEADINGS) - headingDeg(s - 4, HEADINGS)) / 8; // 曲率(弧度/米)
    samples.push({ p: new THREE.Vector3(x, 0, z), t, curve });
    x += t.x * STEP;
    z += t.z * STEP;
  }
  return samples;
}

export class Track {
  constructor() {
    this.halfWidth = RACE.halfWidth;
    this.rebuild();
    this.zones = [];
  }

  // 按当前 RACE 的赛程长度重建中心线(切换赛程时调用，其他模块持有同一个 Track 引用)
  rebuild() {
    this.length = RACE.totalLength;
    this.samples = buildCenterline(this.length);
    this.narrowFrom = RACE.startS + (RACE.finishS - RACE.startS) * 0.855;
    this.narrowTo = RACE.startS + (RACE.finishS - RACE.startS) * 0.885;
  }

  // 该处的河道半宽：冲刺直道略窄
  halfAt(s) {
    const k = THREE.MathUtils.smoothstep(s, this.narrowFrom, this.narrowTo);
    return this.halfWidth * (1 - (1 - RACE.sprintNarrow) * k);
  }

  // 当前赛程所处的段落 0~3
  segmentAt(s) {
    const k = (s - RACE.startS) / (RACE.finishS - RACE.startS);
    return k < 0.2 ? 0 : k < 0.55 ? 1 : k < 0.85 ? 2 : 3;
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

  // 每局重新随机大漩涡与激流加速带：按赛道分段给不同密度，同类机关按间距均匀摊开
  generateZones() {
    const R = RACE.finishS - RACE.startS;
    const at = (k) => RACE.startS + R * k;
    const zones = [];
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
    spread(0.06, 0.2, Math.round(R / 400), (s) => rapid(s, (random() * 2 - 1) * 4));
    // B 连续 S 弯：激流带放在弯心内侧(抄近道)，只有极少漩涡
    spread(0.2, 0.55, Math.round((R * 0.35) / 24), (s, i) => {
      const bend = this.curveAt(s);
      if (Math.abs(bend) > 0.006) rapid(s, -Math.sign(bend) * (2.4 + random() * 1.6));
      else if (i % 4 === 0) rapid(s, (random() * 2 - 1) * 4);
    });
    spread(0.24, 0.52, Math.round(((R * 0.28) / 110) * RACE.density), (s) => whirl(s));
    // C 深渊激流段：漩涡密集
    spread(0.55, 0.85, Math.round(((R * 0.3) / 26) * RACE.density), (s) => whirl(s));
    spread(0.55, 0.85, Math.round((R * 0.3) / 70), (s) => rapid(s, (random() * 2 - 1) * 4.5));
    // D 冲刺直道：连续加速带，三条道交错
    spread(0.86, 0.985, Math.round((R * 0.125) / 18), (s, i) => rapid(s, ((i % 3) - 1) * 3.2));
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
