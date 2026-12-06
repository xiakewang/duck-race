// 皮肤公共工具：程序化贴图(按名缓存)、带粗糙度/金属度/自发光/凹凸的皮肤材质、鸭嘴材质、贴面几何
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paint, DUCK_HEIGHT } from '../DuckModels.js';
import { NOISE3, injectShader } from '../Shaders.js';

export const TAU = Math.PI * 2;
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const rand = (k = 1) => (Math.random() - 0.5) * k;
export const pick = (list) => list[Math.floor(Math.random() * list.length)];
const { clamp, lerp } = THREE.MathUtils;

// 固定种子随机数：同一皮肤每次生成的贴图一致
export function seeded(seed = 1) {
  let s = (seed * 2654435761) % 2147483647 || 1;
  return (a = 0, b = 1) => {
    s = (s * 16807) % 2147483647;
    return a + (s / 2147483647) * (b - a);
  };
}

/* ---------------------------------------------------------------- 贴图 */

// 贴图坐标：横向一圈身体(正面在画布正中，左右边缘是后背)，纵向是模型高度。约 341 像素 = 1 个单位
export const TW = 1024;
export const TH = 512;
export const px = (angle) => TW * (0.5 + angle / TAU); // angle：从正前方起的弧度
export const py = (y) => TH * (1 - y / DUCK_HEIGHT);

// 凹凸高度、粗糙度、金属度打包进一张图的 R/G/B
export const orm = (rough, metal = 0, height = 0.5) => `rgb(${Math.round(height * 255)},${Math.round(rough * 255)},${Math.round(metal * 255)})`;

const textures = new Map();

function toTexture(canvas, srgb) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

const newCanvas = (w, h, fill) => {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (fill) {
    g.fillStyle = fill;
    g.fillRect(0, 0, w, h);
  }
  return g;
};

// 单张小贴图(符纸、护目镜网格等)
export function cachedTexture(name, w, h, draw) {
  let texture = textures.get(name);
  if (!texture) {
    const g = newCanvas(w, h);
    draw(g, w, h);
    textures.set(name, (texture = toTexture(g.canvas, true)));
  }
  return texture;
}

// 一套身体贴图：c = 颜色(map)，o = 高度/粗糙/金属，e = 自发光
export function skinTextures(name, { rough = 0.4, metal = 0, base = '#808080', glow = false }, draw) {
  let set = textures.get(name);
  if (set) return set;
  const c = newCanvas(TW, TH, base);
  const o = newCanvas(TW, TH, orm(rough, metal));
  const e = glow ? newCanvas(TW, TH, '#000000') : null;
  draw(new Layers(c, o, e), seeded([...name].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) % 99991));
  set = { map: toTexture(c.canvas, true), orm: toTexture(o.canvas, false), glow: e ? toTexture(e.canvas, true) : null };
  textures.set(name, set);
  return set;
}

// 同一条路径一次画到三层上，横向自动补接缝
export class Layers {
  constructor(c, o, e) {
    Object.assign(this, { c, o, e });
  }

  #each(styles, fn, wrap) {
    const [c, o, e] = styles;
    for (const [g, style] of [[this.c, c], [this.o, o], [this.e, e]]) {
      if (!g || !style) continue;
      for (const dx of wrap ? [-TW, 0, TW] : [0]) {
        g.save();
        g.translate(dx, 0);
        fn(g, style);
        g.restore();
      }
    }
  }

  // path 为 Path2D
  fill(path, c, o, e, wrap = true) {
    this.#each([c, o, e], (g, style) => {
      g.fillStyle = style;
      g.fill(path);
    }, wrap);
  }

  line(path, width, c, o, e, wrap = true) {
    this.#each([c, o, e], (g, style) => {
      g.strokeStyle = style;
      g.lineWidth = width;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.stroke(path);
    }, wrap);
  }

  // 横贯整圈的色带(按模型高度)
  band(y0, y1, c, o, e) {
    const path = new Path2D();
    path.rect(0, py(y1), TW, py(y0) - py(y1));
    this.fill(path, c, o, e, false);
  }
}

export const circle = (x, y, r, path = new Path2D()) => {
  path.moveTo(x + r, y);
  path.arc(x, y, r, 0, TAU);
  return path;
};

export const polyline = (points, close = false) => {
  const path = new Path2D();
  points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
  if (close) path.closePath();
  return path;
};

// 水滴形叶片/花瓣：从 (x,y) 朝 angle 方向
export function petal(x, y, angle, length, width) {
  const path = new Path2D();
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const at = (u, v) => [x + c * u * length - s * v * width, y + s * u * length + c * v * width];
  path.moveTo(x, y);
  path.bezierCurveTo(...at(0.25, 0.7), ...at(0.7, 0.55), ...at(1, 0));
  path.bezierCurveTo(...at(0.7, -0.55), ...at(0.25, -0.7), x, y);
  return path;
}

// 逐像素布料/石面颗粒
export function grain(g, amount, random, size = 1) {
  const { width, height } = g.canvas;
  const data = g.getImageData(0, 0, width, height);
  const cols = Math.ceil(width / size);
  const noise = Float32Array.from({ length: cols * Math.ceil(height / size) }, () => random(-amount, amount));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const n = noise[Math.floor(y / size) * cols + Math.floor(x / size)];
      data.data[i] += n;
      data.data[i + 1] += n;
      data.data[i + 2] += n;
    }
  }
  g.putImageData(data, 0, 0);
}

// 横向可无缝的抖动网格 Voronoi：返回 (x, y) => { id, edge(到边界的像素距离) }
export function voronoi(cell, random, width = TW, height = TH) {
  const cols = Math.round(width / cell);
  const rows = Math.ceil(height / cell) + 1;
  const cw = width / cols;
  const seedX = new Float64Array(cols * rows);
  const seedY = new Float64Array(cols * rows);
  for (let i = 0; i < cols * rows; i++) {
    seedX[i] = ((i % cols) + random(0.12, 0.88)) * cw;
    seedY[i] = (Math.floor(i / cols) + random(0.12, 0.88) - 0.5) * cell;
  }
  // 逐像素调用的热路径：抖动幅度限定在格内，查 3×3 邻格即可；用平方距离，最后才开方
  return (x, y) => {
    const gx = Math.floor(x / cw);
    const gy = Math.floor(y / cell + 0.5);
    let d1 = Infinity;
    let d2 = Infinity;
    let id = 0;
    for (let row = gy - 1; row <= gy + 1; row++) {
      if (row < 0 || row >= rows) continue;
      for (let col = gx - 1; col <= gx + 1; col++) {
        const wrapped = col < 0 ? col + cols : col >= cols ? col - cols : col;
        const index = row * cols + wrapped;
        const dx = x - seedX[index] - (col - wrapped) * cw;
        const dy = y - seedY[index];
        const d = dx * dx + dy * dy;
        if (d < d1) {
          d2 = d1;
          d1 = d;
          id = index;
        } else if (d < d2) d2 = d;
      }
    }
    return { id, edge: (Math.sqrt(d2) - Math.sqrt(d1)) / 2 };
  };
}

// 逐像素填充三层：fn(x, y) => [[r,g,b], [height,rough,metal], [r,g,b]?]
export function shade(layers, fn) {
  const targets = [layers.c, layers.o, layers.e];
  const images = targets.map((g) => g && g.createImageData(TW, TH));
  for (let y = 0; y < TH; y++) {
    for (let x = 0; x < TW; x++) {
      const out = fn(x, y);
      const i = (y * TW + x) * 4;
      for (let k = 0; k < 3; k++) {
        if (!images[k]) continue;
        const [r, g, b] = out[k] ?? [0, 0, 0];
        const d = images[k].data;
        d[i] = k === 1 ? r * 255 : r;
        d[i + 1] = k === 1 ? g * 255 : g;
        d[i + 2] = k === 1 ? b * 255 : b;
        d[i + 3] = 255;
      }
    }
  }
  targets.forEach((g, k) => g?.putImageData(images[k], 0, 0));
}

export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/* ---------------------------------------------------------------- 身体材质 */

// 以贴图为基础的物理材质。
// textures: skinTextures 的返回值
// top: [横向偏移, 纵向偏移, 纵向缩放]，朝上的面改用俯视投影时在画布上取哪一块(默认取后背那一列，避开胸口图案)
// color / emissive / normal: 追加的 GLSL，可用 vObj、uTime、facing、SKIN(sampler)、skinUv、skinTexel(uv)
export function skinMaterial(key, time, { textures: set, params = {}, top = [0, 0.5, 1 / DUCK_HEIGHT], bump = 0, emissiveGain = 1, metalGlow = 0, declare = '', color = '', normal = '', emissive = '', uniforms = {}, model }) {
  const neck = model?.anchors.neck;
  const material = new THREE.MeshPhysicalMaterial({ color: '#ffffff', ...params });
  const shared = {
    uMap: { value: set.map },
    uOrm: { value: set.orm },
    uEmis: { value: set.glow },
    uTop: { value: new THREE.Vector3(...top) },
    uBump: { value: bump },
    uGain: { value: emissiveGain },
    uMetalGlow: { value: metalGlow },
    // 脖线高度(前, 后)：各造型不同，衣领按它分界
    uNeck: { value: new THREE.Vector2(neck?.[0].y ?? 0.65, neck?.[neck.length >> 1].y ?? 0.76) },
    ...uniforms
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared);
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;\nvarying vec3 vObjN;\nvarying vec3 vObjEye;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvObj = position;\nvObjN = objectNormal;\nvObjEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vObj;
         varying vec3 vObjN;
         varying vec3 vObjEye;
         uniform float uTime, uBump, uGain, uMetalGlow;
         uniform vec3 uTop;
         uniform sampler2D uMap, uOrm, uEmis;
         uniform vec2 uNeck;
         ${declare}
         ${NOISE3}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         // 两套绕身展开取导数小的一套，接缝处 mipmap 不会出细线
         float skinU = atan(vObj.x, vObj.z) / 6.2831853 + 0.5;
         float skinU2 = fract(skinU + 0.5) - 0.5;
         vec2 skinUv = vec2(fwidth(skinU) <= fwidth(skinU2) + 1e-4 ? skinU : skinU2, vObj.y / ${DUCK_HEIGHT.toFixed(2)});
         // 朝上的背部和头顶改用俯视投影，避免花纹拉成放射线
         vec2 skinTop = vec2(vObj.x / 3.0 + uTop.x, vObj.z * uTop.z + uTop.y);
         float skinTopK = smoothstep(0.74, 0.86, normalize(vObjN).y);
         #define SKIN(t) mix(texture2D(t, skinUv), texture2D(t, skinTop), skinTopK)
         vec3 skinOrm = SKIN(uOrm).rgb;
         diffuseColor.rgb = SKIN(uMap).rgb;
         float neckY = mix(uNeck.y + 0.02, uNeck.x - 0.03, smoothstep(-0.28, 0.5, vObj.z));
         ${color}`
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = skinOrm.g;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = skinOrm.b;')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
         if (uBump > 0.0) {
           // 掠射角下屏幕导数会把凹凸放大成阶梯状锯齿，按视角衰减
           float graze = smoothstep(0.12, 0.7, abs(dot(normal, normalize(vViewPosition))));
           vec2 dh = vec2(dFdx(skinOrm.r), dFdy(skinOrm.r)) * uBump * graze;
           vec3 sx = normalize(dFdx(-vViewPosition));
           vec3 sy = normalize(dFdy(-vViewPosition));
           vec3 r1 = cross(sy, normal);
           vec3 r2 = cross(normal, sx);
           float det = dot(sx, r1);
           normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));
         }
         ${normal}`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         float facing = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
         ${set.glow ? 'totalEmissiveRadiance += SKIN(uEmis).rgb * uGain;' : ''}
         totalEmissiveRadiance += diffuseColor.rgb * skinOrm.b * uMetalGlow;
         ${emissive}`
      );
  };
  material.customProgramCacheKey = () => `duck-skin-${key}`;
  return material;
}

// 鸭嘴：限定皮肤可指定专属材质；rim 是边缘余烬/透光色。半透明质感用清漆 + 边缘透光模拟，嘴后面是空的不能真透
export function createBeakMaterial({ rim, rimPower = 2.4, ...params }) {
  const material = new THREE.MeshPhysicalMaterial({ roughness: 0.3, ...params });
  if (!rim) return material;
  return injectShader(material, 'beak-rim', {
    uniforms: { uRim: { value: new THREE.Color(rim) }, uPower: { value: rimPower } },
    declare: 'uniform vec3 uRim;\nuniform float uPower;',
    emissive: 'totalEmissiveRadiance += uRim * pow(facing, uPower);'
  });
}

/* ---------------------------------------------------------------- 材质小工具 */

export const basic = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, toneMapped: false, ...extra });
export const glowing = (color, opacity, extra = {}) =>
  basic(color, { transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, ...extra });
export const standard = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, ...extra });
export const painted = (extra = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, ...extra });
export const gold = (color = '#e8bd55', extra = {}) =>
  new THREE.MeshStandardMaterial({ color, metalness: 1, roughness: 0.22, emissive: color, emissiveIntensity: 0.14, ...extra });

export function mesh(parent, geometry, material, position) {
  const m = new THREE.Mesh(geometry, material);
  if (position) m.position.copy(position);
  parent.add(m);
  return m;
}

// 合并成一次绘制；索引与非索引几何混用时统一拆开
export function fuse(parts) {
  const mixed = parts.some((g) => !g.index);
  return mergeGeometries(mixed ? parts.map((g) => (g.index ? g.toNonIndexed() : g)) : parts);
}

export const tinted = (geometry, color) => paint(geometry, color);

/* ---------------------------------------------------------------- 贴面射线(带 BVH，几百条射线也不卡) */

function buildBvh(position, triangles) {
  const centre = (t, axis) => (position[triangles[t] * 3 + axis] + position[triangles[t + 1] * 3 + axis] + position[triangles[t + 2] * 3 + axis]) / 3;
  const node = (list) => {
    const box = new THREE.Box3();
    const v = V();
    for (const t of list) for (let k = 0; k < 3; k++) box.expandByPoint(v.fromArray(position, triangles[t + k] * 3));
    if (list.length <= 12) return { box, list };
    const size = box.getSize(v);
    const axis = size.x > size.y ? (size.x > size.z ? 0 : 2) : size.y > size.z ? 1 : 2;
    list.sort((a, b) => centre(a, axis) - centre(b, axis));
    const half = list.length >> 1;
    return { box, children: [node(list.slice(0, half)), node(list.slice(half))] };
  };
  return node(Array.from({ length: triangles.length / 3 }, (_, i) => i * 3));
}

const probes = new WeakMap();

// 返回 ray(origin, direction) => { point, normal, distance } | null；包含身体、嘴和眼睛
export function probeModel(model) {
  let ray = probes.get(model);
  if (ray) return ray;
  const position = [];
  const triangles = [];
  for (const key of ['body', 'beak', 'eye']) {
    const g = model.full[key];
    const offset = position.length / 3;
    for (const value of g.attributes.position.array) position.push(value);
    for (const i of g.index.array) triangles.push(i + offset);
  }
  const root = buildBvh(position, triangles);
  const r = new THREE.Ray();
  const a = V();
  const b = V();
  const c = V();
  const hit = V();
  const probe = V();
  ray = (origin, direction) => {
    r.set(origin, direction.clone().normalize());
    let best = null;
    let distance = Infinity;
    const stack = [root];
    while (stack.length) {
      const n = stack.pop();
      if (!r.intersectBox(n.box, probe) && !n.box.containsPoint(r.origin)) continue;
      if (n.children) {
        stack.push(...n.children);
        continue;
      }
      for (const t of n.list) {
        a.fromArray(position, triangles[t] * 3);
        b.fromArray(position, triangles[t + 1] * 3);
        c.fromArray(position, triangles[t + 2] * 3);
        if (!r.intersectTriangle(a, b, c, false, hit)) continue;
        const d = hit.distanceTo(r.origin);
        if (d < distance) {
          distance = d;
          best = { point: hit.clone(), normal: THREE.Triangle.getNormal(a, b, c, V()), distance };
        }
      }
    }
    if (best && best.normal.dot(r.direction) > 0) best.normal.negate();
    return best;
  };
  probes.set(model, ray);
  return ray;
}

// 头部常用尺寸
export function headInfo(model) {
  const { anchors } = model;
  const eyeY = (anchors.eyes[0].point.y + anchors.eyes[1].point.y) / 2;
  const r = anchors.headRadius;
  const centre = V(0, eyeY, anchors.headZ);
  return { eyeY, r, top: anchors.headTop, z: anchors.headZ, centre, up: anchors.headTop - eyeY };
}

const direction = (yaw, pitch) => V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));

// 从头部中心朝 (yaw, pitch) 方向的表面点，yaw=0 为正前方；呆毛之类的突起会被限幅
export function headPoint(model, yaw, pitch, lift = 0) {
  const { centre, r, up } = headInfo(model);
  const dir = direction(yaw, pitch);
  const reference = lerp(r, up, Math.abs(Math.sin(pitch)) ** 2);
  const hit = probeModel(model)(centre.clone().addScaledVector(dir, 2), dir.clone().negate());
  const radius = clamp(hit ? 2 - hit.distance : reference, reference * 0.55, reference * 1.12);
  return { point: centre.clone().addScaledVector(dir, radius + lift), normal: dir };
}

// 单个轴向的贴面点
function cast(model, origin, dir, lift, fallback) {
  const hit = probeModel(model)(origin, dir);
  if (!hit) return fallback;
  return hit.point.addScaledVector(dir, -lift);
}
export const frontPoint = (model, x, y, lift = 0) => cast(model, V(x, y, 3), V(0, 0, -1), lift, V(x, y, headInfo(model).z));
export const backPoint = (model, x, y, lift = 0) => cast(model, V(x, y, -3), V(0, 0, 1), lift, V(x, y, -0.4));
export const topPoint = (model, x, z, lift = 0) => cast(model, V(x, 3, z), V(0, -1, 0), lift, V(x, 0.2, z));
// 绕竖轴 (0, ·, cz) 朝外 angle 方向的体表点
export function aroundPoint(model, angle, y, cz = 0, lift = 0) {
  const dir = V(Math.sin(angle), 0, Math.cos(angle));
  const hit = probeModel(model)(V(0, y, cz).addScaledVector(dir, 2), dir.clone().negate());
  return V(0, y, cz).addScaledVector(dir, (hit ? 2 - hit.distance : 0.4) + lift);
}

/* ---------------------------------------------------------------- 造型几何 */

// 参数曲面：fn(u, v) => Vector3，u 横向、v 纵向，可附带逐点颜色
export function surface(nu, nv, fn, colorAt) {
  const position = [];
  const colors = [];
  const index = [];
  const c = new THREE.Color();
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const p = fn(i / nu, j / nv);
      position.push(p.x, p.y, p.z);
      if (colorAt) {
        c.set(colorAt(i / nu, j / nv));
        colors.push(c.r, c.g, c.b);
      }
    }
  }
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      const b = a + nu + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  if (colorAt) g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// 贴着头的发帽/头套：hairline(yaw) 给出下沿仰角，往上一直盖到头顶
export function headShell(model, { hairline, lift = 0.012, color = '#222222', columns = 44, rows = 10 }) {
  const c = new THREE.Color();
  const g = surface(columns, rows, (u, v) => {
    const yaw = u * TAU - Math.PI;
    return headPoint(model, yaw, lerp(hairline(yaw), Math.PI / 2, v), lift).point;
  }, (u, v) => c.set(typeof color === 'function' ? color(u * TAU - Math.PI, v) : color));
  return g;
}

// 透镜形截面、收尖的扫掠体：发束、羽毛、尖耳、背鳍
// side 指定宽度方向；width(t) 为半宽
export function blade(points, { width, thick = 0.35, side, colors = ['#ffffff'], segments = 14, radial = 8 }) {
  const curve = new THREE.CatmullRomCurve3(points);
  const stops = colors.map((c) => new THREE.Color(c));
  const c = new THREE.Color();
  const across = V();
  const normal = V();
  const centres = Array.from({ length: segments + 1 }, (_, i) => curve.getPointAt(i / segments));
  const tangents = Array.from({ length: segments + 1 }, (_, i) => curve.getTangentAt(i / segments));
  const hint = side?.clone() ?? V(1, 0, 0);
  const g = surface(radial, segments, (u, v) => {
    const i = Math.round(v * segments);
    const t = tangents[i];
    across.copy(hint).addScaledVector(t, -hint.dot(t)).normalize();
    normal.crossVectors(t, across);
    const w = Math.max(0.0008, width(v));
    const a = u * TAU;
    return centres[i].clone().addScaledVector(across, Math.cos(a) * w).addScaledVector(normal, Math.sin(a) * w * thick);
  }, (u, v) => {
    const k = v * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(k));
    return stops.length === 1 ? stops[0] : c.lerpColors(stops[i], stops[i + 1], k - i);
  });
  return g;
}

// 沿路径的扁带(护额、绸带、皮带)：up(i, t) 给出宽度方向
export function ribbon(points, width, up, { closed = false, segments = 48, thick = 0.012 } = {}) {
  const curve = new THREE.CatmullRomCurve3(points, closed);
  const w = typeof width === 'function' ? width : () => width;
  const axis = V();
  const out = V();
  return surface(4, segments, (u, v) => {
    const p = curve.getPointAt(closed ? v % 1 : v);
    const t = curve.getTangentAt(closed ? v % 1 : v);
    axis.copy(up(v, p)).addScaledVector(t, -up(v, p).dot(t)).normalize();
    out.crossVectors(t, axis).normalize();
    // 截面是一个扁菱形环：上沿 → 外鼓 → 下沿 → 内鼓
    const a = u * TAU;
    return p.addScaledVector(axis, Math.cos(a) * w(v) * 0.5).addScaledVector(out, Math.sin(a) * thick);
  });
}

// 可飘动的片(披风、布带、符纸)：rest(u, v) 给静止形状，wave(u, v, time, power) 给偏移
export function flutter(nu, nv, rest, wave, material) {
  const geometry = surface(nu, nv, rest);
  const uv = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) uv.push(i / nu, 1 - j / nv);
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const base = geometry.attributes.position.array.slice();
  const m = new THREE.Mesh(geometry, material);
  m.frustumCulled = false;
  const offset = V();
  const update = (time, power = 1) => {
    const attr = geometry.attributes.position;
    for (let j = 0, k = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++, k++) {
        offset.set(0, 0, 0);
        wave(i / nu, j / nv, time, power, offset);
        attr.setXYZ(k, base[k * 3] + offset.x, base[k * 3 + 1] + offset.y, base[k * 3 + 2] + offset.z);
      }
    }
    attr.needsUpdate = true;
    geometry.computeVertexNormals();
  };
  return { mesh: m, update };
}

// 颈后垂下、向身后飘的披风；越过翘尾巴时自动抬高，不穿模
export function cape(root, model, { color, lining = color, roughness = 0.8, length = 0.78, near = 0.4, far = 0.82, jagged = 0 }) {
  const neck = model.anchors.neck;
  const backNeck = neck[neck.length >> 1];
  const nu = 14;
  const nv = 14;
  const floor = [];
  const rest = (u, v) => {
    const side = (u - 0.5) * lerp(near, far, v);
    const cut = jagged ? v ** 6 * jagged * Math.abs(((u * 4) % 1) - 0.5) * 2 : 0;
    const z = backNeck.z + 0.02 - (length - cut) * v;
    const over = Math.max(...[-0.05, 0, 0.05].map((d) => topPoint(model, side * 0.9, z + d).y));
    // 肩部贴着脖子两侧向前收
    const wrap = (1 - v) ** 2 * (Math.abs(u - 0.5) * 2) ** 2 * 0.2;
    const y = Math.max(lerp(backNeck.y + 0.03, 0.5, v ** 0.8), Math.min(over + 0.05, backNeck.y + 0.12));
    floor.push(y);
    return V(side, y, z + wrap);
  };
  const wave = (u, v, time, power, out) => {
    const s = Math.sin(time * 9 - v * 6 + u * 3) * 0.07 * v * power;
    out.set(Math.sin(time * 5 - v * 4) * 0.03 * v, Math.abs(s) + v * v * 0.05 * (power - 1), 0);
  };
  const outer = flutter(nu, nv, rest, wave, new THREE.MeshStandardMaterial({ color, roughness, side: THREE.FrontSide }));
  const inner = new THREE.Mesh(outer.mesh.geometry, new THREE.MeshStandardMaterial({ color: lining, roughness, side: THREE.BackSide }));
  inner.frustumCulled = false;
  root.add(outer.mesh, inner);
  return (time, duck) => outer.update(time, 0.8 + Math.max(0, duck.boostMul - 1) * 1.2);
}

// 贴着脖子的立领/围脖
export function collarRing(model, { height = 0.08, flare = 0.02, lift = 0, gap = 0, color = '#222222' }) {
  const neck = model.anchors.neck;
  const loop = new THREE.CatmullRomCurve3(neck, true);
  return surface(56, 3, (u, v) => {
    const t = gap / 2 + u * (1 - gap);
    const p = loop.getPointAt(t % 1);
    const out = V(p.x, 0, p.z - model.anchors.headZ).normalize();
    return p.addScaledVector(out, lift + flare * v - 0.01).add(V(0, (v - 0.4) * height, 0));
  }, () => color);
}

// 眼部朝向：用于眼镜、眼罩
export function eyeFrames(model, lift = 0.045) {
  return model.anchors.eyes.map((eye) => {
    const normal = eye.normal.clone().lerp(V(0, 0, 1), 0.45).normalize();
    return {
      centre: eye.point.clone().addScaledVector(normal, lift),
      normal,
      turn: new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), normal),
      width: eye.width,
      side: Math.sign(eye.point.x) || 1
    };
  });
}

// 星芒小亮片(镜球、钻石闪光)
export function twinkles(root, points, color = '#ffffff', size = 0.07) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const r = i % 2 ? 0.13 : 1;
    shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  const geometry = new THREE.ShapeGeometry(shape);
  const material = glowing(color, 0.95);
  const list = points.map(({ point, normal }) => {
    const m = mesh(root, geometry, material, point);
    m.quaternion.setFromUnitVectors(V(0, 0, 1), normal);
    return m;
  });
  return (time) => list.forEach((m, i) => m.scale.setScalar(size * Math.max(0, Math.sin(time * 3.1 + i * 2.4)) ** 6 + 1e-4));
}
