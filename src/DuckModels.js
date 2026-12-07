// 4 个白模的加载管线：加载 → 转正朝向 → 按包围盒归一化 → 分区(嘴/眼/泪) → 减面 LOD
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';

export const DUCK_HEIGHT = 1.5; // 所有模型统一高度(含呆毛)，底部落在 y=0

/*
 * 分区轮廓：模型是一体网格、没有分件，所以在每只鸭的正视图上沿五官沟缝描点。
 * 描点用的是像素坐标(2000px = 1 个源模型单位)，加载时换算成“相对自身包围盒高度”的比例，
 * 因此模型整体缩放不影响结果；但如果重新雕刻/导出了五官，需要重新描点。
 *   top    描点图上沿对应的源模型高度
 *   height 描点时的源模型包围盒高度
 */
const frame = (top, height) => ({
  point: ([px, py]) => [((px / 2000 - 0.3) / height) * DUCK_HEIGHT, ((top - py / 2000) / height) * DUCK_HEIGHT]
});

const pts = (s) => s.trim().split(/\s+/).map((p) => p.split(',').map(Number));
const ellipse = (cx, cy, rx, ry, n = 48) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
  });

export const MODELS = {
  normal: {
    file: 'duck_normal.glb',
    yaw: Math.PI / 2, // 这只源文件脸朝 -X，其余三只朝 +Z
    frame: frame(0.85, 0.9562),
    beak: pts(`600,338 640,342 670,355 700,378 735,412 780,436 830,447 865,452 890,470 900,500 897,530 885,552
      870,575 840,598 800,620 750,634 680,644 600,647 520,644 450,636 395,620 350,595 325,570 308,540 300,510
      305,478 322,458 350,447 400,440 440,425 470,405 500,375 540,350 570,340`),
    eyes: [ellipse(271, 273, 78, 97), ellipse(930, 273, 78, 97)]
  },
  cry: {
    file: 'duck_cry_min.glb',
    yaw: 0,
    frame: frame(0.9, 1.0114),
    beak: pts(`600,487 640,490 670,500 700,520 735,550 780,575 830,595 862,612 885,640 892,675 885,715 865,745
      830,757 790,752 740,738 690,722 640,714 600,712 560,714 500,725 450,745 400,760 360,762 330,748 312,720
      308,680 312,650 330,620 370,602 420,580 470,540 520,505 560,490`),
    eyes: [ellipse(343, 420, 80, 80), ellipse(852, 420, 79, 79)],
    tears: [
      pts(`254,470 275,466 320,472 365,482 390,488 392,505 385,518 360,523 320,522 303,527 300,545 298,570
        306,595 304,612 292,625 270,628 255,618 248,600 250,578 262,550 275,520 262,512 252,490`),
      pts(`806,490 830,483 880,478 920,466 942,468 949,485 946,505 930,515 915,522 921,555 929,610 938,650
        939,690 950,720 955,740 945,755 925,758 908,748 905,725 912,690 918,660 912,620 903,570 895,525
        860,520 820,515 807,503`)
    ]
  },
  derpy: {
    file: 'duck_derpy.glb',
    yaw: 0,
    frame: frame(0.9, 1.1032),
    beak: pts(`600,445 630,450 660,470 690,500 725,535 780,558 835,568 865,585 878,605 875,625 860,645 850,656
      835,680 800,705 740,732 670,748 600,752 530,748 460,732 400,705 365,675 350,650 330,635 322,610 325,590
      340,573 380,560 430,548 490,505 520,480 555,455 575,447`),
    eyes: [ellipse(334, 382, 86, 97), ellipse(861, 383, 86, 97)],
    whiteEyes: true,
    crossEyed: true // 眼白保持纯白，另贴两个斗鸡眼瞳孔
  },
  smirk: {
    file: 'duck_smirk.glb',
    yaw: 0,
    frame: frame(0.87, 1.0061),
    beak: pts(`600,418 630,425 665,448 700,480 740,500 790,515 850,510 890,508 912,520 918,545 912,580 895,620
      870,655 830,690 780,715 700,730 620,734 560,728 500,712 440,685 390,650 365,628 340,610 322,585 318,560
      325,540 350,525 400,510 450,490 500,455 540,428 575,418`),
    eyes: [
      pts(`245,343 280,339 310,340 360,348 405,356 438,362 430,385 420,416 390,416 340,411 290,408 246,409 242,380 240,350`),
      pts(`772,358 810,351 860,345 920,342 958,343 960,375 958,406 920,406 870,410 820,416 787,422 780,395`)
    ],
    whiteEyes: true,
    // 斜眼：两只瞳孔一起偏向画面左上 [cx, cy, rx, ry](描点像素)
    pupils: [[310, 374, 34, 31], [834, 377, 34, 31]],
    // 挑眉压眼皮：画面左侧眼皮斜压下来、眉毛压低；右侧眼皮和眉毛高高挑起
    lids: [
      { line: pts('240,338 300,343 372,360 442,377'), radius: 0.015 },
      { line: pts('770,352 828,338 896,332 964,340'), radius: 0.014 },
      { line: pts('236,228 305,232 372,252 430,268 476,254'), radius: 0.015 },
      { line: pts('768,206 818,160 882,137 948,158'), radius: 0.015 }
    ]
  }
};

export const MODEL_KEYS = Object.keys(MODELS);

/* ---------------------------------------------------------------- 轮廓 SDF */

// 2D 多边形有向距离(内部为负)
function polygonDistance(x, y, poly) {
  let best = Infinity;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[j];
    const ex = bx - ax;
    const ey = by - ay;
    const t = THREE.MathUtils.clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1), 0, 1);
    best = Math.min(best, (x - ax - ex * t) ** 2 + (y - ay - ey * t) ** 2);
    if (ay > y !== by > y && x < ax + ((y - ay) / ey) * ex) inside = !inside;
  }
  return inside ? -Math.sqrt(best) : Math.sqrt(best);
}

const FACE_MIN_Z = 0.18; // 只在脸的正面分区，避免投影穿到后脑勺

function regionSdf(polygons) {
  return (x, y, z) => (z < FACE_MIN_Z ? 1 : Math.min(...polygons.map((p) => polygonDistance(x, y, p))));
}

/* ---------------------------------------------------------------- 网格切分 */

// 沿 sdf=0 切开三角面(不是整面归类)，色块边缘才是平滑的，没有锯齿。
// mesh = { position: number[], normal: number[] }，新顶点直接追加进去
function splitTriangles(mesh, triangles, sdf) {
  const { position, normal } = mesh;
  const distance = new Map();
  const at = (i) => {
    let d = distance.get(i);
    if (d === undefined) distance.set(i, (d = sdf(position[i * 3], position[i * 3 + 1], position[i * 3 + 2]) || 1e-7));
    return d;
  };
  const cuts = new Map();
  const cut = (a, b) => {
    const key = a < b ? `${a}_${b}` : `${b}_${a}`;
    let i = cuts.get(key);
    if (i !== undefined) return i;
    const t = at(a) / (at(a) - at(b));
    i = position.length / 3;
    for (let k = 0; k < 3; k++) {
      position.push(position[a * 3 + k] + (position[b * 3 + k] - position[a * 3 + k]) * t);
      normal.push(normal[a * 3 + k] + (normal[b * 3 + k] - normal[a * 3 + k]) * t);
    }
    cuts.set(key, i);
    return i;
  };

  const inside = [];
  const outside = [];
  for (let t = 0; t < triangles.length; t += 3) {
    const v = [triangles[t], triangles[t + 1], triangles[t + 2]];
    const neg = v.map((i) => at(i) < 0);
    const count = neg.filter(Boolean).length;
    if (count === 0 || count === 3) {
      (count ? inside : outside).push(...v);
      continue;
    }
    // 把“落单”的顶点转到第一位(保持绕序)
    const lone = neg.indexOf(count === 1);
    const [a, b, c] = [v[lone], v[(lone + 1) % 3], v[(lone + 2) % 3]];
    const ab = cut(a, b);
    const ac = cut(a, c);
    (count === 1 ? inside : outside).push(a, ab, ac);
    (count === 1 ? outside : inside).push(ab, b, c, ab, c, ac);
  }
  return { inside, outside };
}

function extract(mesh, triangles, lift = 0) {
  const remap = new Map();
  const position = [];
  const normal = [];
  const index = [];
  const n = new THREE.Vector3();
  for (const i of triangles) {
    let j = remap.get(i);
    if (j === undefined) {
      remap.set(i, (j = remap.size));
      n.fromArray(mesh.normal, i * 3).normalize();
      position.push(mesh.position[i * 3] + n.x * lift, mesh.position[i * 3 + 1] + n.y * lift, mesh.position[i * 3 + 2] + n.z * lift);
      normal.push(n.x, n.y, n.z);
    }
    index.push(j);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

// 返回 { body, beak, eye, tear? }
function partition(geometry, config) {
  const mesh = {
    position: Array.from(geometry.attributes.position.array),
    normal: Array.from(geometry.attributes.normal.array)
  };
  const toModel = (poly) => poly.map(config.frame.point);
  const beakSdf = regionSdf([toModel(config.beak)]);
  const eyeSdf = regionSdf(config.eyes.map(toModel));
  const tearSdf = config.tears && regionSdf(config.tears.map(toModel));

  const parts = {};
  let rest = Array.from(geometry.index.array);
  const beak = splitTriangles(mesh, rest, beakSdf);
  parts.beak = extract(mesh, beak.inside);
  // 泪滴盖住的眼睛下缘不算眼珠
  const eye = splitTriangles(mesh, beak.outside, tearSdf ? (x, y, z) => Math.max(eyeSdf(x, y, z), -tearSdf(x, y, z)) : eyeSdf);
  parts.eye = extract(mesh, eye.inside);
  rest = eye.outside;
  // 泪滴是叠在身体表面外的一层半透明壳；底下的身体面保留，否则会透视到鸭子内部
  if (tearSdf) parts.tear = extract(mesh, splitTriangles(mesh, rest, tearSdf).inside, 0.004);
  parts.body = extract(mesh, rest);
  return parts;
}

/* ---------------------------------------------------------------- 减面 */

function simplify(geometry, targetTriangles) {
  const [index] = MeshoptSimplifier.simplify(
    new Uint32Array(geometry.index.array),
    geometry.attributes.position.array,
    3,
    targetTriangles * 3,
    0.05
  );
  const mesh = { position: geometry.attributes.position.array, normal: geometry.attributes.normal.array };
  const out = extract(mesh, index);
  return out;
}

/* ---------------------------------------------------------------- 描边壳 */

// 漫画描边用「未切分的闭合整模」而不是挖掉五官后的身体网格：后者在嘴/眼处是开口的，外扩后切口会从五官缝里戳出黑边黑点。
// outlineW 是逐顶点描边权重：嘴、眼、泪滴处为 0(这些小部件不描边)，向外平滑过渡到 1；法线再做几次邻域平均，凹沟处不会翻出毛刺
function outlineGeometry(geometry, config, targetTriangles) {
  const out = targetTriangles ? simplify(geometry, targetTriangles) : geometry.clone();
  const toModel = (poly) => poly.map(config.frame.point);
  const face = regionSdf([config.beak, ...config.eyes, ...(config.tears ?? [])].map(toModel));
  const position = out.attributes.position;
  const index = out.index.array;
  let normal = Float32Array.from(out.attributes.normal.array);
  for (let pass = 0; pass < 4; pass++) {
    const next = Float32Array.from(normal);
    for (let t = 0; t < index.length; t += 3) {
      for (let e = 0; e < 3; e++) {
        const a = index[t + e] * 3;
        const b = index[t + ((e + 1) % 3)] * 3;
        for (let k = 0; k < 3; k++) {
          next[a + k] += normal[b + k] * 0.5;
          next[b + k] += normal[a + k] * 0.5;
        }
      }
    }
    for (let i = 0; i < next.length; i += 3) {
      const len = Math.hypot(next[i], next[i + 1], next[i + 2]) || 1;
      next[i] /= len;
      next[i + 1] /= len;
      next[i + 2] /= len;
    }
    normal = next;
  }
  const weight = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    weight[i] = THREE.MathUtils.smoothstep(face(position.getX(i), position.getY(i), position.getZ(i)), 0.012, 0.075);
  }
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  out.setAttribute('outlineW', new THREE.BufferAttribute(weight, 1));
  return out;
}

/* ---------------------------------------------------------------- 几何小工具 */

// 统一属性(position/normal/color)，便于合并成单次绘制
export function paint(geo, color) {
  geo.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const colors = new Float32Array(geo.attributes.position.count * 3);
  for (let i = 0; i < geo.attributes.position.count; i++) c.toArray(colors, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

// 沿曲线生成由粗到细的小管(镜腿 / 鼻梁 / 眼皮)
export function taperedTube(points, r0, r1, segments, radial) {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, segments, 1, radial, false);
  const pos = geo.attributes.position;
  const c = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    curve.getPointAt(i / segments, c);
    const r = THREE.MathUtils.lerp(r0, r1, i / segments);
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      v.fromBufferAttribute(pos, k).sub(c).multiplyScalar(r).add(c);
      pos.setXYZ(k, v.x, v.y, v.z);
    }
  }
  geo.deleteAttribute('uv');
  return geo;
}

/* ---------------------------------------------------------------- 贴面与锚点 */

// 从正前方打射线，取模型表面上的点和法线
function createProbe(geometry) {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const raycaster = new THREE.Raycaster();
  const direction = new THREE.Vector3();
  const origin = new THREE.Vector3();
  return (x, y, from = 'front') => {
    if (from === 'front') raycaster.set(origin.set(x, y, 5), direction.set(0, 0, -1));
    else raycaster.set(origin.set(Math.sign(from) * 5, y, x), direction.set(-Math.sign(from), 0, 0)); // 侧面时 x 参数是 z
    const hit = raycaster.intersectObject(mesh)[0];
    return hit ? { point: hit.point, normal: hit.face.normal.clone() } : null;
  };
}

function bounds(polygon) {
  const box = new THREE.Box2().setFromPoints(polygon.map(([x, y]) => new THREE.Vector2(x, y)));
  return { center: box.getCenter(new THREE.Vector2()), size: box.getSize(new THREE.Vector2()) };
}

const FORWARD = new THREE.Vector3(0, 0, 1);

// 贴在眼球表面的小白点(反光)
function glintGeometry(position, radius, segments) {
  const glint = new THREE.SphereGeometry(radius, segments, Math.max(4, Math.ceil(segments * 0.7)));
  glint.translate(position.x, position.y, position.z);
  return paint(glint, '#ffffff');
}

// 压扁的黑色半椭球瞳孔 + 右上边缘的白色高光点
function pupilGeometry(probe, x, y, rx, ry, segments) {
  const hit = probe(x, y);
  if (!hit) return [];
  const normal = hit.normal.clone().lerp(FORWARD, 0.35).normalize();
  const turn = new THREE.Quaternion().setFromUnitVectors(FORWARD, normal);

  const pupil = new THREE.SphereGeometry(1, segments, Math.ceil(segments / 2), 0, Math.PI * 2, 0, Math.PI / 2);
  pupil.rotateX(Math.PI / 2); // 半球开口朝后
  pupil.scale(rx, ry, Math.min(rx, ry) * 0.6);
  pupil.applyQuaternion(turn);
  pupil.translate(hit.point.x, hit.point.y, hit.point.z);

  const offset = new THREE.Vector3(rx * 0.45, ry * 0.45, Math.min(rx, ry) * 0.48).applyQuaternion(turn).add(hit.point);
  return [paint(pupil, '#111111'), glintGeometry(offset, Math.min(rx, ry) * 0.24, Math.ceil(segments / 2))];
}

// 四只鸭的眼部附加物：斗鸡眼瞳孔(derpy) / 斜眼瞳孔(smirk) / 黑眼珠上的反光点(normal、cry)
function eyeDetails(probe, config, eyes, segments) {
  const parts = [];
  if (config.crossEyed) {
    for (const eye of eyes) {
      const radius = eye.size.x * 0.27;
      const x = eye.center.x - Math.sign(eye.center.x) * eye.size.x * 0.17; // 偏向鼻梁
      parts.push(...pupilGeometry(probe, x, eye.center.y, radius, radius, segments));
    }
  } else if (config.pupils) {
    const unit = config.frame.point([1, 0])[0] - config.frame.point([0, 0])[0]; // 1 描点像素的长度
    for (const [px, py, rx, ry] of config.pupils) {
      parts.push(...pupilGeometry(probe, ...config.frame.point([px, py]), rx * unit, ry * unit, segments));
    }
  } else {
    for (const eye of eyes) {
      const hit = probe(eye.center.x + eye.size.x * 0.17, eye.center.y + eye.size.y * 0.2);
      if (hit) parts.push(glintGeometry(hit.point.addScaledVector(hit.normal, 0.002), eye.size.x * 0.11, Math.ceil(segments / 2)));
    }
  }
  return mergeGeometries(parts);
}

// 眼皮/眉毛：沿描点线贴着脸起一条微凸的圆棱
function lidGeometry(probe, config, segments, radial) {
  const parts = [];
  for (const { line, radius } of config.lids) {
    const guide = new THREE.SplineCurve(line.map((p) => new THREE.Vector2(...config.frame.point(p))));
    const path = [];
    for (const p of guide.getSpacedPoints(10)) {
      // 眼眶上沿有深沟，向上多探一点取最靠前的深度，避免眼皮陷进去
      const z = Math.max(...[0, 0.008, 0.016].map((dy) => probe(p.x, p.y + dy)?.point.z ?? -Infinity));
      if (Number.isFinite(z)) path.push(new THREE.Vector3(p.x, p.y, z + radius * 0.25));
    }
    const tube = taperedTube(path, radius, radius * 0.65, segments, radial);
    tube.deleteAttribute('uv');
    parts.push(tube);
    for (const [point, r] of [[path[0], radius], [path.at(-1), radius * 0.65]]) {
      const cap = new THREE.SphereGeometry(r, radial, Math.max(4, radial - 2));
      cap.translate(point.x, point.y, point.z);
      cap.deleteAttribute('uv');
      parts.push(cap);
    }
  }
  return mergeGeometries(parts);
}

// 脖子一圈的贴身曲线(大金链用)：在头和身体之间找最细处，前胸处下垂
function neckRing(geometry) {
  const p = geometry.attributes.position;
  let neck = { half: Infinity, y: 0.72, front: 0 };
  for (let y = 0.56; y <= 0.86; y += 0.02) {
    let half = 0;
    let front = -Infinity;
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getY(i) - y) > 0.014) continue;
      const x = Math.abs(p.getX(i));
      half = Math.max(half, x);
      if (x < 0.06) front = Math.max(front, p.getZ(i));
    }
    if (half > 0 && half < neck.half) neck = { half, y, front };
  }
  const axisZ = neck.front - neck.half;
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const raycaster = new THREE.Raycaster();
  const dir = new THREE.Vector3();
  const origin = new THREE.Vector3();
  return Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * Math.PI * 2; // 0 = 正前方
    const forward = Math.max(0, Math.cos(a));
    const y = neck.y + 0.02 - forward ** 3 * 0.11;
    dir.set(Math.sin(a), 0, Math.cos(a));
    origin.set(0, y, axisZ).addScaledVector(dir, 2);
    raycaster.set(origin, dir.clone().negate());
    const hit = raycaster.intersectObject(mesh)[0];
    // 背后可能先撞到翘尾巴，限制最大半径
    const radius = Math.min(hit ? 2 - hit.distance : neck.half, neck.half * 1.3);
    return new THREE.Vector3(0, y, axisZ).addScaledVector(dir, radius + 0.035);
  });
}

// 配饰挂点：头顶(不算呆毛)、头部尺寸、眼睛位置、救生圈高度的身体截面
function measure(geometry, eyes, probe) {
  const p = geometry.attributes.position;
  const eyeY = (eyes[0].center.y + eyes[1].center.y) / 2;
  const crown = { top: 0 };
  const head = new THREE.Box3();
  const waist = new THREE.Box3();
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const ax = Math.abs(v.x);
    if (ax > 0.22 && ax < 0.24 && v.y > eyeY) crown.top = Math.max(crown.top, v.y);
    if (Math.abs(v.y - eyeY) < 0.03) head.expandByPoint(v);
    if (Math.abs(v.y - 0.34) < 0.04) waist.expandByPoint(v);
  }
  const headCenter = head.getCenter(new THREE.Vector3());
  const headSize = head.getSize(new THREE.Vector3());
  const surface = (x, y, from) => probe(x, y, from)?.point;
  const neck = neckRing(geometry);

  return {
    neck,
    // 头顶中线附近有呆毛，改用两侧高度按球面弧度外推
    headTop: crown.top + 0.06,
    headZ: headCenter.z,
    headRadius: headSize.x / 2,
    eyes: eyes.map((eye) => ({ ...(probe(eye.center.x, eye.center.y)), width: eye.size.x })),
    bridge: [-1, -0.5, 0, 0.5, 1].map((k) => surface(k * Math.abs(eyes[0].center.x) * 0.5, eyeY + 0.03)),
    arms: [-1, 1].map((side) => [0.24, 0.12, 0.0, -0.1].map((dz) => surface(headCenter.z + dz, eyeY + 0.02, side)).filter(Boolean)),
    waist: { center: waist.getCenter(new THREE.Vector3()), size: waist.getSize(new THREE.Vector3()) }
  };
}

/* ---------------------------------------------------------------- 加载 */

function normalize(source, yaw) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', source.attributes.position.clone());
  geometry.setIndex(source.index.clone());
  geometry.rotateY(yaw);
  const box = new THREE.Box3().setFromBufferAttribute(geometry.attributes.position);
  const center = box.getCenter(new THREE.Vector3());
  geometry.translate(-center.x, -box.min.y, -center.z);
  const scale = DUCK_HEIGHT / (box.max.y - box.min.y);
  geometry.scale(scale, scale, scale);
  const welded = mergeVertices(geometry, 1e-5);
  welded.computeVertexNormals(); // 源文件不带法线
  return welded;
}

function build(geometry, config) {
  const full = partition(geometry, config);
  const eyes = config.eyes.map((poly) => bounds(poly.map(config.frame.point)));
  const probe = createProbe(geometry);

  // 远处实例化用的低模：按分区分别减面
  const budget = { body: 3600, beak: 700, eye: 240, tear: 260 };
  const lite = {};
  for (const [key, part] of Object.entries(full)) lite[key] = simplify(part, budget[key]);
  full.outline = outlineGeometry(geometry, config);
  lite.outline = outlineGeometry(geometry, config, 4200);

  full.pupil = eyeDetails(probe, config, eyes, 24);
  lite.pupil = eyeDetails(probe, config, eyes, 9);
  if (config.lids) {
    full.lid = lidGeometry(probe, config, 24, 10);
    lite.lid = lidGeometry(probe, config, 8, 4);
  }
  return { full, lite, anchors: measure(geometry, eyes, probe), whiteEyes: Boolean(config.whiteEyes) };
}

// onProgress(fraction 0~1, done, total)：按各文件已下载字节数汇总的真实进度
export async function loadDuckModels(onProgress = () => {}) {
  const loader = new GLTFLoader();
  let done = 0;
  const ratios = new Array(MODEL_KEYS.length).fill(0);
  const report = () => onProgress(ratios.reduce((a, b) => a + b, 0) / ratios.length, done, MODEL_KEYS.length);
  const [sources] = await Promise.all([
    Promise.all(
      MODEL_KEYS.map(async (key, index) => {
        const url = `${import.meta.env.BASE_URL}models/${MODELS[key].file}`;
        const gltf = await loader.loadAsync(url, (e) => {
          // 没有 Content-Length(部分静态托管开了压缩)时 total 为 0：只在解析完成后一次性记满
          if (e.lengthComputable && e.total > 0) {
            ratios[index] = Math.min(0.95, e.loaded / e.total);
            report();
          }
        });
        gltf.scene.updateMatrixWorld(true);
        let found = null;
        gltf.scene.traverse((node) => {
          if (node.isMesh && !found) found = node.geometry.clone().applyMatrix4(node.matrixWorld);
        });
        if (!found) throw new Error(`${MODELS[key].file} 里没有网格`);
        ratios[index] = 1;
        done++;
        report();
        return found;
      })
    ),
    MeshoptSimplifier.ready
  ]);
  return Object.fromEntries(MODEL_KEYS.map((key, i) => [key, build(normalize(sources[i], MODELS[key].yaw), MODELS[key])]));
}
