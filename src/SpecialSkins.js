// 特别限定 / 情侣皮肤：专属材质(程序化着色)、挂件、尾流粒子
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paint } from './DuckModels.js';
import { SHAPE } from './Particles.js';
import { ANIME_MATERIALS, ANIME_PARTS, animeTrails } from './AnimeSkins.js';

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
  galaxy: (time) => shaderMaterial('galaxy', { color: '#1c1060', roughness: 0.18, metalness: 0.2, clearcoat: 1 }, time,
    `float neb = fbm(vObj * 3.2 + vec3(0.0, uTime * 0.12, 0.0));
     diffuseColor.rgb = mix(vec3(0.012, 0.006, 0.09), vec3(0.2, 0.03, 0.46), smoothstep(0.35, 0.72, neb));
     diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.22, 0.55), smoothstep(0.55, 0.8, fbm(vObj * 5.0 + 11.0)));`,
    `vec3 cell = floor(vObj * 17.0);
     float seed = h31(cell);
     float star = step(0.9, seed) * smoothstep(0.34, 0.05, length(fract(vObj * 17.0) - 0.5));
     totalEmissiveRadiance += vec3(0.85, 0.92, 1.0) * star * (0.5 + 1.8 * pow(0.5 + 0.5 * sin(uTime * 4.0 + seed * 90.0), 4.0));
     totalEmissiveRadiance += diffuseColor.rgb * 0.35 + vec3(0.25, 0.18, 0.95) * pow(facing, 2.2) * 0.9;`),

  mecha: (time) => shaderMaterial('mecha', { color: '#3b4352', roughness: 0.32, metalness: 0.92, clearcoat: 0.5 }, time,
    `vec3 g = vec3(vObj.x * 3.2, vObj.y * 4.2, vObj.z * 3.2);
     float seam = 1.0 - smoothstep(0.02, 0.06, min(abs(fract(g.y + 0.5 * floor(g.z)) - 0.5), abs(fract(g.z) - 0.5)));
     diffuseColor.rgb *= (0.85 + 0.3 * h31(floor(g))) * (1.0 - seam * 0.75);`,
    `float band1 = 1.0 - smoothstep(0.008, 0.022, abs(vObj.y - 0.5 - 0.09 * smoothstep(-0.1, 0.1, sin(vObj.z * 9.0))));
     float band2 = 1.0 - smoothstep(0.008, 0.02, abs(vObj.y - 1.12 + abs(vObj.x) * 0.45));
     float ridge = (1.0 - smoothstep(0.01, 0.025, abs(abs(vObj.x) - 0.19))) * step(vObj.z, 0.12) * step(0.42, vObj.y);
     float pulse = 0.75 + 0.5 * smoothstep(0.6, 1.0, sin(vObj.z * 6.0 + uTime * 7.0));
     totalEmissiveRadiance += (vec3(0.0, 0.85, 1.0) * (band1 + ridge) + vec3(1.0, 0.05, 0.75) * band2) * pulse * 1.7;
     totalEmissiveRadiance += vec3(0.1, 0.35, 0.6) * pow(facing, 3.0) * 0.6;`),

  magma: (time) => shaderMaterial('magma', { color: '#171012', roughness: 0.16, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 }, time,
    `float warp = n3(vObj * 6.0);
     float crack = abs(fbm(vObj * 4.6 + warp * 0.55) - 0.5);
     float vein = 1.0 - smoothstep(0.006, 0.045, crack);
     diffuseColor.rgb = mix(diffuseColor.rgb * (0.6 + 0.8 * n3(vObj * 14.0)), vec3(0.3, 0.03, 0.0), 1.0 - smoothstep(0.02, 0.11, crack));`,
    `float flow = n3(vObj * 3.0 - vec3(0.0, uTime * 0.9, 0.0));
     float beat = 0.7 + 0.5 * sin(uTime * 3.2 + flow * 6.0);
     totalEmissiveRadiance += mix(vec3(1.0, 0.16, 0.0), vec3(1.0, 0.72, 0.08), smoothstep(0.35, 0.75, flow)) * vein * beat * 2.2;
     totalEmissiveRadiance += vec3(0.55, 0.08, 0.0) * pow(facing, 3.0) * 0.7;`),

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

  demon: (time) => shaderMaterial('demon', { color: '#1a060b', roughness: 0.2, clearcoat: 1 }, time,
    `diffuseColor.rgb = mix(vec3(0.34, 0.004, 0.03), vec3(0.012, 0.002, 0.006), smoothstep(0.22, 0.8, vObj.y + 0.07 * sin(vObj.x * 14.0) * sin(vObj.z * 11.0)));`,
    `totalEmissiveRadiance += vec3(0.9, 0.02, 0.08) * pow(facing, 2.3) * (0.7 + 0.25 * sin(uTime * 2.6));`),

  angel: (time) => shaderMaterial('angel', { color: '#fff6e4', roughness: 0.2, clearcoat: 1, sheen: 0.5, sheenColor: '#ffe9a8' }, time,
    `diffuseColor.rgb = mix(vec3(1.0, 0.72, 0.28), vec3(1.0, 0.95, 0.86), smoothstep(0.05, 0.7, vObj.y));`,
    `float shine = smoothstep(0.93, 1.0, sin((vObj.y * 1.3 + vObj.z) * 5.0 - uTime * 2.2));
     totalEmissiveRadiance += diffuseColor.rgb * 0.05 + vec3(1.0, 0.8, 0.3) * (pow(facing, 2.2) * 0.65 + shine * 0.3);`),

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

export const createSpecialMaterial = (key, time) => (ANIME_MATERIALS[key] ?? MATERIALS[key])(time);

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

function jetParts(root, { back }) {
  const metal = new THREE.MeshStandardMaterial({ color: '#5a6475', metalness: 0.9, roughness: 0.3 });
  const flames = [];
  const pipe = new THREE.CylinderGeometry(0.12, 0.15, 0.42, 16);
  pipe.rotateX(Math.PI / 2);
  const lip = new THREE.TorusGeometry(0.122, 0.025, 8, 20);
  const cone = new THREE.ConeGeometry(0.1, 0.55, 14, 1, true);
  cone.rotateX(-Math.PI / 2);
  cone.translate(0, 0, -0.275);
  for (const side of [-1, 1]) {
    const engine = new THREE.Group();
    engine.position.set(side * 0.24, 0.62, back + 0.04);
    const mouth = new THREE.Mesh(lip, basic('#19e6ff'));
    mouth.position.z = -0.22;
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.2), metal);
    strut.position.set(-side * 0.09, -0.06, 0.1);
    const flame = new THREE.Group();
    flame.position.z = -0.22;
    flame.add(new THREE.Mesh(cone, additive('#2a8cff', 0.85)));
    const core = new THREE.Mesh(cone, additive('#d8f6ff', 0.9));
    core.scale.set(0.5, 0.5, 0.65);
    flame.add(core);
    engine.add(new THREE.Mesh(pipe, metal), mouth, strut, flame);
    root.add(engine);
    flames.push(flame);
  }
  return (time, duck) => {
    const power = 0.75 + Math.max(0, duck.boostMul - 1) * 1.5;
    flames.forEach((f, i) => f.scale.set(1, 1, power * (1 + Math.sin(time * 47 + i * 2) * 0.18)));
  };
}

function batWing() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.05);
  shape.quadraticCurveTo(0.2, 0.42, 0.66, 0.4);
  shape.quadraticCurveTo(0.54, 0.28, 0.6, 0.13);
  shape.quadraticCurveTo(0.45, 0.18, 0.4, 0.0);
  shape.quadraticCurveTo(0.28, 0.07, 0.2, -0.08);
  shape.quadraticCurveTo(0.12, 0.0, 0, -0.08);
  const parts = [paint(new THREE.ShapeGeometry(shape, 8), '#7c0b22')];
  const bone = new THREE.TubeGeometry(
    new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.05, 0), new THREE.Vector3(0.2, 0.42, 0), new THREE.Vector3(0.66, 0.4, 0)),
    14, 0.022, 6
  );
  parts.push(paint(bone, '#22060d'));
  return mergeGeometries(parts);
}

function featherWing() {
  const parts = [];
  // 三层羽毛，由长到短
  [[7, 0.5, 0, '#ffffff'], [5, 0.34, 0.012, '#fff3cf'], [4, 0.2, 0.024, '#ffffff']].forEach(([n, length, z, color]) => {
    for (let i = 0; i < n; i++) {
      const feather = new THREE.CircleGeometry(0.5, 12);
      feather.scale(length * (1 - i * 0.045), 0.11, 1);
      feather.translate((length * (1 - i * 0.045)) / 2, 0, 0);
      feather.rotateZ(0.62 - i * (1.05 / n));
      feather.translate(i * 0.018, 0.04, z - i * 0.002);
      parts.push(paint(feather, i % 2 ? '#ffe9a6' : color));
    }
  });
  return mergeGeometries(parts);
}

function wingParts(root, { side }, geometry) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, side: THREE.DoubleSide, emissive: '#2a1408', emissiveIntensity: 0.5 });
  const wings = [-1, 1].map((dir) => {
    const pivot = new THREE.Group();
    pivot.position.set(dir * side * 0.82, 0.6, -0.16);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.scale.set(dir * 1.3, 1.3, 1);
    pivot.add(mesh);
    root.add(pivot);
    return { pivot, dir };
  });
  return (time, duck) => {
    const flap = Math.sin(time * (duck.boostMul > 1.2 ? 13 : 6)) * 0.3;
    for (const { pivot, dir } of wings) pivot.rotation.set(0, dir * (0.55 + flap), dir * (0.12 + flap * 0.35));
  };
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
  if (key === 'mecha') updates.push(jetParts(root, anchors));
  if (key === 'ghost') updates.push(wispParts(root));
  if (key === 'demon') {
    updates.push(wingParts(root, anchors, batWing()));
    const horns = paint(accessories.horns.clone(), '#a50d24');
    root.add(new THREE.Mesh(horns, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, emissive: '#3a0006' })));
  }
  if (key === 'angel') {
    updates.push(wingParts(root, anchors, featherWing()));
    root.add(new THREE.Mesh(accessories.halo, basic('#ffd84a', { vertexColors: false })));
  }
  if (ANIME_PARTS[key]) updates.push(ANIME_PARTS[key](root, model, anchors));
  return { root, update: (time, duck) => updates.forEach((fn) => fn(time, duck)) };
}

/* ---------------------------------------------------------------- 尾流粒子 */


const rand = (k = 1) => (Math.random() - 0.5) * k;
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// rate: 每秒颗数
const TRAILS = {
  galaxy: { rate: 30, make: () => ({ color: pick(['#9fe8ff', '#d7a8ff', '#ffffff', '#ffe58a']), shape: SHAPE.star, size: 0.16 + Math.random() * 0.2, life: 0.9, vy: 0.3 + rand(0.8), spin: 3 }) },
  mecha: { rate: 40, back: 1.0, height: 0.62, make: () => ({ color: pick(['#2a9dff', '#19e6ff', '#7ab8ff']), size: 0.2 + Math.random() * 0.14, life: 0.32, grow: 1 }) },
  magma: { rate: 28, around: true, make: () => ({ color: pick(['#ff5a00', '#ff9a00', '#ffd23a']), shape: SHAPE.spark, size: 0.06 + Math.random() * 0.08, life: 1.1, vy: 1.1 + Math.random(), vx: rand(0.6), vz: rand(0.6) }) },
  ghost: { rate: 14, make: () => ({ color: '#3affd2', size: 0.28 + Math.random() * 0.2, life: 0.8, vy: 0.5, alpha: 0.55, grow: 0.6 }) },
  koi: { rate: 15, make: () => ({ color: '#ffc628', shape: SHAPE.coin, size: 0.22, life: 1.0, vy: 2 + Math.random() * 1.6, vx: rand(1.8), vz: rand(1.8), gravity: 7, spin: 9 }) },
  demon: { rate: 16, make: () => ({ color: pick(['#ff1f45', '#7a0020', '#ff5a3a']), size: 0.2, life: 0.7, vy: 0.5 + Math.random() * 0.6 }) },
  angel: { rate: 18, make: () => ({ color: pick(['#fff3a8', '#ffffff', '#ffd84a']), shape: SHAPE.star, size: 0.18 + Math.random() * 0.14, life: 1.0, vy: 0.4, spin: 2 }) },
  berry: { rate: 13, make: () => ({ color: pick(['#ff4f86', '#ff9ab8', '#ffd0de']), shape: pick([SHAPE.heart, SHAPE.heart, SHAPE.bubble]), size: 0.16 + Math.random() * 0.18, life: 1.1, vy: 0.7 + Math.random() * 0.7, vx: rand(0.5), vz: rand(0.5) }) },
  soda: { rate: 13, make: () => ({ color: pick(['#35c8ff', '#9ae8ff', '#e0fbff']), shape: pick([SHAPE.bubble, SHAPE.bubble, SHAPE.heart]), size: 0.16 + Math.random() * 0.18, life: 1.1, vy: 0.7 + Math.random() * 0.7, vx: rand(0.5), vz: rand(0.5) }) }
};

Object.assign(TRAILS, animeTrails(SHAPE));

export function emitTrail(particles, duck, key, dt, time) {
  const trail = TRAILS[key];
  if (!trail) return;
  const sin = Math.sin(duck.heading);
  const cos = Math.cos(duck.heading);
  const size = duck.size;
  duck.trailClock = (duck.trailClock ?? 0) + dt * trail.rate;
  for (; duck.trailClock >= 1; duck.trailClock--) {
    const back = (trail.around ? rand(1) : trail.back ?? 0.85) * size;
    const side = (trail.around ? rand(1) : key === 'mecha' ? pick([-0.24, 0.24]) : rand(0.55)) * size;
    const height = (trail.height ?? 0.25 + Math.random() * 0.55) * size;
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
