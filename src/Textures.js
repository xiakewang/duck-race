// 程序化贴图：市松格、青花瓷、卡通阶梯、水银用的蓝天水面环境
import * as THREE from 'three';

function canvas(width, height, draw) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  draw(c.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  // 圆柱展开在接缝处导数突变，不用 mipmap 才不会出现一道细线
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

export const checkerTexture = () =>
  canvas(128, 128, (g) => {
    g.fillStyle = '#17a264';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#11141a';
    g.fillRect(0, 0, 64, 64);
    g.fillRect(64, 64, 64, 64);
  });

// 青花：底部层层浪纹、腰部缠枝花、上部细边线。横向可无缝平铺
export const porcelainTexture = () =>
  canvas(512, 768, (g, w, h) => {
    const blue = '#1b49a8';
    g.fillStyle = '#fbfdff';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = blue;
    g.fillStyle = blue;
    g.lineCap = 'round';
    // 浪纹(青海波)
    for (let row = 0; row < 4; row++) {
      const y = h - 6 - row * 40;
      for (let i = -1; i <= 8; i++) {
        const x = i * 64 + (row % 2) * 32;
        for (let r = 36; r > 6; r -= 10) {
          g.lineWidth = r === 36 ? 7 : 4;
          g.beginPath();
          g.arc(x, y, r, Math.PI, Math.PI * 2);
          g.stroke();
        }
      }
    }
    // 浪头卷纹
    g.lineWidth = 7;
    for (let x = 0; x <= w; x += 128) {
      g.beginPath();
      for (let t = 0; t < 5.2; t += 0.2) {
        const r = 34 - t * 5.5;
        const px = x + 40 + Math.cos(Math.PI + t) * r;
        const py = h - 200 + Math.sin(Math.PI + t) * r;
        t ? g.lineTo(px, py) : g.moveTo(px, py);
      }
      g.stroke();
    }
    const line = (y, width) => {
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
    };
    line(h - 248, 8);
    line(h - 264, 3);
    // 缠枝花
    const flower = (x, y, r) => {
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        g.beginPath();
        g.ellipse(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.62, r * 0.4, a, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = '#fbfdff';
      g.beginPath();
      g.arc(x, y, r * 0.55, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = blue;
      g.beginPath();
      g.arc(x, y, r * 0.24, 0, Math.PI * 2);
      g.fill();
    };
    g.lineWidth = 5;
    g.beginPath();
    for (let x = 0; x <= w; x += 4) {
      const y = h - 370 + Math.sin((x / w) * Math.PI * 4) * 46;
      x ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
    for (let i = 0; i < 4; i++) {
      const x = 64 + i * 128;
      flower(x, h - 370 + Math.sin((x / w) * Math.PI * 4) * 46, 26);
      for (const [dx, dy, a] of [[56, -34, 0.7], [70, 30, -0.6], [-52, 46, 0.4]]) {
        g.beginPath();
        g.ellipse((x + dx + w) % w, h - 370 + dy, 20, 8, a, 0, Math.PI * 2);
        g.fill();
      }
    }
    line(h - 480, 3);
    line(h - 494, 7);
    for (let i = 0; i < 4; i++) flower(i * 128 + 128 - 64 * (i % 2), 170 + (i % 2) * 90, 15);
    line(60, 5);
  });

// 三段式明暗
export function toonGradient() {
  const texture = new THREE.DataTexture(new Uint8Array([140, 140, 215, 255]), 4, 1, THREE.RedFormat);
  texture.needsUpdate = true;
  return texture;
}

// 黄金专用环境：暖白天顶、金色中景、琥珀色下半球加几块柔光板。金属反射到哪都是亮金，不会发褐
export function createGoldEnvironment(renderer) {
  return bakeEnvironment(renderer, /* glsl */ `
    vec3 d = normalize(vP);
    float turn = atan(d.z, d.x);
    vec3 color = mix(vec3(0.5, 0.3, 0.07), vec3(1.0, 0.74, 0.28), smoothstep(-0.75, -0.2, d.y));
    // 地平线上下明暗相间：金属的“闪”靠反射里的反差
    color = mix(color, vec3(0.3, 0.15, 0.02), (1.0 - smoothstep(0.03, 0.14, abs(d.y + 0.08))) * 0.85);
    color = mix(color, vec3(0.9, 0.66, 0.24), smoothstep(0.04, 0.2, d.y));
    color = mix(color, vec3(1.35, 1.2, 0.82), smoothstep(0.35, 0.9, d.y));
    color += vec3(1.6, 1.35, 0.8) * smoothstep(0.55, 0.95, sin(turn * 5.0)) * (1.0 - smoothstep(0.1, 0.55, abs(d.y - 0.2)));
    color += vec3(7.0, 6.2, 4.2) * smoothstep(0.965, 0.992, dot(d, normalize(vec3(0.45, 0.6, 0.66))));
    color += vec3(3.5, 3.0, 1.8) * smoothstep(0.94, 0.985, dot(d, normalize(vec3(-0.75, 0.3, 0.55))));
  `);
}

// 白银专用环境：冷调中性灰阶 + 深色地平线 + 柔光板。比蓝天环境更像“银”，不会整片发蓝
export function createSilverEnvironment(renderer) {
  return bakeEnvironment(renderer, /* glsl */ `
    vec3 d = normalize(vP);
    vec3 color = mix(vec3(0.16, 0.19, 0.26), vec3(0.7, 0.76, 0.86), smoothstep(-0.8, -0.2, d.y));
    color = mix(color, vec3(0.1, 0.13, 0.2), 1.0 - smoothstep(0.03, 0.16, abs(d.y + 0.06)));
    color = mix(color, vec3(1.2, 1.24, 1.32), smoothstep(0.05, 0.8, d.y));
    color += vec3(1.2) * smoothstep(0.6, 0.95, sin(atan(d.z, d.x) * 4.0)) * (1.0 - smoothstep(0.1, 0.6, abs(d.y - 0.25)));
    color += vec3(6.0) * smoothstep(0.965, 0.992, dot(d, normalize(vec3(0.45, 0.6, 0.66))));
    color += vec3(3.0) * smoothstep(0.94, 0.985, dot(d, normalize(vec3(-0.5, 0.45, -0.75))));
  `);
}

// 水银鸭专用环境：上蓝天、下水面、一颗太阳，反射出来就是“照着蓝天和河水”
export function createSkyEnvironment(renderer) {
  return bakeEnvironment(renderer, /* glsl */ `
    vec3 d = normalize(vP);
    vec3 up = mix(vec3(0.85, 0.95, 1.0), vec3(0.12, 0.42, 0.95), smoothstep(0.0, 0.75, d.y));
    float ripple = sin(d.y * 21.0 + sin(atan(d.z, d.x) * 3.0) * 2.4);
    vec3 water = mix(vec3(0.02, 0.2, 0.34), vec3(0.1, 0.62, 0.74), smoothstep(-0.7, 0.0, d.y)) + vec3(0.22) * smoothstep(0.7, 1.0, ripple);
    vec3 color = d.y > 0.0 ? up : water;
    color = mix(color, vec3(0.32, 0.62, 0.22), (1.0 - smoothstep(0.02, 0.09, abs(d.y - 0.03))) * 0.8);
    color += vec3(8.0, 7.2, 5.5) * smoothstep(0.975, 0.995, dot(d, normalize(vec3(0.4, 0.75, 0.5))));
    color += vec3(2.0) * smoothstep(0.93, 0.98, dot(d, normalize(vec3(-0.7, 0.45, 0.2))));
  `);
}

// 把一段按方向取色的着色器(写入 color)烘成环境贴图
function bakeEnvironment(renderer, body) {
  const scene = new THREE.Scene();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(10, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vP; void main() { ${body} gl_FragColor = vec4(color, 1.0); }`
    })
  );
  scene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(scene, 0.02).texture;
  pmrem.dispose();
  sky.geometry.dispose();
  sky.material.dispose();
  return texture;
}
