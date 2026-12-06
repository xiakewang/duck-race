// 小恶魔鸭：黑曜石丝绒 + 暗金/赤红哥特荆棘与火焰暗纹、黑红弯角、立体蝠翼、俏皮小尾巴
import * as THREE from 'three';
import { taperedTube } from '../DuckModels.js';
import {
  TW, TH, TAU, V, px, py, orm, rand, pick, skinTextures, skinMaterial, polyline, grain,
  glowing, standard, painted, gold, mesh, fuse, headPoint, backPoint, surface, blade
} from './kit.js';

const DEG = Math.PI / 180;
const X = (deg) => px(deg * DEG);

const GOLD = '#c79a3b';
const GOLD_ROUGH = orm(0.2, 0.95, 0.9);
const FLAME = '#c4101e';

/* ---------------------------------------------------------------- 贴图 */

const demonTextures = () => skinTextures('demon', { rough: 0.85, metal: 0, base: '#09050a', glow: true }, (L, r) => {
  // 丝绒纤维
  grain(L.c, 6, r, 2);
  for (let i = 0; i < 2600; i++) {
    const x = r(0, TW);
    const y = r(0, TH);
    const a = r(-0.5, 0.5) + Math.PI / 2;
    L.c.strokeStyle = i % 2 ? 'rgba(140,40,60,0.12)' : 'rgba(0,0,0,0.45)';
    L.c.lineWidth = 1;
    L.c.beginPath();
    L.c.moveTo(x, y);
    L.c.lineTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9);
    L.c.stroke();
  }
  // 深酒红暗影：越靠下越红，腹部与下摆最浓
  const wine = L.c.createLinearGradient(0, py(0.78), 0, py(0));
  wine.addColorStop(0, 'rgba(90,6,26,0)');
  wine.addColorStop(0.6, 'rgba(96,8,28,0.18)');
  wine.addColorStop(1, 'rgba(130,12,34,0.7)');
  L.c.fillStyle = wine;
  L.c.fillRect(0, py(0.78), TW, py(0) - py(0.78));
  for (let i = 0; i < 40; i++) {
    const x = r(0, TW);
    const y = r(py(0.7), py(0.05));
    const radius = r(30, 80);
    const smoke = L.c.createRadialGradient(x, y, 0, x, y, radius);
    smoke.addColorStop(0, 'rgba(110,10,30,0.22)');
    smoke.addColorStop(1, 'rgba(110,10,30,0)');
    L.c.fillStyle = smoke;
    L.c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  // 一根带刺的荆棘藤：沿 angle 方向弯曲生长，两侧交替长尖刺
  const vine = (x, y, angle, length, curl, width = 3.2) => {
    const points = [[x, y]];
    let a = angle;
    for (let i = 1; i <= 16; i++) {
      a += curl / 16;
      const [lx, ly] = points[i - 1];
      points.push([lx + Math.cos(a) * (length / 16), ly + Math.sin(a) * (length / 16)]);
    }
    L.line(polyline(points), width, GOLD, GOLD_ROUGH, '#2a1204');
    for (let i = 2; i < 16; i += 2) {
      const [tx, ty] = points[i];
      const side = (i / 2) % 2 ? 1 : -1;
      const spike = new Path2D();
      const thorn = 9 + 7 * Math.sin((i / 16) * Math.PI);
      const ta = angle + curl * (i / 16) + side * 1.15;
      spike.moveTo(tx - Math.cos(ta + 1.57) * 2.2, ty - Math.sin(ta + 1.57) * 2.2);
      spike.lineTo(tx + Math.cos(ta) * thorn, ty + Math.sin(ta) * thorn);
      spike.lineTo(tx + Math.cos(ta + 1.57) * 2.2, ty + Math.sin(ta + 1.57) * 2.2);
      L.fill(spike, GOLD, GOLD_ROUGH);
    }
    return points;
  };
  // 赤红火焰：三瓣火舌 + 暗金描边，带一点余烬自发光
  const flame = (x, y, height, lean = 0) => {
    const path = new Path2D();
    path.moveTo(x, y);
    path.bezierCurveTo(x - height * 0.34, y - height * 0.3, x - height * 0.2 + lean, y - height * 0.62, x + lean * 1.4, y - height);
    path.bezierCurveTo(x + height * 0.26 + lean, y - height * 0.6, x + height * 0.36, y - height * 0.28, x, y);
    L.fill(path, FLAME, orm(0.32, 0.5, 0.85), '#4a0904');
    L.line(path, 2, GOLD, GOLD_ROUGH, '#6a2a06');
    const core = new Path2D();
    core.moveTo(x, y - height * 0.08);
    core.quadraticCurveTo(x - height * 0.1, y - height * 0.38, x + lean * 0.8, y - height * 0.7);
    core.quadraticCurveTo(x + height * 0.12, y - height * 0.38, x, y - height * 0.08);
    L.fill(core, '#ff6a2a', orm(0.3, 0.3, 0.9), '#ff3a10');
  };

  const cx = px(0);
  // 胸前：对称荆棘卷草，中央一簇火焰
  for (const s of [-1, 1]) {
    vine(cx + s * 10, py(0.34), -Math.PI / 2 + s * 0.35, 120, s * 1.5);
    vine(cx + s * 20, py(0.5), -Math.PI / 2 + s * 1.0, 96, s * 1.2);
    vine(cx + s * 12, py(0.62), s > 0 ? -0.5 : Math.PI + 0.5, 70, s * 0.9, 2.6);
    vine(cx + s * 70, py(0.32), -Math.PI / 2 + s * 0.2, 80, -s * 1.1, 2.6);
    flame(cx + s * 34, py(0.28), 62, s * 8);
  }
  flame(cx, py(0.3), 96);
  flame(cx - 18, py(0.3), 68, -6);
  flame(cx + 18, py(0.3), 68, 6);
  L.line(polyline([[cx - 160, py(0.78)], [cx + 160, py(0.78)]]), 2.4, GOLD, GOLD_ROUGH);

  // 颈部一圈：金色荆棘环 + 间隔的赤红小火舌
  for (let i = 0; i < 18; i++) {
    const x = (i + 0.5) * (TW / 18);
    flame(x, py(0.74), 34, i % 2 ? 4 : -4);
  }
  L.band(0.742, 0.752, GOLD, GOLD_ROUGH, '#2a1204');
  L.band(0.775, 0.78, GOLD, GOLD_ROUGH);
  // 下摆：暗金细线 + 尖刺边
  L.band(0.168, 0.176, GOLD, GOLD_ROUGH);
  for (let i = 0; i < 28; i++) {
    const x = (i + 0.5) * (TW / 28);
    const tooth = polyline([[x - 9, py(0.168)], [x, py(0.168) + 15], [x + 9, py(0.168)]], true);
    L.fill(tooth, GOLD, GOLD_ROUGH);
  }
  // 背后一对对称的卷草，让后背不空
  for (const s of [-1, 1]) {
    vine(X(180) + s * 40 + (s > 0 ? 0 : TW), py(0.42), -Math.PI / 2 + s * 0.4, 110, s * 1.4);
  }
});

export const demonMaterial = (time, model) => skinMaterial('demon', time, {
  model, textures: demonTextures(), bump: 0.7, emissiveGain: 0,
  params: { sheen: 1, sheenColor: '#7a1424', sheenRoughness: 0.55, envMapIntensity: 0.55 },
  top: [0.5, 0.5, 1 / 1.5],
  // 丝绒边缘的暗红绒光 + 金纹处的赤红余烬
  emissive: `totalEmissiveRadiance += SKIN(uEmis).rgb * (0.8 + 0.3 * sin(uTime * 2.4)) + vec3(0.6, 0.03, 0.09) * pow(facing, 2.6) * 0.34;`
});

/* ---------------------------------------------------------------- 配件 */

const horn = (model, s) => {
  const { point, normal } = headPoint(model, s * 36 * DEG, 60 * DEG, -0.03);
  const at = (x, y, z) => point.clone().add(V(s * x, y, z));
  const geometry = blade([point, at(0.045, 0.12, -0.01), at(0.115, 0.215, -0.04), at(0.2, 0.275, -0.035), at(0.255, 0.265, 0.01)], {
    width: (t) => 0.062 * (1 - t ** 1.25) + 0.004,
    thick: 0.9,
    side: V(0, 0, 1),
    colors: ['#0b0206', '#4a0713', '#c8132a', '#ff5a3a'],
    segments: 18,
    radial: 10
  });
  return { geometry, point, normal };
};

export function hornsAndRunes(root, model) {
  const hornMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.2, emissive: '#3a0309', emissiveIntensity: 0.6 });
  const runeMaterial = glowing('#ffb23a', 0.95);
  const ringMaterial = gold('#b88a30', { emissiveIntensity: 0.65, roughness: 0.3 });
  const runes = [];
  for (const s of [-1, 1]) {
    const { geometry, point, normal } = horn(model, s);
    mesh(root, geometry, hornMaterial);
    // 角根部一圈暗金符文环：环 + 一圈微发光的小刻痕
    const ring = new THREE.Group();
    ring.position.copy(point).addScaledVector(normal, 0.01);
    ring.quaternion.setFromUnitVectors(V(0, 1, 0), normal);
    mesh(ring, new THREE.TorusGeometry(0.07, 0.011, 8, 30), ringMaterial).rotation.x = Math.PI / 2;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      const mark = mesh(ring, new THREE.BoxGeometry(0.014, 0.004, i % 2 ? 0.03 : 0.018), runeMaterial, V(Math.cos(a) * 0.07, 0.012, Math.sin(a) * 0.07));
      mark.rotation.y = -a;
      runes.push(mark);
    }
    root.add(ring);
  }
  return (time) => {
    runeMaterial.opacity = 0.55 + 0.4 * Math.sin(time * 3.2);
  };
}

// 蝠翼：臂骨 + 三根指骨撑起的半透明暗红翼膜，膜上有暗金脉络
function wingGeometry() {
  const shoulder = V(0, 0, 0);
  const elbow = V(0.22, 0.3, 0.0);
  const wrist = V(0.58, 0.4, -0.06);
  const tips = [V(1.0, 0.3, -0.16), V(0.95, -0.02, -0.12), V(0.68, -0.22, -0.06)];
  const root = V(0.06, -0.16, 0);
  const bones = [];
  const parts = [];
  const bone = (points, w0, w1) => parts.push(taperedTube(points, w0, w1, 12, 6));
  bone([shoulder, elbow, wrist], 0.028, 0.02);
  const curved = (from, to, bend) => [from, from.clone().lerp(to, 0.5).add(V(0, bend, 0.025)), to];
  for (const tip of tips) {
    const path = curved(wrist, tip, 0.03);
    bones.push(path);
    bone(path, 0.017, 0.006);
  }
  const palette = ['#0b0306', '#2a0610', '#6a0a1c', '#b3142a', '#ff5a3a'];
  const c = new THREE.Color();
  const tint = (k) => {
    const x = Math.min(0.999, k) * (palette.length - 1);
    const i = Math.floor(x);
    return c.lerpColors(new THREE.Color(palette[i]), new THREE.Color(palette[i + 1]), x - i);
  };
  const colored = parts.map((g) => {
    const pos = g.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) new THREE.Color('#14070a').toArray(colors, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  });
  // 翼膜：相邻两根指骨之间一片，外缘向内凹成扇贝，沿 v 方向由骨根渐变到边缘
  const edge = [tips[0], tips[1], tips[2], root];
  const membrane = [];
  for (let k = 0; k < 3; k++) {
    const a = k < 3 ? edge[k] : root;
    const b = edge[k + 1];
    const origin = k === 2 ? wrist : wrist;
    membrane.push(surface(14, 8, (u, v) => {
      const rim = a.clone().lerp(b, u);
      // 扇贝：中间向翼根方向凹进去
      rim.lerp(origin, Math.sin(u * Math.PI) * 0.2);
      const p = origin.clone().lerp(rim, v);
      p.z += Math.sin(v * Math.PI * 0.9) * 0.04 - 0.03 * Math.sin(u * Math.PI) * v;
      return p;
    }, (u, v) => tint(0.14 + v * 0.86 - Math.sin(u * Math.PI) * 0.08).clone()));
  }
  // 金色脉络：从腕部放射到扇贝的凹点与边缘
  const veins = [];
  for (let k = 0; k < 3; k++) {
    const a = edge[k];
    const b = edge[k + 1];
    const mid = a.clone().lerp(b, 0.5).lerp(wrist, 0.2);
    veins.push(taperedTube([wrist, wrist.clone().lerp(mid, 0.5).add(V(0, 0, 0.03)), mid], 0.006, 0.0025, 10, 4));
  }
  return { bones: fuse(colored), membrane: fuse(membrane), veins: fuse(veins) };
}

export function wings(root, anchors) {
  const { bones, membrane, veins } = wingGeometry();
  const boneMaterial = painted({ roughness: 0.35, metalness: 0.3, emissive: '#200406', emissiveIntensity: 0.6 });
  const skinMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.55, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false,
    emissive: '#4a0612', emissiveIntensity: 0.55
  });
  const veinMaterial = gold('#c79a3b', { emissiveIntensity: 0.5 });
  const pivots = [-1, 1].map((dir) => {
    const pivot = new THREE.Group();
    pivot.position.set(dir * anchors.side * 0.82, 0.58, -0.16);
    const arm = new THREE.Group();
    arm.scale.set(dir * 0.95, 0.95, 0.95);
    mesh(arm, bones, boneMaterial);
    const sheet = mesh(arm, membrane, skinMaterial);
    sheet.renderOrder = 2;
    mesh(arm, veins, veinMaterial);
    pivot.add(arm);
    root.add(pivot);
    return { pivot, dir };
  });
  return (time, duck) => {
    const flap = Math.sin(time * (duck.boostMul > 1.2 ? 13 : 5.5)) * 0.28;
    for (const { pivot, dir } of pivots) pivot.rotation.set(0, dir * (0.52 + flap), dir * (0.1 + flap * 0.4));
  };
}

// 鸭尾上方一条俏皮的恶魔小尾巴：弯曲管身 + 小三角尖端
function impTail(model, root) {
  const start = backPoint(model, 0, 0.42, 0.02);
  const points = [
    start,
    start.clone().add(V(0, 0.08, -0.07)),
    start.clone().add(V(0.05, 0.2, -0.1)),
    start.clone().add(V(0.0, 0.31, -0.06)),
    start.clone().add(V(-0.07, 0.37, 0.0)),
    start.clone().add(V(-0.05, 0.43, 0.06))
  ];
  const curve = new THREE.CatmullRomCurve3(points);
  const material = standard('#3a0610', { roughness: 0.32, metalness: 0.2, emissive: '#2a0308', emissiveIntensity: 0.7 });
  const tail = new THREE.Group();
  mesh(tail, new THREE.TubeGeometry(curve, 24, 0.022, 8), material);
  // 小三角箭头：沿末端切线方向
  const tip = curve.getPoint(1);
  const tangent = curve.getTangent(1);
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.1);
  shape.lineTo(0.055, -0.025);
  shape.lineTo(0, 0.0);
  shape.lineTo(-0.055, -0.025);
  shape.closePath();
  const arrow = new THREE.ExtrudeGeometry(shape, { depth: 0.014, bevelEnabled: false });
  arrow.translate(0, 0, -0.007);
  const head = mesh(tail, arrow, standard('#c8132a', { roughness: 0.3, emissive: '#8a0a18', emissiveIntensity: 0.8, side: THREE.DoubleSide }), tip);
  head.quaternion.setFromUnitVectors(V(0, 1, 0), tangent);
  // 尾巴整体绕根部轻轻摆
  tail.position.copy(start);
  tail.children.forEach((child) => child.position.sub(start));
  root.add(tail);
  return (time) => {
    tail.rotation.z = Math.sin(time * 4.2) * 0.16;
    tail.rotation.x = Math.sin(time * 3.1 + 1) * 0.06;
  };
}

export function demonParts(root, model, anchors) {
  const updates = [hornsAndRunes(root, model), wings(root, anchors), impTail(model, root)];
  return (time, duck) => updates.forEach((fn) => fn(time, duck));
}

export const demonTrail = (SHAPE) => ({
  rate: 26,
  make: () => (Math.random() < 0.62
    ? { color: pick(['#2a1250', '#3d1a6e', '#1b0c36', '#4b2486']), size: 0.3 + Math.random() * 0.26, life: 1.15, vy: 0.25 + rand(0.35), vx: rand(0.5), vz: rand(0.5), alpha: 0.48, grow: 1.5 }
    : { color: pick(['#ff2a1a', '#ff6a2a', '#ff9a3a', '#ffd070']), shape: SHAPE.spark, size: 0.045 + Math.random() * 0.06, life: 0.8 + Math.random() * 0.4, vy: 0.6 + Math.random() * 0.9, vx: rand(1), vz: rand(1) })
});
