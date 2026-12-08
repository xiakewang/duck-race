// 奖励专属皮肤的部件与尾流：双子星航鸭(邀请好友)、黄金圣斗鸭(总积分 5000)。材质见 SpecialSkins.js
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TAU, V, rand, pick, basic, glowing, standard, gold, mesh, headInfo, headPoint, probeModel } from './kit.js';

/* ---------------------------------------------------------------- 双子星航：头盔环 + 双天线 + 一对绕飞的小星 */

function twinstarParts(root, model) {
  const head = headInfo(model);
  const silver = standard('#dfe8f8', { metalness: 0.95, roughness: 0.18 });
  const blue = standard('#3b6bff', { metalness: 0.6, roughness: 0.25, emissive: '#1a3cc0', emissiveIntensity: 0.5 });
  // 头盔束带
  const band = mesh(root, new THREE.TorusGeometry(head.r * 1.04, 0.022, 8, 48), silver, V(0, head.eyeY + head.up * 0.62, head.z));
  band.rotation.x = Math.PI / 2;
  band.scale.set(0.9, 0.9, 1);
  const tips = [-1, 1].map((side) => {
    const base = headPoint(model, side * 1.45, 0.42, 0.01).point;
    mesh(root, new THREE.CylinderGeometry(0.07, 0.085, 0.07, 18), blue, base).rotation.z = Math.PI / 2;
    const end = base.clone().add(V(side * 0.12, 0.34, -0.1));
    const curve = new THREE.QuadraticBezierCurve3(base, base.clone().add(V(side * 0.14, 0.14, 0)), end);
    mesh(root, new THREE.TubeGeometry(curve, 12, 0.014, 6), silver);
    return mesh(root, new THREE.SphereGeometry(0.046, 12, 9), basic('#7fe8ff'), end);
  });
  const stars = ['#ffffff', '#8fd0ff'].map((color) => {
    const star = mesh(root, new THREE.OctahedronGeometry(0.075), basic(color));
    star.add(new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), glowing(color, 0.35)));
    return star;
  });
  return (time) => {
    tips.forEach((tip, i) => tip.scale.setScalar(1 + 0.25 * Math.sin(time * 5 + i * Math.PI)));
    stars.forEach((star, i) => {
      const a = time * 1.7 + i * Math.PI;
      star.position.set(Math.cos(a) * 0.88, 0.78 + Math.sin(a) * 0.22, Math.sin(a) * 0.88);
      star.rotation.set(time * 2, time * 3, 0);
    });
  };
}

/* ---------------------------------------------------------------- 黄金圣斗：原创圣衣(羽翼头冠、翼刃肩甲、胸甲、背后日轮)+ 环绕圣羽 */

// 带倒角的扁刃：根部在原点，尖端朝 +Y
function plume(length, width, depth) {
  const shape = new THREE.Shape();
  shape.moveTo(-width * 0.4, 0);
  shape.quadraticCurveTo(-width * 0.78, length * 0.45, 0, length);
  shape.quadraticCurveTo(width * 0.6, length * 0.55, width * 0.45, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: depth * 0.35, bevelSize: 0.008, bevelSegments: 1, curveSegments: 5 });
  return geo.translate(0, 0, -depth / 2);
}

// 环绕光刃身后的拖光：沿轨道向后渐细渐隐的弧带
function streak(radius, sweep, width) {
  const steps = 14;
  const position = [];
  const color = [];
  const index = [];
  const tint = new THREE.Color('#ffc21a');
  for (let i = 0; i <= steps; i++) {
    const k = i / steps;
    const a = -k * sweep;
    const half = (width / 2) * (1 - k * 0.85);
    for (const side of [-1, 1]) {
      position.push(Math.sin(a) * radius, side * half, Math.cos(a) * radius);
      color.push(tint.r, tint.g, tint.b, 0.95 * (1 - k) ** 1.2);
    }
    if (i < steps) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  geo.setIndex(index);
  return geo;
}

// 把组里不单独运动的网格按材质合成一个，省手机上的绘制次数
function bake(group) {
  group.updateMatrixWorld(true);
  const inverse = group.matrixWorld.clone().invert();
  const batches = new Map();
  group.traverse((node) => {
    if (!node.isMesh) return;
    const geometry = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone();
    geometry.deleteAttribute('uv');
    geometry.applyMatrix4(inverse.clone().multiply(node.matrixWorld));
    if (!batches.has(node.material)) batches.set(node.material, []);
    batches.get(node.material).push(geometry);
  });
  group.clear();
  for (const [material, geometries] of batches) mesh(group, mergeGeometries(geometries), material);
  return group;
}

// 圣衣的暖金边缘光
function rimLight(material) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(1.0, 0.68, 0.14) * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0) * 0.7;'
    );
  };
  material.customProgramCacheKey = () => 'saint-rim';
  return material;
}

// 十字星芒贴图(所有圣斗鸭共用)
let glintMap = null;
function glintTexture() {
  if (glintMap) return glintMap;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const g = canvas.getContext('2d');
  const glow = g.createRadialGradient(48, 48, 0, 48, 48, 22);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.45, 'rgba(255,240,170,0.85)');
  glow.addColorStop(1, 'rgba(255,200,60,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, 96, 96);
  g.fillStyle = '#ffffff';
  for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    g.beginPath();
    g.moveTo(48 + dx * 47, 48 + dy * 47);
    g.lineTo(48 + dy * 4, 48 - dx * 4);
    g.lineTo(48 - dy * 4, 48 + dx * 4);
    g.fill();
  }
  glintMap = new THREE.CanvasTexture(canvas);
  glintMap.colorSpace = THREE.SRGBColorSpace;
  return glintMap;
}

// 圣衣表面随机位置，每隔 0.3~0.6 秒亮一颗星芒
function glints(root, armor) {
  const spots = [];
  const point = V();
  armor.traverse((node) => {
    if (!node.isMesh) return;
    const { position } = node.geometry.attributes;
    for (let i = 0; i < position.count; i += 37) {
      point.fromBufferAttribute(position, i);
      spots.push(point.clone().add(point.clone().sub(V(0, 0.75, 0)).setLength(0.05)));
    }
  });
  const sparks = Array.from({ length: 3 }, () => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintTexture(), transparent: true, depthWrite: false, toneMapped: false }));
    sprite.scale.setScalar(0);
    sprite.renderOrder = 4;
    sprite.userData.born = -1;
    root.add(sprite);
    return sprite;
  });
  let next = 0;
  let turn = 0;
  return (time) => {
    if (time >= next || next - time > 1) {
      const sprite = sparks[turn++ % sparks.length];
      sprite.position.copy(pick(spots));
      sprite.userData.born = time;
      next = time + 0.3 + Math.random() * 0.3;
    }
    for (const sprite of sparks) {
      const k = (time - sprite.userData.born) / 0.5;
      sprite.scale.setScalar(k >= 0 && k < 1 ? Math.sin(k * Math.PI) * 0.4 : 0);
      sprite.material.rotation = k * 0.7;
    }
  };
}

function goldsaintParts(root, model, anchors) {
  const head = headInfo(model);
  const reflect = (material, env, intensity) => Object.assign(material, { userData: { env, intensity } });
  const metal = rimLight(reflect(gold('#ffd23a', { roughness: 0.14, metalness: 0.92, emissiveIntensity: 0.1 }), 'gold', 1.5));
  const platinum = rimLight(reflect(standard('#fff099', { metalness: 0.92, roughness: 0.12, emissive: '#fff099', emissiveIntensity: 0.1 }), 'silver', 1.8));
  const crimson = reflect(standard('#e62e3d', { metalness: 0.55, roughness: 0.24, emissive: '#e62e3d', emissiveIntensity: 0.42 }), 'silver', 1);
  const core = standard('#ff2a40', { metalness: 0.2, roughness: 0.05, emissive: '#ff0828', emissiveIntensity: 1.4, flatShading: true });

  // 一片甲刃：白金本体 + 背后略大的猩红衬片，露出一圈红边
  const edged = (parent, length, width, position, rotation, face = platinum) => {
    const blade = new THREE.Group();
    blade.position.copy(position);
    blade.rotation.set(...rotation);
    mesh(blade, plume(length, width, 0.04), face);
    mesh(blade, plume(length * 1.1, width * 1.34, 0.012), crimson).position.y = -length * 0.02;
    parent.add(blade);
    return blade;
  };

  const armor = new THREE.Group();

  // 羽翼头冠：加厚额环 + 猩红下沿 + 额心红宝石 + 两侧斜上方的黄金羽翼护耳
  for (const [pitch, lift, radius, material] of [[0.6, 0.022, 0.056, platinum], [0.48, 0.018, 0.022, crimson]]) {
    const rim = Array.from({ length: 13 }, (_, i) => headPoint(model, -1.9 + (i / 12) * 3.8, pitch, lift).point);
    mesh(armor, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim), 40, radius, 8), material);
  }
  const brow = headPoint(model, 0, 0.64, 0.06).point;
  edged(armor, 0.27, 0.22, brow.clone().add(V(0, -0.06, -0.015)), [-0.5, 0, 0], metal);
  mesh(armor, new THREE.OctahedronGeometry(0.082), core, brow.clone().add(V(0, 0.04, 0.035))).scale.set(0.9, 1.3, 0.7);
  for (const side of [-1, 1]) {
    const base = headPoint(model, side * 1.5, 0.5, 0.045).point;
    mesh(armor, new THREE.SphereGeometry(0.085, 14, 10), platinum, base).scale.x = 0.6;
    for (let i = 0; i < 3; i++) {
      edged(armor, 0.56 - i * 0.11, 0.14 - i * 0.012, base.clone().add(V(side * (0.02 + i * 0.016), 0, -i * 0.05)), [-0.35 - i * 0.36, 0, -side * (0.42 + i * 0.12)], i === 1 ? platinum : metal);
    }
  }

  // 重型肩甲：厚护肩打底，三层翼刃向上外侧展开
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (anchors.side - 0.05), 0.66, 0.02);
    const pad = new THREE.Group();
    pad.rotation.z = -side * 0.7;
    pad.scale.set(1, 0.8, 1.2);
    mesh(pad, new THREE.SphereGeometry(0.23, 20, 9, 0, TAU, 0, Math.PI * 0.5), platinum);
    mesh(pad, new THREE.TorusGeometry(0.23, 0.032, 8, 30), crimson).rotation.x = Math.PI / 2;
    shoulder.add(pad);
    for (let i = 0; i < 3; i++) {
      edged(shoulder, 0.66 - i * 0.11, 0.2 - i * 0.016, V(side * (0.05 + i * 0.045), 0.1 - i * 0.075, 0.03 - i * 0.075), [-0.12, side * 0.28, -side * (0.5 + i * 0.4)], i === 1 ? metal : platinum);
    }
    mesh(shoulder, new THREE.OctahedronGeometry(0.062), core, V(side * 0.09, 0.12, 0.2));
    armor.add(shoulder);
  }

  // 胸甲：贴着胸口曲面铺一块 V 形盾，猩红包边，正中能量宝石
  const probe = probeModel(model);
  const surface = (x, y, lift) => {
    const hit = probe(V(x, y, 2), V(0, 0, -1));
    return V(x, y, (hit ? hit.point.z : 0.55) + lift);
  };
  const outline = [[0, 0.7], [0.14, 0.66], [0.31, 0.71], [0.29, 0.53], [0.18, 0.4], [0, 0.29], [-0.18, 0.4], [-0.29, 0.53], [-0.31, 0.71], [-0.14, 0.66]];
  const hub = [0, 0.53];
  const rings = 4;
  const edge = outline.flatMap(([x, y], i) => {
    const [nx, ny] = outline[(i + 1) % outline.length];
    return [[x, y], [(x + nx) / 2, (y + ny) / 2]];
  });
  const position = [];
  const index = [];
  for (let r = 0; r <= rings; r++) {
    const k = r / rings;
    for (const [x, y] of edge) position.push(...surface(hub[0] + (x - hub[0]) * k, hub[1] + (y - hub[1]) * k, 0.07 - 0.035 * k * k).toArray());
  }
  for (let r = 0; r < rings; r++) {
    for (let i = 0; i < edge.length; i++) {
      const a = r * edge.length + i;
      const b = r * edge.length + ((i + 1) % edge.length);
      index.push(a, a + edge.length, b, b, a + edge.length, b + edge.length);
    }
  }
  const plate = new THREE.BufferGeometry();
  plate.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  plate.setIndex(index);
  plate.computeVertexNormals();
  platinum.side = THREE.DoubleSide;
  mesh(armor, plate, platinum);
  const border = new THREE.CatmullRomCurve3(edge.map(([x, y]) => surface(x, y, 0.042)), true, 'catmullrom', 0.2);
  mesh(armor, new THREE.TubeGeometry(border, 60, 0.026, 8, true), crimson);
  const heart = surface(hub[0], hub[1], 0.095);
  mesh(armor, new THREE.TorusGeometry(0.082, 0.022, 8, 24), metal, heart);
  const gem = mesh(armor, new THREE.IcosahedronGeometry(0.072, 0), core, heart.clone().add(V(0, 0, 0.012)));
  gem.scale.set(1, 1.15, 0.7);

  // 背后神圣光轮：外层尖芒日轮与内层镂空轮反向缓缓自转
  const halo = new THREE.Group();
  const outer = new THREE.Group();
  const inner = new THREE.Group();
  halo.position.set(0, 1.0, anchors.back - 0.17);
  halo.scale.setScalar(0.92);
  halo.rotation.x = -0.12;
  outer.add(new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.046, 10, 56), platinum));
  outer.add(new THREE.Mesh(new THREE.TorusGeometry(0.555, 0.016, 8, 56), crimson));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    const long = i % 2 === 0;
    const length = long ? 0.32 : 0.17;
    const ray = mesh(outer, new THREE.ConeGeometry(long ? 0.07 : 0.048, length, 6), long ? platinum : metal);
    ray.position.set(Math.cos(a) * (0.64 + length / 2), Math.sin(a) * (0.64 + length / 2), 0);
    ray.rotation.z = a - Math.PI / 2;
    ray.scale.z = 0.55;
    if (i % 4 === 0) mesh(outer, new THREE.OctahedronGeometry(0.062), core, V(Math.cos(a) * 0.62, Math.sin(a) * 0.62, -0.04));
  }
  inner.add(new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.03, 8, 48), metal));
  inner.add(new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.018, 8, 36), crimson));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const spoke = mesh(inner, new THREE.ConeGeometry(0.038, 0.24, 4), platinum, V(Math.cos(a) * 0.375, Math.sin(a) * 0.375, 0));
    spoke.rotation.z = a - Math.PI / 2;
  }
  halo.add(bake(outer), bake(inner));

  root.add(halo, bake(armor));
  const sparkle = glints(root, armor);

  // 环绕圣羽：六枚星辰光刃沿微倾轨道公转、上下呼吸浮动，尾部拖金色流光。实例化，只占三次绘制
  const COUNT = 6;
  const orbit = new THREE.Group();
  orbit.position.y = 0.62;
  orbit.rotation.set(0.17, 0, 0.12);
  const needle = (x, y, z) => new THREE.OctahedronGeometry(1).scale(x, y, z);
  const flock = (geometry, material) => {
    const instances = new THREE.InstancedMesh(geometry, material, COUNT);
    instances.frustumCulled = false;
    orbit.add(instances);
    return instances;
  };
  // 刃身顺着前进方向(+X)，上下两道短刃组成十字星芒
  const bright = flock(mergeGeometries([needle(0.19, 0.042, 0.018), needle(0.03, 0.11, 0.014)]), basic('#fffbe0'));
  const glow = flock(mergeGeometries([needle(0.26, 0.07, 0.034), needle(0.055, 0.16, 0.025)]), basic('#ff9d00', { transparent: true, opacity: 0.7, depthWrite: false }));
  const tails = flock(streak(1.2, 0.8, 0.12), basic('#ffffff', { vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  const dummy = new THREE.Object3D();
  root.add(orbit);

  return (time) => {
    outer.rotation.z = time * 0.3;
    inner.rotation.z = -time * 0.45;
    core.emissiveIntensity = 1.2 + 0.6 * Math.sin(time * 3);
    sparkle(time);
    for (let i = 0; i < COUNT; i++) {
      const phase = (i / COUNT) * TAU;
      const a = time * 0.85 + phase;
      const lift = Math.sin(time * 1.8 + phase * 2) * 0.09;
      dummy.position.set(0, lift, 0);
      dummy.rotation.set(0, a, 0);
      dummy.updateMatrix();
      tails.setMatrixAt(i, dummy.matrix);
      dummy.position.set(Math.sin(a) * 1.2, lift, Math.cos(a) * 1.2);
      dummy.rotation.set(Math.sin(time * 2.4 + phase) * 0.35, a, 0, 'YXZ');
      dummy.updateMatrix();
      bright.setMatrixAt(i, dummy.matrix);
      glow.setMatrixAt(i, dummy.matrix);
    }
    for (const instances of [bright, glow, tails]) instances.instanceMatrix.needsUpdate = true;
  };
}

export const REWARD_PARTS = { twinstar: twinstarParts, goldsaint: goldsaintParts };

export const rewardTrails = (SHAPE) => ({
  twinstar: { rate: 26, side: [-0.35, 0.35], make: () => ({ color: pick(['#ffffff', '#9fd4ff', '#6a8cff']), shape: pick([SHAPE.star, SHAPE.glow]), size: 0.14 + Math.random() * 0.16, life: 0.9, vy: 0.15 + rand(0.4), spin: 3 }) },
  // 小宇宙：身周细密的金色星尘缓缓向上升腾
  goldsaint: { rate: 28, around: 2.1, height: () => 0.05 + Math.random() * 0.6, make: () => ({ color: pick(['#ffb800', '#ffc933', '#ffe27a', '#fffbe6']), shape: pick([SHAPE.orb, SHAPE.star, SHAPE.spark]), size: 0.05 + Math.random() * 0.08, life: 1.1 + Math.random() * 0.5, vy: 0.55 + Math.random() * 0.6, spin: 3 }) }
});
