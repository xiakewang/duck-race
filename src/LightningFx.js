// 落雷：锯齿主光柱(电光蓝外层 + 亮白内芯)带分叉电弧，命中处强闪光、水面焦痕与电圈扩散
import * as THREE from 'three';

const POOL = 4;
const LIFE = 1.1;      // 焦痕与电圈的总时长
const BOLT = 0.6;      // 光柱持续时间
const HEIGHT = 15;
const SEGMENTS = 11;   // 主干折段数
const FORKS = 4;
const FORK_STEPS = 4;
const QUADS = (SEGMENTS + FORKS * FORK_STEPS) * 2; // 每段两片交叉面，任何视角都有宽度

// 按帧号确定的伪随机：同一帧内两层光柱走同一条折线
const noise = (seed) => {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return (x - Math.floor(x)) - 0.5;
};

function flashTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d');
  const glow = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.25, 'rgba(200,235,255,0.95)');
  glow.addColorStop(0.6, 'rgba(60,150,255,0.45)');
  glow.addColorStop(1, 'rgba(40,110,255,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const flat = (color, extra = {}) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, ...extra });

export class LightningFx {
  constructor(scene) {
    const texture = flashTexture();
    const ribbon = () => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(QUADS * 18), 3).setUsage(THREE.DynamicDrawUsage));
      return geometry;
    };
    // 电圈：边缘带锯齿的圆环
    const ring = new THREE.RingGeometry(0.82, 1, 48, 1);
    const position = ring.attributes.position;
    for (let i = 0; i < position.count; i++) {
      const k = 1 + noise((i % 49) % 48 + 3) * 0.28;
      position.setXY(i, position.getX(i) * k, position.getY(i) * k);
    }
    ring.rotateX(-Math.PI / 2);
    const disc = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2);

    this.strikes = Array.from({ length: POOL }, () => {
      const group = new THREE.Group();
      group.visible = false;
      const outer = new THREE.Mesh(ribbon(), flat('#1f7bff', { opacity: 0.85 }));
      const inner = new THREE.Mesh(ribbon(), flat('#f4fbff'));
      outer.renderOrder = 7;
      inner.renderOrder = 8;
      const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, depthTest: false, toneMapped: false }));
      flash.renderOrder = 9;
      const scorch = new THREE.Mesh(disc, flat('#0a1030'));
      const halo = new THREE.Mesh(ring, flat('#7fd4ff'));
      const wave = new THREE.Mesh(ring, flat('#ffffff'));
      for (const mesh of [outer, inner, flash, scorch, halo, wave]) {
        mesh.frustumCulled = false;
        group.add(mesh);
      }
      scene.add(group);
      return { group, outer, inner, flash, scorch, halo, wave, duck: null, age: LIFE, seed: 0, frame: -1 };
    });
    this.next = 0;
  }

  strike(duck) {
    const bolt = this.strikes[this.next++ % POOL];
    Object.assign(bolt, { duck, age: 0, seed: Math.random() * 1000, frame: -1 });
    bolt.group.visible = true;
  }

  reset() {
    for (const bolt of this.strikes) {
      bolt.group.visible = false;
      bolt.age = LIFE;
    }
  }

  update(dt) {
    for (const bolt of this.strikes) {
      if (!bolt.group.visible) continue;
      if ((bolt.age += dt) >= LIFE) {
        bolt.group.visible = false;
        continue;
      }
      const { age, duck } = bolt;
      const { x, y, z } = duck.position;
      const water = duck.waterY ?? y;
      const striking = age < BOLT;
      bolt.outer.visible = bolt.inner.visible = striking;
      if (striking) {
        // 每 1/20 秒换一组折线，末段闪两下后熄灭
        const frame = Math.floor(age * 20);
        if (frame !== bolt.frame) {
          bolt.frame = frame;
          this.#shape(bolt, bolt.seed + frame * 17.3);
        }
        bolt.outer.position.set(x, y + 0.9, z);
        bolt.inner.position.copy(bolt.outer.position);
        const blink = age < BOLT * 0.65 || frame % 2 === 0 ? 1 : 0.25;
        bolt.outer.material.opacity = 0.85 * blink;
        bolt.inner.material.opacity = blink;
      }
      const burst = Math.max(0, 1 - age / 0.32);
      bolt.flash.visible = burst > 0;
      bolt.flash.position.set(x, y + 1.1, z);
      bolt.flash.scale.setScalar(4.5 + 4.5 * Math.min(1, age / 0.08));
      bolt.flash.material.opacity = burst;
      const fade = 1 - age / LIFE;
      bolt.scorch.position.set(x, water + 0.14, z);
      bolt.scorch.scale.setScalar(1.7);
      bolt.scorch.material.opacity = 0.55 * fade;
      for (const [mesh, delay, reach] of [[bolt.halo, 0, 6], [bolt.wave, 0.16, 4.4]]) {
        const k = Math.min(1, Math.max(0, age - delay) / 0.6);
        mesh.visible = k > 0 && k < 1;
        mesh.position.set(x, water + 0.2, z);
        mesh.scale.setScalar(0.5 + reach * Math.sqrt(k));
        mesh.rotation.y = age * 5;
        mesh.material.opacity = 1 - k;
      }
    }
  }

  // 重排主干与分叉的折线，写进内外两层面片
  #shape(bolt, seed) {
    const trunk = Array.from({ length: SEGMENTS + 1 }, (_, i) => {
      const k = i / SEGMENTS; // 0 命中点 → 1 云端
      const jitter = i === 0 ? 0 : 1.5;
      return [noise(seed + i * 3.1) * jitter, k * HEIGHT, noise(seed + i * 7.7) * jitter];
    });
    const strands = [{ points: trunk, width: 0.34 }];
    for (let f = 0; f < FORKS; f++) {
      const from = trunk[2 + ((f * 2 + Math.floor(Math.abs(noise(seed + f)) * 4)) % (SEGMENTS - 2))];
      const angle = noise(seed + f * 5.3) * Math.PI * 2;
      const points = [from];
      for (let i = 1; i <= FORK_STEPS; i++) {
        const prev = points[i - 1];
        points.push([
          prev[0] + Math.cos(angle) * 0.72 + noise(seed + f * 11 + i) * 0.8,
          prev[1] - 0.5 + noise(seed + f * 13 + i) * 0.7,
          prev[2] + Math.sin(angle) * 0.72 + noise(seed + f * 19 + i) * 0.8
        ]);
      }
      strands.push({ points, width: 0.15, taper: true });
    }
    for (const [mesh, scale] of [[bolt.outer, 1], [bolt.inner, 0.36]]) {
      const attribute = mesh.geometry.attributes.position;
      const array = attribute.array;
      let n = 0;
      const quad = (a, b, wa, wb, ax, az) => {
        const corners = [[a, -wa], [a, wa], [b, -wb], [b, -wb], [a, wa], [b, wb]];
        for (const [p, w] of corners) {
          array[n++] = p[0] + ax * w;
          array[n++] = p[1];
          array[n++] = p[2] + az * w;
        }
      };
      for (const { points, width, taper } of strands) {
        for (let i = 1; i < points.length; i++) {
          const half = width * scale;
          const wa = taper ? half * (1 - (i - 1) / points.length) : half;
          const wb = taper ? half * (1 - i / points.length) : half;
          quad(points[i - 1], points[i], wa, wb, 1, 0);
          quad(points[i - 1], points[i], wa, wb, 0, 1);
        }
      }
      attribute.needsUpdate = true;
    }
  }
}
