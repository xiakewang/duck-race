// 高阶配饰几何：三顶皇冠、战神头盔、白银战翼。顶点色区分金属/宝石/发光部位，发光规则见 DuckFactory 的材质
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paint, taperedTube } from './DuckModels.js';

const TAU = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 索引与非索引几何混用时统一拆开再合并
const fuse = (parts) => mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));

const ball = (q, color, radius, x, y, z) => paint(new THREE.SphereGeometry(radius, q.tubeRad + 4, q.tubeRad + 2).translate(x, y, z), color);

// 切面宝石：正面朝外嵌在半径 radius、方位角 a 处
function jewel(color, size, radius, a, y) {
  const gem = new THREE.OctahedronGeometry(size);
  gem.scale(0.85, 1.25, 0.6).translate(0, y, radius).rotateY(a);
  return paint(gem, color);
}

function hoop(q, color, radius, thickness, y) {
  return paint(new THREE.TorusGeometry(radius, thickness, q.tubeRad, q.hat).rotateX(Math.PI / 2).translate(0, y, 0), color);
}

// 扁平的刀刃/羽片：根部在原点，尖端朝 +Y
function blade(length, width, depth, color) {
  const shape = new THREE.Shape();
  shape.moveTo(-width * 0.35, 0);
  shape.quadraticCurveTo(-width * 0.75, length * 0.45, 0, length);
  shape.quadraticCurveTo(width * 0.6, length * 0.55, width * 0.45, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 });
  geo.translate(0, 0, -depth / 2);
  return paint(geo, color);
}

/* ---------------------------------------------------------------- 皇冠 */

// 通用王冠：宽冠圈 + 高低相间的尖角 + 一圈宝石 + 内衬绒顶。以冠底中心为原点
function royalCrown(q, { radius, wall, rim, velvet, tips, gems, tall, short, points = 8 }) {
  const parts = [
    paint(new THREE.CylinderGeometry(radius * 1.06, radius, 0.13, q.hat, 1, true).translate(0, 0.065, 0), wall),
    paint(new THREE.CylinderGeometry(radius * 0.97, radius * 1.03, 0.13, q.hat, 1, true).scale(-1, 1, 1).translate(0, 0.065, 0), wall),
    hoop(q, rim, radius * 1.01, 0.028, 0.008),
    hoop(q, rim, radius * 1.065, 0.022, 0.132),
    paint(new THREE.SphereGeometry(radius * 0.95, q.hat, Math.ceil(q.hat / 3), 0, TAU, 0, Math.PI / 2).scale(1, 0.85, 1).translate(0, 0.1, 0), velvet)
  ];
  for (let i = 0; i < points; i++) {
    const a = (i / points) * TAU;
    const major = i % 2 === 0;
    const height = major ? tall : short;
    const spike = blade(height, major ? radius * 0.52 : radius * 0.42, 0.036, major ? rim : wall);
    spike.rotateX(0.2).translate(0, 0.125, radius * 1.05).rotateY(a);
    parts.push(spike);
    const lean = radius * 1.05 + Math.sin(0.2) * height;
    const top = 0.125 + Math.cos(0.2) * height;
    parts.push(ball(q, tips, major ? 0.036 : 0.026, Math.sin(a) * lean, top, Math.cos(a) * lean));
    parts.push(jewel(gems[i % gems.length], major ? 0.052 : 0.032, radius * 1.075, a, 0.067));
  }
  return parts;
}

// 冠底扣在头顶：略微后仰、歪一点，更有姿态
function seat(parts, anchors, tilt = 0.08) {
  const geo = fuse(parts);
  geo.rotateZ(-tilt);
  geo.rotateX(-0.1);
  geo.translate(0.015, anchors.headTop - 0.085, anchors.headZ - 0.02);
  return geo;
}

export function crownGeometry(q, anchors) {
  const parts = royalCrown(q, {
    radius: 0.215, wall: '#ffc430', rim: '#ffe070', velvet: '#c21f45', tips: '#fff2b0', gems: ['#ff2f55', '#2f8bff'], tall: 0.19, short: 0.11, points: 10
  });
  return seat(parts, anchors, 0.12);
}

// 全球锦鲤皇冠：大金冠 + 交叉拱梁托起一颗带赤道环的蓝色地球
export function globalCrownGeometry(q, anchors) {
  const radius = 0.27;
  const parts = royalCrown(q, {
    radius, wall: '#ffc430', rim: '#ffe272', velvet: '#1740b8', tips: '#fff6c8', gems: ['#1fb4ff', '#ff3358', '#25e08a'], tall: 0.25, short: 0.14
  });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + TAU / 8;
    const arch = [V(0, 0.13, radius), V(0, 0.34, radius * 0.72), V(0, 0.43, 0)].map((p) => p.applyAxisAngle(V(0, 1, 0), a));
    parts.push(paint(taperedTube(arch, 0.024, 0.02, q.tubeSeg, q.tubeRad), '#ffd84d'));
  }
  parts.push(ball(q, '#2a8dff', 0.115, 0, 0.53, 0));
  for (const [x, y, z, r] of [[0.07, 0.57, 0.07, 0.042], [-0.08, 0.5, 0.05, 0.036], [0.02, 0.48, -0.095, 0.038]]) parts.push(ball(q, '#3fd860', r, x, y, z));
  parts.push(paint(new THREE.TorusGeometry(0.16, 0.014, q.tubeRad, q.hat).rotateX(Math.PI / 2 - 0.35).translate(0, 0.53, 0), '#fff0a0'));
  parts.push(jewel('#fff6c8', 0.045, 0, 0, 0.68));
  return seat(parts, anchors, 0.04);
}

// 烈焰王者皇冠：黑曜冠体 + 赤金包边 + 冠尖腾起的层叠火舌。纯红/橙/黄(蓝通道为 0)的部位自发光
export function flameCrownGeometry(q, anchors) {
  const radius = 0.265;
  const parts = royalCrown(q, {
    radius, wall: '#5a0d18', rim: '#ffb81f', velvet: '#8c0a10', tips: '#ffd000', gems: ['#ff1a00', '#ffb000'], tall: 0.2, short: 0.12
  });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + (i % 2 ? 0 : TAU / 32);
    const height = i % 2 ? 0.26 : 0.4;
    for (const [color, scale, push] of [['#ff2a00', 1, 0], ['#ff8000', 0.7, 0.022], ['#ffe000', 0.42, 0.04]]) {
      const flame = blade(height * (0.55 + scale * 0.45), radius * 0.6 * scale, 0.02, color);
      flame.rotateX(0.18).rotateZ(i % 2 ? 0.16 : -0.16).translate(0, 0.17, radius * 0.98 + push).rotateY(a);
      parts.push(flame);
    }
  }
  // 冠心一团主火
  for (const [color, r, h] of [['#ff4a00', 0.11, 0.36], ['#ffb000', 0.065, 0.27]]) {
    parts.push(paint(new THREE.ConeGeometry(r, h, q.tubeRad + 4).translate(0, 0.2 + h / 2, 0), color));
  }
  return seat(parts, anchors, 0.05);
}

/* ---------------------------------------------------------------- 战神头盔 */

// 盔顶 + 护额与鼻梁 + 两片护颊 + 鬓角金翼 + 高耸红缨
export function warHelmGeometry(q, anchors) {
  const eyeY = (anchors.eyes[0].point.y + anchors.eyes[1].point.y) / 2;
  const R = anchors.headRadius * 1.07;
  const cy = anchors.headTop - anchors.headRadius * 0.99;
  const z = anchors.headZ - 0.02;
  const open = Math.PI * 0.36; // 盔口停在眼睛上方
  const parts = [];
  parts.push(paint(new THREE.SphereGeometry(R, q.hat, Math.ceil(q.hat / 2), 0, TAU, 0, open).translate(0, cy, z), '#d89c34'));
  const rimR = R * Math.sin(open);
  const rimY = cy + R * Math.cos(open);
  parts.push(hoop(q, '#ffdc6a', rimR, 0.042, rimY).translate(0, 0, z));
  parts.push(hoop(q, '#ffdc6a', R * Math.sin(open * 0.72), 0.018, cy + R * Math.cos(open * 0.72)).translate(0, 0, z));
  // 脑后护颈
  parts.push(paint(new THREE.SphereGeometry(R * 1.02, q.hat, 8, Math.PI * 1.08, Math.PI * 0.84, open, Math.PI * 0.24).translate(0, cy, z), '#b87c24'));
  // 护额尖盾 + 宝石 + 鼻梁
  const front = z + rimR + 0.025;
  const shield = blade(0.19, 0.2, 0.04, '#ffdc6a');
  shield.rotateX(-0.45).translate(0, rimY - 0.02, front);
  parts.push(shield, jewel('#ff1f3d', 0.058, front + 0.02, 0, rimY + 0.045));
  const nose = blade(0.17, 0.085, 0.035, '#ffd04a');
  nose.rotateZ(Math.PI).translate(0, rimY + 0.01, front + 0.02);
  parts.push(nose);
  for (const side of [-1, 1]) {
    const x = side * (anchors.headRadius + 0.045);
    const guard = blade(0.4, 0.2, 0.035, '#e8ad3c');
    guard.rotateZ(Math.PI).rotateY(side * (Math.PI / 2 - 0.25)).translate(x * 0.98, rimY + 0.03, z - 0.02);
    parts.push(guard, ball(q, '#fff0a0', 0.062, x * 1.04, rimY - 0.01, z));
    for (let i = 0; i < 4; i++) {
      const feather = blade(0.42 - i * 0.065, 0.13 - i * 0.012, 0.024, i % 2 ? '#ffd04a' : '#fff0b0');
      feather.rotateX(-0.45 - i * 0.34).translate(x * 1.07 + side * i * 0.012, rimY, z);
      parts.push(feather);
    }
  }
  // 缨脊与红缨：从额顶一路甩到脑后
  const arc = (t, r) => V(0, cy + Math.cos(t) * r, z + Math.sin(t) * r);
  parts.push(paint(taperedTube([0.8, 0.35, -0.1, -0.6, -1.1].map((t) => arc(t, R + 0.02)), 0.045, 0.036, q.tubeSeg * 2, q.tubeRad + 1), '#ffdc6a'));
  const count = 13;
  for (let i = 0; i < count; i++) {
    const k = i / (count - 1);
    const t = 0.75 - k * 2.0;
    const plume = blade(0.2 + Math.sin(k * Math.PI) * 0.17 + k * 0.06, 0.13, 0.075, i % 2 ? '#e0101e' : '#ff2a30');
    const at = arc(t, R + 0.035);
    plume.rotateY(Math.PI / 2).rotateX(t - 0.45).translate(at.x, at.y, at.z);
    parts.push(plume);
  }
  return fuse(parts);
}

/* ---------------------------------------------------------------- 白银战翼 */

// 单侧(右翼)：先在 XY 平面里铺开，再整体后掠；左翼镜像。蓝色(蓝通道远高于红通道)的部位流光
function wing(q, side) {
  const parts = [];
  const armAt = (k) => V(0.05 + k * 0.66, Math.sin(k * Math.PI * 0.62) * 0.46, 0);
  // 长刃：翼尖最长最扬，越靠根部越短越垂。每片背后垫一层稍大的淡蓝底，露出一圈描边
  const primaries = 8;
  for (let i = 0; i < primaries; i++) {
    const k = i / (primaries - 1); // 0 根部 → 1 翼尖
    const length = 0.66 + k * 0.78;
    const angle = 2.2 - k * 1.72; // 自竖直方向向外的张角
    const at = armAt(k);
    // 蓝层又薄又大、夹在银刃中间：正反两面看都是银刃镶一圈蓝边
    for (const [color, grow, depth] of [['#3fc8ff', 1.075, 0.01], [i % 2 ? '#9aa6bd' : '#f2f5fb', 1, 0.034]]) {
      const feather = blade(length * grow, (0.17 + k * 0.02) * (grow > 1 ? 1.24 : 1), depth, color);
      feather.rotateZ(-angle).translate(at.x, at.y, -i * 0.006);
      parts.push(feather);
    }
  }
  // 两层覆羽压在上面
  for (const [count, scale, z, color] of [[7, 0.56, 0.03, '#c3cde0'], [6, 0.32, 0.055, '#ffffff']]) {
    for (let i = 0; i < count; i++) {
      const k = i / (count - 1);
      const at = armAt(k * 0.92);
      for (const face of [-1, 1]) {
        const feather = blade((0.66 + k * 0.72) * scale, 0.15, 0.024, color);
        feather.rotateZ(-(2.28 - k * 1.55)).translate(at.x, at.y, face * (z + i * 0.002) - 0.02);
        parts.push(feather);
      }
    }
  }
  // 翼骨、翼尖利爪与肩部宝石
  const bone = [0, 0.33, 0.66, 1].map((k) => armAt(k).setZ(-0.01));
  parts.push(paint(taperedTube(bone, 0.085, 0.035, q.tubeSeg, q.tubeRad + 2), '#e8eefa'));
  parts.push(paint(taperedTube(bone.map((p) => p.clone().add(V(0, 0.085, 0))), 0.022, 0.012, q.tubeSeg, q.tubeRad), '#3fc8ff'));
  const claw = blade(0.3, 0.09, 0.04, '#f6f9ff');
  const tip = armAt(1);
  claw.rotateZ(-0.12).translate(tip.x, tip.y, 0);
  parts.push(claw);
  for (const face of [-1, 1]) {
    parts.push(ball(q, '#2fc0ff', 0.085, 0.08, 0.02, face * 0.09 - 0.01), hoop(q, '#ffffff', 0.1, 0.022, 0).rotateX(Math.PI / 2).translate(0.08, 0.02, face * 0.08 - 0.01));
  }

  const geo = fuse(parts);
  if (side < 0) {
    geo.scale(-1, 1, 1); // 镜像会翻转面朝向，逐三角形调回来
    for (const attribute of Object.values(geo.attributes)) {
      const { array, itemSize } = attribute;
      for (let i = 0; i < array.length; i += itemSize * 3) {
        for (let k = 0; k < itemSize; k++) [array[i + itemSize + k], array[i + itemSize * 2 + k]] = [array[i + itemSize * 2 + k], array[i + itemSize + k]];
      }
    }
  }
  return geo;
}

export function silverWingsGeometry(q, anchors) {
  return fuse([-1, 1].map((side) => {
    const geo = wing(q, side);
    geo.scale(0.94, 0.94, 0.94);
    geo.rotateY(side * 0.5); // 向斜后方展开
    geo.rotateX(-0.12);
    geo.translate(side * 0.2, 0.7, anchors.rear.back * 0.45);
    return geo;
  }));
}
