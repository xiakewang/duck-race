// 二次元风原创限定皮肤：草帽、忍者、爆发(材质与专属挂件，全部程序化几何)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paint, taperedTube } from './DuckModels.js';
import { injectShader } from './Shaders.js';
import { toonGradient } from './Textures.js';
import { V, TAU, rand, pick, basic, painted, mesh, fuse, headInfo, headPoint, headShell, blade, ribbon, flutter, collarRing, frontPoint, backPoint, surface, glowing } from './skins/kit.js';

const { lerp } = THREE.MathUtils;
const body = (key, params, time, parts) => injectShader(new THREE.MeshPhysicalMaterial(params), key, { time, ...parts });
const DEG = Math.PI / 180;

export const ANIME_MATERIALS = {
  // 黄身 + 红马甲，胸口敞开露出奶白内衬
  strawhat: (time) => body('strawhat', { color: '#ffc21a', roughness: 0.25, clearcoat: 0.9 }, time, {
    color: `float vest = step(0.1, vObj.y) * (1.0 - step(0.66 + 0.04 * step(vObj.z, 0.0), vObj.y));
      // 复古条纹水手服：蓝白横条，胸前留一个 V 领
      float vee = step(0.0, vObj.z) * (1.0 - step(0.06 + max(0.0, vObj.y - 0.34) * 0.5, abs(vObj.x))) * step(0.34, vObj.y);
      float stripe = step(0.5, fract(vObj.y * 11.0 + 0.18 * sin(atan(vObj.x, vObj.z) * 2.0)));
      vec3 shirt = mix(vec3(0.06, 0.2, 0.55), vec3(0.94, 0.94, 0.9), stripe);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(shirt, vec3(0.93, 0.9, 0.84), vee), vest);
      float hem = vest * (1.0 - smoothstep(0.012, 0.02, abs(vObj.y - 0.13)));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04, 0.12, 0.38), hem);`,
    emissive: `totalEmissiveRadiance += diffuseColor.rgb * 0.06 + vec3(1.0, 0.7, 0.1) * pow(facing, 3.0) * 0.25;`
  }),

  // 橙黑立领拉链运动服；脖线以上是暖橙色的鸭头
  ninja: (time, model) => {
    const neck = model.anchors.neck;
    return body('ninja', { color: '#ffffff', roughness: 0.46, clearcoat: 0.3 }, time, {
      uniforms: { uNeck: { value: new THREE.Vector2(neck[0].y, neck[neck.length >> 1].y) } },
      declare: 'uniform vec2 uNeck;',
      color: `float neckY = mix(uNeck.y + 0.02, uNeck.x - 0.01, smoothstep(-0.28, 0.5, vObj.z));
        vec3 skin = vec3(1.0, 0.46, 0.015);
        vec3 orange = vec3(0.022, 0.024, 0.03);
        vec3 black = vec3(0.006, 0.007, 0.012);
        float ax = abs(vObj.x);
        float yoke = neckY - 0.085 - 0.04 * smoothstep(0.1, 0.45, ax);
        float side = 0.44 + (vObj.y - 0.3) * 0.2;
        float dark = max(max(step(yoke, vObj.y), step(side, ax)), 1.0 - step(0.22, vObj.y));
        float edge = min(min(abs(vObj.y - yoke), abs(ax - side) + step(yoke, vObj.y)), abs(vObj.y - 0.22));
        vec3 jacket = mix(orange, black, dark);
        jacket = mix(jacket, vec3(0.55, 0.39, 0.09), 1.0 - smoothstep(0.008, 0.014, edge));
        float front = step(0.1, vObj.z);
        // 机能胸袋：胸前两侧的暗金边方块袋 + 腰间束带
        vec2 pocket = abs(vec2(ax - 0.27, vObj.y - 0.43)) - vec2(0.1, 0.07);
        float box = (1.0 - smoothstep(0.0, 0.012, max(pocket.x, pocket.y))) * front * (1.0 - dark);
        float rim = (1.0 - smoothstep(0.0, 0.012, abs(max(pocket.x, pocket.y)))) * front * (1.0 - dark);
        jacket = mix(jacket, vec3(0.2, 0.125, 0.012), box);
        jacket = mix(jacket, vec3(0.62, 0.44, 0.1), rim);
        jacket = mix(jacket, vec3(0.5, 0.35, 0.08), (1.0 - smoothstep(0.012, 0.02, abs(vObj.y - 0.3))) * (1.0 - dark));
        float zip = (1.0 - smoothstep(0.02, 0.024, ax)) * front;
        float teeth = step(0.5, fract(vObj.y * 55.0 + step(0.0, vObj.x) * 0.5));
        jacket = mix(jacket, mix(vec3(0.05), vec3(0.72, 0.76, 0.82), teeth), zip);
        diffuseColor.rgb = mix(jacket, skin, step(neckY, vObj.y));`,
      emissive: `totalEmissiveRadiance += diffuseColor.rgb * 0.06 + vec3(1.0, 0.45, 0.1) * pow(facing, 3.0) * 0.2;`
    });
  },

  golden: (time) => body('golden', { color: '#ffbe0d', roughness: 0.2, metalness: 0.35, clearcoat: 1 }, time, {
    color: `diffuseColor.rgb = mix(vec3(1.0, 0.36, 0.0), diffuseColor.rgb, smoothstep(0.15, 0.85, vObj.y));`,
    emissive: `float flame = n3(vObj * vec3(5.0, 2.4, 5.0) - vec3(0.0, uTime * 3.0, 0.0));
      totalEmissiveRadiance += diffuseColor.rgb * 0.13 + vec3(1.0, 0.62, 0.05) * pow(facing, 2.0) * (0.35 + 1.1 * flame);`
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

  // 水手服领：深蓝大翻领 + 白色滚边
  mesh(root, collarRing(model, { height: 0.1, flare: 0.05, lift: 0.014, gap: 0.1, color: '#173a8a' }), painted({ roughness: 0.8, side: THREE.DoubleSide }));
  mesh(root, collarRing(model, { height: 0.016, flare: 0.012, lift: 0.056, gap: 0.1, color: '#f4f4f0' }), painted({ roughness: 0.8, side: THREE.DoubleSide })).position.y = -0.03;

  return (time, duck) => {
    const wind = Math.min(1.5, duck.boostMul * 0.8);
    for (const { pivot, side } of ribbons) pivot.rotation.set(0.5 * wind + Math.sin(time * 11 + side) * 0.2, 0, side * (0.22 + Math.sin(time * 7 + side * 2) * 0.12));
  };
}

// 动漫手办发模：卡通材质 + 一圈深色描边
const outline = (color) => {
  const material = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize(normal) * 0.011;');
  };
  material.customProgramCacheKey = () => 'hair-outline';
  return material;
};

let gradient = null;
function hairMesh(root, geometries, glow, edge) {
  const geometry = fuse(geometries);
  gradient ??= toonGradient();
  const group = new THREE.Group();
  mesh(group, geometry, new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradient, emissive: glow, side: THREE.DoubleSide }));
  mesh(group, geometry, outline(edge));
  root.add(group);
  return group;
}

// 一缕后掠发束：[偏航°, 仰角°, 长度, 半宽, 外撇, 上扬, 后掠]
function lock(model, [yaw, pitch, length, width, out, up, back], colors) {
  const { point, normal } = headPoint(model, yaw * DEG, pitch * DEG, -0.035);
  const dir = V(out, up, -back).normalize();
  const side = V().crossVectors(dir, normal);
  if (side.lengthSq() < 0.05) side.set(1, 0, 0);
  const at = (k, lift, rise) => point.clone().addScaledVector(dir, length * k).addScaledVector(normal, lift).add(V(0, rise * length, 0));
  return blade([point, at(0.3, 0.085, 0), at(0.68, 0.1, 0.04), at(1, 0.07, 0.2)], {
    width: (t) => width * (1 - t ** 1.7) * (0.75 + 0.25 * Math.sin(Math.min(1, t * 2.5) * Math.PI * 0.5)),
    thick: 0.42, side: side.normalize(), colors
  });
}

// 贴着额头/鬓角垂下的发缕
function strand(model, from, to, width, colors) {
  const points = [0, 0.33, 0.66, 1].map((k) =>
    headPoint(model, lerp(from[0], to[0], k * k * 0.4 + k * 0.6) * DEG, lerp(from[1], to[1], k) * DEG, 0.035 + Math.sin(k * Math.PI) * 0.025).point
  );
  const along = points[3].clone().sub(points[0]).normalize();
  const side = V().crossVectors(along, V(0, 0, 1)).normalize();
  return blade(points, { width: (t) => width * (1 - t ** 1.5), thick: 0.35, side, colors });
}

// 发际线：按偏航角分段插值的仰角(弧度)，jag 让下沿呈参差发梢
const hairline = (stops, jag = 8) => (yaw) => {
  const a = Math.abs(yaw) / DEG;
  const i = Math.max(1, stops.findIndex(([x]) => x >= a));
  const [x0, y0] = stops[i - 1];
  const [x1, y1] = stops[i];
  return (lerp(y0, y1, (a - x0) / (x1 - x0)) - jag * 2 * Math.abs(((yaw * 3.3 + 10) % 1) - 0.5)) * DEG;
};

function goldenHair(root, model) {
  const colors = ['#ffb400', '#ffdc30', '#fff8b8'];
  const parts = [
    headShell(model, { hairline: hairline([[0, 40], [50, 36], [95, 18], [180, -8]], 11), lift: 0.016, columns: 72, color: '#ffbc08' })
  ];
  // [偏航°, 仰角°, 长度, 半宽, 外撇, 上扬, 后掠]，大多以 45° 向后上方斜掠
  const layout = [[0, 50, 0.5, 0.12, 0, 0.72, 0.7], [0, 76, 0.6, 0.14, 0, 0.7, 0.72], [180, 64, 0.58, 0.14, 0, 0.55, 0.85], [180, 36, 0.52, 0.14, 0, 0.3, 0.95], [180, 8, 0.4, 0.12, 0, 0.05, 1]];
  for (const s of [-1, 1]) {
    layout.push(
      [s * 30, 48, 0.45, 0.115, s * 0.3, 0.68, 0.68], [s * 58, 40, 0.38, 0.1, s * 0.5, 0.5, 0.7],
      [s * 55, 66, 0.52, 0.125, s * 0.32, 0.72, 0.65], [s * 95, 34, 0.44, 0.105, s * 0.45, 0.45, 0.8],
      [s * 125, 56, 0.54, 0.13, s * 0.35, 0.55, 0.78], [s * 135, 24, 0.46, 0.12, s * 0.4, 0.28, 0.9],
      [s * 155, -4, 0.34, 0.095, s * 0.3, -0.05, 0.95]
    );
  }
  for (const [yaw, pitch, length, ...rest] of layout) parts.push(lock(model, [yaw, pitch, length * 0.94, ...rest], colors));
  // 额前两缕斜向下的刘海，停在眼睛上方
  parts.push(strand(model, [2, 48], [37, 16], 0.08, colors), strand(model, [-5, 48], [-30, 19], 0.065, colors));
  return hairMesh(root, parts, '#8c5c00', '#a85a00');
}

// 脚下升腾的金色气焰与水面波纹
function goldenAura(root) {
  const ringGeometry = new THREE.RingGeometry(0.9, 1, 56);
  ringGeometry.rotateX(-Math.PI / 2);
  const rings = [0, 1, 2].map(() => {
    const ring = mesh(root, ringGeometry, basic('#ffc400', { transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    ring.renderOrder = 3;
    return ring;
  });
  const flame = blade([V(0, 0, 0), V(0.05, 0.18, 0), V(-0.03, 0.38, 0), V(0.04, 0.6, 0)], {
    width: (t) => 0.085 * Math.sin(Math.min(1, t * 0.85 + 0.15) * Math.PI), thick: 0.1, colors: ['#ff8a00', '#ffd21a', '#fff7c0'], segments: 12
  });
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const flames = Array.from({ length: 13 }, (_, i) => {
    const a = (i / 13) * TAU;
    const f = mesh(root, flame, material, V(Math.sin(a) * 0.68, 0.15, Math.cos(a) * 0.86 - 0.08));
    f.rotation.set(0, a, 0);
    return f;
  });
  return (time) => {
    rings.forEach((ring, i) => {
      const k = (time * 0.9 + i / 3) % 1;
      ring.scale.set(0.7 + k * 0.75, 1, 0.85 + k * 0.85);
      ring.position.set(0, 0.2, -0.06);
      ring.material.opacity = (1 - k) * 0.85;
    });
    flames.forEach((f, i) => {
      // 正前方的火焰压低，别挡脸
      const front = Math.max(0, Math.cos((i / 13) * TAU));
      const k = 0.5 + 0.5 * Math.sin(time * 9 + i * 2.7);
      f.scale.set(1, (0.65 + 0.75 * k) * (1 - front * 0.55), 1);
    });
  };
}

function goldenSet(root, model) {
  const hair = goldenHair(root, model);
  const aura = goldenAura(root);
  return (time) => {
    hair.position.y = Math.sin(time * 23) * 0.004;
    aura(time);
  };
}

function ninjaHair(root, model, bandPitch) {
  const colors = ['#f2a900', '#ffd514', '#fff06a'];
  const top = bandPitch / DEG + 6;
  const parts = [headShell(model, { hairline: hairline([[0, top], [55, top - 2], [100, 0], [180, -16]], 9), lift: 0.014, columns: 72, color: '#ffc20d' })];
  const layout = [[0, 46, 0.3, 0.1, 0.05, 0.9, 0.3], [0, 72, 0.38, 0.11, -0.08, 0.85, 0.55], [180, 58, 0.38, 0.115, 0, 0.55, 0.85], [180, 28, 0.34, 0.11, 0, 0.2, 1], [180, 2, 0.27, 0.095, 0, -0.1, 1]];
  for (const s of [-1, 1]) {
    layout.push(
      [s * 26, 47, 0.29, 0.095, s * 0.45, 0.8, 0.25], [s * 54, 42, 0.27, 0.085, s * 0.75, 0.55, 0.35],
      [s * 48, 68, 0.36, 0.105, s * 0.45, 0.8, 0.45], [s * 90, 40, 0.33, 0.095, s * 0.7, 0.45, 0.6],
      [s * 122, 55, 0.38, 0.11, s * 0.45, 0.6, 0.75], [s * 132, 18, 0.32, 0.1, s * 0.5, 0.15, 0.9]
    );
  }
  for (const spec of layout) parts.push(lock(model, spec, colors));
  // 鬓角
  for (const s of [-1, 1]) parts.push(strand(model, [s * 66, top + 2], [s * 80, -12], 0.06, colors));
  hairMesh(root, parts, '#5c3a00', '#8a4e00');
}

function ninjaGear(root, model) {
  const { anchors } = model;
  const head = headInfo(model);
  const y = Math.min(anchors.headTop - 0.13, head.eyeY + 0.19);
  const ring = headRing(model.full.body, anchors, y);
  ninjaHair(root, model, Math.atan2(y - head.eyeY, head.r));

  // 深蓝布质护额带
  const cloth = new THREE.MeshStandardMaterial({ color: '#6e1018', roughness: 0.92, side: THREE.DoubleSide });
  mesh(root, ribbon(ring.map((p) => p.clone()), 0.105, () => V(0, 1, 0), { closed: true, segments: 72, thick: 0.017 }), cloth);

  // 脑后两条随水流飘动的布带
  const knot = ring[16];
  mesh(root, new THREE.SphereGeometry(0.05, 12, 9), cloth, knot.clone().add(V(0, 0, -0.02)));
  const tails = [-1, 1].map((side) => {
    const tail = flutter(
      1, 12,
      (u, v) => V(knot.x + side * (0.03 + v * 0.17) + (u - 0.5) * 0.075, knot.y - v * (0.08 + (side > 0 ? 0.12 : 0.02)), knot.z - 0.03 - v * (side > 0 ? 0.5 : 0.6)),
      (u, v, time, power, out) => out.set(Math.sin(time * 9 - v * 7 + side) * 0.07 * v * power, Math.sin(time * 12 - v * 8 + side * 2) * 0.06 * v * power, 0),
      cloth
    );
    root.add(tail.mesh);
    return tail;
  });

  // 金属护额片
  const front = ring[0];
  const steel = new THREE.MeshStandardMaterial({ color: '#dfe7f0', metalness: 1, roughness: 0.2 });
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.115, 0.026, 10, 1, 1), steel);
  const bend = plate.geometry.attributes.position;
  for (let i = 0; i < bend.count; i++) bend.setZ(i, bend.getZ(i) - bend.getX(i) ** 2 * 1.15);
  plate.geometry.computeVertexNormals();
  plate.position.set(front.x, front.y, front.z + 0.024);
  const rivet = new THREE.SphereGeometry(0.012, 8, 6);
  for (const x of [-0.128, 0.128]) for (const dy of [-0.032, 0.032]) mesh(plate, rivet, steel, V(x, dy, 0.014 - x * x * 1.15));
  // 极简四角星(✦)：外尖在上下左右，内凹点在对角线
  const star = new THREE.Shape();
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 2 + (i / 8) * TAU;
    const r = i % 2 ? 0.014 : 0.05;
    star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  mesh(plate, new THREE.ShapeGeometry(star), basic('#232b3b'), V(0, 0, 0.0145));
  root.add(plate);

  // 一侧眼下的白色动漫创可贴：沿脸面贴合的长条 + 中间的棉垫
  const eye = anchors.eyes.reduce((a, b) => (b.point.x < a.point.x ? b : a));
  const cx = eye.point.x - 0.012;
  const cy = eye.point.y - eye.width * 0.86 - 0.03;
  const tilt = 0.38;
  const patch = (w, h, lift) => surface(8, 3, (u, v) => {
    const x = (u - 0.5) * w;
    const y = (v - 0.5) * h;
    return frontPoint(model, cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt), lift);
  });
  mesh(root, patch(0.17, 0.052, 0.009), basic('#fbfbff', { side: THREE.DoubleSide }));
  mesh(root, patch(0.06, 0.052, 0.0105), basic('#e3dfd2', { side: THREE.DoubleSide }));
  const dots = [-0.07, 0.07].flatMap((x) => [-0.012, 0.012].map((y) => frontPoint(model, cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt), 0.0115)));
  for (const p of dots) mesh(root, new THREE.SphereGeometry(0.0045, 6, 4), basic('#c9ccd6'), p);

  // 立领与拉链头
  const collar = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
  mesh(root, collarRing(model, { height: 0.12, flare: 0.04, lift: 0.012, gap: 0.07, color: '#101118' }), collar);
  mesh(root, collarRing(model, { height: 0.02, flare: 0.008, lift: 0.052, gap: 0.07, color: '#b88a2a' }), collar).position.y = -0.045;
  // 红围巾：绕脖一圈 + 脑后一条随水流飘动的长尾
  const scarf = new THREE.MeshStandardMaterial({ color: '#c3121d', roughness: 0.8, side: THREE.DoubleSide });
  mesh(root, collarRing(model, { height: 0.085, flare: 0.07, lift: 0.036, color: '#ffffff' }), scarf).position.y = 0.075;
  const nape = backPoint(model, 0.06, anchors.neck[anchors.neck.length >> 1].y + 0.06, 0.03);
  const scarfTail = flutter(
    1, 14,
    (u, v) => V(nape.x + (u - 0.5) * 0.11 + v * 0.05, nape.y - v * 0.1, nape.z - 0.02 - v * 0.62),
    (u, v, time, power, out) => out.set(Math.sin(time * 8 - v * 6) * 0.075 * v * power, Math.sin(time * 11 - v * 7) * 0.07 * v * power, 0),
    scarf
  );
  root.add(scarfTail.mesh);
  const neckY = anchors.neck[0].y;
  const pull = frontPoint(model, 0, neckY - 0.1, 0.022);
  mesh(root, new THREE.TorusGeometry(0.026, 0.008, 6, 14), steel, pull);
  mesh(root, new THREE.BoxGeometry(0.024, 0.07, 0.012), steel, pull.clone().add(V(0, -0.055, 0.004)));

  // 背后旋转的半透明螺旋风球
  const orb = new THREE.Group();
  orb.position.set(0, 1.04, -0.9);
  const shellGeometry = new THREE.SphereGeometry(0.21, 24, 18);
  mesh(orb, shellGeometry, basic('#37a8ff', { transparent: true, opacity: 0.36, depthWrite: false }));
  mesh(orb, new THREE.SphereGeometry(0.09, 16, 12), basic('#e8fbff', { transparent: true, opacity: 0.92 }));
  const arms = [0, 1, 2].map((k) => {
    const points = Array.from({ length: 24 }, (_, i) => {
      const t = i / 23;
      const a = t * 5.4 + (k / 3) * TAU;
      const r = 0.05 + 0.23 * t;
      return V(Math.cos(a) * r, Math.sin(t * Math.PI * 2 + k) * 0.05, Math.sin(a) * r);
    });
    const arm = mesh(orb, taperedTube(points, 0.024, 0.003, 40, 5), basic('#bfeaff', { transparent: true, opacity: 0.85, depthWrite: false }));
    arm.rotation.set([0.15, 1.25, -0.9][k], 0, [0, 0.5, 0.8][k]);
    return arm;
  });
  mesh(orb, new THREE.TorusGeometry(0.235, 0.009, 5, 40), glowing('#59c4ff', 0.8)).rotation.x = 1.3;
  root.add(orb);

  return (time, duck) => {
    const power = 0.8 + Math.max(0, duck.boostMul - 1) * 1.4;
    for (const tail of [...tails, scarfTail]) tail.update(time, power);
    arms.forEach((arm, k) => (arm.rotation.y = time * (11 + k * 2)));
    orb.position.y = 1.04 + Math.sin(time * 3) * 0.05;
    orb.scale.setScalar(1.3 + Math.sin(time * 14) * 0.045);
  };
}

export const ANIME_PARTS = {
  strawhat: strawHat,
  ninja: ninjaGear,
  golden: goldenSet
};

/* ---------------------------------------------------------------- 尾流 */

export const animeTrails = (SHAPE) => ({
  strawhat: { rate: 24, make: () => ({ color: pick(['#ffd22e', '#fff3a8', '#ff9d1e']), shape: pick([SHAPE.glow, SHAPE.glow, SHAPE.star]), size: 0.16 + Math.random() * 0.24, life: 0.9, vy: 0.4 + Math.random() * 0.7, spin: 3 }) },
  ninja: { rate: 20, make: () => (Math.random() < 0.55
    ? { color: pick(['#d8a62e', '#a8201f', '#ffcf5a']), shape: pick([SHAPE.spark, SHAPE.star]), size: 0.12 + Math.random() * 0.12, life: 0.9, vy: 0.5 + rand(1.2), vx: rand(2), vz: rand(2), spin: 7 }
    : { color: pick(['#2a2630', '#4a1018']), size: 0.2, life: 0.55, alpha: 0.5, grow: 1.5 }) },
  golden: { rate: 42, around: true, make: () => ({ color: pick(['#ffe23a', '#ffb800', '#fff3a0']), shape: pick([SHAPE.glow, SHAPE.spark, SHAPE.star]), size: 0.09 + Math.random() * 0.17, life: 0.45 + Math.random() * 0.35, vy: 1.3 + Math.random() * 1.5, vx: rand(0.3), vz: rand(0.3) }) }
});
