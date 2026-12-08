// DIY 盲盒工坊的渲染层：按 DIY 配置绘制涂装贴图(纯色/花纹/照片)、挂载 3D 部件槽、拖尾粒子
import * as THREE from 'three';
import { paint } from '../DuckModels.js';
import { DIY, FINISH_OPTIONS } from '../Diy.js';
import { TW, TH, TAU, V, px, py, orm, pick, rand, polyline, skinMaterial, mesh, basic, glowing, standard, painted, gold, headInfo, cape } from './kit.js';
import { hornsAndRunes, wings as batWings } from './demon.js';
import { jets, angelWings } from './redo.js';

/* ---------------------------------------------------------------- 贴图 */

const canvas = (fill) => {
  const c = document.createElement('canvas');
  c.width = TW;
  c.height = TH;
  const g = c.getContext('2d');
  g.fillStyle = fill;
  g.fillRect(0, 0, TW, TH);
  return g;
};
const texture = (g, srgb) => {
  const t = new THREE.CanvasTexture(g.canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
};

const colorG = canvas('#ffd21f');
const ormG = canvas(orm(0.4, 0));
export const diyTextures = { map: texture(colorG, true), orm: texture(ormG, false), glow: null };

const tone = (hex, k) => `#${new THREE.Color(hex).offsetHSL(0, 0, k).getHexString()}`;
const imageCache = new Map();
let paintedVersion = -1;
const materials = new Set();

// 把一个形状在左右接缝处重复画(横向环绕)
const wrapDraw = (g, fn) => {
  for (const dx of [-TW, 0, TW]) {
    g.save();
    g.translate(dx, 0);
    fn(g);
    g.restore();
  }
};

function drawPattern(g, kind, base) {
  const dark = tone(base, -0.18);
  const light = tone(base, 0.22);
  const y0 = py(0.78);
  const y1 = py(0.08);
  if (kind === 'cow') {
    g.fillStyle = '#fbf7ee';
    g.fillRect(0, 0, TW, TH);
    g.fillStyle = '#1c1816';
    const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
    for (let i = 0; i < 46; i++) {
      const x = rnd() * TW;
      const y = y0 + rnd() * (y1 - y0);
      const r = 14 + rnd() * 30;
      wrapDraw(g, () => {
        g.beginPath();
        for (let a = 0; a <= 12; a++) {
          const t = (a / 12) * TAU;
          const rr = r * (0.7 + 0.5 * Math.sin(t * 3 + i) * Math.cos(t * 2 + i * 1.7));
          g[a ? 'lineTo' : 'moveTo'](x + Math.cos(t) * rr, y + Math.sin(t) * rr * 0.8);
        }
        g.closePath();
        g.fill();
      });
    }
  } else if (kind === 'checker') {
    const size = 32;
    for (let y = 0; y < TH; y += size) {
      for (let x = 0; x < TW; x += size) {
        g.fillStyle = ((x + y) / size) % 2 ? dark : light;
        g.fillRect(x, y, size, size);
      }
    }
  } else if (kind === 'bolt') {
    g.fillStyle = dark;
    g.fillRect(0, 0, TW, TH);
    g.fillStyle = '#ffe34a';
    g.strokeStyle = '#8a5a00';
    g.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      const x = (i + 0.5) * (TW / 8);
      const y = py(0.68) + (i % 2) * 24;
      const bolt = polyline([[x + 8, y], [x - 16, y + 62], [x - 2, y + 62], [x - 22, y + 128], [x + 26, y + 46], [x + 8, y + 46], [x + 26, y]], true);
      g.fill(bolt);
      g.stroke(bolt);
    }
  } else if (kind === 'heart') {
    g.fillStyle = tone(base, 0.12);
    g.fillRect(0, 0, TW, TH);
    g.fillStyle = '#ff4f86';
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 12; col++) {
        const x = (col + 0.5 * (row % 2)) * (TW / 12) + 40;
        const y = py(0.74) + row * 34;
        wrapDraw(g, () => {
          g.beginPath();
          g.moveTo(x, y + 12);
          g.bezierCurveTo(x - 18, y - 4, x - 10, y - 18, x, y - 8);
          g.bezierCurveTo(x + 10, y - 18, x + 18, y - 4, x, y + 12);
          g.fill();
        });
      }
    }
  } else if (kind === 'rainbow') {
    const grad = g.createLinearGradient(0, py(0.8), 0, py(0.08));
    ['#ff4d5a', '#ff9a2e', '#ffd92e', '#4ecb63', '#2fd0d0', '#4a8dff', '#a56bff'].forEach((c, i, a) => grad.addColorStop(i / (a.length - 1), c));
    g.fillStyle = grad;
    g.fillRect(0, 0, TW, TH);
  }
}

function drawPhoto(g, o) {
  if (!DIY.photo) return;
  let img = imageCache.get(DIY.photo);
  if (!img) {
    img = new Image();
    img.onload = () => {
      paintedVersion = -1; // 图片到位后重画一次
      for (const m of materials) m.userData.dirty = true;
    };
    img.src = DIY.photo;
    imageCache.set(DIY.photo, img);
  }
  if (!img.complete || !img.naturalWidth) return;
  // 胸口区域：圆角相框，随缩放滑块变大变小
  const size = 150 * DIY.photoScale;
  const cx = px(0);
  const cy = py(0.4);
  const k = Math.min(size / img.width, size / img.height);
  const w = img.width * k;
  const h = img.height * k;
  g.save();
  g.beginPath();
  g.roundRect(cx - w / 2, cy - h / 2, w, h, 16);
  g.clip();
  g.drawImage(img, cx - w / 2, cy - h / 2, w, h);
  g.restore();
  g.strokeStyle = '#ffffff';
  g.lineWidth = 5;
  g.beginPath();
  g.roundRect(cx - w / 2, cy - h / 2, w, h, 16);
  g.stroke();
  o.fillStyle = orm(0.3, 0, 0.7);
  o.fillRect(cx - w / 2, cy - h / 2, w, h);
}

// 配置变化后重画整张涂装
export function repaintDiy() {
  const f = FINISH_OPTIONS[DIY.finish];
  colorG.fillStyle = DIY.color;
  colorG.fillRect(0, 0, TW, TH);
  ormG.fillStyle = orm(f.rough, f.metal);
  ormG.fillRect(0, 0, TW, TH);
  if (DIY.pattern !== 'solid') drawPattern(colorG, DIY.pattern, DIY.color);
  drawPhoto(colorG, ormG);
  diyTextures.map.needsUpdate = true;
  diyTextures.orm.needsUpdate = true;
}

const finishParams = () => {
  const f = FINISH_OPTIONS[DIY.finish];
  return { clearcoat: f.clearcoat, clearcoatRoughness: DIY.finish === 'ceramic' ? 0.03 : 0.2, sheen: f.sheen ?? 0, sheenColor: tone(DIY.color, 0.25), sheenRoughness: 0.5 };
};

export const diyMaterial = (time, model) => {
  const material = skinMaterial('diy', time, {
    model, textures: diyTextures, bump: 0, emissiveGain: 0, params: finishParams(),
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * uDiyGlow;', declare: 'uniform float uDiyGlow;',
    uniforms: { uDiyGlow: { value: FINISH_OPTIONS[DIY.finish].glow } }
  });
  materials.add(material);
  return material;
};

// 在 applyLook 里调用：配置有变化时重绘贴图、刷新材质参数、鸭嘴与眼皮
export function syncDiy(factory) {
  const dirty = [...materials].some((m) => m.userData.dirty);
  if (paintedVersion === DIY.version && !dirty) return;
  paintedVersion = DIY.version;
  repaintDiy();
  for (const material of materials) {
    material.userData.dirty = false;
    Object.assign(material, finishParams());
    material.needsUpdate = true;
  }
  factory.specialBeaks.delete('diy');
  factory.lidMaterials.diy.color.set(DIY.color).offsetHSL(0, 0, -0.1);
}

/* ---------------------------------------------------------------- 3D 部件槽 */

const metalVertex = () => new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 0.2, emissive: '#3a2600' });

function headSlot(root, model, accessories) {
  const h = headInfo(model);
  const kind = DIY.head;
  if (kind === 'crown') mesh(root, accessories.crown, metalVertex());
  else if (kind === 'champion') {
    const geo = accessories.crown;
    mesh(root, geo, new THREE.MeshStandardMaterial({ color: '#ffd04a', metalness: 1, roughness: 0.14, emissive: '#b8860b', emissiveIntensity: 0.55 }));
    const gems = [-1, 0, 1].map((i) => mesh(root, new THREE.OctahedronGeometry(0.035), glowing('#fff3b0', 0.95), V(i * 0.1, h.top + 0.17 + (i ? 0 : 0.04), h.z)));
    return (time) => gems.forEach((g, i) => { g.position.y = h.top + 0.18 + 0.03 * Math.sin(time * 3 + i); g.rotation.y = time * 2; });
  } else if (kind === 'straw') {
    const profile = [[0, 0.2], [0.14, 0.19], [0.23, 0.14], [0.27, 0.03], [0.3, 0.005], [0.52, -0.015], [0.55, -0.035], [0.5, -0.04], [0.27, -0.02], [0, -0.02]].map(([x, y]) => new THREE.Vector2(x, y));
    const hat = new THREE.Group();
    mesh(hat, new THREE.LatheGeometry(profile.reverse(), 40), standard('#e9bd4e', { roughness: 0.9, side: THREE.DoubleSide }));
    mesh(hat, new THREE.CylinderGeometry(0.285, 0.3, 0.07, 32, 1, true), standard('#e2231c', { roughness: 0.7, side: THREE.DoubleSide }), V(0, 0.055, 0));
    hat.position.set(0, h.top - 0.12, h.z - 0.02);
    hat.rotation.x = -0.06;
    hat.scale.setScalar(h.r / 0.33);
    root.add(hat);
  } else if (kind === 'helmet') {
    const glass = new THREE.MeshPhysicalMaterial({ color: '#cfeeff', transparent: true, opacity: 0.2, roughness: 0.05, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide });
    const bubble = mesh(root, new THREE.SphereGeometry(h.r * 1.14, 32, 20), glass, h.centre.clone().add(V(0, 0.02, 0)));
    bubble.renderOrder = 3;
    mesh(root, new THREE.TorusGeometry(h.r * 0.86, 0.045, 10, 40), standard('#eef1f5', { roughness: 0.3, metalness: 0.4 }), h.centre.clone().add(V(0, -h.r * 0.78, 0))).rotation.x = Math.PI / 2;
    const antenna = mesh(root, new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), standard('#c8ccd4'), V(0.18, h.top + 0.06, h.z));
    mesh(antenna, new THREE.SphereGeometry(0.03, 8, 6), basic('#ff4d5a'), V(0, 0.09, 0));
  } else if (kind === 'wizard') {
    const hat = new THREE.Group();
    mesh(hat, new THREE.CylinderGeometry(h.r * 1.18, h.r * 1.18, 0.025, 36), standard('#2c2175', { roughness: 0.7 }));
    mesh(hat, new THREE.ConeGeometry(h.r * 0.74, 0.68, 28), standard('#3a2d9a', { roughness: 0.65 }), V(0, 0.34, 0)).rotation.z = 0.12;
    mesh(hat, new THREE.CylinderGeometry(h.r * 0.75, h.r * 0.78, 0.07, 28), standard('#f2c94c', { roughness: 0.4, metalness: 0.6 }), V(0, 0.05, 0));
    for (const [x, y, z] of [[0.12, 0.28, 0.2], [-0.1, 0.42, 0.14], [0.04, 0.16, 0.26]]) mesh(hat, new THREE.OctahedronGeometry(0.03), basic('#ffe27a'), V(x, y, z));
    hat.position.set(0, h.top - 0.1, h.z - 0.02);
    hat.rotation.x = -0.1;
    root.add(hat);
  } else if (kind === 'horns') {
    return hornsAndRunes(root, model);
  } else if (kind === 'halo') {
    const halo = new THREE.Group();
    halo.position.set(0, h.top + 0.14, h.z);
    mesh(halo, new THREE.TorusGeometry(0.22, 0.026, 8, 40), glowing('#ffe27a', 0.95)).rotation.x = Math.PI / 2;
    mesh(halo, new THREE.TorusGeometry(0.22, 0.05, 8, 40), glowing('#ffd24a', 0.25)).rotation.x = Math.PI / 2;
    root.add(halo);
    return (time) => (halo.position.y = h.top + 0.14 + Math.sin(time * 2.4) * 0.012);
  } else if (kind === 'ring') {
    const band = new THREE.Group();
    band.position.copy(h.centre).add(V(0, h.up * 0.5, 0));
    mesh(band, new THREE.TorusGeometry(h.r * 0.94, 0.03, 10, 48), gold('#ffd04a', { emissiveIntensity: 0.3 })).rotation.x = Math.PI / 2;
    for (const s of [-1, 1]) mesh(band, new THREE.SphereGeometry(0.05, 12, 8), gold('#ffd04a'), V(s * h.r * 0.94, 0, 0));
    root.add(band);
  }
  return null;
}

function eyeSlot(root, model, accessories) {
  const eyes = model.anchors.eyes;
  const kind = DIY.eyes;
  if (kind === 'shades') mesh(root, accessories.sunglasses, painted({ roughness: 0.25 }));
  else if (kind === 'holo') {
    mesh(root, accessories.goggles, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.15, metalness: 0.4, iridescence: 1, emissive: '#0a4a66', emissiveIntensity: 0.6 }));
  } else if (kind === 'gold') {
    const goldMat = gold('#e5b94a', { roughness: 0.25 });
    const lens = new THREE.MeshPhysicalMaterial({ color: '#cfe8ff', transparent: true, opacity: 0.16, depthWrite: false, roughness: 0.05 });
    const pts = [];
    for (const eye of eyes) {
      const n = eye.normal.clone().lerp(V(0, 0, 1), 0.45).normalize();
      const p = eye.point.clone().addScaledVector(n, 0.07);
      const r = (eye.width ?? 0.14) * 0.78;
      const rim = mesh(root, new THREE.TorusGeometry(r, 0.012, 8, 32), goldMat, p);
      rim.lookAt(p.clone().add(n));
      const glass = mesh(root, new THREE.CircleGeometry(r, 24), lens, p);
      glass.lookAt(p.clone().add(n));
      glass.renderOrder = 3;
      pts.push(p);
    }
    if (pts.length === 2) {
      const mid = pts[0].clone().lerp(pts[1], 0.5);
      const bridge = mesh(root, new THREE.CylinderGeometry(0.008, 0.008, pts[0].distanceTo(pts[1]) * 0.3, 6), goldMat, mid);
      bridge.rotation.z = Math.PI / 2;
    }
  } else if (kind === 'patch') {
    const eye = eyes.reduce((a, b) => (b.point.x < a.point.x ? b : a));
    const n = eye.normal.clone().lerp(V(0, 0, 1), 0.45).normalize();
    const p = eye.point.clone().addScaledVector(n, 0.075);
    const disc = mesh(root, new THREE.CircleGeometry((eye.width ?? 0.14) * 1.15, 24), standard('#16161c', { roughness: 0.6, side: THREE.DoubleSide }), p);
    disc.lookAt(p.clone().add(n));
    const h = headInfo(model);
    const strap = new THREE.Group();
    strap.position.copy(h.centre).add(V(0, 0.02, 0));
    strap.rotation.z = 0.5;
    mesh(strap, new THREE.TorusGeometry(h.r * 1.0, 0.013, 6, 48), standard('#16161c', { roughness: 0.7 })).rotation.x = Math.PI / 2;
    root.add(strap);
  }
}

function backSlot(root, model, anchors, accessories) {
  const kind = DIY.back;
  if (kind === 'wings') return angelWings(root, anchors);
  if (kind === 'bat') return batWings(root, anchors);
  if (kind === 'jets') return jets(root, anchors);
  if (kind === 'cape') return cape(root, model, { color: '#c8102e', lining: '#7a0a1a', roughness: 0.75, length: 0.85, near: 0.42, far: 0.9 });
  if (kind === 'ring') mesh(root, accessories.swimRing, painted({ roughness: 0.4 }));
  return null;
}

export function diyParts(root, model, anchors, accessories) {
  const updates = [headSlot(root, model, accessories), eyeSlot(root, model, accessories), backSlot(root, model, anchors, accessories)].filter(Boolean);
  return (time, duck) => updates.forEach((fn) => fn(time, duck));
}

/* ---------------------------------------------------------------- 拖尾 */

// 带 wake 的拖尾走 SpecialSkins.emitWake：跑得越快发得越密，大厅里自己向后飘成一条尾巴。
// backing 是垫在后面的深色光带，让亮色水面和蓝天上的彩色粒子跳得出来
export const DIY_TRAILS = (SHAPE) => ({
  'diy-bubbles': { wake: true, rate: 46, make: () => ({ color: pick(['#ff3f9c', '#ffb800', '#16c96a', '#1d8bff', '#a63dff']), shape: SHAPE.bubble, size: 0.3 + Math.random() * 0.3, life: 1.15, vy: 0.5 + Math.random() * 0.8, vx: rand(0.7), vz: rand(0.7) }) },
  'diy-flame': { wake: true, rate: 70, backing: { color: '#a31200', size: 0.8, alpha: 0.5, chance: 0.2 }, make: () => ({ color: pick(['#ff1e00', '#ff4a00', '#ff7a00']), shape: pick([SHAPE.flame, SHAPE.flame, SHAPE.flame, SHAPE.orb]), size: 0.24 + Math.random() * 0.3, life: 0.7, vy: 0.9 + Math.random() * 1.3, vx: rand(1.0), vz: rand(1.0) }) },
  'diy-ingot': { wake: true, rate: 24, make: () => ({ color: pick(['#ffc400', '#ffd417']), shape: SHAPE.ingot, size: 0.42 + Math.random() * 0.14, life: 1.1, vy: 2 + Math.random() * 1.5, vx: rand(1.9), vz: rand(1.9), gravity: 6.5, spin: 7 }) },
  // 荧光代码雨：鸭尾正后方水面上的一道字符瀑布(发射逻辑见 SpecialSkins.emitCodeRain)
  'diy-code': { rate: 170, rain: true, make: () => ({ color: pick(['#00ff66', '#00ff66', '#2bff85', '#00d455']), shape: SHAPE.glyph, size: 0.27 + Math.random() * 0.09, life: 0.75, vy: -0.8 - Math.random() * 0.5, spin: 7 }) },
  'diy-smoke': { wake: true, rate: 52, make: () => ({ color: pick(['#1a1625', '#1a1625', '#120e1d', '#261638']), shape: SHAPE.smoke, size: 0.5 + Math.random() * 0.34, life: 1.15, vy: 0.35 + rand(0.35), vx: rand(0.55), vz: rand(0.55), alpha: 0.94, grow: 0.9, spin: rand(2.4) }) },
  'diy-crimson': { wake: true, rate: 84, backing: { color: '#8c0010', size: 0.95, alpha: 0.5, chance: 0.22 }, make: () => ({ color: pick(['#f0001c', '#ff3300', '#ff7a00', '#ffb800']), shape: pick([SHAPE.orb, SHAPE.flame, SHAPE.bigStar]), size: 0.26 + Math.random() * 0.3, life: 1.0, vy: 0.4 + Math.random(), vx: rand(1.0), vz: rand(1.0), spin: 5 }) },
  'diy-stardust': { wake: true, rate: 70, backing: { color: '#24106e', size: 0.95, alpha: 0.46, chance: 0.22 }, make: () => ({ color: pick(['#6a3dff', '#00a8ff', '#ff3fc0', '#ffc400']), shape: pick([SHAPE.bigStar, SHAPE.bigStar, SHAPE.orb, SHAPE.star]), size: 0.18 + Math.random() * 0.3, life: 1.3, vy: 0.2 + rand(0.5), vx: rand(0.9), vz: rand(0.9), spin: 3 }) },
  'diy-koi': { wake: true, rate: 76, make: () => ({ color: pick(['#ff1f3a', '#ff7a00', '#ffcf00', '#12b83c', '#00bfc4', '#1f6bff', '#8b35ff']), shape: pick([SHAPE.orb, SHAPE.orb, SHAPE.bigStar, SHAPE.lotus]), size: 0.28 + Math.random() * 0.26, life: 1.05, vy: 0.4 + Math.random() * 0.8, vx: rand(0.95), vz: rand(0.95), spin: 3 }) }
});
