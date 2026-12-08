// 紫色雷霆：0.2 秒预警蓄力 → 三层立体雷柱(白紫内芯/紫色电体/叠加电晕)+螺旋电弧+分叉
// → 强闪光、双层电圈、鸭身残余电弧。几何与材质按对象池预分配，运行中只改顶点
import * as THREE from 'three';
import { RACE } from './config.js';

const POOL = 8;
const WARN = 0.2;          // 落雷前兆
const BOLT = 0.5;          // 雷柱持续
const RESIDUE = 1.0;       // 鸭身残余电弧
const LIFE = WARN + RESIDUE + 0.15;
const HEIGHT = 15;
const TRUNK = 16;          // 主干折点数
const SPIRALS = 2, SPIRAL = 34;
const FORKS = 5, FORK = 6;
const GROUND = 5, GROUND_PTS = 6;
const WRAPS = 3, WRAP = 12;
const TAU = Math.PI * 2;

// 固定拓扑的管线束：每股点数和边数不变，更新时只写顶点
function tubes(layout) {
  let vertices = 0;
  const index = [];
  const strands = layout.map(([points, sides]) => {
    const strand = { points, sides, start: vertices, path: Array.from({ length: points }, () => new THREE.Vector3()) };
    for (let i = 0; i < points - 1; i++) {
      for (let k = 0; k < sides; k++) {
        const a = vertices + i * sides + k;
        const b = vertices + i * sides + ((k + 1) % sides);
        index.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
    vertices += points * sides;
    return strand;
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setIndex(index);
  return { geometry, strands };
}

const tangent = new THREE.Vector3();
const side = new THREE.Vector3();
const up = new THREE.Vector3();

// 把一股折线写成管子，radius(k) 给出沿线粗细(0 即隐藏)
function write(geometry, strand, radius) {
  const { path, sides, start, points } = strand;
  const attribute = geometry.attributes.position;
  const array = attribute.array;
  let n = start * 3;
  for (let i = 0; i < points; i++) {
    tangent.subVectors(path[Math.min(points - 1, i + 1)], path[Math.max(0, i - 1)]).normalize();
    side.set(Math.abs(tangent.y) > 0.9 ? 1 : 0, Math.abs(tangent.y) > 0.9 ? 0 : 1, 0).cross(tangent).normalize();
    up.crossVectors(tangent, side);
    const r = radius(i / (points - 1));
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * TAU;
      const c = Math.cos(a) * r;
      const s = Math.sin(a) * r;
      array[n++] = path[i].x + side.x * c + up.x * s;
      array[n++] = path[i].y + side.y * c + up.y * s;
      array[n++] = path[i].z + side.z * c + up.z * s;
    }
  }
  attribute.needsUpdate = true;
}

const jitter = (amount) => (Math.random() - 0.5) * amount;

function flashTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d');
  const glow = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.22, 'rgba(245,230,255,0.95)');
  glow.addColorStop(0.55, 'rgba(168,85,247,0.55)');
  glow.addColorStop(1, 'rgba(147,51,234,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const flat = (color, extra = {}) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, ...extra });

// 边缘带锯齿的电圈
function jaggedRing() {
  const ring = new THREE.RingGeometry(0.8, 1, 48, 1);
  const position = ring.attributes.position;
  const bumps = Array.from({ length: 48 }, () => 1 + jitter(0.3));
  for (let i = 0; i < position.count; i++) {
    const k = bumps[(i % 49) % 48];
    position.setXY(i, position.getX(i) * k, position.getY(i) * k);
  }
  return ring.rotateX(-Math.PI / 2);
}

export class LightningFx {
  constructor(scene) {
    const texture = flashTexture();
    const ring = jaggedRing();
    const disc = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2);
    const arcLayout = [
      ...Array(SPIRALS).fill([SPIRAL, 3]), ...Array(FORKS).fill([FORK, 3]),
      ...Array(GROUND).fill([GROUND_PTS, 3]), ...Array(WRAPS).fill([WRAP, 3])
    ];

    this.strikes = Array.from({ length: POOL }, () => {
      const group = new THREE.Group();
      group.visible = false;
      // 主雷柱三层套管共用一条折线
      const trunks = [
        { color: '#f5e6ff', width: 1, order: 9, extra: {} },
        { color: '#9333ea', width: 2.5, order: 8, extra: { opacity: 0.62 } },
        { color: '#a855f7', width: 4.8, order: 7, extra: { opacity: 0.45, blending: THREE.AdditiveBlending } }
      ].map(({ color, width, order, extra }) => {
        const { geometry, strands } = tubes([[TRUNK, 6]]);
        const mesh = new THREE.Mesh(geometry, flat(color, extra));
        mesh.renderOrder = order;
        return { mesh, strand: strands[0], width, opacity: extra.opacity ?? 1 };
      });
      const bundle = tubes(arcLayout);
      const arcs = new THREE.Mesh(bundle.geometry, flat('#b45cff'));
      arcs.renderOrder = 10;
      const flash = new THREE.Sprite(new THREE.SpriteMaterial({
        map: texture, transparent: true, depthWrite: false, depthTest: false, toneMapped: false
      }));
      flash.renderOrder = 11;
      const scorch = new THREE.Mesh(disc, flat('#1e0838'));
      const halo = new THREE.Mesh(ring, flat('#9333ea'));
      const wave = new THREE.Mesh(ring, flat('#e9d5ff'));
      for (const mesh of [...trunks.map((t) => t.mesh), arcs, flash, scorch, halo, wave]) {
        mesh.frustumCulled = false;
        group.add(mesh);
      }
      scene.add(group);
      let n = 0;
      const take = (count) => bundle.strands.slice(n, (n += count));
      return {
        group, trunks, arcs, flash, scorch, halo, wave,
        spirals: take(SPIRALS), forks: take(FORKS), ground: take(GROUND), wraps: take(WRAPS),
        duck: null, age: LIFE, frame: -1, hit: true, onHit: null
      };
    });
  }

  // 同一只鸭再次中招就地重来，否则取空闲位(满了顶掉最老的)
  strike(duck, onHit) {
    const bolt = this.strikes.find((b) => b.group.visible && b.duck === duck)
      ?? this.strikes.find((b) => !b.group.visible)
      ?? this.strikes.reduce((a, b) => (b.age > a.age ? b : a));
    Object.assign(bolt, { duck, onHit, age: 0, frame: -1, hit: false });
    bolt.group.visible = true;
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
      if (!bolt.hit && bolt.age >= WARN) {
        bolt.hit = true;
        bolt.frame = -1;
        bolt.onHit?.(bolt.duck);
      }
      if (bolt.age >= LIFE) bolt.group.visible = false;
      else this.#pose(bolt);
    }
  }

  #pose(bolt) {
    const { age, duck, group, trunks, arcs, flash, scorch, halo, wave } = bolt;
    group.position.copy(duck.position);
    const floor = (duck.waterY ?? duck.position.y) - duck.position.y + 0.16;
    const since = age - WARN; // 负数 = 预警阶段
    const striking = since >= 0 && since < BOLT;
    // 高频抖动：每 1/30 秒重排一次折线
    const frame = Math.floor(age * 30);
    if (frame !== bolt.frame) {
      bolt.frame = frame;
      this.#shape(bolt, since, floor, (duck.size || 1) * RACE.visualScale);
    }

    const blink = since < BOLT * 0.6 || frame % 2 === 0 ? 1 : 0.3;
    const fade = since < BOLT * 0.6 ? 1 : Math.max(0, (BOLT - since) / (BOLT * 0.4));
    for (const trunk of trunks) {
      trunk.mesh.visible = striking;
      trunk.mesh.material.opacity = trunk.opacity * blink * (0.35 + 0.65 * fade);
    }
    arcs.material.opacity = since < RESIDUE - 0.25 ? 1 : Math.max(0, (RESIDUE - since) * 4);

    const burst = since < 0 ? 0 : Math.max(0, 1 - since / 0.3);
    flash.visible = burst > 0;
    flash.position.y = 0.9;
    flash.scale.setScalar(4.5 + 4.5 * Math.min(1, since / 0.07));
    flash.material.opacity = burst;

    scorch.visible = since >= 0;
    scorch.position.y = floor - 0.05;
    scorch.scale.setScalar(1.8);
    scorch.material.opacity = Math.max(0, 0.55 * (1 - since / RESIDUE));

    halo.position.y = wave.position.y = floor;
    if (since < 0) {
      // 预警圈快速收缩
      const k = age / WARN;
      halo.visible = wave.visible = true;
      halo.scale.setScalar(4.2 - 3.3 * k);
      wave.scale.setScalar(2.7 - 2.1 * k);
      halo.material.opacity = wave.material.opacity = 0.35 + 0.65 * k;
      halo.rotation.y = -age * 14;
      wave.rotation.y = age * 18;
      return;
    }
    for (const [mesh, delay, reach] of [[halo, 0, 6.5], [wave, 0.14, 4.6]]) {
      const k = Math.min(1, Math.max(0, since - delay) / 0.6);
      mesh.visible = k > 0 && k < 1;
      mesh.scale.setScalar(0.6 + reach * Math.sqrt(k));
      mesh.rotation.y = age * 5;
      mesh.material.opacity = 1 - k * k;
    }
  }

  #shape(bolt, since, floor, size) {
    const { trunks, arcs, spirals, forks, ground, wraps } = bolt;
    const striking = since >= 0 && since < BOLT;
    const hide = () => 0;
    const trunk = trunks[0].strand.path;
    if (striking) {
      trunk.forEach((p, i) => {
        const k = i / (TRUNK - 1); // 0 水面 → 1 云端
        const sway = i === 0 ? 0 : 0.95;
        p.set(jitter(sway), floor + k * (HEIGHT - floor), jitter(sway));
      });
      // 云端粗、水面细
      for (const { mesh, strand, width } of trunks) {
        strand.path.forEach((p, i) => p.copy(trunk[i]));
        write(mesh.geometry, strand, (k) => (0.055 + 0.1 * k) * width);
      }
    }

    // 螺旋缠绕电弧
    spirals.forEach((strand, n) => {
      if (striking) {
        strand.path.forEach((p, i) => {
          const k = i / (SPIRAL - 1);
          const at = k * (TRUNK - 1);
          const low = Math.floor(at);
          p.lerpVectors(trunk[low], trunk[Math.min(TRUNK - 1, low + 1)], at - low);
          const a = k * TAU * 5 + (n * TAU) / SPIRALS - since * 30;
          const r = 0.55 + jitter(0.2);
          p.x += Math.cos(a) * r;
          p.z += Math.sin(a) * r;
        });
      }
      write(arcs.geometry, strand, striking ? () => 0.035 : hide);
    });

    // 四周劈开的支流
    forks.forEach((strand, n) => {
      if (striking) {
        const from = trunk[2 + Math.floor(Math.random() * (TRUNK - 5))];
        const angle = (n / FORKS) * TAU + jitter(1.4);
        strand.path[0].copy(from);
        for (let i = 1; i < FORK; i++) {
          const prev = strand.path[i - 1];
          strand.path[i].set(
            prev.x + Math.cos(angle) * 0.55 + jitter(0.7),
            Math.max(floor, prev.y - 0.4 + jitter(0.8)),
            prev.z + Math.sin(angle) * 0.55 + jitter(0.7)
          );
        }
      }
      write(arcs.geometry, strand, striking ? (k) => 0.075 * (1 - k) + 0.006 : hide);
    });

    // 水面跳动电弧：预警时向脚下聚拢，命中后向外窜一小会
    const crawling = since < 0.25;
    ground.forEach((strand, n) => {
      if (crawling) {
        const angle = (n / GROUND) * TAU + jitter(1);
        const reach = since < 0 ? 2.8 - 1.6 * ((since + WARN) / WARN) : 2.4 + since * 8;
        strand.path.forEach((p, i) => {
          const r = 0.35 + (reach * i) / (GROUND_PTS - 1);
          p.set(Math.cos(angle) * r + jitter(0.45), floor + Math.abs(jitter(0.5)), Math.sin(angle) * r + jitter(0.45));
        });
      }
      write(arcs.geometry, strand, crawling ? (k) => 0.05 * (1 - k) + 0.012 : hide);
    });

    // 鸭身残余电弧
    const clinging = since >= 0 && since < RESIDUE;
    wraps.forEach((strand, n) => {
      if (clinging) {
        const tilt = jitter(1.6);
        const start = Math.random() * TAU;
        const height = (0.25 + (n / WRAPS) * 0.8) * size;
        strand.path.forEach((p, i) => {
          const a = start + (i / (WRAP - 1)) * TAU * 0.75;
          const r = (0.78 - n * 0.13 + jitter(0.22)) * size;
          p.set(Math.cos(a) * r, height + Math.sin(a - start) * tilt * 0.3 * size + jitter(0.16), Math.sin(a) * r);
        });
      }
      write(arcs.geometry, strand, clinging ? (k) => 0.034 * Math.sin(Math.PI * k) + 0.006 : hide);
    });
  }
}
