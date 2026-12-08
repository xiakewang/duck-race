// 奖励专属皮肤的部件与尾流：双子星航鸭(邀请好友)、黄金圣斗鸭(总积分 5000)。材质见 SpecialSkins.js
import * as THREE from 'three';
import { TAU, V, rand, pick, basic, glowing, standard, gold, mesh, headInfo, headPoint } from './kit.js';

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

/* ---------------------------------------------------------------- 黄金圣斗：原创金甲(羽翼头冠、层叠肩甲、胸前宝石) */

function goldsaintParts(root, model, anchors) {
  const head = headInfo(model);
  const metal = gold('#ffd84d', { roughness: 0.17, metalness: 0.92 });
  const trim = gold('#ffe47a', { roughness: 0.15, emissiveIntensity: 0.28 });
  const ruby = standard('#e0243f', { metalness: 0.3, roughness: 0.08, emissive: '#8a0a20', emissiveIntensity: 0.8 });

  // 头冠：额前一圈 + 正中宝石 + 两侧上扬的翼片
  const rim = Array.from({ length: 13 }, (_, i) => headPoint(model, -1.9 + (i / 12) * 3.8, 0.55, 0.012).point);
  mesh(root, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim), 48, 0.026, 8), metal);
  const front = headPoint(model, 0, 0.62, 0.03).point;
  const gem = mesh(root, new THREE.OctahedronGeometry(0.062), ruby, front);
  gem.scale.set(0.9, 1.25, 0.6);
  for (const side of [-1, 1]) {
    const base = headPoint(model, side * 1.5, 0.52, 0.02).point;
    for (let i = 0; i < 3; i++) {
      const feather = mesh(root, new THREE.ConeGeometry(0.05 - i * 0.008, 0.32 - i * 0.06, 8), i ? metal : trim);
      feather.position.copy(base).add(V(side * (0.04 + i * 0.015), 0.13 - i * 0.045, -i * 0.07));
      feather.rotation.set(-0.35 - i * 0.3, 0, -side * 0.45);
      feather.scale.z = 0.35;
    }
  }

  // 肩甲：三层压叠的弧片
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const plate = mesh(root, new THREE.SphereGeometry(0.21 - i * 0.025, 20, 10, 0, TAU, 0, Math.PI * 0.5), i === 1 ? trim : metal);
      plate.position.set(side * (anchors.side - 0.07 + i * 0.045), 0.66 - i * 0.075, 0.05 - i * 0.04);
      plate.rotation.z = -side * (0.55 + i * 0.28);
      plate.scale.set(1, 0.7, 1.15);
    }
    const spike = mesh(root, new THREE.ConeGeometry(0.045, 0.2, 8), trim, V(side * (anchors.side + 0.03), 0.8, 0.02));
    spike.rotation.z = -side * 0.7;
  }

  // 背后的小日轮
  const halo = new THREE.Group();
  halo.position.set(0, head.eyeY + 0.05, head.z - head.r - 0.12);
  halo.add(new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.016, 8, 48), trim));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    const ray = mesh(halo, new THREE.ConeGeometry(0.028, 0.16, 6), metal, V(Math.cos(a) * 0.43, Math.sin(a) * 0.43, 0));
    ray.rotation.z = a - Math.PI / 2;
  }
  root.add(halo);

  return (time) => {
    halo.rotation.z = time * 0.5;
    ruby.emissiveIntensity = 0.7 + 0.45 * Math.sin(time * 3);
  };
}

export const REWARD_PARTS = { twinstar: twinstarParts, goldsaint: goldsaintParts };

export const rewardTrails = (SHAPE) => ({
  twinstar: { rate: 26, side: [-0.35, 0.35], make: () => ({ color: pick(['#ffffff', '#9fd4ff', '#6a8cff']), shape: pick([SHAPE.star, SHAPE.glow]), size: 0.14 + Math.random() * 0.16, life: 0.9, vy: 0.15 + rand(0.4), spin: 3 }) },
  goldsaint: { rate: 32, make: () => ({ color: pick(['#ffe27a', '#ffc628', '#fff8d0']), shape: pick([SHAPE.spark, SHAPE.star]), size: 0.12 + Math.random() * 0.18, life: 0.9, vy: 0.7 + Math.random(), vx: rand(0.9), vz: rand(0.9), spin: 4 }) }
});
