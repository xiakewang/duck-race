// 通用发光粒子：一次绘制，形状在片元着色器里画(光点/星芒/爱心/金币/气泡/火花/叶子/浪花/羽毛/方块/飞影/莲花/祥云)
import { gfx } from './gfx.js';
import * as THREE from 'three';

const MAX = gfx.particles;
export const SHAPE = { glow: 0, star: 1, heart: 2, coin: 3, bubble: 4, spark: 5, leaf: 6, wave: 7, feather: 8, square: 9, bat: 10, lotus: 11, cloud: 12, glyph: 13, smoke: 14, orb: 15, bigStar: 16, flame: 17, ingot: 18 };

// 代码雨字符图集(4×4)：R 通道是笔画本体，A 通道含深色描边，在亮色水面上也看得清
function glyphAtlas() {
  const cell = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = cell * 4;
  const g = canvas.getContext('2d');
  g.font = '900 50px Consolas, Menlo, monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  [...'01ｱｳ01ﾊﾐ10ﾘﾅ7Z0１'].slice(0, 16).forEach((ch, i) => {
    const x = (i % 4) * cell + cell / 2;
    const y = Math.floor(i / 4) * cell + cell / 2;
    g.strokeStyle = '#000000';
    g.lineWidth = 11;
    g.strokeText(ch, x, y);
    g.fillStyle = '#ffffff';
    g.fillText(ch, x, y);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

export class Particles {
  constructor(scene) {
    const geometry = new THREE.BufferGeometry();
    const attribute = (name, size) => {
      const a = new THREE.BufferAttribute(new Float32Array(MAX * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(name, a);
      return a;
    };
    this.position = attribute('position', 3);
    this.color = attribute('aColor', 4); // rgb + alpha
    this.params = attribute('aParams', 3); // 世界尺寸, 形状, 旋转
    geometry.setDrawRange(0, 0);

    this.material = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 }, uGlyphs: { value: glyphAtlas() } },
      vertexShader: /* glsl */ `
        attribute vec4 aColor;
        attribute vec3 aParams;
        uniform float uScale;
        varying vec4 vColor;
        varying vec2 vShape;
        void main() {
          vColor = aColor;
          vShape = aParams.yz;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = min(200.0, aParams.x * uScale * projectionMatrix[1][1] / max(0.1, -mv.z));
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec4 vColor;
        varying vec2 vShape;
        uniform sampler2D uGlyphs;
        void main() {
          vec2 p = (gl_PointCoord - 0.5) * 2.0;
          p.y = -p.y;
          float c = cos(vShape.y), s = sin(vShape.y);
          int shape = int(vShape.x + 0.5);
          vec3 color = vColor.rgb;
          float a = 0.0;
          float r = length(p);
          if (shape == 0) {
            a = pow(max(0.0, 1.0 - r), 1.5);
            color = mix(color, vec3(1.0), pow(max(0.0, 1.0 - r * 2.0), 2.0));
          } else if (shape == 1) {
            vec2 q = abs(mat2(c, -s, s, c) * p);
            float cross = max(0.0, 1.0 - (q.x * 9.0 * q.y + r));
            a = clamp(cross * 1.6 + pow(max(0.0, 1.0 - r * 2.4), 2.0), 0.0, 1.0);
            color = mix(color, vec3(1.0), max(0.0, 1.0 - r * 2.2));
          } else if (shape == 2) {
            vec2 q = p * 1.25;
            q.y += 0.15;
            q.x = abs(q.x);
            q.y -= sqrt(q.x) * 0.55;
            float d = length(q) - 0.72;
            a = 1.0 - smoothstep(-0.06, 0.06, d);
            color = mix(color, vec3(1.0), smoothstep(0.35, 0.0, length(p - vec2(-0.3, 0.3))) * 0.8);
          } else if (shape == 3) {
            vec2 q = vec2(p.x / max(0.22, abs(c)), p.y); // 绕竖轴翻转
            float d = length(q);
            a = 1.0 - smoothstep(0.86, 0.94, d);
            color = mix(color, color * 0.6, smoothstep(0.52, 0.6, d) * (1.0 - smoothstep(0.72, 0.8, d)));
            color = mix(color, color * 0.22, smoothstep(0.78, 0.86, d)); // 深色外沿，亮背景上轮廓清楚
            color = mix(color, color * 0.6, step(max(abs(q.x), abs(q.y)), 0.22));
            color += vec3(0.5) * smoothstep(0.12, 0.0, abs(q.x + q.y - 0.55));
          } else if (shape == 4) {
            a = (smoothstep(0.45, 0.82, r) + 0.38) * (1.0 - smoothstep(0.92, 0.99, r));
            color = mix(color, color * 0.45, smoothstep(0.84, 0.92, r));
            float glint = smoothstep(0.24, 0.1, length(p - vec2(-0.32, 0.36)));
            color = mix(color, vec3(1.0), glint);
            a = max(a, glint);
          } else if (shape == 6) {
            vec2 q = mat2(c, -s, s, c) * p;
            float d = abs(q.y) - 0.46 * (1.0 - q.x * q.x);
            a = (1.0 - smoothstep(-0.05, 0.05, d)) * step(abs(q.x), 1.0);
            color *= 1.0 - 0.35 * (1.0 - smoothstep(0.03, 0.09, abs(q.y)));
          } else if (shape == 7) {
            // 浮世绘卷浪：蓝色月牙 + 白色浪头
            float outer = length(p - vec2(0.0, -0.05));
            float inner = length(p - vec2(0.26, -0.28));
            a = (1.0 - smoothstep(0.86, 0.94, outer)) * smoothstep(0.62, 0.7, inner);
            color = mix(color, vec3(1.0), smoothstep(0.62, 0.8, outer));
            color = mix(color, vec3(1.0), (1.0 - smoothstep(0.7, 0.86, inner)) * 0.9);
          } else if (shape == 8) {
            // 羽毛：细长叶形 + 亮羽轴 + 斜向缺口
            vec2 q = mat2(c, -s, s, c) * p;
            float d = abs(q.y - 0.12 * q.x * q.x) - 0.34 * (1.0 - q.x * q.x);
            a = (1.0 - smoothstep(-0.04, 0.04, d)) * step(abs(q.x), 0.98);
            a *= 1.0 - 0.7 * step(0.82, fract((q.x - abs(q.y) * 0.8) * 3.4)) * step(0.05, abs(q.y));
            color = mix(color, vec3(1.0), 1.0 - smoothstep(0.02, 0.07, abs(q.y - 0.12 * q.x * q.x)));
          } else if (shape == 9) {
            vec2 q = abs(mat2(c, -s, s, c) * p);
            a = 1.0 - smoothstep(0.6, 0.68, max(q.x, q.y));
            color = mix(color, vec3(1.0), (1.0 - smoothstep(0.15, 0.35, max(q.x, q.y))) * 0.5);
          } else if (shape == 10) {
            // 飞影剪影：两片带扇贝下缘的翅膀
            vec2 q = vec2(abs(p.x), p.y);
            float top = 0.18 + 0.34 * sin(q.x * 2.6) - 0.2 * q.x * q.x;
            float bottom = -0.28 + 0.3 * q.x + 0.14 * abs(sin(q.x * 9.4));
            float wing = step(bottom, q.y) * step(q.y, top) * step(q.x, 0.95);
            float body = 1.0 - smoothstep(0.17, 0.21, length(vec2(p.x * 1.5, p.y)));
            a = max(wing, body);
          } else if (shape == 11) {
            // 莲花：五瓣向上
            vec2 q = p + vec2(0.0, 0.35);
            float angle = atan(q.x, q.y);
            float petals = 0.45 + 0.55 * pow(abs(cos(angle * 2.6)), 0.6);
            float d = length(q) / petals;
            a = (1.0 - smoothstep(0.92, 1.0, d)) * step(abs(angle), 1.75);
            color = mix(vec3(1.0), color, smoothstep(0.1, 0.75, d));
          } else if (shape == 12) {
            // 祥云：几团圆 + 拖尾，内勾亮卷纹
            float d = min(min(length(p - vec2(0.05, 0.12)) - 0.42, length(p - vec2(0.48, -0.08)) - 0.3), length(p - vec2(-0.34, -0.06)) - 0.3);
            float tail = max(abs(p.y + 0.26 - 0.12 * p.x) - 0.09 * (p.x + 1.0), max(-p.x - 0.96, p.x));
            d = min(d, tail);
            a = 1.0 - smoothstep(-0.03, 0.03, d);
            vec2 w = p - vec2(0.05, 0.12);
            float swirl = smoothstep(0.6, 0.9, sin(length(w) * 22.0 - atan(w.y, w.x)));
            color = mix(color, vec3(1.0), swirl * step(length(w), 0.36) * 0.7);
          } else if (shape == 13) {
            // 代码字符：角度决定取哪一格，旋转速度即闪变速度
            float index = floor(mod(vShape.y, 6.2832) / 6.2832 * 16.0);
            vec2 cell = vec2(mod(index, 4.0), floor(index / 4.0));
            vec4 t = texture2D(uGlyphs, (cell + gl_PointCoord) / 4.0);
            a = t.a;
            color = mix(vec3(0.0, 0.07, 0.02), color, t.r);
          } else if (shape == 14) {
            // 浓烟团：毛糙的边缘，炭黑外层裹暗紫内芯，最外圈一线幽紫红光
            float angle = atan(p.y, p.x) + vShape.y;
            float edge = 0.85 + 0.07 * sin(angle * 4.0) + 0.04 * sin(angle * 7.0 + 2.0);
            float d = r / edge;
            a = 1.0 - smoothstep(0.5, 1.08, d);
            color = mix(vec3(0.05, 0.008, 0.11), color, smoothstep(0.1, 0.55, d));
            color = mix(color, vec3(0.2, 0.012, 0.13), smoothstep(0.68, 0.98, d));
          } else if (shape == 15) {
            // 实心光球：本色饱满、边缘加深、只留一点高光，不会在浅色背景里化开
            a = 1.0 - smoothstep(0.62, 0.98, r);
            color = mix(color, color * 0.55, smoothstep(0.42, 0.8, r));
            color = mix(color, vec3(1.0), smoothstep(0.42, 0.0, length(p - vec2(-0.14, 0.18))) * 0.85);
          } else if (shape == 16) {
            // 实心五角星：白芯 + 深色描边
            vec2 q = mat2(c, -s, s, c) * p;
            float angle = atan(q.x, q.y);
            float k = abs(mod(angle, 1.2566) - 0.6283) / 0.6283;
            float d = r / mix(0.46, 0.98, k * k);
            a = 1.0 - smoothstep(0.93, 1.02, d);
            color = mix(color, color * 0.3, smoothstep(0.68, 0.8, d));
            color = mix(color, vec3(1.0), smoothstep(0.45, 0.05, d));
          } else if (shape == 17) {
            // 火苗：尖朝上的水滴，外红内黄
            vec2 q = p + vec2(0.0, 0.28);
            float width = q.y > 0.0 ? 0.62 * (1.0 - q.y / 1.2) : sqrt(max(0.0, 0.3844 - q.y * q.y));
            float d = abs(q.x - 0.1 * sin(q.y * 5.0 + vShape.y)) / max(0.001, width);
            a = (1.0 - smoothstep(0.82, 1.05, d)) * step(-0.62, q.y) * step(q.y, 1.18);
            float core = 1.0 - smoothstep(0.1, 0.62, length(vec2(q.x * 1.6, q.y + 0.1)));
            color = mix(color, vec3(1.0, 0.8, 0.08), core);
            color = mix(color, color * 0.5, smoothstep(0.66, 0.95, d));
          } else if (shape == 18) {
            // 金元宝：两头翘起的船形 + 中间鼓起的宝顶
            vec2 q = mat2(cos(0.25 * s), -sin(0.25 * s), sin(0.25 * s), cos(0.25 * s)) * p;
            float lip = 0.02 + 0.42 * pow(abs(q.x), 4.0);
            float hull = max(q.y - lip, length(vec2(q.x * 0.98, (q.y - 0.1) * 1.4)) - 0.94);
            float dome = length(vec2(q.x * 1.65, (q.y - 0.04) * 1.35)) - 0.74;
            float d = min(hull, dome);
            a = 1.0 - smoothstep(-0.02, 0.03, d);
            color = mix(color, color * 0.62, smoothstep(0.0, -0.5, q.y));
            color = mix(color, color * 0.28, smoothstep(-0.13, -0.05, d));
            color = mix(color, vec3(0.5, 0.24, 0.01), 1.0 - smoothstep(0.02, 0.07, abs(q.y - lip) + max(0.0, abs(q.x) - 0.9)));
            color = mix(color, vec3(1.0, 0.95, 0.7), smoothstep(0.24, 0.02, length(q - vec2(-0.2, 0.28))));
          } else {
            a = 1.0 - smoothstep(0.35, 0.9, r);
          }
          a *= vColor.a;
          if (a < 0.02) discard;
          gl_FragColor = vec4(color, a);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false
    });

    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    scene.add(this.points);
    this.live = [];
    this.instant = []; // 只显示一帧(连线、环绕物)
    this.tmp = new THREE.Color();
  }

  // 生成一颗：速度/重力/寿命/起止尺寸
  emit(x, y, z, { color = '#ffffff', size = 0.2, shape = SHAPE.glow, life = 0.6, vx = 0, vy = 0, vz = 0, gravity = 0, alpha = 1, spin = 0, grow = 0 }) {
    if (this.live.length >= MAX - 200) this.live.shift();
    this.tmp.set(color);
    this.live.push({ x, y, z, vx, vy, vz, r: this.tmp.r, g: this.tmp.g, b: this.tmp.b, size, shape, life, max: life, gravity, alpha, spin, grow, angle: Math.random() * 6.28 });
  }

  // 本帧直接画一颗
  draw(x, y, z, color, size, shape = SHAPE.glow, alpha = 1) {
    this.tmp.set(color);
    this.instant.push({ x, y, z, r: this.tmp.r, g: this.tmp.g, b: this.tmp.b, size, shape, alpha, angle: 0 });
  }

  clear() {
    this.live.length = 0;
    this.instant.length = 0;
  }

  // viewHeight 为绘制缓冲高度(像素)
  update(dt, viewHeight) {
    this.material.uniforms.uScale.value = viewHeight / 2;
    let n = 0;
    const write = (p, alpha, size) => {
      if (n >= MAX) return;
      this.position.setXYZ(n, p.x, p.y, p.z);
      this.color.setXYZW(n, p.r, p.g, p.b, alpha);
      this.params.setXYZ(n, size, p.shape, p.angle);
      n++;
    };
    let keep = 0;
    for (const p of this.live) {
      if ((p.life -= dt) <= 0) continue;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.angle += p.spin * dt;
      const age = 1 - p.life / p.max;
      write(p, p.alpha * Math.min(1, (p.life / p.max) * 2.5), p.size * (1 + p.grow * age));
      this.live[keep++] = p;
    }
    this.live.length = keep;
    for (const p of this.instant) write(p, p.alpha, p.size);
    this.instant.length = 0;
    this.points.geometry.setDrawRange(0, n);
    for (const a of [this.position, this.color, this.params]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, Math.max(1, n) * a.itemSize);
      a.needsUpdate = true;
    }
  }
}
