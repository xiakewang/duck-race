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

/* ---------------------------------------------------------------- 黄金圣斗：原创圣衣(翼冠、厚肩甲、胸甲、背翼、日轮)+ 环绕光刃 */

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

function goldsaintParts(root, model, anchors) {
  const head = headInfo(model);
  const reflect = (material, env) => Object.assign(material, { userData: { env } });
  const metal = reflect(gold('#ffd84d', { roughness: 0.17, metalness: 0.92 }), 'gold');
  const platinum = reflect(standard('#f7e7bd', { metalness: 1, roughness: 0.1, emissive: '#8a7a50', emissiveIntensity: 0.1 }), 'silver');
  const crimson = reflect(standard('#d92638', { metalness: 0.55, roughness: 0.24, emissive: '#d92638', emissiveIntensity: 0.4 }), 'silver');
  const core = standard('#ff2a40', { metalness: 0.2, roughness: 0.05, emissive: '#ff1030', emissiveIntensity: 1.1, flatShading: true });

  // 一片甲刃：白金本体 + 背后略大的猩红衬片，露出一圈红边
  const edged = (parent, length, width, position, rotation) => {
    const blade = new THREE.Group();
    blade.position.copy(position);
    blade.rotation.set(...rotation);
    mesh(blade, plume(length, width, 0.034), platinum);
    mesh(blade, plume(length * 1.1, width * 1.34, 0.012), crimson).position.y = -length * 0.02;
    parent.add(blade);
    return blade;
  };

  const armor = new THREE.Group();

  // 翼冠：白金额环 + 猩红下沿 + 额心宝石盾 + 两侧上扬翼片
  for (const [pitch, lift, radius, material] of [[0.58, 0.018, 0.042, platinum], [0.48, 0.016, 0.017, crimson]]) {
    const rim = Array.from({ length: 13 }, (_, i) => headPoint(model, -1.9 + (i / 12) * 3.8, pitch, lift).point);
    mesh(armor, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim), 40, radius, 8), material);
  }
  const brow = headPoint(model, 0, 0.62, 0.045).point;
  edged(armor, 0.2, 0.17, brow.clone().add(V(0, -0.045, -0.01)), [-0.5, 0, 0]);
  mesh(armor, new THREE.OctahedronGeometry(0.06), core, brow.clone().add(V(0, 0.025, 0.025))).scale.set(0.9, 1.3, 0.7);
  for (const side of [-1, 1]) {
    const base = headPoint(model, side * 1.5, 0.52, 0.03).point;
    for (let i = 0; i < 3; i++) {
      edged(armor, 0.4 - i * 0.08, 0.12 - i * 0.015, base.clone().add(V(side * (0.015 + i * 0.012), 0, -i * 0.045)), [-0.3 - i * 0.42, 0, -side * 0.32]);
    }
  }

  // 肩甲：三层厚穹甲片，每片镶红边，顶上一根尖刺
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (anchors.side - 0.05), 0.66, 0.03);
    for (let i = 0; i < 3; i++) {
      const radius = 0.25 - i * 0.028;
      const plate = new THREE.Group();
      plate.position.set(side * i * 0.062, -i * 0.095, -i * 0.022);
      plate.rotation.z = -side * (0.5 + i * 0.3);
      plate.scale.set(1, 0.78, 1.18);
      mesh(plate, new THREE.SphereGeometry(radius, 18, 8, 0, TAU, 0, Math.PI * 0.5), i === 1 ? metal : platinum);
      mesh(plate, new THREE.TorusGeometry(radius, 0.028, 8, 28), crimson).rotation.x = Math.PI / 2;
      shoulder.add(plate);
    }
    mesh(shoulder, new THREE.ConeGeometry(0.055, 0.26, 8), metal, V(side * 0.09, 0.2, 0)).rotation.z = -side * 0.6;
    mesh(shoulder, new THREE.OctahedronGeometry(0.048), core, V(side * 0.05, 0.12, 0.17));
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

  // 背翼：左右各四片白金羽刃，向斜后上方收拢，不挡前方视线
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      edged(armor, 0.66 - i * 0.1, 0.15, V(side * 0.2, 0.68 - i * 0.045, anchors.back * 0.42 - i * 0.025), [-0.28, side * 0.45, -side * (0.62 + i * 0.4)]);
    }
  }

  // 脑后日轮：双层环 + 长短交错的立体尖芒 + 四颗红宝石，缓慢自转
  const halo = new THREE.Group();
  halo.position.set(0, head.eyeY + 0.05, head.z - head.r - 0.15);
  halo.add(new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.04, 10, 48), platinum));
  halo.add(new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.019, 8, 40), crimson));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    const long = i % 2 === 0;
    const length = long ? 0.27 : 0.15;
    const ray = mesh(halo, new THREE.ConeGeometry(long ? 0.055 : 0.038, length, 6), long ? platinum : metal);
    ray.position.set(Math.cos(a) * (0.44 + length / 2), Math.sin(a) * (0.44 + length / 2), 0);
    ray.rotation.z = a - Math.PI / 2;
    if (i % 4 === 0) mesh(halo, new THREE.OctahedronGeometry(0.048), core, V(Math.cos(a) * 0.42, Math.sin(a) * 0.42, 0.035));
  }
  root.add(bake(halo), bake(armor));

  // 环绕光刃：四枚星辰之刃沿微倾轨道公转，身后拖一道金光
  const orbit = new THREE.Group();
  orbit.position.y = 0.7;
  orbit.rotation.set(0.2, 0, 0.14);
  const bright = basic('#fff6c0');
  const glow = basic('#ff9d00', { transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide });
  const tail = basic('#ffffff', { vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  // 刃身顺着前进方向(+X)，上下两道短刃组成十字星芒
  const needle = (x, y, z) => new THREE.OctahedronGeometry(1).scale(x, y, z);
  const cross = mergeGeometries([needle(0.17, 0.038, 0.016), needle(0.028, 0.095, 0.012)]);
  const aura = mergeGeometries([needle(0.23, 0.062, 0.03), needle(0.05, 0.14, 0.022)]);
  const ribbon = streak(1.14, 1.15, 0.12);
  const blades = Array.from({ length: 4 }, (_, i) => {
    const arm = new THREE.Group();
    const star = new THREE.Group();
    star.position.z = 1.14;
    star.scale.setScalar(1.35);
    mesh(star, cross, bright);
    mesh(star, aura, glow);
    arm.add(star, new THREE.Mesh(ribbon, tail));
    arm.userData = { star, phase: (i / 4) * TAU };
    orbit.add(arm);
    return arm;
  });
  root.add(orbit);

  return (time) => {
    halo.rotation.z = time * 0.35;
    core.emissiveIntensity = 0.95 + 0.55 * Math.sin(time * 3);
    for (const arm of blades) {
      const { star, phase } = arm.userData;
      arm.rotation.y = time * 0.95 + phase;
      star.position.y = Math.sin(time * 1.8 + phase) * 0.06;
      star.rotation.x = Math.sin(time * 2.4 + phase) * 0.35;
    }
  };
}

export const REWARD_PARTS = { twinstar: twinstarParts, goldsaint: goldsaintParts };

export const rewardTrails = (SHAPE) => ({
  twinstar: { rate: 26, side: [-0.35, 0.35], make: () => ({ color: pick(['#ffffff', '#9fd4ff', '#6a8cff']), shape: pick([SHAPE.star, SHAPE.glow]), size: 0.14 + Math.random() * 0.16, life: 0.9, vy: 0.15 + rand(0.4), spin: 3 }) },
  // 小宇宙：身周细密的金色星尘缓缓向上升腾
  goldsaint: { rate: 26, around: 2.1, height: () => 0.05 + Math.random() * 0.6, make: () => ({ color: pick(['#ffb800', '#ffc933', '#ffe27a']), shape: pick([SHAPE.orb, SHAPE.star, SHAPE.spark]), size: 0.05 + Math.random() * 0.08, life: 1.1 + Math.random() * 0.5, vy: 0.55 + Math.random() * 0.6, spin: 3 }) }
});
