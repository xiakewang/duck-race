// 5 款二次元风原创限定皮肤：材质与专属挂件(全部程序化几何)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paint, taperedTube } from './DuckModels.js';
import { injectShader } from './Shaders.js';
import { checkerTexture } from './Textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const basic = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, toneMapped: false, ...extra });
const additive = (color, opacity) => basic(color, { transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending });
const painted = (extra = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, ...extra });

const body = (key, params, time, parts) => injectShader(new THREE.MeshPhysicalMaterial(params), key, { time, ...parts });

export const ANIME_MATERIALS = {
  // 黄身 + 红马甲，胸口敞开露出奶白内衬
  strawhat: (time) => body('strawhat', { color: '#ffc21a', roughness: 0.25, clearcoat: 0.9 }, time, {
    color: `float vest = step(0.1, vObj.y) * (1.0 - step(0.66 + 0.04 * step(vObj.z, 0.0), vObj.y));
      float open = step(0.0, vObj.z) * (1.0 - step(0.09 + max(0.0, vObj.y - 0.2) * 0.28, abs(vObj.x)));
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.72, 0.018, 0.012), vec3(0.93, 0.9, 0.84), open), vest);
      float trim = vest * (1.0 - smoothstep(0.012, 0.022, abs(abs(vObj.x) - (0.09 + max(0.0, vObj.y - 0.2) * 0.28)))) * step(0.0, vObj.z);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.55, 0.0), trim);`,
    emissive: `totalEmissiveRadiance += diffuseColor.rgb * 0.06 + vec3(1.0, 0.7, 0.1) * pow(facing, 3.0) * 0.25;`
  }),

  ninja: (time) => body('ninja', { color: '#ff7a00', roughness: 0.3, clearcoat: 0.7 }, time, {
    color: `float side = smoothstep(0.25, 0.27, abs(vObj.x)) * (1.0 - step(0.62, vObj.y));
      float collar = step(0.65, vObj.y) * (1.0 - step(0.72, vObj.y));
      float hem = 1.0 - step(0.2, vObj.y);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.012, 0.022), max(max(side, collar), hem));
      float zip = (1.0 - smoothstep(0.008, 0.016, abs(vObj.x))) * step(0.0, vObj.z) * step(0.2, vObj.y) * (1.0 - step(0.65, vObj.y));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75), zip);`,
    emissive: `totalEmissiveRadiance += diffuseColor.rgb * 0.07 + vec3(0.2, 0.5, 1.0) * pow(facing, 3.0) * 0.25;`
  }),

  golden: (time) => body('golden', { color: '#ffc414', roughness: 0.18, metalness: 0.55, clearcoat: 1 }, time, {
    color: `diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.86, 0.3), smoothstep(0.3, 1.2, vObj.y));`,
    emissive: `float flame = n3(vObj * vec3(5.0, 3.0, 5.0) - vec3(0.0, uTime * 3.4, 0.0));
      float beat = 0.8 + 0.2 * sin(uTime * 9.0);
      totalEmissiveRadiance += (vec3(0.45, 0.24, 0.0) + vec3(1.0, 0.72, 0.1) * (pow(facing, 1.6) * (0.6 + 1.6 * flame) + smoothstep(0.66, 0.85, flame) * 0.35)) * beat;`
  }),

  swordsman: (time) => body('swordsman', { color: '#ffffff', roughness: 0.55, clearcoat: 0.25 }, time, {
    uniforms: { uChecker: { value: checkerTexture() } },
    declare: 'uniform sampler2D uChecker;',
    color: `vec3 cloth = texture2D(uChecker, wrapUv(vObj) * vec2(8.0, 3.6)).rgb;
      // 头部保留浅色，格纹只在身上
      float robe = 1.0 - smoothstep(0.69, 0.72, vObj.y);
      diffuseColor.rgb = mix(vec3(0.93, 0.78, 0.56), cloth, robe);`,
    emissive: `totalEmissiveRadiance += diffuseColor.rgb * 0.05 + vec3(0.35, 0.8, 0.6) * pow(facing, 3.0) * 0.25;`
  }),

  eva: (time) => body('eva', { color: '#4a17a8', roughness: 0.28, metalness: 0.35, clearcoat: 1 }, time, {
    color: `vec3 green = vec3(0.2, 1.0, 0.04);
      float chest = step(0.0, vObj.z) * (1.0 - smoothstep(0.012, 0.02, abs(vObj.y - 0.36 - abs(vObj.x) * 0.55) - 0.045));
      float jaw = (1.0 - smoothstep(0.014, 0.022, abs(vObj.y - 0.7))) ;
      float crest = (1.0 - smoothstep(0.05, 0.062, abs(vObj.x))) * step(0.98, vObj.y);
      float hip = smoothstep(0.3, 0.32, abs(vObj.x)) * (1.0 - step(0.3, vObj.y));
      float mask = clamp(chest + jaw + crest + hip, 0.0, 1.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, green, mask);
      float orange = (1.0 - smoothstep(0.01, 0.018, abs(vObj.y - 0.64))) + (1.0 - smoothstep(0.008, 0.016, abs(abs(vObj.x) - 0.12))) * step(0.98, vObj.y);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.26, 0.0), clamp(orange, 0.0, 1.0));
      float seam = 1.0 - smoothstep(0.004, 0.01, min(abs(fract(vObj.y * 4.0 + 0.5) - 0.5) / 4.0, abs(fract(vObj.z * 3.0) - 0.5) / 3.0));
      diffuseColor.rgb *= 1.0 - seam * 0.5 * (1.0 - mask);`,
    emissive: `float glowLine = step(0.5, diffuseColor.g - diffuseColor.r);
      totalEmissiveRadiance += diffuseColor.rgb * (0.08 + glowLine * (0.45 + 0.2 * sin(uTime * 4.0))) + vec3(0.5, 0.15, 1.0) * pow(facing, 2.6) * 0.5;`
  })
};

/* ---------------------------------------------------------------- 挂件 */

// 在指定高度环绕头部一圈取表面点(0 号在正前方)
export function headRing(geometry, anchors, y, count = 32) {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const raycaster = new THREE.Raycaster();
  const dir = V(0, 0, 0);
  const origin = V(0, 0, 0);
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    dir.set(Math.sin(a), 0, Math.cos(a));
    origin.set(0, y, anchors.headZ).addScaledVector(dir, 2);
    raycaster.set(origin, dir.clone().negate());
    const hit = raycaster.intersectObject(mesh)[0];
    const radius = hit ? 2 - hit.distance : anchors.headRadius;
    return V(0, y, anchors.headZ).addScaledVector(dir, Math.min(radius, anchors.headRadius * 1.25) + 0.018);
  });
}

function strawHat(root, model) {
  const { anchors } = model;
  const profile = [[0, 0.2], [0.14, 0.19], [0.23, 0.14], [0.27, 0.03], [0.3, 0.005], [0.52, -0.015], [0.55, -0.035], [0.5, -0.04], [0.27, -0.02], [0, -0.02]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const straw = new THREE.LatheGeometry(profile.reverse(), 40);
  const pos = straw.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const light = new THREE.Color('#f7cf62');
  const dark = new THREE.Color('#d9a531');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getZ(i));
    c.lerpColors(light, dark, (Math.floor(r * 30 + i % 2) % 2) * 0.8).toArray(colors, i * 3);
  }
  straw.deleteAttribute('uv');
  straw.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const band = paint(new THREE.CylinderGeometry(0.268, 0.285, 0.075, 40, 1, true), '#e2231c');
  band.translate(0, 0.045, 0);
  const hat = new THREE.Group();
  const material = painted({ roughness: 0.8, side: THREE.DoubleSide });
  hat.add(new THREE.Mesh(straw, material), new THREE.Mesh(band, material));
  const ribbons = [-1, 1].map((side) => {
    const shape = new THREE.PlaneGeometry(0.09, 0.46, 1, 6);
    shape.translate(0, -0.23, 0);
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.08, 0.04, -0.27);
    pivot.add(new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ color: '#e2231c', roughness: 0.6, side: THREE.DoubleSide })));
    hat.add(pivot);
    return { pivot, side };
  });
  hat.position.set(0, anchors.headTop - 0.04, anchors.headZ - 0.03);
  hat.rotation.set(-0.2, 0, 0.05);
  hat.scale.setScalar(anchors.headRadius * 2.1);
  root.add(hat);

  // 眼下的小疤痕：贴着脸的一道缝线
  const mesh = new THREE.Mesh(model.full.body, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const raycaster = new THREE.Raycaster();
  const eye = anchors.eyes.reduce((a, b) => (b.point.x < a.point.x ? b : a));
  const onFace = (x, y) => {
    raycaster.set(V(x, y, 3), V(0, 0, -1));
    const hit = raycaster.intersectObject(mesh)[0];
    return hit ? hit.point.add(V(0, 0, 0.012)) : V(x, y, eye.point.z);
  };
  const cx = eye.point.x - 0.01;
  const cy = eye.point.y - eye.width * 0.75 - 0.025;
  const strokes = [
    [[-0.065, 0], [0, -0.008], [0.065, 0]],
    [[-0.028, 0.028], [-0.025, -0.03]],
    [[0.028, 0.028], [0.031, -0.03]]
  ];
  const scar = mergeGeometries(strokes.map((line) => paint(taperedTube(line.map(([x, y]) => onFace(cx + x, cy + y)), 0.009, 0.008, 8, 5), '#7a1d12')));
  root.add(new THREE.Mesh(scar, painted()));

  return (time, duck) => {
    const wind = Math.min(1.5, duck.boostMul * 0.8);
    for (const { pivot, side } of ribbons) pivot.rotation.set(0.5 * wind + Math.sin(time * 11 + side) * 0.2, 0, side * (0.22 + Math.sin(time * 7 + side * 2) * 0.12));
  };
}

function ninjaGear(root, model) {
  const { anchors } = model;
  const eyeY = (anchors.eyes[0].point.y + anchors.eyes[1].point.y) / 2;
  const y = Math.min(anchors.headTop - 0.13, eyeY + 0.19);
  const ring = headRing(model.full.body, anchors, y);
  const cloth = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring, true), 80, 0.034, 8, true);
  const parts = [paint(cloth, '#1d2c6b')];
  for (const dy of [-0.036, 0.036]) {
    parts.push(paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring.map((p) => p.clone().add(V(0, dy, 0))), true), 64, 0.024, 6, true), '#1d2c6b'));
  }
  // 脑后打结的两条飘带
  const knot = ring[16];
  for (const side of [-1, 1]) {
    parts.push(paint(taperedTube([knot.clone(), knot.clone().add(V(side * 0.09, -0.03, -0.14)), knot.clone().add(V(side * 0.15, -0.2, -0.22))], 0.032, 0.012, 10, 5), '#1d2c6b'));
  }
  root.add(new THREE.Mesh(mergeGeometries(parts), painted({ roughness: 0.75 })));

  const front = ring[0];
  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 0.12, 0.03, 8, 1, 1),
    new THREE.MeshStandardMaterial({ color: '#d5dde6', metalness: 0.9, roughness: 0.25 })
  );
  const bend = plate.geometry.attributes.position;
  for (let i = 0; i < bend.count; i++) bend.setZ(i, bend.getZ(i) - bend.getX(i) ** 2 * 1.3);
  plate.geometry.computeVertexNormals();
  plate.position.set(front.x, front.y, front.z + 0.028);
  const rivets = new THREE.Group();
  const rivet = new THREE.SphereGeometry(0.013, 8, 6);
  for (const x of [-0.12, 0.12]) {
    const r = new THREE.Mesh(rivet, plate.material);
    r.position.set(x, 0, 0.015 - x * x * 1.3);
    rivets.add(r);
  }
  const swirl = [];
  for (let t = 0; t <= 9; t += 0.35) swirl.push(V(Math.cos(t) * (0.045 - t * 0.0043), Math.sin(t) * (0.045 - t * 0.0043), 0.019));
  rivets.add(new THREE.Mesh(taperedTube(swirl, 0.006, 0.005, 40, 4), basic('#2c3a52')));
  plate.add(rivets);
  root.add(plate);

  const orbs = [0, 1].map(() => {
    const orb = new THREE.Group();
    orb.add(new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), additive('#2d9bff', 0.7)), new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 9), basic('#e6fbff')));
    const swirls = [0, 1].map((k) => {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.014, 5, 28, Math.PI * 1.4), additive('#9fe6ff', 0.9));
      arc.rotation.set(k ? 1.2 : -0.4, k ? 0.3 : 1.0, 0);
      orb.add(arc);
      return arc;
    });
    root.add(orb);
    return { orb, swirls };
  });
  return (time) => orbs.forEach(({ orb, swirls }, i) => {
    const a = time * 2.6 + i * Math.PI;
    orb.position.set(Math.cos(a) * 0.9, 0.62 + Math.sin(time * 3.4 + i * 3) * 0.14, Math.sin(a) * 0.9);
    swirls.forEach((arc, k) => (arc.rotation.z = time * (k ? -13 : 17)));
  });
}

function goldenSpikes(root, model) {
  const { anchors } = model;
  // [横向, 前后, 长度, 向侧倾, 向后倾]
  const layout = [
    [0, 0.12, 0.46, 0, -0.15], [-0.14, 0.08, 0.4, 0.55, -0.25], [0.14, 0.08, 0.4, -0.55, -0.25],
    [-0.27, -0.02, 0.34, 1.05, -0.4], [0.27, -0.02, 0.34, -1.05, -0.4], [0, -0.1, 0.55, 0, -0.75],
    [-0.15, -0.14, 0.46, 0.55, -0.9], [0.15, -0.14, 0.46, -0.55, -0.9], [0, -0.25, 0.42, 0, -1.4],
    [-0.2, -0.24, 0.34, 0.9, -1.35], [0.2, -0.24, 0.34, -0.9, -1.35]
  ];
  const base = new THREE.Color('#ff9d00');
  const tip = new THREE.Color('#fff7a8');
  const c = new THREE.Color();
  const spikes = layout.map(([x, z, length, roll, pitch]) => {
    const cone = new THREE.ConeGeometry(0.085, length, 7);
    cone.translate(0, length / 2, 0);
    paint(cone, '#ffffff');
    const pos = cone.attributes.position;
    for (let i = 0; i < pos.count; i++) c.lerpColors(base, tip, pos.getY(i) / length).toArray(cone.attributes.color.array, i * 3);
    cone.rotateX(pitch);
    cone.rotateZ(roll);
    const r = anchors.headRadius;
    cone.translate(x, anchors.headTop - 0.09 - (r - Math.sqrt(Math.max(0, r * r - x * x))) - Math.max(0, -z - 0.1) * 0.5, anchors.headZ + z);
    return cone;
  });
  const hair = new THREE.Mesh(mergeGeometries(spikes), basic('#ffffff', { vertexColors: true }));
  const aura = new THREE.Mesh(new THREE.SphereGeometry(0.82, 20, 14), additive('#ffc800', 0.13));
  aura.position.y = 0.65;
  aura.scale.set(0.95, 1.12, 1.05);
  root.add(hair, aura);
  return (time) => {
    hair.scale.y = 1 + Math.sin(time * 23) * 0.025;
    aura.material.opacity = 0.1 + Math.abs(Math.sin(time * 11)) * 0.08;
    aura.scale.setScalar(1 + Math.sin(time * 17) * 0.05);
    aura.scale.y *= 1.12;
  };
}

function woodSword(root, model) {
  // 取背部和尾巴整段最靠后的点，木剑架在它外面才不会插进身体
  const p = model.full.body.attributes.position;
  let back = 0;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0.35 && p.getY(i) < 1.0 && Math.abs(p.getX(i)) < 0.32) back = Math.min(back, p.getZ(i));
  }
  const blade = new THREE.BoxGeometry(0.085, 0.82, 0.04, 1, 8, 1);
  const pos = blade.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    pos.setX(i, pos.getX(i) * (y > 0.34 ? 1 - (y - 0.34) * 9 : 1) + y * y * 0.16);
  }
  blade.computeVertexNormals();
  blade.translate(0, 0.2, 0);
  const guard = new THREE.CylinderGeometry(0.085, 0.085, 0.03, 14);
  guard.translate(0.0, -0.22, 0);
  const grip = new THREE.CylinderGeometry(0.036, 0.036, 0.24, 10);
  grip.translate(0.0, -0.355, 0);
  const wraps = [0, 1, 2].map((i) => {
    const wrap = new THREE.TorusGeometry(0.038, 0.011, 5, 12);
    wrap.rotateX(Math.PI / 2);
    wrap.translate(0, -0.29 - i * 0.065, 0);
    return paint(wrap, '#1c1c22');
  });
  const sword = new THREE.Mesh(mergeGeometries([paint(blade, '#c98f4e'), paint(guard, '#3a2a1c'), paint(grip, '#8a5a2e'), ...wraps]), painted({ roughness: 0.65 }));
  sword.position.set(0.02, 0.76, back - 0.04);
  sword.rotation.set(0.08, 0, 0.8);
  root.add(sword);
  return () => {};
}

function evaGear(root, model) {
  const { anchors } = model;
  const eyeY = (anchors.eyes[0].point.y + anchors.eyes[1].point.y) / 2;
  // 折角耳翼
  const shape = new THREE.Shape();
  [[0, -0.09], [0.1, -0.04], [0.14, 0.16], [0.06, 0.4], [0.03, 0.15], [-0.07, 0.07], [-0.06, -0.06]].forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  for (const side of [-1, 1]) {
    const fin = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false });
    fin.translate(0, 0, -0.025);
    fin.rotateY(Math.PI / 2); // 形状的 x 轴转向身后
    const ear = new THREE.Group();
    ear.add(new THREE.Mesh(fin, new THREE.MeshStandardMaterial({ color: '#5a1fb8', metalness: 0.5, roughness: 0.3 })));
    ear.add(new THREE.LineSegments(new THREE.EdgesGeometry(fin), new THREE.LineBasicMaterial({ color: '#7dff3a' })));
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.07, 8), basic('#7dff3a'));
    pod.rotation.z = Math.PI / 2;
    ear.add(pod);
    ear.position.set(side * (anchors.headRadius + 0.015), eyeY + 0.03, anchors.headZ - 0.04);
    ear.rotation.z = -side * 0.22;
    root.add(ear);
  }
  const halo = new THREE.Group();
  const outer = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.032, 4, 8), basic('#ff8a1e'));
  const inner = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.012, 4, 8), basic('#ffc46b'));
  halo.add(outer, inner);
  halo.position.set(0, 1.0, anchors.headZ - anchors.headRadius - 0.2);
  root.add(halo);
  return (time) => {
    outer.rotation.z = time * 1.6;
    inner.rotation.z = -time * 2.4;
  };
}

export const ANIME_PARTS = {
  strawhat: strawHat,
  ninja: ninjaGear,
  golden: goldenSpikes,
  swordsman: woodSword,
  eva: evaGear
};

/* ---------------------------------------------------------------- 尾流 */

const rand = (k = 1) => (Math.random() - 0.5) * k;
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export const animeTrails = (SHAPE) => ({
  strawhat: { rate: 24, make: () => ({ color: pick(['#ffd22e', '#fff3a8', '#ff9d1e']), shape: pick([SHAPE.glow, SHAPE.glow, SHAPE.star]), size: 0.16 + Math.random() * 0.24, life: 0.9, vy: 0.4 + Math.random() * 0.7, spin: 3 }) },
  ninja: { rate: 20, make: () => (Math.random() < 0.6
    ? { color: pick(['#4fd63a', '#8cf05a', '#2fae2a']), shape: SHAPE.leaf, size: 0.2 + Math.random() * 0.12, life: 1.0, vy: 0.5 + rand(1.2), vx: rand(2), vz: rand(2), spin: 7 }
    : { color: '#d8fff0', size: 0.16, life: 0.35, alpha: 0.7, grow: 1.5 }) },
  golden: { rate: 36, around: true, make: () => ({ color: pick(['#fff27a', '#ffd000', '#ffffff']), shape: pick([SHAPE.spark, SHAPE.star]), size: 0.1 + Math.random() * 0.18, life: 0.35 + Math.random() * 0.3, vy: 1.4 + Math.random() * 1.6, vx: rand(1.4), vz: rand(1.4) }) },
  swordsman: { rate: 22, height: 0.18, make: () => (Math.random() < 0.55
    ? { color: pick(['#1f7fe0', '#4fb4ff']), shape: SHAPE.wave, size: 0.3 + Math.random() * 0.22, life: 0.9, vy: 0.5 + rand(0.4), grow: 0.5 }
    : { color: '#eaf8ff', shape: SHAPE.bubble, size: 0.1 + Math.random() * 0.1, life: 0.7, vy: 0.8 }) },
  eva: { rate: 24, make: () => ({ color: pick(['#8a3dff', '#7dff3a', '#ff8a1e']), shape: pick([SHAPE.spark, SHAPE.glow]), size: 0.14 + Math.random() * 0.16, life: 0.6, vy: rand(0.5) }) }
});
