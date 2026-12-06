// 重做的 5 款：赛博机甲、熔岩霸王、市松剑客、紫绿机甲、圣光天使
import * as THREE from 'three';
import { paint, taperedTube } from '../DuckModels.js';
import {
  TW, TH, TAU, V, px, py, orm, rand, pick, seeded, skinTextures, skinMaterial, circle, polyline, grain, voronoi, shade,
  cachedTexture, basic, glowing, standard, painted, gold, mesh, fuse, headInfo, headPoint, headShell, frontPoint, backPoint,
  aroundPoint, ribbon, surface, blade
} from './kit.js';

const { lerp } = THREE.MathUtils;
const DEG = Math.PI / 180;

/* ================================================================ 赛博机甲：深枪灰拉丝 + 蜂窝暗纹 + 接缝导光槽 */

const mechaTextures = () => skinTextures('mecha', { rough: 0.36, metal: 0.9, base: '#454c58', glow: true }, (L, r) => {
  for (let i = 0; i < 2600; i++) {
    const y = r(0, TH);
    const x = r(0, TW);
    const brush = polyline([[x, y], [x + r(30, 140), y]]);
    L.line(brush, r(0.6, 1.4), r() < 0.5 ? 'rgba(150,165,190,0.16)' : 'rgba(8,10,16,0.2)', orm(r(0.22, 0.5), 0.9));
  }
  // 蜂窝暗纹
  const R = 13;
  const cols = Math.round(TW / (R * 1.5));
  const step = TW / cols;
  for (let i = 0; i < cols; i++) {
    for (let j = -1; j < TH / (R * 1.732) + 1; j++) {
      const x = i * step;
      const y = (j + (i % 2) / 2) * R * 1.732;
      const hex = polyline(Array.from({ length: 6 }, (_, k) => [x + Math.cos((k / 6) * TAU) * R * 0.94, y + Math.sin((k / 6) * TAU) * R * 0.94]), true);
      L.line(hex, 1.6, 'rgba(10,12,18,0.42)', orm(0.55, 0.8, 0.38));
    }
  }
  // 装甲分缝：每条深缝旁边并一条细窄青蓝导光槽
  const seam = (points) => {
    const toPx = (dy) => polyline(points.map(([a, y]) => [px(a * DEG), py(y) + dy]));
    L.line(toPx(0), 7, '#11141b', orm(0.7, 0.6, 0.1), '#000000');
    L.line(toPx(0), 1.5, '#6d7889', orm(0.25, 0.95, 0.2));
    L.line(toPx(7), 2.6, '#3fe9ff', orm(0.2, 0, 0.5), '#1fd8ff');
  };
  for (const s of [-1, 1]) {
    seam([[0, 0.34], [s * 28, 0.42], [s * 62, 0.42], [s * 88, 0.6], [s * 132, 0.6], [s * 180, 0.52]]);
    seam([[s * 62, 0.42], [s * 78, 0.2], [s * 150, 0.2], [s * 180, 0.27]]);
    seam([[s * 88, 0.6], [s * 96, 0.8], [s * 112, 1.06], [s * 150, 1.18], [s * 180, 1.2]]);
    seam([[s * 132, 0.6], [s * 146, 0.2]]);
    // 铆钉与散热口
    for (const [a, y] of [[40, 0.5], [75, 0.5], [105, 0.5], [160, 0.44], [120, 1.2]]) L.fill(circle(px(s * a * DEG), py(y), 3.4), '#9aa6ba', orm(0.2, 1, 0.9));
    for (let k = 0; k < 4; k++) L.line(polyline([[px(s * 104 * DEG), py(0.34 - k * 0.026)], [px(s * 124 * DEG), py(0.34 - k * 0.026)]]), 4, '#0b0d12', orm(0.8, 0.4, 0.15));
  }
});

const mechaMaterial = (time, model) => skinMaterial('mecha', time, {
  model, textures: mechaTextures(), bump: 0.9, params: { clearcoat: 0.35 }, emissiveGain: 0,
  emissive: `float run = 0.75 + 0.8 * smoothstep(0.72, 1.0, sin(vObj.z * 6.0 + vObj.y * 3.0 + uTime * 5.0));
    totalEmissiveRadiance += SKIN(uEmis).rgb * run * 1.5 + vec3(0.1, 0.34, 0.55) * pow(facing, 3.2) * 0.45;`
});

export function jets(root, { back }) {
  const metal = standard('#5a6475', { metalness: 0.9, roughness: 0.3 });
  const pipe = new THREE.CylinderGeometry(0.12, 0.15, 0.42, 16);
  pipe.rotateX(Math.PI / 2);
  const lip = new THREE.TorusGeometry(0.122, 0.025, 8, 20);
  const cone = new THREE.ConeGeometry(0.1, 0.55, 14, 1, true);
  cone.rotateX(-Math.PI / 2);
  cone.translate(0, 0, -0.275);
  const flames = [-1, 1].map((side) => {
    const engine = new THREE.Group();
    engine.position.set(side * 0.24, 0.62, back + 0.04);
    mesh(engine, pipe, metal);
    mesh(engine, lip, basic('#19e6ff'), V(0, 0, -0.22));
    mesh(engine, new THREE.BoxGeometry(0.07, 0.1, 0.2), metal, V(-side * 0.09, -0.06, 0.1));
    const flame = new THREE.Group();
    flame.position.z = -0.22;
    mesh(flame, cone, glowing('#2a8cff', 0.85));
    mesh(flame, cone, glowing('#d8f6ff', 0.9)).scale.set(0.5, 0.5, 0.65);
    engine.add(flame);
    root.add(engine);
    return flame;
  });
  return (time, duck) => {
    const power = 0.75 + Math.max(0, duck.boostMul - 1) * 1.5;
    flames.forEach((f, i) => f.scale.set(1, 1, power * (1 + Math.sin(time * 47 + i * 2) * 0.18)));
  };
}

const visorTexture = () => cachedTexture('mecha-visor', 256, 64, (g, w, h) => {
  const fill = g.createLinearGradient(0, 0, 0, h);
  fill.addColorStop(0, 'rgba(190,255,255,0.85)');
  fill.addColorStop(0.45, 'rgba(25,210,255,0.4)');
  fill.addColorStop(1, 'rgba(10,120,220,0.7)');
  g.fillStyle = fill;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(210,255,255,0.5)';
  g.lineWidth = 1;
  for (let x = 0; x <= w; x += 16) g.strokeRect(x, 0, 16, h);
  g.fillStyle = '#e8ffff';
  for (let i = 0; i < 9; i++) g.fillRect(24 + i * 11, 44, 7, 3);
  g.strokeStyle = '#e8ffff';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(w * 0.74, h * 0.5, 15, 0, TAU);
  g.moveTo(w * 0.74 - 22, h * 0.5);
  g.lineTo(w * 0.74 + 22, h * 0.5);
  g.stroke();
});

function mechaParts(root, model, anchors) {
  const thrust = jets(root, anchors);
  // 额头的半透明全息护目镜片
  const at = (u, v, lift = 0.045) => headPoint(model, lerp(-50, 50, u) * DEG, lerp(22, 47, v) * DEG, lift).point;
  const geometry = surface(30, 4, (u, v) => at(u, v));
  const uv = [];
  for (let j = 0; j <= 4; j++) for (let i = 0; i <= 30; i++) uv.push(i / 30, j / 4);
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const lens = basic('#ffffff', { map: visorTexture(), transparent: true, opacity: 0.82, depthWrite: false, side: THREE.DoubleSide });
  mesh(root, geometry, lens);
  const rim = [0, 1].map((v) => taperedTube(Array.from({ length: 13 }, (_, i) => at(i / 12, v)), 0.009, 0.009, 36, 5));
  mesh(root, fuse(rim), basic('#7ffbff'));
  const metal = standard('#8b95a6', { metalness: 1, roughness: 0.25 });
  for (const u of [0, 1]) {
    const hub = mesh(root, new THREE.CylinderGeometry(0.045, 0.055, 0.055, 12), metal, at(u, 0.5, 0.03));
    hub.rotation.z = Math.PI / 2;
    mesh(root, new THREE.SphereGeometry(0.018, 8, 6), basic('#2ff0ff'), at(u, 0.5, 0.075));
  }
  return (time, duck) => {
    thrust(time, duck);
    lens.opacity = 0.74 + Math.sin(time * 5) * 0.1;
  };
}

/* ================================================================ 熔岩霸王：哑光焦炭 + 分叉自发光裂纹 */

const magmaTextures = () => skinTextures('magma', { rough: 0.88, base: '#1b1514', glow: true }, (L, r) => {
  grain(L.c, 9, r, 2);
  const cell = voronoi(34, seeded(91));
  const tone = seeded(5);
  const heights = Array.from({ length: 2000 }, () => tone(0.2, 0.85));
  shade({ c: null, o: L.o, e: null }, (x, y) => {
    const { id, edge } = cell(x, y);
    const h = Math.min(1, edge / 7) * heights[id % 2000];
    return [null, [h, 0.88, 0]];
  });
  const lines = [];
  const branch = (x, y, angle, length, width) => {
    const points = [[x, y]];
    for (let travelled = 0; travelled < length; travelled += 13) {
      angle += r(-0.75, 0.75);
      x += Math.cos(angle) * 13;
      y += Math.sin(angle) * 13;
      points.push([x, y]);
      if (width > 1.2 && r() < 0.22) branch(x, y, angle + (r() < 0.5 ? -1 : 1) * r(0.6, 1.3), length * r(0.28, 0.5), width * 0.55);
    }
    lines.push({ points, width });
  };
  for (let i = 0; i < 30; i++) branch((i % 10) * (TW / 10) + r(0, 80), (Math.floor(i / 10) + r(0.1, 0.9)) * (TH / 3), r(0, TAU), r(90, 200), r(2.6, 4.4));
  const paths = lines.map(({ points, width }) => ({ path: polyline(points), width }));
  for (const { path, width } of paths) L.line(path, width * 3.4, 'rgba(120,20,0,0.35)', orm(0.8, 0, 0.1), 'rgba(110,14,0,0.35)');
  for (const { path, width } of paths) L.line(path, width * 1.3, '#d63c00', orm(0.55, 0, 0.05), '#ff6200');
  for (const { path, width } of paths) if (width > 1.4) L.line(path, width * 0.5, '#ffd23a', null, '#ffe24a');
});

const magmaMaterial = (time, model) => skinMaterial('magma', time, {
  model, textures: magmaTextures(), bump: 2.2, params: { envMapIntensity: 0.35 }, emissiveGain: 0,
  emissive: `float breath = 1.15 + 0.55 * sin(uTime * 2.1 + n3(vObj * 2.5) * 3.0);
    totalEmissiveRadiance += SKIN(uEmis).rgb * breath * 1.35 + vec3(0.35, 0.04, 0.0) * pow(facing, 3.5) * 0.5;`
});

/* ================================================================ 市松剑客：墨绿×炭黑织物 + 酒红短发 + 背刀 */

const swordsmanTextures = () => skinTextures('swordsman', { rough: 0.93, base: '#1c1e21' }, (L, r) => {
  const cell = TW / 18;
  for (let i = 0; i < 18; i++) {
    for (let j = 0; j < TH / cell; j++) {
      if ((i + j) % 2) continue;
      const square = new Path2D();
      square.rect(i * cell, TH - (j + 1) * cell, cell + 0.6, cell + 0.6);
      L.fill(square, '#1e4d3a', null, null, false);
    }
  }
  // 经纬织纹
  for (let y = 0; y < TH; y += 4) L.line(polyline([[0, y], [TW, y]]), 1.2, 'rgba(255,255,255,0.05)', orm(0.93, 0, 0.8), null, false);
  for (let x = 0; x < TW; x += 4) L.line(polyline([[x, 0], [x, TH]]), 1.2, 'rgba(0,0,0,0.16)', 'rgba(60,235,0,0.5)', null, false);
  grain(L.c, 10, r, 2);
});

const swordsmanMaterial = (time, model) => skinMaterial('swordsman', time, {
  model, textures: swordsmanTextures(), bump: 0.8, params: { sheen: 0.35, sheenColor: '#4a6a5c', envMapIntensity: 0.55 },
  top: [0.03, 0.2, 1 / 1.5],
  // 脖线以上是暖色鸭头
  color: `float headK = smoothstep(neckY - 0.006, neckY + 0.006, vObj.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.55, 0.27), headK);
    skinOrm = mix(skinOrm, vec3(0.5, 0.42, 0.0), headK);`,
  emissive: 'totalEmissiveRadiance += diffuseColor.rgb * (0.03 + 0.06 * headK) + vec3(0.2, 0.4, 0.32) * pow(facing, 3.5) * 0.2;'
});

// 贴着头皮的小色块(额头印记等)：把平面图形包到头上
export function headDecal(model, shape, yaw, pitch, color, lift = 0.008) {
  const { r } = headInfo(model);
  const flat = new THREE.ShapeGeometry(shape, 8);
  const pos = flat.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const p = headPoint(model, yaw * DEG + pos.getX(i) / r, pitch * DEG + pos.getY(i) / r, lift).point;
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  flat.computeVertexNormals();
  return paint(flat, color);
}

function katana(root, model) {
  // 刀身贴着背部斜放：沿刀线采样背面深度，整条线退到体表之外
  const from = V(-0.36, 0.34, 0);
  const to = V(0.36, 0.86, 0);
  const depth = Array.from({ length: 13 }, (_, i) => {
    const p = from.clone().lerp(to, i / 12);
    return backPoint(model, p.x, p.y).z;
  });
  const slope = THREE.MathUtils.clamp(depth[12] - depth[0], -0.2, 0.35);
  const base = Math.min(...depth.map((z, i) => z - (slope * i) / 12)) - 0.065;
  from.z = base;
  to.z = base + slope;
  const length = from.distanceTo(to);
  const sword = new THREE.Group();
  sword.position.copy(from);
  sword.quaternion.setFromUnitVectors(V(0, 1, 0), to.clone().sub(from).normalize());
  // 局部 +Y 从刀鞘尾指向刀柄
  const guardY = length * 0.7;
  const saya = blade([V(0.035, -0.03, 0), V(0.004, guardY * 0.35, 0), V(-0.006, guardY * 0.7, 0), V(0, guardY, 0)], {
    width: (t) => 0.03 + 0.012 * Math.min(1, t * 6), thick: 0.62, colors: ['#101014'], segments: 20, radial: 12
  });
  mesh(sword, saya, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.2, clearcoat: 1, side: THREE.DoubleSide }));
  const brass = gold('#c9a35a', { roughness: 0.32 });
  for (const y of [0.02, guardY * 0.62, guardY - 0.03]) mesh(sword, new THREE.CylinderGeometry(0.045, 0.045, 0.022, 14), brass, V(y < 0.1 ? 0.03 : 0, y, 0)).scale.z = 0.68;
  // 护手：圆盘 + 外圈 + 四个透空点
  mesh(sword, new THREE.CylinderGeometry(0.092, 0.092, 0.022, 24), standard('#2a2118', { metalness: 0.8, roughness: 0.35 }), V(0, guardY, 0));
  mesh(sword, new THREE.TorusGeometry(0.092, 0.011, 6, 28), brass, V(0, guardY, 0)).rotation.x = Math.PI / 2;
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU + 0.78;
    mesh(sword, new THREE.SphereGeometry(0.014, 8, 6), brass, V(Math.cos(a) * 0.055, guardY, Math.sin(a) * 0.055));
  }
  const gripLength = length - guardY;
  mesh(sword, new THREE.CylinderGeometry(0.033, 0.035, gripLength, 12), standard('#5c141c', { roughness: 0.8 }), V(0, guardY + gripLength / 2, 0));
  const wrap = new THREE.TorusGeometry(0.036, 0.0085, 5, 14);
  for (let i = 0; i < 5; i++) {
    for (const tilt of [-0.5, 0.5]) mesh(sword, wrap, standard('#121216', { roughness: 0.7 }), V(0, guardY + 0.035 + i * (gripLength - 0.06) / 5, 0)).rotation.set(Math.PI / 2 + tilt * 0.5, tilt, 0);
  }
  mesh(sword, new THREE.SphereGeometry(0.04, 12, 9), brass, V(0, length, 0)).scale.y = 0.6;
  root.add(sword);
}

function swordsmanParts(root, model) {
  // 深酒红渐变短发，额前碎发呈锯齿
  const stops = [[0, 45], [55, 37], [90, 12], [130, -12], [180, -24]];
  const hairline = (yaw) => {
    const a = Math.abs(yaw) / DEG;
    const i = Math.max(1, stops.findIndex(([x]) => x >= a));
    const [x0, y0] = stops[i - 1];
    const [x1, y1] = stops[i];
    return (lerp(y0, y1, (a - x0) / (x1 - x0)) - 22 * Math.abs(((yaw * 3.1 + 10) % 1) - 0.5)) * DEG;
  };
  const wine = new THREE.Color('#3a0710');
  const red = new THREE.Color('#a3262b');
  const c = new THREE.Color();
  const hair = headShell(model, { hairline, lift: 0.015, columns: 72, color: (yaw, v) => c.lerpColors(red, wine, Math.min(1, v * 1.7 + 0.1 * Math.sin(yaw * 9))) });
  mesh(root, hair, painted({ roughness: 0.55, side: THREE.DoubleSide }));
  // 额头一侧的火焰状暗红印记
  const flame = new THREE.Shape();
  flame.moveTo(-0.045, -0.045);
  flame.quadraticCurveTo(-0.085, 0.01, -0.04, 0.045);
  flame.quadraticCurveTo(-0.035, 0.012, -0.012, 0.012);
  flame.quadraticCurveTo(-0.022, 0.055, 0.025, 0.085);
  flame.quadraticCurveTo(0.012, 0.038, 0.045, 0.03);
  flame.quadraticCurveTo(0.075, -0.012, 0.03, -0.045);
  flame.quadraticCurveTo(0, -0.062, -0.045, -0.045);
  mesh(root, headDecal(model, flame, -33, 23, '#8e1519', 0.019), painted({ roughness: 0.6, side: THREE.DoubleSide }));

  // 深色羽织翻领 + 白色腰带
  const neckY = model.anchors.neck[0].y;
  const lapels = [-1, 1].map((s) => {
    const path = [0, 0.25, 0.5, 0.75, 1].map((k) => {
      const x = s * lerp(0.31, -0.035, k);
      return frontPoint(model, x, lerp(neckY + 0.015, 0.31, k ** 0.8), 0.02 + (s > 0 ? 0.008 : 0));
    });
    return paint(ribbon(path, 0.11, () => V(1, -s, 0), { segments: 28 }), '#14161b');
  });
  mesh(root, fuse(lapels), painted({ roughness: 0.9, side: THREE.DoubleSide }));
  const cz = model.anchors.waist.center.z;
  const ring = (y) => Array.from({ length: 48 }, (_, i) => aroundPoint(model, (i / 48) * TAU, y, cz, 0.004));
  const cloth = standard('#eeeae0', { roughness: 0.85, side: THREE.DoubleSide });
  mesh(root, ribbon(ring(0.29), 0.085, () => V(0, 1, 0), { closed: true, segments: 96 }), cloth);
  mesh(root, ribbon(ring(0.29).map((p) => p.add(V(p.x * 0.015, 0, (p.z - cz) * 0.015))), 0.018, () => V(0, 1, 0), { closed: true, segments: 96 }), standard('#8e1c22'));
  katana(root, model);
  return () => {};
}

/* ================================================================ 紫绿机甲：电镀暗紫 + 哑光黑装甲 + 荧光绿棱线 */

const evaTextures = () => skinTextures('eva', { rough: 0.2, metal: 0.78, base: '#2b1263', glow: true }, (L) => {
  const at = (list) => list.map(([a, y]) => [px(a * DEG), py(y)]);
  const armor = (list) => {
    const path = polyline(at(list), true);
    L.fill(path, '#111116', orm(0.82, 0.12, 0.85));
    L.line(path, 3.2, '#8dff3a', orm(0.3, 0, 0.55), '#62e61f');
  };
  armor([[-52, 0.62], [-16, 0.55], [0, 0.46], [16, 0.55], [52, 0.62], [36, 0.31], [0, 0.22], [-36, 0.31]]);
  armor([[-9, 1.5], [9, 1.5], [6, 1.27], [0, 1.22], [-6, 1.27]]);
  for (const s of [-1, 1]) {
    armor([[s * 64, 0.46], [s * 112, 0.5], [s * 126, 0.34], [s * 108, 0.12], [s * 70, 0.12], [s * 58, 0.28]]);
    armor([[s * 136, 0.7], [s * 180, 0.62], [s * 180, 0.28], [s * 150, 0.34]]);
    armor([[s * 52, 0.62], [s * 100, 0.74], [s * 142, 0.8], [s * 100, 0.64]]);
    // 分块细缝
    for (const list of [[[s * 88, 0.8], [s * 110, 1.06], [s * 160, 1.14]], [[s * 36, 0.31], [s * 64, 0.28]], [[s * 126, 0.34], [s * 160, 0.2]]]) {
      L.line(polyline(at(list)), 2.6, '#0a0618', orm(0.7, 0.4, 0.1));
    }
    // 肩甲警示斜纹
    for (let k = 0; k < 5; k++) {
      const x = px(s * (78 + k * 7) * DEG);
      L.fill(polyline([[x, py(0.41)], [x + 8, py(0.41)], [x - 1, py(0.35)], [x - 9, py(0.35)]], true), '#ff7a14', orm(0.45, 0, 0.9), '#5a2400');
    }
    L.line(polyline(at([[s * 20, 0.37], [s * 31, 0.43]])), 4, '#8dff3a', null, '#62e61f');
  }
  // 胸口警示三角与编号
  const tri = polyline(at([[0, 0.43], [-6.5, 0.35], [6.5, 0.35]]), true);
  L.line(tri, 3, '#ff8a1e', orm(0.4, 0, 0.9), '#a84c00');
  L.fill(circle(px(0), py(0.368), 2.6), '#ff8a1e', null, '#a84c00');
  for (const g of [L.c, L.e]) {
    g.fillStyle = g === L.c ? '#c8ff9a' : '#3f8a1c';
    g.font = '900 24px Consolas, monospace';
    g.textAlign = 'center';
    g.fillText('01', px(0), py(0.27));
    g.fillText('EVA-DK', px(96 * DEG), py(0.2));
    g.fillText('EVA-DK', px(-96 * DEG), py(0.2));
  }
});

const evaMaterial = (time, model) => skinMaterial('eva', time, {
  model, textures: evaTextures(), bump: 1.2, params: { clearcoat: 0.9, clearcoatRoughness: 0.08 }, emissiveGain: 0,
  color: 'float armorK = smoothstep(0.5, 0.75, skinOrm.g);',
  emissive: `totalEmissiveRadiance += SKIN(uEmis).rgb * (0.75 + 0.25 * sin(uTime * 3.0)) + vec3(0.35, 0.1, 0.85) * pow(facing, 2.8) * 0.45 * (1.0 - armorK);`
});

function evaParts(root, model) {
  const { anchors } = model;
  const head = headInfo(model);
  // 薄而锐的折角耳翼
  const shape = new THREE.Shape();
  [[0.02, -0.08], [0.1, -0.02], [0.2, 0.46], [0.055, 0.17], [-0.08, 0.06], [-0.07, -0.05]].forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  const shell = standard('#341a78', { metalness: 0.85, roughness: 0.18 });
  const edge = new THREE.LineBasicMaterial({ color: '#8dff3a' });
  for (const side of [-1, 1]) {
    const fin = new THREE.ExtrudeGeometry(shape, { depth: 0.026, bevelEnabled: false });
    fin.translate(0, 0, -0.013);
    fin.rotateY(Math.PI / 2);
    const ear = new THREE.Group();
    mesh(ear, fin, shell);
    ear.add(new THREE.LineSegments(new THREE.EdgesGeometry(fin), edge));
    const pod = mesh(ear, new THREE.CylinderGeometry(0.075, 0.085, 0.055, 6), standard('#121216', { roughness: 0.75 }));
    pod.rotation.z = Math.PI / 2;
    mesh(ear, new THREE.TorusGeometry(0.045, 0.008, 4, 6), basic('#8dff3a'), V(side * 0.032, 0, 0)).rotation.y = Math.PI / 2;
    ear.position.copy(headPoint(model, side * 92 * DEG, 6 * DEG, 0.02).point);
    ear.rotation.z = -side * 0.2;
    root.add(ear);
  }
  // 橙色几何力场环 + 半透明渐变光面
  const halo = new THREE.Group();
  const outer = mesh(halo, new THREE.TorusGeometry(0.5, 0.02, 4, 8), basic('#ff8a1e'));
  const inner = mesh(halo, new THREE.TorusGeometry(0.39, 0.009, 4, 8), basic('#ffc46b'));
  const field = mesh(halo, new THREE.CircleGeometry(0.5, 8), new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vP; void main() { vP = (uv - 0.5) * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vP; uniform float uTime;
      void main() {
        float r = length(vP);
        float wave = smoothstep(0.75, 1.0, sin(r * 18.0 - uTime * 5.0));
        float a = smoothstep(0.15, 1.0, r) * 0.34 + wave * 0.14 * r;
        gl_FragColor = vec4(mix(vec3(1.0, 0.78, 0.35), vec3(1.0, 0.36, 0.0), r), a);
        #include <colorspace_fragment>
      }`
  }));
  halo.position.set(0, 1.0, anchors.headZ - head.r - 0.22);
  root.add(halo);
  return (time) => {
    outer.rotation.z = time * 1.6;
    inner.rotation.z = -time * 2.4;
    field.rotation.z = time * 1.6;
    field.material.uniforms.uTime.value = time;
  };
}

/* ================================================================ 圣光天使：珍珠贝母 + 金色巴洛克羽纹 */

const angelTextures = () => skinTextures('angel', { rough: 0.22, metal: 0.05, base: '#fbf5ec' }, (L, r) => {
  // 贝母的淡彩晕
  for (let i = 0; i < 90; i++) {
    const x = r(0, TW);
    const y = r(0, TH);
    const radius = r(40, 110);
    const tint = ['255,208,226', '205,232,255', '232,216,255', '255,240,200'][i % 4];
    const wash = L.c.createRadialGradient(x, y, 0, x, y, radius);
    wash.addColorStop(0, `rgba(${tint},0.42)`);
    wash.addColorStop(1, `rgba(${tint},0)`);
    L.c.fillStyle = wash;
    L.c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  const ink = '#c9983a';
  const metal = orm(0.24, 1, 0.9);
  // 一根金羽：弯曲羽轴 + 两侧细羽枝
  const feather = (x, y, angle, length, curl) => {
    const spine = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const a = angle + curl * t;
      const last = spine[i - 1] ?? [x, y];
      spine.push(i ? [last[0] + Math.cos(a) * (length / 12), last[1] + Math.sin(a) * (length / 12), a] : [x, y, angle]);
    }
    L.line(polyline(spine), 2.4, ink, metal);
    for (let i = 1; i < 12; i++) {
      const [sx, sy, a] = spine[i];
      const barb = length * 0.26 * Math.sin((i / 12) * Math.PI) + 3;
      for (const side of [-1, 1]) {
        const path = new Path2D();
        path.moveTo(sx, sy);
        path.quadraticCurveTo(sx + Math.cos(a + side * 0.9) * barb * 0.7, sy + Math.sin(a + side * 0.9) * barb * 0.7, sx + Math.cos(a + side * 0.45) * barb, sy + Math.sin(a + side * 0.45) * barb);
        L.line(path, 1.7, ink, metal);
      }
    }
  };
  const scroll = (x, y, radius, dir) => {
    const points = [];
    for (let t = 0; t < 8.5; t += 0.25) {
      const k = radius * (1 - t / 10);
      points.push([x + Math.cos(dir * t) * k, y + Math.sin(dir * t) * k]);
    }
    L.line(polyline(points), 3, ink, metal);
  };
  // 胸前：对称羽扇 + 卷草
  const cx = px(0);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) feather(cx + s * 8, py(0.5) + i * 7, Math.PI / 2 - s * (0.35 + i * 0.36), 108 - i * 11, -s * 0.8);
    scroll(cx + s * 40, py(0.3), 24, s);
    scroll(cx + s * 98, py(0.4), 17, -s);
    scroll(cx + s * 140, py(0.55), 21, s);
  }
  L.fill(circle(cx, py(0.5), 11), '#e7c46a', metal);
  L.fill(circle(cx, py(0.5), 5), '#fffaf0', orm(0.1, 0.2, 1));
  // 颈部一圈垂羽
  for (let i = 0; i < 24; i++) feather((i + 0.5) * (TW / 24), py(0.76), Math.PI / 2 + (i % 2 ? 0.28 : -0.28), i % 2 ? 40 : 58, i % 2 ? -0.5 : 0.5);
  L.band(0.757, 0.77, ink, metal);
  L.band(0.785, 0.79, ink, metal);
  // 下摆细金边
  for (let i = 0; i < 16; i++) scroll((i + 0.5) * (TW / 16), py(0.17), 14, i % 2 ? 1 : -1);
});

const angelMaterial = (time, model) => skinMaterial('angel', time, {
  model, textures: angelTextures(), bump: 0.8, metalGlow: 0.1, top: [0.2, 0.74, 0.12],
  params: { clearcoat: 1, clearcoatRoughness: 0.05, iridescence: 0.45, iridescenceIOR: 1.35, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 520 },
  emissive: `float shine = smoothstep(0.95, 1.0, sin((vObj.y * 1.3 + vObj.z) * 5.0 - uTime * 2.0));
    totalEmissiveRadiance += diffuseColor.rgb * 0.06 + vec3(1.0, 0.85, 0.5) * (pow(facing, 3.0) * 0.28 + shine * 0.14);`
});

// 三层弧形立体羽毛
function featherWingGeometry() {
  const bone = new THREE.QuadraticBezierCurve3(V(0, 0, 0), V(0.2, 0.34, -0.02), V(0.6, 0.36, -0.12));
  const parts = [];
  for (const [count, length, width, front, colors] of [
    [10, 0.46, 0.05, 0, ['#fffdf6', '#ffffff', '#f3d58c']],
    [8, 0.29, 0.048, 0.028, ['#ffffff', '#fffaf0', '#fbe9b8']],
    [7, 0.16, 0.042, 0.052, ['#fff6dc', '#ffffff']]
  ]) {
    for (let i = 0; i < count; i++) {
      const t = (i + 0.4) / count;
      const root = bone.getPoint(t * 0.96);
      const angle = lerp(-1.72, -0.12, t ** 1.25);
      const dir = V(Math.cos(angle), Math.sin(angle), 0);
      const len = length * (0.55 + 0.6 * t);
      const mid = root.clone().addScaledVector(dir, len * 0.55).add(V(0, 0, front + 0.035));
      const end = root.clone().addScaledVector(dir, len).add(V(len * 0.12, len * 0.06, front - 0.045));
      parts.push(blade([root.clone().add(V(0, 0, front)), mid, end], {
        width: (v) => width * Math.sin(Math.PI * Math.min(0.97, 0.16 + v * 0.84)) ** 0.7, thick: 0.18, side: V(-dir.y, dir.x, 0), colors, segments: 10, radial: 8
      }));
    }
  }
  parts.push(blade([bone.v0, bone.getPoint(0.35), bone.getPoint(0.7), bone.v2], { width: (v) => 0.048 * (1 - v * 0.8), thick: 0.8, side: V(0, 1, 0), colors: ['#ffffff', '#f0d388'] }));
  return fuse(parts);
}

// 只要翅膀(DIY 背饰用)：三层羽毛 + 扇动
export function angelWings(root, anchors) {
  const geometry = featherWingGeometry();
  const material = painted({ roughness: 0.42, side: THREE.DoubleSide, emissive: '#6a5634', emissiveIntensity: 0.42 });
  const wings = [-1, 1].map((dir) => {
    const pivot = new THREE.Group();
    pivot.position.set(dir * anchors.side * 0.84, 0.54, -0.2);
    mesh(pivot, geometry, material).scale.set(dir * 1.18, 1.18, 1.18);
    root.add(pivot);
    return { pivot, dir };
  });
  return (time, duck) => {
    const flap = Math.sin(time * (duck.boostMul > 1.2 ? 12 : 4.5)) * 0.22;
    for (const { pivot, dir } of wings) pivot.rotation.set(0, dir * (0.5 + flap), dir * (0.06 + flap * 0.35));
  };
}

function angelParts(root, model, anchors) {
  const geometry = featherWingGeometry();
  const material = painted({ roughness: 0.42, side: THREE.DoubleSide, emissive: '#6a5634', emissiveIntensity: 0.42 });
  const wings = [-1, 1].map((dir) => {
    const pivot = new THREE.Group();
    pivot.position.set(dir * anchors.side * 0.84, 0.54, -0.2);
    mesh(pivot, geometry, material).scale.set(dir * 1.18, 1.18, 1.18);
    root.add(pivot);
    return { pivot, dir };
  });
  // 贴近头顶的双层同心细金环 + 柔光
  const head = headInfo(model);
  const halo = new THREE.Group();
  halo.position.set(0, head.top + 0.11, head.z - 0.03);
  halo.rotation.x = -0.22;
  const ring = gold('#ffd76a', { emissiveIntensity: 0.75 });
  for (const [radius, tube] of [[0.235, 0.017], [0.175, 0.01]]) mesh(halo, new THREE.TorusGeometry(radius, tube, 8, 56), ring).rotation.x = Math.PI / 2;
  const glowTexture = cachedTexture('angel-halo', 128, 128, (g) => {
    const fill = g.createRadialGradient(64, 64, 22, 64, 64, 64);
    fill.addColorStop(0, 'rgba(255,214,90,0)');
    fill.addColorStop(0.42, 'rgba(255,214,90,0.75)');
    fill.addColorStop(1, 'rgba(255,214,90,0)');
    g.fillStyle = fill;
    g.fillRect(0, 0, 128, 128);
  });
  const glow = mesh(halo, new THREE.PlaneGeometry(0.72, 0.72), basic('#ffffff', { map: glowTexture, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  glow.rotation.x = -Math.PI / 2;
  root.add(halo);
  return (time, duck) => {
    const flap = Math.sin(time * (duck.boostMul > 1.2 ? 12 : 4.5)) * 0.22;
    for (const { pivot, dir } of wings) pivot.rotation.set(0, dir * (0.5 + flap), dir * (0.06 + flap * 0.35));
    halo.position.y = head.top + 0.11 + Math.sin(time * 2.4) * 0.012;
    glow.material.opacity = 0.75 + Math.sin(time * 3) * 0.2;
  };
}

/* ---------------------------------------------------------------- 导出 */

export const REDO_MATERIALS = { mecha: mechaMaterial, magma: magmaMaterial, swordsman: swordsmanMaterial, eva: evaMaterial, angel: angelMaterial };
export const REDO_PARTS = { mecha: mechaParts, swordsman: swordsmanParts, eva: evaParts, angel: angelParts };

export const redoTrails = (SHAPE) => ({
  mecha: { rate: 40, back: 1.0, height: 0.62, side: [-0.24, 0.24], make: () => ({ color: pick(['#2a9dff', '#19e6ff', '#7ab8ff']), size: 0.2 + Math.random() * 0.14, life: 0.32, grow: 1 }) },
  magma: {
    rate: 30, around: true,
    make: () => ({ color: pick(['#ff5a00', '#ff9a00', '#ffd23a']), shape: SHAPE.spark, size: 0.05 + Math.random() * 0.07, life: 0.7 + Math.random() * 0.5, vy: 0.5 + Math.random(), vx: rand(0.8), vz: rand(0.8) }),
    // 头顶与肩部飘散的火星
    height: () => 0.7 + Math.random() * 0.8
  },
  swordsman: {
    rate: 22, height: 0.18,
    make: () => (Math.random() < 0.55
      ? { color: pick(['#1f7fe0', '#4fb4ff']), shape: SHAPE.wave, size: 0.3 + Math.random() * 0.22, life: 0.9, vy: 0.5 + rand(0.4), grow: 0.5 }
      : { color: '#eaf8ff', shape: SHAPE.bubble, size: 0.1 + Math.random() * 0.1, life: 0.7, vy: 0.8 })
  },
  eva: { rate: 24, make: () => ({ color: pick(['#8a3dff', '#7dff3a', '#ff8a1e']), shape: pick([SHAPE.spark, SHAPE.glow]), size: 0.14 + Math.random() * 0.16, life: 0.6, vy: rand(0.5) }) },
  angel: { rate: 18, make: () => (Math.random() < 0.55
    ? { color: pick(['#ffd35a', '#f4b93a', '#fff0b8']), shape: SHAPE.feather, size: 0.2 + Math.random() * 0.12, life: 1.2, vy: 0.2 + rand(0.5), vx: rand(0.5), vz: rand(0.5), spin: rand(4), gravity: 0.35 }
    : { color: pick(['#fff3a8', '#ffffff']), shape: SHAPE.star, size: 0.14 + Math.random() * 0.12, life: 0.9, vy: 0.4, spin: 2 }) }
});
