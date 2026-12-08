// 紫色雷霆：0.2 秒预警 → 中点位移生成的锯齿主雷 + 树枝分叉 → 水面横向电弧与扩散电圈 → 鸭身残余电弧
// 所有电弧都是朝向镜头展开的丝带(顶点着色器里按屏幕走向挤出，折角锐利)，一道雷只画 3 次；按对象池复用
import * as THREE from 'three';
import { RACE } from './config.js';

const POOL = 8;
const WARN = 0.2;          // 落雷前兆
const BOLT = 0.35;         // 雷柱持续
const RESIDUE = 0.9;       // 鸭身残余电弧
const LIFE = WARN + RESIDUE + 0.05;
const HEIGHT = 17;
const TAU = Math.PI * 2;
const FLICKER = [1, 1, 0.3, 1, 0.65, 1, 0.15, 0.9, 0.4, 1, 0.25, 0.8];

// 每股的点数(中点位移要求 2^n+1)与股数
const LAYOUT = { trunk: [65, 1], fork: [17, 6], twig: [9, 5], ground: [17, 6], ring: [45, 3], wrap: [17, 3] };

const rand = (amount) => (Math.random() - 0.5) * 2 * amount;

// 中点位移：对 [起, 终] 反复取中点并横向抖开，振幅逐级衰减。flat 为贴水面(不上下抖)
function displace(out, from, to, amplitude, decay = 0.56, flat = false) {
  const last = out.length - 1;
  out[0].copy(from);
  out[last].copy(to);
  for (let step = last; step > 1; step >>= 1, amplitude *= decay) {
    const half = step >> 1;
    for (let i = half; i < last; i += step) {
      out[i].addVectors(out[i - half], out[i + half]).multiplyScalar(0.5);
      out[i].x += rand(amplitude);
      out[i].z += rand(amplitude);
      out[i].y += flat ? Math.abs(rand(amplitude * 0.12)) : rand(amplitude * 0.35);
    }
  }
}

const VERTEX = /* glsl */ `
  attribute vec3 aPrev;
  attribute vec3 aNext;
  attribute float aSide;
  attribute vec2 aShape; // x 半宽, y 透明度
  varying float vSide;
  varying float vAlpha;
  void main() {
    vec4 here = modelViewMatrix * vec4(position, 1.0);
    vec4 prev = modelViewMatrix * vec4(aPrev, 1.0);
    vec4 next = modelViewMatrix * vec4(aNext, 1.0);
    vec2 s = here.xy / max(0.1, -here.z);
    vec2 a = s - prev.xy / max(0.1, -prev.z);
    vec2 b = next.xy / max(0.1, -next.z) - s;
    a = length(a) > 1e-6 ? normalize(a) : normalize(b + vec2(1e-6));
    b = length(b) > 1e-6 ? normalize(b) : a;
    vec2 along = length(a + b) > 1e-3 ? normalize(a + b) : a;
    vec2 normal = vec2(-along.y, along.x);
    float miter = 1.0 / max(0.5, abs(dot(normal, vec2(-a.y, a.x))));
    here.xy += normal * aSide * aShape.x * miter;
    vSide = aSide;
    vAlpha = aShape.y;
    gl_Position = projectionMatrix * here;
  }`;

// 垫底层：半透明深紫，让电光在浅色天空和水面上也立得住
const UNDERLAY = /* glsl */ `
  uniform float uAlpha;
  varying float vSide;
  varying float vAlpha;
  void main() {
    float d = abs(vSide);
    float body = pow(1.0 - d, 1.15);
    gl_FragColor = vec4(0.3, 0.02, 0.62, min(0.92, body * 1.25) * vAlpha * uAlpha);
  }`;

// 发光层(叠加)：细锐白芯 → 浅紫 #D8B4FE → 电光紫 #9333EA → 全透明
const GLOW = /* glsl */ `
  uniform float uAlpha;
  varying float vSide;
  varying float vAlpha;
  void main() {
    float d = abs(vSide);
    float core = 1.0 - smoothstep(0.08, 0.13, d);
    vec3 color = mix(vec3(0.847, 0.706, 0.996), vec3(0.576, 0.2, 0.918), smoothstep(0.1, 0.36, d));
    float halo = pow(1.0 - d, 2.0);
    color = mix(color, vec3(1.0), core);
    gl_FragColor = vec4(color, max(core, halo * 0.85) * vAlpha * uAlpha);
  }`;

function ribbonGeometry() {
  const strands = {};
  const index = [];
  const sides = [];
  let vertices = 0;
  for (const [name, [points, count]] of Object.entries(LAYOUT)) {
    strands[name] = Array.from({ length: count }, () => {
      const strand = { start: vertices, path: Array.from({ length: points }, () => new THREE.Vector3()), base: null };
      strand.base = strand.path.map((p) => p.clone());
      for (let i = 0; i < points; i++) {
        sides.push(-1, 1);
        if (i === points - 1) continue;
        const a = vertices + i * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      vertices += points * 2;
      return strand;
    });
  }
  const geometry = new THREE.BufferGeometry();
  const dynamic = (size) => new THREE.BufferAttribute(new Float32Array(vertices * size), size).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', dynamic(3));
  geometry.setAttribute('aPrev', dynamic(3));
  geometry.setAttribute('aNext', dynamic(3));
  geometry.setAttribute('aShape', dynamic(2));
  geometry.setAttribute('aSide', new THREE.Float32BufferAttribute(sides, 1));
  geometry.setIndex(index);
  return { geometry, strands };
}

// 写入一股丝带；width(k) 给半宽，0 即不可见
function write(geometry, strand, width, alpha) {
  const { path, start } = strand;
  const { position, aPrev, aNext, aShape } = geometry.attributes;
  const last = path.length - 1;
  for (let i = 0; i <= last; i++) {
    const half = alpha > 0 ? width(i / last) : 0;
    const p = path[i];
    const a = path[Math.max(0, i - 1)];
    const b = path[Math.min(last, i + 1)];
    for (let v = start + i * 2, n = v + 2; v < n; v++) {
      position.setXYZ(v, p.x, p.y, p.z);
      aPrev.setXYZ(v, a.x, a.y, a.z);
      aNext.setXYZ(v, b.x, b.y, b.z);
      aShape.setXY(v, half, alpha);
    }
  }
}

function flashTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d');
  const glow = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.16, 'rgba(255,255,255,0.95)');
  glow.addColorStop(0.36, 'rgba(216,180,254,0.75)');
  glow.addColorStop(0.65, 'rgba(147,51,234,0.35)');
  glow.addColorStop(1, 'rgba(147,51,234,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, 128, 128);
  // 四道锐利的放射芒
  g.fillStyle = 'rgba(255,255,255,0.9)';
  for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    g.beginPath();
    g.moveTo(64 + dx * 63, 64 + dy * 63);
    g.lineTo(64 + dy * 3, 64 - dx * 3);
    g.lineTo(64 - dy * 3, 64 + dx * 3);
    g.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const from = new THREE.Vector3();
const to = new THREE.Vector3();

export class LightningFx {
  constructor(scene) {
    const texture = flashTexture();
    this.strikes = Array.from({ length: POOL }, () => {
      const group = new THREE.Group();
      group.visible = false;
      const { geometry, strands } = ribbonGeometry();
      const uniforms = { uAlpha: { value: 1 } };
      const layer = (fragmentShader, blending, order) => {
        const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
          uniforms, vertexShader: VERTEX, fragmentShader, blending, transparent: true, depthWrite: false, side: THREE.DoubleSide
        }));
        mesh.renderOrder = order;
        mesh.frustumCulled = false;
        group.add(mesh);
      };
      layer(UNDERLAY, THREE.NormalBlending, 8);
      layer(GLOW, THREE.AdditiveBlending, 9);
      const flash = new THREE.Sprite(new THREE.SpriteMaterial({
        map: texture, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false
      }));
      flash.renderOrder = 10;
      flash.frustumCulled = false;
      group.add(flash);
      scene.add(group);
      return { group, geometry, strands, uniforms, flash, duck: null, age: LIFE, frame: 0, hit: true, onHit: null };
    });
  }

  // 同一只鸭再次中招就地重来，否则取空闲位(满了顶掉最老的)
  strike(duck, onHit) {
    const bolt = this.strikes.find((b) => b.group.visible && b.duck === duck)
      ?? this.strikes.find((b) => !b.group.visible)
      ?? this.strikes.reduce((a, b) => (b.age > a.age ? b : a));
    Object.assign(bolt, { duck, onHit, age: 0, frame: 0, hit: false });
    bolt.group.visible = true;
    this.#plan(bolt);
    this.#pose(bolt);
  }

  reset() {
    for (const bolt of this.strikes) {
      bolt.group.visible = false;
      bolt.age = LIFE;
      bolt.onHit = null;
    }
  }

  update(dt) {
    for (const bolt of this.strikes) {
      if (!bolt.group.visible) continue;
      bolt.age += dt;
      bolt.frame++;
      if (!bolt.hit && bolt.age >= WARN) {
        bolt.hit = true;
        bolt.frame = 0;
        bolt.onHit?.(bolt.duck);
      }
      if (bolt.age >= LIFE) bolt.group.visible = false;
      else this.#pose(bolt);
    }
  }

  // 每次落雷生成一棵固定的“电树”，持续期间只在它上面抽搐
  #plan(bolt) {
    const { trunk, fork, twig } = bolt.strands;
    const duck = bolt.duck;
    const floor = (duck.waterY ?? duck.position.y) - duck.position.y + 0.25;
    bolt.floor = floor;
    from.set(rand(2.5), HEIGHT, rand(2.5));
    to.set(0, floor, 0);
    displace(trunk[0].base, from, to, 2.1, 0.58);
    const forks = 4 + Math.floor(Math.random() * 3);
    fork.forEach((strand, n) => {
      strand.on = n < forks;
      // 从主干中上段的拐点劈出，斜向下撕开
      const root = trunk[0].base[6 + Math.floor(((n + Math.random()) / fork.length) * 46)];
      const angle = (n / forks) * TAU + rand(0.7);
      const reach = 2 + Math.random() * 2.8;
      from.copy(root);
      to.set(root.x + Math.cos(angle) * reach, Math.max(floor, root.y - 1.4 - Math.random() * 2.6), root.z + Math.sin(angle) * reach);
      displace(strand.base, from, to, reach * 0.26);
    });
    twig.forEach((strand, n) => {
      const parent = fork[n % forks].base;
      const root = parent[4 + Math.floor(Math.random() * 9)];
      from.copy(root);
      to.set(root.x + rand(1.5), Math.max(floor, root.y - Math.random() * 1.6), root.z + rand(1.5));
      displace(strand.base, from, to, 0.35);
    });
  }

  #pose(bolt) {
    const { age, duck, group, uniforms, flash, frame } = bolt;
    group.position.copy(duck.position);
    const since = age - WARN; // 负数 = 预警阶段
    // 每隔 2 帧重新抽搐一次并换一档亮度
    if (frame % 2 === 0) this.#shape(bolt, since, (duck.size || 1) * RACE.visualScale);
    uniforms.uAlpha.value = since >= 0 && since < BOLT ? FLICKER[(frame >> 1) % FLICKER.length] : 1;

    const burst = since < 0 ? 0 : Math.max(0, 1 - since / 0.2);
    flash.visible = burst > 0;
    flash.position.y = 0.8;
    flash.scale.setScalar(2.6 + 2.8 * Math.min(1, since / 0.05));
    flash.material.opacity = burst * (frame % 4 < 2 ? 1 : 0.7);
  }

  #shape(bolt, since, size) {
    const { geometry, strands, floor } = bolt;
    const striking = since >= 0 && since < BOLT;
    const tail = since < BOLT * 0.6 ? 1 : Math.max(0, (BOLT - since) / (BOLT * 0.4));
    // 在固定骨架上抖动顶点；两端钉住
    const twitch = (strand, amount) => strand.path.forEach((p, i) => {
      p.copy(strand.base[i]);
      if (i > 0 && i < strand.path.length - 1) {
        p.x += rand(amount);
        p.y += rand(amount * 0.5);
        p.z += rand(amount);
      }
    });

    const trunk = strands.trunk[0];
    twitch(trunk, 0.14);
    write(geometry, trunk, (k) => 1.8 - 0.9 * k, striking ? 0.3 + 0.7 * tail : 0);
    for (const strand of strands.fork) {
      twitch(strand, 0.16);
      write(geometry, strand, (k) => 0.85 * (1 - k), striking && strand.on ? tail : 0);
    }
    for (const strand of strands.twig) {
      twitch(strand, 0.1);
      write(geometry, strand, (k) => 0.38 * (1 - k), striking ? tail : 0);
    }

    // 水面横向电弧：预警时从外向脚下收拢，劈中瞬间向四周窜开
    const crawling = since < 0.4;
    strands.ground.forEach((strand, n) => {
      if (crawling) {
        const angle = (n / strands.ground.length) * TAU + rand(0.35);
        const reach = since < 0 ? 3.2 - 2 * ((since + WARN) / WARN) : 2 + 4.2 * Math.min(1, since / 0.16);
        from.set(Math.cos(angle) * 0.3, floor, Math.sin(angle) * 0.3);
        to.set(Math.cos(angle) * reach, floor, Math.sin(angle) * reach);
        displace(strand.path, from, to, reach * 0.17, 0.6, true);
      }
      const alpha = since < 0 ? 0.8 : Math.max(0, 1 - since / 0.4);
      write(geometry, strand, (k) => (since < 0 ? 0.26 : 0.52) * (1 - k), crawling ? alpha : 0);
    });

    // 电流波纹圈：预警时一圈快速收缩，劈中后三圈接连扩散
    strands.ring.forEach((strand, n) => {
      let radius = 0;
      let alpha = 0;
      if (since < 0) {
        radius = 4 - 3 * ((since + WARN) / WARN);
        alpha = n === 0 ? 0.9 : 0;
      } else {
        const k = (since - n * 0.09) / 0.45;
        if (k > 0 && k < 1) {
          radius = 0.7 + (6.4 - n * 1.1) * Math.sqrt(k);
          alpha = 1 - k * k;
        }
      }
      if (alpha > 0) {
        const last = strand.path.length - 1;
        strand.path.forEach((p, i) => {
          const a = ((i % last) / last) * TAU;
          const r = radius * (1 + (i % 2 ? 0.07 : -0.07) + rand(0.05));
          p.set(Math.cos(a) * r, floor, Math.sin(a) * r);
        });
        strand.path[last].copy(strand.path[0]);
      }
      write(geometry, strand, () => 0.36, alpha);
    });

    // 鸭身残余电弧
    const clinging = since >= BOLT * 0.5 && since < RESIDUE;
    strands.wrap.forEach((strand, n) => {
      if (clinging) {
        const a = Math.random() * TAU;
        const b = a + 1.8 + Math.random() * 1.6;
        const r = 0.72 * size;
        from.set(Math.cos(a) * r, (0.2 + n * 0.35 + Math.random() * 0.2) * size, Math.sin(a) * r);
        to.set(Math.cos(b) * r, (0.2 + Math.random() * 1.1) * size, Math.sin(b) * r);
        displace(strand.path, from, to, 0.42 * size, 0.6);
      }
      const alpha = Math.min(1, (RESIDUE - since) * 3);
      write(geometry, strand, (k) => 0.24 * Math.sin(Math.PI * k) + 0.03, clinging ? alpha : 0);
    });

    for (const name of ['position', 'aPrev', 'aNext', 'aShape']) geometry.attributes[name].needsUpdate = true;
  }
}
