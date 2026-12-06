// 深渊触手：CatmullRom 样条 + 逐帧更新的变径管网格，内侧两排吸盘、外侧深海条纹
import { gfx } from './gfx.js';
import * as THREE from 'three';

const RINGS = 64;
const RADIAL = 16;
const SUCKER_PAIRS = 20;
const V = () => new THREE.Vector3();

let shared = null;

// 贴图：u 为环向(0/1 处是内侧)，v 为长度方向
function skinCanvas(glow) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const g = canvas.getContext('2d');
  g.fillStyle = glow ? '#000000' : '#2c0f55';
  g.fillRect(0, 0, 256, 512);
  if (!glow) {
    // 内侧浅色腹面
    const belly = g.createLinearGradient(0, 0, 256, 0);
    belly.addColorStop(0, '#a465b4');
    belly.addColorStop(0.17, 'rgba(150,80,170,0.85)');
    belly.addColorStop(0.27, 'rgba(120,60,160,0)');
    belly.addColorStop(0.73, 'rgba(120,60,160,0)');
    belly.addColorStop(0.83, 'rgba(150,80,170,0.85)');
    belly.addColorStop(1, '#a465b4');
    g.fillStyle = belly;
    g.fillRect(0, 0, 256, 512);
  }
  // 外侧的深海条纹：向尖端弯折的人字纹
  g.lineCap = 'round';
  for (let y = 8; y < 512; y += 30) {
    const stripe = (offset, width, color) => {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(66, y + offset + 14);
      g.quadraticCurveTo(100, y + offset + 4, 128, y + offset - 8);
      g.quadraticCurveTo(156, y + offset + 4, 190, y + offset + 14);
      g.stroke();
    };
    if (!glow) stripe(0, 13, '#0f0524');
    stripe(13, glow ? 3 : 5, glow ? '#0f6f86' : '#2596ad');
  }
  // 斑点
  for (let i = 0; i < 240; i++) {
    const x = 52 + ((i * 97) % 152);
    const y = (i * 61) % 512;
    g.fillStyle = glow ? (i % 7 ? '#000000' : '#3fd8e8') : i % 7 ? 'rgba(10,3,24,0.55)' : '#7ff0f4';
    g.beginPath();
    g.arc(x, y, 1 + (i % 4) * 0.7, 0, Math.PI * 2);
    g.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = gfx.aniso;
  return texture;
}

function resources() {
  return (shared ??= {
    skin: new THREE.MeshPhysicalMaterial({
      map: skinCanvas(false),
      emissiveMap: skinCanvas(true),
      emissive: '#ffffff',
      emissiveIntensity: 0.55,
      roughness: 0.32,
      clearcoat: 1,
      clearcoatRoughness: 0.18
    }),
    sucker: new THREE.MeshStandardMaterial({ color: '#f2b0dc', roughness: 0.3, emissive: '#6a1f5c', emissiveIntensity: 0.55 }),
    ring: new THREE.TorusGeometry(0.68, 0.32, 8, 14),
    cup: new THREE.CircleGeometry(0.45, 14),
    hollow: new THREE.MeshStandardMaterial({ color: '#5a1c58', roughness: 0.4 })
  });
}

export class Tentacle {
  // girth: 粗细倍率；副触手传 0.5
  constructor(girth = 1) {
    this.girth = girth;
    const { skin, sucker, ring, cup, hollow } = resources();
    const count = (RINGS + 1) * (RADIAL + 1);
    const geometry = new THREE.BufferGeometry();
    const uv = new Float32Array(count * 2);
    const index = [];
    for (let i = 0; i <= RINGS; i++) {
      for (let j = 0; j <= RADIAL; j++) {
        const n = i * (RADIAL + 1) + j;
        uv[n * 2] = j / RADIAL;
        uv[n * 2 + 1] = i / RINGS;
        if (i === RINGS || j === RADIAL) continue;
        const up = n + RADIAL + 1;
        index.push(n, n + 1, up, n + 1, up + 1, up);
      }
    }
    for (const name of ['position', 'normal']) {
      geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setIndex(index);

    this.body = new THREE.Mesh(geometry, skin);
    this.rings = new THREE.InstancedMesh(ring, sucker, SUCKER_PAIRS * 2);
    this.cups = new THREE.InstancedMesh(cup, hollow, SUCKER_PAIRS * 2);
    this.group = new THREE.Group();
    for (const mesh of [this.body, this.rings, this.cups]) {
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
    this.group.visible = false;

    this.curve = new THREE.CatmullRomCurve3([V(), V()], false, 'centripetal');
    this.curve.arcLengthDivisions = 140;
    this.points = Array.from({ length: RINGS + 1 }, V);
    this.tangents = Array.from({ length: RINGS + 1 }, V);
    this.inners = Array.from({ length: RINGS + 1 }, V);
    this.radii = new Float32Array(RINGS + 1);
    this.dummy = new THREE.Object3D();
    this.a = V();
    this.b = V();
    this.c = V();
  }

  /**
   * control: 样条控制点(底部 → 尖端)
   * back: 朝向镜头的水平方向，吸盘大体朝它
   * focus: 尖端部分环抱/卷向的中心
   * squeeze: 0~1，缠住猎物时把缠绕段拉细，免得把鸭身整个裹没
   */
  shape(control, { back, focus, time, squeeze = 0 }) {
    const { curve, points, tangents, inners, radii, a, b, c, dummy, girth } = this;
    curve.points = control;
    curve.updateArcLengths();

    const position = this.body.geometry.attributes.position;
    const normal = this.body.geometry.attributes.normal;
    for (let i = 0; i <= RINGS; i++) {
      const k = i / RINGS;
      const p = curve.getPointAt(k, points[i]);
      const t = curve.getTangentAt(k, tangents[i]);
      // 底部外扩、顶端收尖，叠加一点肌肉蠕动
      const flare = 1 + 0.4 * Math.max(0, 1 - k / 0.2) ** 2;
      const tip = Math.min(1, 0.2 + (1 - k) / 0.05);
      radii[i] = (0.76 * (1 - k) ** 1.45 + 0.085) * flare * tip * (1 + 0.045 * Math.sin(k * 46 - time * 7)) * girth;
      radii[i] *= 1 - 0.28 * squeeze * THREE.MathUtils.smoothstep(k, 0.42, 0.62);

      // 内侧方向：根部朝镜头，越靠尖端越转向环抱中心；沿长度平滑避免扭麻花
      const wrap = THREE.MathUtils.smoothstep(k, 0.35, 0.68);
      const inner = inners[i].subVectors(focus, p).normalize().multiplyScalar(wrap).addScaledVector(back, 1 - wrap * 0.72);
      if (i) inner.normalize().lerp(inners[i - 1], 0.45);
      inner.addScaledVector(t, -inner.dot(t));
      if (inner.lengthSq() < 1e-4) inner.copy(i ? inners[i - 1] : back);
      inner.normalize();

      b.crossVectors(t, inner);
      for (let j = 0; j <= RADIAL; j++) {
        const angle = (j / RADIAL) * Math.PI * 2;
        const n = i * (RADIAL + 1) + j;
        a.copy(inner).multiplyScalar(Math.cos(angle)).addScaledVector(b, Math.sin(angle));
        normal.setXYZ(n, a.x, a.y, a.z);
        position.setXYZ(n, p.x + a.x * radii[i], p.y + a.y * radii[i], p.z + a.z * radii[i]);
      }
    }
    position.needsUpdate = true;
    normal.needsUpdate = true;

    // 内侧两排吸盘：扁平圆环 + 深色吸盘底
    for (let n = 0; n < SUCKER_PAIRS * 2; n++) {
      const row = n % 2 ? 1 : -1;
      const i = Math.round((0.1 + ((n >> 1) / (SUCKER_PAIRS - 1)) * 0.85 + (n % 2) * 0.018) * RINGS);
      const r = radii[i];
      b.crossVectors(tangents[i], inners[i]);
      c.copy(inners[i]).multiplyScalar(Math.cos(0.46)).addScaledVector(b, Math.sin(0.46) * row);
      const size = r * 0.34 * (1 + 0.09 * Math.sin(time * 8 + n));
      dummy.position.copy(points[i]).addScaledVector(c, r * 0.99);
      dummy.quaternion.setFromUnitVectors(a.set(0, 0, 1), c);
      dummy.scale.set(size, size, size * 0.55);
      dummy.updateMatrix();
      this.rings.setMatrixAt(n, dummy.matrix);
      dummy.position.addScaledVector(c, size * 0.04);
      dummy.updateMatrix();
      this.cups.setMatrixAt(n, dummy.matrix);
    }
    this.rings.instanceMatrix.needsUpdate = true;
    this.cups.instanceMatrix.needsUpdate = true;
  }

  // 触手穿出水面的位置(浪花环套在这里)
  surfacePoint(level, target) {
    const { points } = this;
    for (let i = 1; i <= RINGS; i++) {
      if (points[i].y < level) continue;
      const k = THREE.MathUtils.clamp((level - points[i - 1].y) / (points[i].y - points[i - 1].y || 1), 0, 1);
      target.lerpVectors(points[i - 1], points[i], k);
      return this.radii[i];
    }
    return 0;
  }
}
