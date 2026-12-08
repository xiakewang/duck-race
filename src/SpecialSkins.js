// 特别限定 / 情侣皮肤：专属材质(程序化着色)、挂件、尾流粒子
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paint } from './DuckModels.js';
import { SHAPE } from './Particles.js';
import { ANIME_MATERIALS, ANIME_PARTS, animeTrails } from './AnimeSkins.js';
import { REDO_MATERIALS, REDO_PARTS, redoTrails } from './skins/redo.js';
import { COUTURE_MATERIALS, COUTURE_PARTS, coutureTrails } from './skins/couture.js';
import { CINEMA_MATERIALS, CINEMA_PARTS, cinemaTrails } from './skins/cinema.js';
import { demonMaterial, demonParts, demonTrail } from './skins/demon.js';
import { diyMaterial, diyParts, DIY_TRAILS } from './skins/diy.js';
import { REWARD_PARTS, rewardTrails } from './skins/reward.js';
import { DIY } from './Diy.js';

/* ---------------------------------------------------------------- 身体材质 */

const NOISE = /* glsl */ `
  float h31(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1, 0.17, 0.23)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + 1.0), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { return n3(p) * 0.6 + n3(p * 2.1 + 7.0) * 0.28 + n3(p * 4.3 + 13.0) * 0.12; }
`;

// surface 里改 diffuseColor，glow 里累加 totalEmissiveRadiance；可用 vObj(模型空间坐标)、uTime、facing
function shaderMaterial(key, params, time, surface, glow) {
  const material = new THREE.MeshPhysicalMaterial(params);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vObj;\nuniform float uTime;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${surface}`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\nfloat facing = 1.0 - saturate(dot(normal, normalize(vViewPosition)));\n${glow}`
      );
  };
  material.customProgramCacheKey = () => `duck-special-${key}`;
  return material;
}

const MATERIALS = {
  // 流光银蓝宇航涂装
  twinstar: (time) => shaderMaterial('twinstar', { color: '#c8d8f4', roughness: 0.2, metalness: 0.75, clearcoat: 1 }, time,
    `float flow = fbm(vObj * 3.0 + vec3(uTime * 0.25, -uTime * 0.18, 0.0));
     diffuseColor.rgb = mix(vec3(0.72, 0.8, 0.95), vec3(0.1, 0.24, 0.75), smoothstep(0.46, 0.62, flow));
     float seam = smoothstep(0.035, 0.0, abs(fract(vObj.y * 3.4) - 0.5) - 0.012);
     diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.1, 0.28), seam * 0.8);`,
    `float band = pow(max(0.0, sin((vObj.y * 1.4 + vObj.z) * 5.0 - uTime * 2.6)), 12.0);
     totalEmissiveRadiance += vec3(0.35, 0.7, 1.0) * band * 0.9 + diffuseColor.rgb * 0.12 + vec3(0.3, 0.55, 1.0) * pow(facing, 2.5) * 0.7;`),

  // 錾花金甲
  goldsaint: (time) => shaderMaterial('goldsaint', { color: '#ffe066', roughness: 0.14, metalness: 0.92, clearcoat: 1, clearcoatRoughness: 0.08 }, time,
    `float scale = abs(fract(vObj.y * 5.0 + 0.5 * abs(fract(vObj.x * 4.0 + vObj.z * 4.0) - 0.5)) - 0.5);
     diffuseColor.rgb *= 0.9 + 0.14 * smoothstep(0.02, 0.2, scale);
     diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.78, 0.2), smoothstep(0.6, 0.8, fbm(vObj * 2.6)) * 0.5);`,
    `float sweep = smoothstep(0.86, 1.0, sin((vObj.y + vObj.x * 0.6) * 4.0 - uTime * 2.2));
     totalEmissiveRadiance += vec3(1.0, 0.9, 0.55) * sweep * 0.65 + diffuseColor.rgb * 0.05 + vec3(1.0, 0.74, 0.2) * pow(facing, 2.6) * 0.75;
     vec3 cell = floor(vObj * 11.0);
     float seed = h31(cell);
     float glint = step(0.9, seed) * smoothstep(0.34, 0.02, length(fract(vObj * 11.0) - 0.5));
     totalEmissiveRadiance += vec3(1.0, 0.96, 0.8) * glint * pow(0.5 + 0.5 * sin(uTime * 3.0 + seed * 80.0), 10.0) * 3.0;`),

  galaxy: (time) => shaderMaterial('galaxy', { color: '#1c1060', roughness: 0.18, metalness: 0.2, clearcoat: 1 }, time,
    `float neb = fbm(vObj * 3.2 + vec3(0.0, uTime * 0.12, 0.0));
     diffuseColor.rgb = mix(vec3(0.012, 0.006, 0.09), vec3(0.2, 0.03, 0.46), smoothstep(0.35, 0.72, neb));
     diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.22, 0.55), smoothstep(0.55, 0.8, fbm(vObj * 5.0 + 11.0)));`,
    `vec3 cell = floor(vObj * 17.0);
     float seed = h31(cell);
     float star = step(0.9, seed) * smoothstep(0.34, 0.05, length(fract(vObj * 17.0) - 0.5));
     totalEmissiveRadiance += vec3(0.85, 0.92, 1.0) * star * (0.5 + 1.8 * pow(0.5 + 0.5 * sin(uTime * 4.0 + seed * 90.0), 4.0));
     totalEmissiveRadiance += diffuseColor.rgb * 0.35 + vec3(0.25, 0.18, 0.95) * pow(facing, 2.2) * 0.9;`),

  ghost: (time) => {
    const material = shaderMaterial('ghost', { color: '#3fe8d0', roughness: 0.12, clearcoat: 1 }, time,
      `diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.4, 0.75), smoothstep(0.45, 0.75, fbm(vObj * 4.0 - vec3(0.0, uTime * 0.5, 0.0))));`,
      `float wisp = fbm(vObj * 5.0 - vec3(0.0, uTime * 1.4, 0.0));
       totalEmissiveRadiance += diffuseColor.rgb * 0.22 + vec3(0.2, 1.0, 0.86) * pow(facing, 2.0) * (0.7 + 1.1 * wisp);
       diffuseColor.a = mix(0.42, 0.96, pow(facing, 1.3));`);
    material.transparent = true;
    return material;
  },

  koi: (time) => shaderMaterial('koi', { color: '#fff8ee', roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.04 }, time,
    `float red = smoothstep(0.51, 0.54, fbm(vObj * 2.7 + vec3(3.1, 1.7, 5.2)));
     float gold = smoothstep(0.56, 0.59, fbm(vObj * 3.4 + vec3(9.0, 4.0, 1.0)));
     diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.045, 0.02), red);
     diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.56, 0.02), gold);
     // 后背鱼鳞纹
     vec2 scale = vec2(vObj.x * 11.0, vObj.z * 11.0 + 0.5 * mod(floor(vObj.x * 11.0), 2.0));
     float arc = 1.0 - smoothstep(0.03, 0.09, abs(length(fract(scale) - vec2(0.5, 0.25)) - 0.45));
     diffuseColor.rgb *= 1.0 - arc * 0.22 * step(vObj.z, 0.05) * step(0.4, vObj.y) * step(vObj.y, 0.85);`,
    `totalEmissiveRadiance += diffuseColor.rgb * 0.12 + vec3(1.0, 0.75, 0.2) * pow(facing, 3.0) * (0.35 + 0.2 * sin(uTime * 3.0));`),

  berry: (time) => shaderMaterial('berry', { color: '#ff7fa8', roughness: 0.2, clearcoat: 1 }, time,
    `float t = smoothstep(0.48, 1.2, vObj.y + 0.09 * sin(vObj.x * 8.0 + vObj.z * 5.0));
     diffuseColor.rgb = mix(vec3(1.0, 0.12, 0.31), vec3(1.0, 0.78, 0.72), t);
     // 草莓籽压纹
     vec2 uv = vec2(atan(vObj.x, vObj.z) * 3.2, vObj.y * 9.0);
     uv.x += 0.5 * mod(floor(uv.y), 2.0);
     float seed = 1.0 - smoothstep(0.1, 0.18, length((fract(uv) - 0.5) * vec2(1.5, 1.0)));
     diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.92, 0.55), seed * (1.0 - t * 0.7));`,
    `totalEmissiveRadiance += diffuseColor.rgb * 0.08 + vec3(1.0, 0.4, 0.55) * pow(facing, 2.2) * 0.45;`),

  soda: (time) => shaderMaterial('soda', { color: '#4fc8f0', roughness: 0.14, clearcoat: 1 }, time,
    `float t = smoothstep(0.48, 1.2, vObj.y + 0.09 * sin(vObj.x * 8.0 + vObj.z * 5.0));
     diffuseColor.rgb = mix(vec3(0.0, 0.36, 0.78), vec3(0.72, 0.97, 0.98), t);
     // 汽水波纹压花
     float wave = 1.0 - smoothstep(0.06, 0.14, abs(fract(vObj.y * 6.5 + 0.18 * sin(atan(vObj.x, vObj.z) * 7.0)) - 0.5));
     diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 1.0, 1.0), wave * 0.45 * (1.0 - t * 0.6));`,
    `vec3 q = vObj * 9.0 - vec3(0.0, uTime * 2.0, 0.0);
     float fizz = step(0.86, h31(floor(q))) * (1.0 - smoothstep(0.12, 0.28, length(fract(q) - 0.5)));
     totalEmissiveRadiance += diffuseColor.rgb * 0.08 + vec3(0.35, 0.8, 1.0) * pow(facing, 2.2) * 0.5 + vec3(fizz) * 0.7;`)
};

const ALL_MATERIALS = { ...MATERIALS, ...ANIME_MATERIALS, ...REDO_MATERIALS, ...COUTURE_MATERIALS, ...CINEMA_MATERIALS, demon: demonMaterial, diy: diyMaterial };
const ALL_PARTS = { ...ANIME_PARTS, ...REDO_PARTS, ...COUTURE_PARTS, ...CINEMA_PARTS, ...REWARD_PARTS, demon: demonParts };

// model 供需要按造型对齐衣领的皮肤使用；贴图本身按皮肤名缓存复用
export const createSpecialMaterial = (key, time, model) => ALL_MATERIALS[key](time, model);

/* ---------------------------------------------------------------- 挂件 */

// 各造型背部与体侧的位置
export function bodyAnchors(model) {
  const p = model.full.body.attributes.position;
  let back = 0;
  let side = 0;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < 0.48 || y > 0.62) continue;
    if (Math.abs(p.getX(i)) < 0.28) back = Math.min(back, p.getZ(i));
    if (Math.abs(p.getZ(i) + 0.1) < 0.12) side = Math.max(side, Math.abs(p.getX(i)));
  }
  return { back, side: side || 0.45 };
}

const basic = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, toneMapped: false, ...extra });
const additive = (color, opacity) => basic(color, { transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });

function ringParts(root) {
  const spin = new THREE.Group();
  const geometry = new THREE.TorusGeometry(0.9, 0.03, 6, 72).toNonIndexed();
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const a = new THREE.Color('#7ff0ff');
  const b = new THREE.Color('#d36bff');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) c.lerpColors(a, b, 0.5 + 0.5 * Math.sin(Math.atan2(pos.getY(i), pos.getX(i)) * 3)).toArray(colors, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const ring = new THREE.Mesh(geometry, basic('#ffffff', { vertexColors: true }));
  ring.rotation.x = Math.PI / 2;
  const disc = new THREE.Mesh(new THREE.RingGeometry(0.7, 1.08, 72), additive('#8a6bff', 0.3));
  disc.rotation.x = -Math.PI / 2;
  const moon = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 9), basic('#fff2a8'));
  moon.position.x = 0.9;
  spin.add(ring, disc, moon);
  const tilt = new THREE.Group();
  tilt.position.y = 0.56;
  tilt.rotation.set(0.22, 0, 0.2);
  tilt.add(spin);
  root.add(tilt);
  return (time) => (spin.rotation.y = time * 1.4);
}

const orbit = (time, i) => {
  const a = time * 2.2 + i * Math.PI;
  return [Math.cos(a) * 0.95, 0.7 + Math.sin(time * 3 + i * 2) * 0.16, Math.sin(a) * 0.95];
};

function wispParts(root) {
  const wisps = [0, 1].map(() => {
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), additive('#3aa8ff', 0.9));
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), basic('#e8fbff'));
    flame.add(core);
    root.add(flame);
    return flame;
  });
  return (time) => wisps.forEach((w, i) => {
    w.position.set(...orbit(time, i));
    w.scale.set(1, 1.25 + Math.sin(time * 17 + i) * 0.2, 1);
  });
}

// 返回 { root, update(time, duck) }；accessories 为当前造型的高模配饰几何
export function createSpecialParts(key, model, accessories) {
  const root = new THREE.Group();
  const anchors = bodyAnchors(model);
  const updates = [];
  if (key === 'galaxy') updates.push(ringParts(root));
  if (key === 'ghost') updates.push(wispParts(root));
  if (key === 'diy') updates.push(diyParts(root, model, anchors, accessories));
  // 各模块的挂件构造器：(挂载点, 造型, 背部/体侧锚点) => update
  if (ALL_PARTS[key]) updates.push(ALL_PARTS[key](root, model, anchors));
  return { root, update: (time, duck) => updates.forEach((fn) => fn(time, duck)) };
}

/* ---------------------------------------------------------------- 尾流粒子 */


const rand = (k = 1) => (Math.random() - 0.5) * k;
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// rate: 每秒颗数
const TRAILS = {
  galaxy: { rate: 30, make: () => ({ color: pick(['#9fe8ff', '#d7a8ff', '#ffffff', '#ffe58a']), shape: SHAPE.star, size: 0.16 + Math.random() * 0.2, life: 0.9, vy: 0.3 + rand(0.8), spin: 3 }) },
  ghost: { rate: 14, make: () => ({ color: '#3affd2', size: 0.28 + Math.random() * 0.2, life: 0.8, vy: 0.5, alpha: 0.55, grow: 0.6 }) },
  koi: { rate: 15, make: () => ({ color: '#ffc628', shape: SHAPE.coin, size: 0.22, life: 1.0, vy: 2 + Math.random() * 1.6, vx: rand(1.8), vz: rand(1.8), gravity: 7, spin: 9 }) },
  berry: { rate: 13, make: () => ({ color: pick(['#ff4f86', '#ff9ab8', '#ffd0de']), shape: pick([SHAPE.heart, SHAPE.heart, SHAPE.bubble]), size: 0.16 + Math.random() * 0.18, life: 1.1, vy: 0.7 + Math.random() * 0.7, vx: rand(0.5), vz: rand(0.5) }) },
  soda: { rate: 13, make: () => ({ color: pick(['#35c8ff', '#9ae8ff', '#e0fbff']), shape: pick([SHAPE.bubble, SHAPE.bubble, SHAPE.heart]), size: 0.16 + Math.random() * 0.18, life: 1.1, vy: 0.7 + Math.random() * 0.7, vx: rand(0.5), vz: rand(0.5) }) }
};

Object.assign(TRAILS, animeTrails(SHAPE), redoTrails(SHAPE), coutureTrails(SHAPE), cinemaTrails(SHAPE), rewardTrails(SHAPE), { demon: demonTrail(SHAPE) }, DIY_TRAILS(SHAPE));

// 装备的拖尾优先；没装备时用皮肤自带尾流(DIY 鸭由工坊里的拖尾槽决定)
export const trailKeyOf = (duck) => {
  if (duck.skin === 'diy') return duck.isPlayer && DIY.trail !== 'none' ? `diy-${DIY.trail}` : duck.trail ? `diy-${duck.trail}` : null;
  return duck.trail ? `diy-${duck.trail}` : duck.skin;
};

// 代码雨：7 列字符落在鸭尾之后的水面尾迹上。起点最近 1.9 米、最高 0.9 米，
// 俯视镜头里也不会盖到身体、翅膀和头饰
const RAIN = { columns: 7, spacing: 0.27, near: 1.9, spread: 0.7, low: 0.2, high: 0.9, drift: 1.6, idleDrift: 2.8, fan: 0.34 };
function emitCodeRain(particles, duck, trail, dt) {
  const sin = Math.sin(duck.heading);
  const cos = Math.cos(duck.heading);
  const size = duck.size;
  const base = duck.waterY + duck.lift;
  const travel = Math.max(0, duck.vs || 0) * dt; // 这一帧鸭子走过的距离：沿途铺开，高速时不分节
  // 别人的拖尾减半，联机多人同屏不抢粒子名额
  // 跑得越快发得越密，光带才不会被拉稀
  const speed = Math.max(0, duck.vs || 0);
  duck.trailClock = (duck.trailClock ?? 0) + dt * (trail.rate + speed * 20) * (duck.isPlayer ? 1 : 0.4);
  const put = (back, side, height, options) => particles.emit(
    duck.position.x - sin * back + cos * side, base + height, duck.position.z - cos * back - sin * side, options
  );
  for (; duck.trailClock >= 1; duck.trailClock--) {
    const column = Math.floor(Math.random() * RAIN.columns) - (RAIN.columns - 1) / 2;
    const back = (RAIN.near + Math.random() * RAIN.spread) * size + Math.random() * travel;
    const options = trail.make();
    const head = Math.random() < 0.14; // 每列偶尔一个发白的领头字符
    if (head) options.color = '#e2ffe9';
    options.size *= size * (head ? 1.2 : 1);
    // 大厅里鸭子不前进：靠字符自己向后流并扇形展开，拉出长度，正面看也能从两侧露出来
    const idle = !(duck.vs > 1);
    const drift = idle ? RAIN.idleDrift : RAIN.drift;
    const fan = column * RAIN.fan * (idle ? 1 : 0.3);
    // 高速时尾端很快甩到镜头后面，寿命缩短，把粒子名额留给看得见的这一段
    options.life *= idle ? 1.4 : 0.45;
    options.vx = -sin * drift + cos * fan;
    options.vz = -cos * drift - sin * fan;
    // 深绿光带垫底，浅色水面上字符也跳得出来
    if (Math.random() < 0.16) put(back + 0.2, column * 0.1, 0.12, { color: '#012b12', size: 1.15 * size, life: 0.7, alpha: 0.38, vx: options.vx, vz: options.vz });
    put(back, column * RAIN.spacing * size, (RAIN.low + Math.random() * (RAIN.high - RAIN.low)) * size, options);
  }
}

// 拖尾道具：按路程补粒子、沿这一帧走过的路铺开。大厅里鸭子不动，靠向后飘拉出一条看得见的尾巴
const WAKE = { idleDrift: 1.7, length: 4.5 };
function emitWake(particles, duck, trail, dt) {
  const sin = Math.sin(duck.heading);
  const cos = Math.cos(duck.heading);
  const size = duck.size;
  const speed = Math.max(0, duck.vs || 0);
  const idle = speed <= 1;
  const travel = speed * dt;
  // 别人的拖尾减半，联机多人同屏不抢粒子名额
  duck.trailClock = (duck.trailClock ?? 0) + dt * trail.rate * (1 + speed / 6) * (duck.isPlayer ? 1 : 0.4);
  const put = (back, side, height, options) => particles.emit(
    duck.position.x - sin * back + cos * side, duck.position.y + height, duck.position.z - cos * back - sin * side, options
  );
  for (; duck.trailClock >= 1; duck.trailClock--) {
    const back = ((idle ? 0.9 : 1.2) + Math.random() * 0.35) * size + Math.random() * travel;
    const side = rand(idle ? 0.34 : 0.7) * size;
    const options = trail.make();
    options.size *= size;
    if (idle) {
      const drift = WAKE.idleDrift * (0.6 + Math.random() * 0.8);
      options.vx = (options.vx ?? 0) * 0.5 - sin * drift;
      options.vz = (options.vz ?? 0) * 0.5 - cos * drift;
    } else {
      // 高速时尾迹压低、限制长度：糊不到镜头上，也挡不住自己
      options.life = Math.min(options.life, WAKE.length / speed + 0.1);
      options.vy = (options.vy ?? 0) * 0.7;
    }
    const { backing } = trail;
    if (backing && Math.random() < backing.chance) {
      put(back + 0.15, side * 0.4, backing.size * 0.5 * size, { color: backing.color, size: backing.size * size, life: options.life, alpha: backing.alpha, vx: options.vx, vz: options.vz, shape: SHAPE.orb });
    }
    // 大颗粒抬高到水面以上，不被水面切出一条平边
    put(back, side, Math.max((0.18 + Math.random() * 0.5) * size, options.size * 0.55), options);
  }
}

export function emitTrail(particles, duck, key, dt, time) {
  const trail = key && TRAILS[key];
  if (!trail) return;
  if (trail.rain) {
    emitCodeRain(particles, duck, trail, dt);
    return;
  }
  if (trail.wake) {
    emitWake(particles, duck, trail, dt);
    return;
  }
  const sin = Math.sin(duck.heading);
  const cos = Math.cos(duck.heading);
  const size = duck.size;
  duck.trailClock = (duck.trailClock ?? 0) + dt * trail.rate;
  for (; duck.trailClock >= 1; duck.trailClock--) {
    const spread = trail.around === true ? 1 : trail.around;
    const back = (trail.around ? rand(spread) : trail.back ?? 0.85) * size;
    const side = (trail.around ? rand(spread) : trail.side ? pick(trail.side) : rand(0.55)) * size;
    const height = (typeof trail.height === 'function' ? trail.height() : trail.height ?? 0.25 + Math.random() * 0.55) * size;
    const options = trail.make();
    options.size *= size;
    particles.emit(
      duck.position.x - sin * back + cos * side,
      duck.position.y + height,
      duck.position.z - cos * back - sin * side,
      options
    );
  }
  if (key === 'ghost') {
    // 鬼火拖出的小蓝焰
    for (let i = 0; i < 2; i++) {
      const [x, y, z] = orbit(time, i);
      const c = Math.cos(duck.yaw);
      const s = Math.sin(duck.yaw);
      particles.emit(
        duck.position.x + (x * c + z * s) * size, duck.position.y + y * size, duck.position.z + (-x * s + z * c) * size,
        { color: '#2f9dff', size: 0.17 * size, life: 0.15, vy: 1.4, alpha: 0.65 }
      );
    }
  }
}
