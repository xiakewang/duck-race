// 潮玩水上乐园主题：渐变天空穹顶与积木云、奶白泳池石沿、马卡龙丘陵、两岸玩具道具。
// 手机性能约定：同类道具全河道共用一个 InstancedMesh(对象池，随分段滚动复用)；材质只用 Lambert / Phong / Basic，不开阴影贴图。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { gfx } from './gfx.js';

export const SKY = { top: '#58b6f6', middle: '#a8ddff', horizon: '#f6f0e0', rage: '#b86a68' };

const WHITE = '#ffffff';
const color = (hex) => new THREE.Color(hex);

// 给几何体刷顶点色；paint 可以是颜色，也可以按顶点坐标返回颜色
function paint(geometry, fill) {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry;
  const position = geo.attributes.position;
  const colors = new Float32Array(position.count * 3);
  const fixed = typeof fill === 'function' ? null : color(fill);
  for (let i = 0; i < position.count; i += 3) {
    // 整个三角面一个颜色，条纹边缘才干净
    const c = fixed ?? color(fill((position.getX(i) + position.getX(i + 1) + position.getX(i + 2)) / 3, (position.getY(i) + position.getY(i + 1) + position.getY(i + 2)) / 3, (position.getZ(i) + position.getZ(i + 1) + position.getZ(i + 2)) / 3));
    for (let k = 0; k < 3; k++) c.toArray(colors, (i + k) * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

const ball = (r, x, y, z, fill, detail = 1) => {
  const geo = new THREE.IcosahedronGeometry(r, detail);
  // 多面体默认是平面法线，换成球面法线才圆润
  const position = geo.attributes.position;
  const normal = geo.attributes.normal;
  for (let i = 0; i < position.count; i++) normal.setXYZ(i, position.getX(i) / r, position.getY(i) / r, position.getZ(i) / r);
  geo.translate(x, y, z);
  return paint(geo, fill);
};

// 三球棉花糖树
function candyTree(a, b) {
  const trunk = new THREE.CylinderGeometry(0.14, 0.18, 1.5, 6);
  trunk.translate(0, 0.75, 0);
  const detail = gfx.mobile ? 1 : 2;
  return mergeGeometries([paint(trunk, '#fff4e2'), ball(0.95, 0, 1.95, 0, a, detail), ball(0.74, 0.18, 3.0, 0.05, b, detail), ball(0.52, -0.05, 3.85, 0, a, detail)]);
}

// 条纹沙滩伞
function umbrella(stripe) {
  const pole = new THREE.CylinderGeometry(0.07, 0.07, 2.4, 6);
  pole.translate(0, 1.2, 0);
  const top = new THREE.ConeGeometry(1.7, 0.75, 16, 1, true);
  top.translate(0, 2.55, 0);
  const striped = paint(top, (x, y, z) => (Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * 8) % 2 ? WHITE : stripe));
  return mergeGeometries([paint(pole, '#fff4e2'), striped, ball(0.14, 0, 2.98, 0, stripe, 1)]);
}

function beachBall() {
  const geo = new THREE.SphereGeometry(0.8, 18, 12);
  geo.translate(0, 0.8, 0);
  const bands = ['#ff5a6a', WHITE, '#ffd23f', WHITE, '#3ec1f3', WHITE];
  return paint(geo, (x, y, z) => bands[Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * 6) % 6]);
}

// 糖果色圆角短柱
function bollard() {
  const post = new THREE.CylinderGeometry(0.2, 0.22, 0.62, 10);
  post.translate(0, 0.31, 0);
  const cap = new THREE.SphereGeometry(0.2, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  cap.translate(0, 0.62, 0);
  return mergeGeometries([post, cap]);
}

// 沿河串起来的充气浮筒(长度沿 +Z，使用时按间距缩放)
function inflatable() {
  const geo = new THREE.CapsuleGeometry(0.15, 0.78, 2, 8);
  geo.rotateX(Math.PI / 2);
  geo.scale(1, 1, 1 / 1.08);
  return geo;
}

function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gradient = g.createRadialGradient(32, 32, 4, 32, 32, 31);
  gradient.addColorStop(0, 'rgba(40,90,90,0.45)');
  gradient.addColorStop(1, 'rgba(40,90,90,0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// 天空穹顶 + 积木云：只吃相机朝向，永远在最远处；一次绘制
function createSky(tint) {
  const dome = paint(new THREE.SphereGeometry(100, 32, 24), WHITE);
  dome.setAttribute('aCloud', new THREE.Float32BufferAttribute(new Float32Array(dome.attributes.position.count), 1));
  const parts = [dome];
  let seed = 11;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2 + random() * 0.5;
    const height = 13 + random() * 22;
    const size = 2.4 + random() * 2.4;
    const cloud = [[0, 0, 1], [-1.05, -0.2, 0.72], [1.1, -0.18, 0.78], [0.45, 0.42, 0.66], [-0.45, 0.3, 0.6]].map(([x, y, r]) => ball(r * size, x * size, y * size, 0, WHITE, 2));
    const merged = mergeGeometries(cloud);
    merged.scale(1, 0.72, 0.5);
    merged.rotateY(-angle - Math.PI / 2);
    merged.translate(Math.cos(angle) * 82, height, Math.sin(angle) * 82);
    const lit = merged.attributes.position;
    const shade = new Float32Array(lit.count);
    for (let v = 0; v < lit.count; v++) shade[v] = 1 + THREE.MathUtils.clamp((lit.getY(v) - height) / size + 0.5, 0, 1);
    merged.setAttribute('aCloud', new THREE.BufferAttribute(shade, 1));
    parts.push(merged);
  }
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: color(SKY.top) },
      uMiddle: { value: color(SKY.middle) },
      uHorizon: { value: color(SKY.horizon) },
      uRage: { value: color(SKY.rage) },
      uTint: tint
    },
    vertexShader: /* glsl */ `
      attribute float aCloud;
      varying float vCloud;
      varying vec3 vDir;
      void main() {
        vCloud = aCloud;
        vDir = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position.z = gl_Position.w * 0.999;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop, uMiddle, uHorizon, uRage;
      uniform float uTint;
      varying float vCloud;
      varying vec3 vDir;
      void main() {
        float h = normalize(vDir).y;
        vec3 sky = mix(uHorizon, uMiddle, smoothstep(0.01, 0.16, h));
        sky = mix(sky, uTop, smoothstep(0.16, 0.62, h));
        if (vCloud > 0.5) sky = mix(mix(vec3(0.74, 0.84, 0.95), vec3(1.0, 0.99, 0.97), vCloud - 1.0), uHorizon, 0.14);
        gl_FragColor = vec4(mix(sky, uRage, uTint), 1.0);
        #include <colorspace_fragment>
      }
    `,
    depthTest: false,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

// 泳池石沿截面：[离水道边缘的米数, 高度]
const COPING = [[0.36, -0.5], [0.36, 0.78], [0.42, 1.02], [0.58, 1.17], [0.8, 1.23], [1.5, 1.23], [1.74, 1.16], [1.86, 0.98]];
const LAWN = [1.84, 2.8, 4.6, 7, 10, 14, 18, 23]; // 草坡各列离水道边缘的米数
const LIP = 1.23;

// 世界坐标下连续的缓坡起伏
const roll = (x, z) => Math.sin(x * 0.13) * Math.cos(z * 0.11) + Math.sin((x + z) * 0.057 + 1.7);
const blend = (x, z) => THREE.MathUtils.smoothstep(Math.sin(x * 0.071 + 2) + Math.sin(z * 0.083) + 0.5 * Math.sin((x - z) * 0.19), -0.5, 0.9);

export function landHeight(x, z, off) {
  const grow = THREE.MathUtils.smoothstep(off, 2, 11);
  return 1.0 + grow * (0.7 + roll(x, z) * 0.75);
}

// 可复现的随机数：同一分段每次滚回来长得一样
function seeded(seed) {
  let a = (seed + 1) * 2654435761;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MAX_CHUNKS = 10; // 同时常驻的分段上限

export class Waterpark {
  // distanceToRiver(x, z, s)：世界坐标离最近河道中心线的距离
  constructor(parent, track, chunkLength, distanceToRiver) {
    this.track = track;
    this.length = chunkLength;
    this.distance = distanceToRiver;
    this.tint = { value: 0 };
    this.dirty = true;

    const toy = new THREE.MeshLambertMaterial({ vertexColors: true });
    const canopy = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const gloss = new THREE.MeshPhongMaterial({ shininess: 90, specular: 0x666666 });
    this.landMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });

    this.spacing = gfx.mobile ? 3 : 2.4; // 护栏柱距
    this.counts = gfx.mobile ? { tree: 8, umbrella: 3, ball: 2, hill: 8 } : { tree: 12, umbrella: 4, ball: 3, hill: 11 };
    const rail = Math.ceil(chunkLength / this.spacing) * 2;

    const hill = new THREE.SphereGeometry(1, gfx.mobile ? 10 : 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    const shadow = new THREE.PlaneGeometry(2, 2);
    shadow.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false });

    const pool = (geometry, material, perChunk, tinted = false) => {
      const mesh = new THREE.InstancedMesh(geometry, material, perChunk * MAX_CHUNKS);
      mesh.frustumCulled = false;
      mesh.count = 0;
      if (tinted) mesh.setColorAt(0, color(WHITE));
      parent.add(mesh);
      return mesh;
    };
    this.pools = {
      treeA: pool(candyTree('#ff9fc4', '#9fe8c4'), toy, this.counts.tree),
      treeB: pool(candyTree('#8fe0bd', '#ffb7d2'), toy, this.counts.tree),
      umbrellaA: pool(umbrella('#ff5a6a'), canopy, this.counts.umbrella),
      umbrellaB: pool(umbrella('#ffc531'), canopy, this.counts.umbrella),
      ball: pool(beachBall(), toy, this.counts.ball),
      hill: pool(hill, new THREE.MeshLambertMaterial(), this.counts.hill, true),
      shadow: pool(shadow, shadowMat, this.counts.tree + this.counts.umbrella + this.counts.ball),
      post: pool(bollard(), gloss, rail, true),
      tube: pool(inflatable(), gloss, rail, true)
    };

    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshLambertMaterial({ color: '#b3e6bf' }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.frustumCulled = false;
    parent.add(this.ground, createSky(this.tint));
  }

  // 一个分段的地面：两侧石沿 + 起伏草坡，合成一个网格
  land(s0, s1) {
    const positions = [];
    const colors = [];
    const indices = [];
    const v = new THREE.Vector3();
    const along = Math.ceil((s1 - s0) / 1.5);
    const stone = color('#fff5e2');
    const joint = color('#f0ddbd');
    const mint = color('#a6e3bd');
    const cream = color('#ffeab4');
    const tmp = new THREE.Color();
    const strip = (columns, vertex) => {
      for (const side of [-1, 1]) {
        const base = positions.length / 3;
        for (let i = 0; i <= along; i++) {
          const s = s0 + (i / along) * (s1 - s0);
          columns.forEach((column, j) => vertex(s, side, column, j, i));
        }
        const row = columns.length;
        for (let i = 0; i < along; i++) {
          for (let j = 0; j < row - 1; j++) {
            const a = base + i * row + j;
            if (side > 0) indices.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
            else indices.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
          }
        }
      }
    };
    strip(COPING, (s, side, [off, y], j, i) => {
      this.track.toWorld(s, side * (this.track.halfAt(s) + off), v, y);
      positions.push(v.x, v.y, v.z);
      (i % 2 ? stone : joint).toArray(colors, colors.length);
    });
    strip(LAWN, (s, side, off, j) => {
      const half = this.track.halfAt(s);
      this.track.toWorld(s, side * (half + off), v, 0);
      let y = j === 0 ? 0.9 : j === LAWN.length - 1 ? -1.7 : landHeight(v.x, v.z, off);
      // 另一段河道离得更近：落在水里就沉下去
      if (j > 0 && this.distance(v.x, v.z, s) < half + 0.6) y = -0.9;
      positions.push(v.x, y, v.z);
      tmp.copy(mint).lerp(cream, blend(v.x, v.z)).toArray(colors, colors.length);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return new THREE.Mesh(geo, this.landMat);
  }

  // 算好一个分段里所有道具的摆位(存在分段上，滚动时直接拷进对象池)
  plan(index) {
    const random = seeded(index);
    const s0 = index * this.length;
    const lists = Object.fromEntries(Object.keys(this.pools).map((key) => [key, []]));
    const dummy = new THREE.Object3D();
    const add = (key, tint) => {
      dummy.updateMatrix();
      lists[key].push({ matrix: dummy.matrix.clone(), tint });
    };

    // 岸上道具
    const scatter = (count, key, near, far, minScale, maxScale, shadowSize) => {
      for (let i = 0; i < count; i++) {
        const s = s0 + ((i + random()) / count) * this.length;
        const side = (i + index) % 2 ? 1 : -1;
        const off = near + random() * (far - near);
        const half = this.track.halfAt(s);
        this.track.toWorld(s, side * (half + off), dummy.position, 0);
        const scale = minScale + random() * (maxScale - minScale);
        const turn = random() * Math.PI * 2;
        const tilt = key === 'umbrella' ? (random() - 0.5) * 0.28 : 0;
        const name = key === 'ball' ? 'ball' : `${key}${random() < 0.5 ? 'A' : 'B'}`;
        if (this.distance(dummy.position.x, dummy.position.z, s) < half + 2.4) continue;
        const y = landHeight(dummy.position.x, dummy.position.z, off);
        dummy.position.y = y - 0.12;
        dummy.rotation.set(tilt, turn, 0);
        dummy.scale.setScalar(scale);
        add(name);
        dummy.position.y = y + 0.04;
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(shadowSize * scale);
        add('shadow');
      }
    };
    scatter(this.counts.tree, 'tree', 3.4, 17, 0.75, 1.35, 1.25);
    scatter(this.counts.umbrella, 'umbrella', 2.8, 7, 0.85, 1.15, 1.5);
    scatter(this.counts.ball, 'ball', 2.8, 9, 0.6, 1.5, 0.9);

    // 远处圆丘：盖住草坡外沿和地平线
    const hills = ['#a9e4c2', '#c4ecc0', '#ffecbc', '#ffdcc4', '#b9e8d6'];
    for (let i = 0; i < this.counts.hill; i++) {
      const s = s0 + ((i + random()) / this.counts.hill) * this.length;
      const side = i % 2 ? 1 : -1;
      const radius = 7 + random() * 12;
      const off = 17 + radius * 0.7 + random() * 34;
      this.track.toWorld(s, side * (this.track.halfWidth + off), dummy.position, -1.7);
      const height = radius * (0.35 + random() * 0.3);
      const turn = random() * Math.PI;
      if (this.distance(dummy.position.x, dummy.position.z, s) < this.track.halfWidth + radius + 5) continue;
      dummy.rotation.set(0, turn, 0);
      dummy.scale.set(radius, height, radius);
      add('hill', color(hills[Math.floor(random() * hills.length)]));
    }

    // 护栏：短柱 + 红白(左)/蓝白(右)充气浮筒
    const per = Math.ceil(this.length / this.spacing);
    const gap = this.length / per;
    const candy = ['#ff7fa8', '#ffd23f', '#5fd6b0', '#59c4ff'];
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const end = Math.min(this.track.length, s0 + this.length);
    for (const side of [-1, 1]) {
      const at = (s, out, y) => this.track.toWorld(s, side * (this.track.halfAt(s) + 0.95), out, y);
      for (let i = 0; i < per; i++) {
        const s = s0 + i * gap;
        if (s >= end) break;
        const serial = index * per + i;
        at(s, dummy.position, LIP - 0.02);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        add('post', color(candy[serial % candy.length]));
        at(s, a, LIP + 0.44);
        at(s + gap, b, LIP + 0.44);
        dummy.position.addVectors(a, b).multiplyScalar(0.5);
        dummy.scale.set(1, 1, a.distanceTo(b));
        dummy.lookAt(b);
        add('tube', color(serial % 2 ? WHITE : side < 0 ? '#ff4d5e' : '#2fa8f5'));
      }
    }
    return lists;
  }

  // 分段增减后把当前常驻分段的摆位写进对象池
  flush(chunks) {
    if (!this.dirty) return;
    this.dirty = false;
    for (const [key, mesh] of Object.entries(this.pools)) {
      let n = 0;
      for (const chunk of chunks.values()) {
        for (const item of chunk.props[key]) {
          if (n >= mesh.instanceMatrix.count) break;
          mesh.setMatrixAt(n, item.matrix);
          if (item.tint) mesh.setColorAt(n, item.tint);
          n++;
        }
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  follow(position) {
    this.ground.position.set(position.x, -1.72, position.z);
  }
}

// 换主题/重建时彻底释放：几何体、材质、贴图
export function disposeTree(root) {
  const textures = new Set();
  const materials = new Set();
  root.traverse((object) => {
    object.geometry?.dispose();
    if (object.isInstancedMesh) object.dispose();
    for (const material of [object.material].flat()) if (material) materials.add(material);
  });
  for (const material of materials) {
    for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    material.dispose();
  }
  for (const texture of textures) texture.dispose();
}

// 拱门：条纹立柱 + 横梁；flags 时挂彩色三角旗
export function archGeometry(halfWidth, flags) {
  const parts = [];
  const candy = ['#ff5a6a', '#ffd23f', '#3ec1f3', '#5fd6b0', '#ff8fc0'];
  for (const side of [-1, 1]) {
    const post = new THREE.CylinderGeometry(0.34, 0.4, 10, 14, 14);
    post.translate(side * halfWidth, 4.2, 0);
    parts.push(paint(post, (x, y) => (Math.floor((y + 1) / 0.72) % 2 ? WHITE : side < 0 ? '#ff5a6a' : '#2fa8f5')));
    parts.push(ball(0.55, side * halfWidth, 9.45, 0, '#ffd23f', 2));
  }
  for (const y of [6.15, 9.05]) {
    const beam = new THREE.CapsuleGeometry(0.19, halfWidth * 2, 3, 8);
    beam.rotateZ(Math.PI / 2);
    beam.translate(0, y, 0);
    parts.push(paint(beam, '#fff4e2'));
  }
  if (flags) {
    // 两道下垂的三角旗串
    for (const [top, sag] of [[5.9, 0.75], [10.4, 0.5]]) {
      const count = Math.round(halfWidth * 2.2);
      const at = (k) => [-halfWidth + k * halfWidth * 2, top - Math.sin(k * Math.PI) * sag];
      for (let i = 0; i < count; i++) {
        const [x0, y0] = at((i + 0.08) / count);
        const [x1, y1] = at((i + 0.92) / count);
        const flag = new THREE.BufferGeometry();
        flag.setAttribute('position', new THREE.Float32BufferAttribute([x0, y0, 0, x1, y1, 0, (x0 + x1) / 2, (y0 + y1) / 2 - 0.75, 0], 3));
        flag.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
        flag.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
        parts.push(paint(flag, candy[i % candy.length]));
      }
    }
  }
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}
