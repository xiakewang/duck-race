// 鸭子工厂：环境光 / 身体质感(伪果冻·搪胶·极光·哑光·特别限定) / 五官材质 / 气泡 / 配饰
import { syncDiy } from './skins/diy.js';
import { DIY } from './Diy.js';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { SKINS, ACCESSORIES, FINISHES } from './config.js';
import { MODEL_KEYS, paint, taperedTube } from './DuckModels.js';
import { createSpecialMaterial, createSpecialParts, bodyAnchors } from './SpecialSkins.js';
import { headRing } from './AnimeSkins.js';
import { injectShader } from './Shaders.js';
import { createBeakMaterial } from './skins/kit.js';
import { porcelainTexture, toonGradient, createSkyEnvironment } from './Textures.js';

/* ---------------------------------------------------------------- 环境光 */

export function createStudioEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const texture = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  pmrem.dispose();
  return texture;
}

/* ---------------------------------------------------------------- 身体材质 */

const mixColor = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), k);

// 在标准/物理材质上补效果：同色自发光、菲涅尔光晕、伪透光、彩虹珠光、斜纹
function patchBody(material, { glow = 0, rim, inner, rainbow = 0, stripes }) {
  const uniforms = {
    uGlow: { value: glow },
    uRim: { value: new THREE.Color(rim ?? '#8a7a3c') }, // 默认暖色轮廓边缘光
    uRainbow: { value: rainbow },
    uInner: { value: new THREE.Color(inner ?? '#000000') },
    uStripe: { value: new THREE.Color(stripes ?? '#000000') }
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    if (stripes) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float band = abs(fract((vObj.z + vObj.y * 0.75) * 3.6) - 0.5);
           float stripe = smoothstep(0.30, 0.34, band) * (1.0 - smoothstep(0.72, 0.8, vObj.y));
           diffuseColor.rgb = mix(diffuseColor.rgb, uStripe, stripe);`
        );
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGlow;\nuniform vec3 uRim;\nuniform float uRainbow;\nuniform vec3 uInner;\nuniform vec3 uStripe;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         float facing = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
         // 潮玩手办质感：腹底/背光面压暗(伪环境光遮蔽)，轮廓处一圈柔和边缘光
         float ao = mix(0.74, 1.0, smoothstep(-0.7, 0.45, normal.y));
         diffuseColor.rgb *= ao;
         totalEmissiveRadiance += diffuseColor.rgb * uGlow + (uRim + vec3(0.12, 0.16, 0.22)) * (pow(facing, 2.5) * 1.05 + pow(facing, 5.0) * 0.7);
         // 伪透光：边缘一圈透亮的浅色 + 下腹部像光穿过后聚起的亮斑
         float caustic = pow(max(0.0, dot(normal, normalize(vec3(-0.45, -0.6, 0.62)))), 3.0);
         totalEmissiveRadiance += uInner * (pow(facing, 1.8) * 0.75 + caustic * 0.35);
         vec3 hue = 0.5 + 0.5 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + facing * 1.35 + normal.y * 0.45 + normal.x * 0.2));
         diffuseColor.rgb = mix(diffuseColor.rgb, hue, clamp(uRainbow * (1.4 + 2.6 * facing), 0.0, 0.85));
         totalEmissiveRadiance += hue * uRainbow * (0.15 + 0.9 * facing * facing);`
      );
  };
  material.customProgramCacheKey = () => `duck-body-${stripes ? 'stripes' : 'plain'}`;
  return material;
}

// 漫画风 / 青花瓷 / 毛绒 / 水银。hero 为 true 时用更细的版本，鸭群用 Standard 版
function createStyleMaterial(finish, assets, color, { hero = false, time } = {}) {
  const Base = hero ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const key = `${finish}-${hero ? 'hero' : 'lite'}`;
  const tinted = color ? { color } : {};
  if (finish === 'toon') {
    return injectShader(new THREE.MeshToonMaterial({ ...tinted, gradientMap: assets.gradient }), key, {
      // 色块边界用 smoothstep 过渡：step 的硬边吃不到 MSAA，会出锯齿
      emissive: `totalEmissiveRadiance += diffuseColor.rgb * (0.52 + smoothstep(0.63, 0.69, facing) * 0.28);
        float glint = smoothstep(0.948, 0.962, dot(normal, normalize(vec3(-0.35, 0.62, 0.7))));
        totalEmissiveRadiance += vec3(0.65) * glint;`
    });
  }
  if (finish === 'porcelain') {
    const material = new Base({ color: '#ffffff', roughness: 0.07, metalness: 0, ...(hero ? { clearcoat: 1, clearcoatRoughness: 0.02 } : {}) });
    return injectShader(material, key, {
      uniforms: { uGlaze: { value: assets.porcelain } },
      declare: 'uniform sampler2D uGlaze;',
      color: 'diffuseColor.rgb = texture2D(uGlaze, wrapUv(vObj) * vec2(3.0, 0.645)).rgb * 0.96;',
      emissive: 'totalEmissiveRadiance += diffuseColor.rgb * 0.05 + vec3(0.5, 0.7, 1.0) * pow(facing, 3.0) * 0.18;'
    });
  }
  if (finish === 'plush') {
    const material = new Base({ ...tinted, roughness: 1, metalness: 0, envMapIntensity: 0.55 });
    return injectShader(material, key, {
      color: 'diffuseColor.rgb *= 0.78 + 0.44 * n3(vObj * 46.0) + 0.1 * (n3(vObj * 13.0) - 0.5);',
      // 编织噪点凹凸
      normal: 'normal = normalize(normal + (vec3(n3(vObj * 42.0), n3(vObj * 42.0 + 11.0), n3(vObj * 42.0 + 23.0)) - 0.5) * 0.9);',
      emissive: `float fuzz = pow(facing, 1.7) * (0.55 + 0.9 * n3(vObj * 70.0));
        totalEmissiveRadiance += diffuseColor.rgb * 0.08 + mix(diffuseColor.rgb, vec3(1.0), 0.55) * fuzz * 0.55;`
    });
  }
  const material = new THREE.MeshStandardMaterial({ ...tinted, metalness: 0.95, roughness: 0.06, envMap: assets.sky, envMapIntensity: 1.15 });
  return injectShader(material, key, {
    time,
    // 高模鸭的法线缓慢起伏，像液体在流动
    normal: hero
      ? 'normal = normalize(normal + (vec3(n3(vObj * 4.0 + uTime * 0.9), n3(vObj * 4.0 - uTime * 0.7 + 9.0), n3(vObj * 4.0 + uTime * 0.5 + 21.0)) - 0.5) * 0.22);'
      : ''
  });
}

const STYLE_FINISHES = ['toon', 'porcelain', 'plush', 'mercury'];
const styleColor = (skin, finish) => {
  if (finish === 'porcelain') return new THREE.Color('#ffffff');
  const base = new THREE.Color(skin.vinyl.color);
  if (finish === 'mercury') return base.lerp(new THREE.Color('#eef4ff'), 0.62);
  return base;
};

// 漫画风描边：背面沿平滑顶点法线外扩的深色壳(几何见 DuckModels.outlineGeometry)。
// 权重为 0 的五官区域反而略向内收，保证壳不会和嘴/眼表面争深度
function createOutlineMaterial() {
  const material = new THREE.MeshBasicMaterial({ color: '#2a1c2e', side: THREE.BackSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float outlineW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize(normal) * mix(-0.006, 0.022, outlineW);')
      // 深度上整体后退一小段：脖子/翅膀这类凹沟里钻出来的壳会被表面盖住(不出黑点)，外轮廓背后是空的，描边照常可见
      .replace('#include <project_vertex>', '#include <project_vertex>\nvec4 farther = projectionMatrix * vec4(mvPosition.xyz * (1.0 + 0.09 / length(mvPosition.xyz)), 1.0);\ngl_Position.z = farther.z / farther.w * gl_Position.w;');
  };
  material.customProgramCacheKey = () => 'duck-outline';
  return material;
}

// 玩家与镜头附近的鸭：MeshPhysicalMaterial。果冻不用 transmission(会把整个场景多画一遍)，
// 改用清漆高光 + 菲涅尔边缘透光 + 内部气泡模拟通透感
function heroMaterial(skin, finish) {
  const base = skin.vinyl.color;
  if (skin.stripes) {
    const material = new THREE.MeshPhysicalMaterial({
      ...skin.vinyl,
      roughness: finish === 'matte' ? 0.95 : skin.vinyl.roughness,
      iridescence: finish === 'aurora' ? 1 : 0
    });
    return patchBody(material, { stripes: skin.stripes, rainbow: finish === 'aurora' ? 0.12 : 0 });
  }
  if (finish === 'jelly') {
    const { color, attenuationColor, glow, rim } = skin.jelly;
    const material = new THREE.MeshPhysicalMaterial({
      color: mixColor(color, attenuationColor, 0.85),
      roughness: 0.2,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      emissive: glow,
      emissiveIntensity: 0.1
    });
    return patchBody(material, { rim: new THREE.Color(rim).multiplyScalar(0.5), inner: mixColor(attenuationColor, '#ffffff', 0.18).multiplyScalar(0.42) });
  }
  if (finish === 'aurora') {
    const material = new THREE.MeshPhysicalMaterial({
      color: mixColor(base, '#ffffff', skin.metal ? 0 : 0.12),
      roughness: 0.16,
      metalness: skin.metal ? 1 : 0.35,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      iridescence: 1,
      iridescenceIOR: 1.6,
      iridescenceThicknessMinimum: 250,
      iridescenceThicknessMaximum: 720
    });
    return patchBody(material, { glow: 0.05, rainbow: 0.24 });
  }
  if (finish === 'matte') {
    const color = mixColor(base, '#ffffff', skin.metal ? 0 : 0.12);
    const material = new THREE.MeshPhysicalMaterial({
      color,
      roughness: skin.metal ? 0.6 : 0.95,
      metalness: skin.metal ? 0.75 : 0,
      sheen: 1,
      sheenRoughness: 0.55,
      sheenColor: mixColor(base, '#ffffff', 0.65),
      envMapIntensity: 0.75
    });
    return patchBody(material, { glow: 0.07, rim: mixColor(base, '#ffffff', 0.5).multiplyScalar(0.18) });
  }
  return new THREE.MeshPhysicalMaterial({
    roughness: 0.15,
    clearcoat: 0.8,
    clearcoatRoughness: 0.08,
    ...skin.vinyl,
    emissive: skin.vinyl.emissive
  });
}

// 鸭群：6 种轻量材质 + 逐实例颜色，颜色再多也不增加绘制批次
export const LITE_KINDS = ['jelly', 'vinyl', 'aurora', 'matte', 'metal', 'stripes', ...STYLE_FINISHES];

export function liteKind(skinKey, finish) {
  const skin = SKINS[skinKey];
  if (skinKey === 'porcelain') return 'porcelain';
  if (STYLE_FINISHES.includes(finish)) return finish;
  if (skin.stripes) return 'stripes';
  if (skin.metal && (finish === 'vinyl' || finish === 'matte')) return 'metal';
  return finish;
}

function liteColor(skin, finish) {
  if (STYLE_FINISHES.includes(finish)) return styleColor(skin, finish);
  if (finish === 'jelly' && skin.jelly) return mixColor(skin.jelly.color, skin.jelly.attenuationColor, 0.8);
  if (finish === 'aurora' && !skin.metal && !skin.stripes && !skin.special) return mixColor(skin.vinyl.color, '#ffffff', 0.2);
  return new THREE.Color(skin.vinyl.color);
}

function createLiteMaterials(assets) {
  const make = (params, patch) => patchBody(new THREE.MeshStandardMaterial(params), patch);
  return {
    jelly: make({ roughness: 0.2 }, { glow: 0.08, rim: '#4a4a38' }),
    vinyl: make({ roughness: 0.17 }, { glow: 0.04 }),
    aurora: make({ roughness: 0.18, metalness: 0.35 }, { glow: 0.05, rainbow: 0.24 }),
    matte: make({ roughness: 0.95 }, { glow: 0.12 }),
    metal: make({ roughness: 0.24, metalness: 1 }, { glow: 0.1 }),
    stripes: make({ roughness: 0.75 }, { stripes: SKINS.stealth.stripes }),
    ...Object.fromEntries(STYLE_FINISHES.map((finish) => [finish, createStyleMaterial(finish, assets)]))
  };
}

// 果冻内气泡：折射光会被鸭身颜色染色而看不见，所以单独叠加一层“亮边+高光点”。
// 深度值朝相机偏移 0.75，使其能透过自己的外壳显示，但仍会被前方的其他物体遮挡
function createBubbleMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vView = -mv.xyz;
        gl_Position = projectionMatrix * mv;
        vec4 nearer = projectionMatrix * vec4(mv.xyz * (1.0 - 0.75 / length(mv.xyz)), 1.0);
        gl_Position.z = nearer.z / nearer.w * gl_Position.w;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vView;
      void main() {
        vec3 n = normalize(vN);
        float rim = pow(1.0 - abs(dot(n, normalize(vView))), 1.6);
        float glint = smoothstep(0.86, 0.97, dot(n, normalize(vec3(0.4, 0.6, 0.7))));
        gl_FragColor = vec4(1.0, 0.99, 0.94, min(0.8, 0.03 + rim * 0.5 + glint * 0.8));
        #include <colorspace_fragment>
      }
    `
  });
}

// 肚子和后背里悬浮的小气泡(合并为一次绘制)，避开脸部
function createBubbles(count = 10) {
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const parts = [];
  for (let i = 0; i < count; i++) {
    const b = new THREE.SphereGeometry(0.016 + rand() * 0.026, 10, 8);
    const a = rand() * Math.PI * 2;
    const r = 0.35 + rand() * 0.55;
    b.translate(Math.sin(a) * r * 0.4, 0.18 + rand() * 0.36, Math.cos(a) * r * 0.48 - 0.06);
    parts.push(b);
  }
  return mergeGeometries(parts);
}

/* ---------------------------------------------------------------- 配饰 */

function cowboyHatGeometry(q, anchors) {
  const profile = [
    [0.0, 0.0], [0.28, 0.0], [0.46, 0.02], [0.55, 0.075], [0.56, 0.1], [0.5, 0.075],
    [0.4, 0.05], [0.28, 0.05], [0.255, 0.18], [0.22, 0.31], [0.14, 0.345], [0.0, 0.31]
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const hat = new THREE.LatheGeometry(profile, q.hat);
  const pos = hat.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.3) pos.setY(i, pos.getY(i) + Math.pow(Math.abs(x) / 0.56, 3) * 0.12); // 帽檐两侧上卷
  }
  hat.computeVertexNormals();
  paint(hat, '#9a5b2c');
  const band = new THREE.CylinderGeometry(0.258, 0.274, 0.07, q.hat, 1, true);
  band.translate(0, 0.09, 0);
  paint(band, '#3b2113');
  const merged = mergeGeometries([hat, band]);
  const scale = anchors.headRadius * 2.05;
  merged.scale(scale, scale, scale);
  merged.rotateX(-0.12);
  merged.rotateZ(-0.09);
  merged.translate(0, anchors.headTop - 0.105, anchors.headZ - 0.01);
  return merged;
}

function sunglassesGeometry(q, anchors) {
  const parts = [];
  const forward = new THREE.Vector3(0, 0, 1);
  const lensCenters = [];
  const radius = Math.max(0.105, Math.max(...anchors.eyes.map((e) => e.width)) * 0.72);
  for (const eye of anchors.eyes) {
    const normal = eye.normal.clone().lerp(forward, 0.4).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(forward, normal);
    const center = eye.point.clone().addScaledVector(normal, 0.05);
    lensCenters.push(center);

    const lens = new THREE.SphereGeometry(radius, q.lens, q.lens - 4);
    lens.scale(1.1, 0.82, 0.2);
    paint(lens, '#101018');
    lens.applyQuaternion(turn);
    lens.translate(center.x, center.y, center.z);
    parts.push(lens);

    const glint = new THREE.SphereGeometry(0.026, q.tubeRad + 2, q.tubeRad);
    glint.scale(1.5, 0.6, 0.3);
    glint.rotateZ(0.6);
    paint(glint, '#cfe8ff');
    const spot = new THREE.Vector3(radius * 0.4, radius * 0.3, radius * 0.2).applyQuaternion(turn).add(center);
    glint.translate(spot.x, spot.y, spot.z);
    parts.push(glint);
  }

  const out = (p, amount) => p.clone().add(new THREE.Vector3(Math.sign(p.x) * amount, 0, 0));
  anchors.arms.forEach((points, i) => {
    const side = i === 0 ? -1 : 1;
    const lens = lensCenters.find((c) => Math.sign(c.x) === side);
    if (!lens || points.length < 2) return;
    const start = lens.clone().add(new THREE.Vector3(side * radius, 0, -0.01));
    const arm = [start, ...points.map((p) => out(p, 0.022))];
    parts.push(paint(taperedTube(arm, 0.016, 0.012, q.tubeSeg, q.tubeRad), '#ff4d6d'));
  });

  const bridge = anchors.bridge.filter(Boolean).map((p) => p.clone().add(new THREE.Vector3(0, 0, 0.055)));
  if (bridge.length > 1) parts.push(paint(taperedTube(bridge, 0.016, 0.016, q.tubeSeg, q.tubeRad), '#ff4d6d'));
  return mergeGeometries(parts);
}

function swimRingGeometry(q, anchors) {
  const ring = new THREE.TorusGeometry(0.72, 0.15, q.ringTube, q.ring).toNonIndexed();
  ring.deleteAttribute('uv');
  const pos = ring.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const red = new THREE.Color('#ff3b4e');
  const white = new THREE.Color('#ffffff');
  for (let i = 0; i < pos.count; i += 3) {
    const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
    const cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
    const seg = Math.floor(((Math.atan2(cy, cx) + Math.PI) / (Math.PI * 2)) * 8);
    for (let k = 0; k < 3; k++) (seg % 2 ? red : white).toArray(colors, (i + k) * 3);
  }
  ring.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  ring.rotateX(Math.PI / 2);
  const { center, size } = anchors.waist;
  ring.scale((size.x / 2 + 0.06) / 0.72, 1, (size.z / 2 + 0.04) / 0.72);
  ring.translate(0, 0.3, center.z);
  return mergeVertices(ring);
}

function crownGeometry(q, anchors) {
  const n = q.hat * 2;
  const parts = [];
  const wall = (radius, flip) => {
    const position = [];
    const index = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const peak = Math.abs((((i / n) * 5) % 1) - 0.5) * 2; // 5 个尖
      for (const [y, r] of [[0, radius], [0.085 + 0.11 * peak ** 1.6, radius * 1.14]]) position.push(Math.sin(a) * r, y, Math.cos(a) * r);
    }
    for (let i = 0; i < n; i++) {
      const k = i * 2;
      if (flip) index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
      else index.push(k, k + 2, k + 1, k + 2, k + 3, k + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    return paint(geo, '#ffc42e');
  };
  parts.push(wall(0.165, false), wall(0.15, true));
  const band = new THREE.TorusGeometry(0.162, 0.022, q.tubeRad, q.hat);
  band.rotateX(Math.PI / 2);
  parts.push(paint(band, '#ffd558'));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const pearl = new THREE.SphereGeometry(0.028, q.tubeRad + 3, q.tubeRad + 1);
    pearl.translate(Math.sin(a) * 0.188, 0.2, Math.cos(a) * 0.188);
    parts.push(paint(pearl, '#ffe48a'));
    const gem = new THREE.SphereGeometry(0.027, q.tubeRad + 3, q.tubeRad + 1);
    gem.translate(Math.sin(a) * 0.175, 0.055, Math.cos(a) * 0.175);
    parts.push(paint(gem, i % 2 ? '#2f8bff' : '#ff2f55'));
  }
  const crown = mergeGeometries(parts);
  crown.rotateZ(-0.12);
  crown.translate(0.03, anchors.headTop - 0.045, anchors.headZ);
  return crown;
}

// 头顶椭球面上 x 处的高度
function skullY(anchors, x) {
  const r = anchors.headRadius;
  return anchors.headTop - (r - Math.sqrt(Math.max(0, r * r - x * x)));
}

function leafGeometry(q, anchors) {
  const radius = 0.37;
  const sheet = (flip, lift, color) => {
    const geo = new THREE.RingGeometry(0.001, radius, q.hat, 5, 0.24, Math.PI * 2 - 0.48);
    geo.deleteAttribute('uv');
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getY(i);
      const r = Math.hypot(x, z) / radius;
      const wave = Math.sin(Math.atan2(z, x) * 7) * 0.014 * r * r;
      pos.setXYZ(i, x, lift - r * r * 0.13 + wave, -z);
    }
    if (flip) geo.index.array.reverse();
    geo.computeVertexNormals();
    return paint(geo, color);
  };
  const parts = [sheet(false, 0.008, '#46b83c'), sheet(true, -0.008, '#2c8a2c')];
  for (let i = 0; i < 7; i++) {
    const a = 0.5 + (i / 7) * (Math.PI * 2 - 0.7);
    const points = [0, 0.5, 0.88].map((k) => new THREE.Vector3(Math.cos(a) * radius * k, 0.016 - k * k * 0.13, -Math.sin(a) * radius * k));
    parts.push(paint(taperedTube(points, 0.011, 0.004, 5, 3), '#a6e266'));
  }
  const stem = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.015, 0.09, 0), new THREE.Vector3(0.07, 0.14, 0.01)];
  parts.push(paint(taperedTube(stem, 0.03, 0.018, 6, 5), '#3a9a30'));
  const leaf = mergeGeometries(parts);
  leaf.rotateY(2.2);
  leaf.rotateZ(-0.26);
  leaf.rotateX(-0.08);
  leaf.translate(0.05, anchors.headTop + 0.015, anchors.headZ);
  return leaf;
}

function hornsGeometry(q, anchors) {
  const parts = [];
  for (const side of [-1, 1]) {
    const x = side * 0.21;
    const base = new THREE.Vector3(x, skullY(anchors, x) - 0.05, anchors.headZ + 0.04);
    const points = [[0, 0], [0.055, 0.11], [0.065, 0.21], [0.025, 0.29]].map(([dx, dy]) => base.clone().add(new THREE.Vector3(side * dx, dy, 0)));
    parts.push(paint(taperedTube(points, 0.078, 0.006, q.tubeSeg, q.tubeRad + 2), '#e8132b'));
  }
  return mergeGeometries(parts);
}

function haloGeometry(q, anchors) {
  const halo = new THREE.TorusGeometry(0.25, 0.034, q.tubeRad + 2, q.ring);
  paint(halo, '#ffe566');
  halo.rotateX(Math.PI / 2 - 0.45); // 前沿抬起，正面看也是个圈
  halo.translate(0, anchors.headTop + 0.29, anchors.headZ - 0.04);
  return halo;
}

// Thug Life 像素墨镜：# 黑块，o 高光白块
const PIXELS = ['##################', '.#o#o###..#o#o###.', '..#o#o#....#o#o#..', '...####.....####..'];

function pixelShadesGeometry(q, anchors) {
  const eyes = anchors.eyes;
  const width = Math.abs(eyes[0].point.x - eyes[1].point.x) + 0.34;
  const cell = width / PIXELS[0].length;
  const y = (eyes[0].point.y + eyes[1].point.y) / 2;
  const z = Math.max(eyes[0].point.z, eyes[1].point.z) + 0.085;
  const parts = [];
  const curve = (x) => z - x * x * 0.55;
  PIXELS.forEach((line, row) => {
    [...line].forEach((char, col) => {
      if (char === '.') return;
      const x = (col + 0.5) * cell - width / 2;
      const box = new THREE.BoxGeometry(cell * 1.02, cell * 1.02, 0.035);
      box.translate(x, y + (1.2 - row) * cell, curve(x));
      parts.push(paint(box, char === 'o' ? '#ffffff' : '#08080c'));
    });
  });
  anchors.arms.forEach((points, i) => {
    const side = i === 0 ? -1 : 1;
    if (points.length < 2) return;
    const start = new THREE.Vector3((side * width) / 2, y + cell * 1.2, curve(width / 2));
    const arm = [start, ...points.map((p) => p.clone().add(new THREE.Vector3(side * 0.024, 0.02, 0)))];
    parts.push(paint(taperedTube(arm, 0.017, 0.012, q.tubeSeg, 4), '#08080c'));
  });
  return mergeGeometries(parts);
}

function chainGeometry(q, anchors) {
  const loop = new THREE.CatmullRomCurve3(anchors.neck, true);
  const count = Math.round(loop.getLength() / 0.082);
  const parts = [];
  const matrix = new THREE.Matrix4();
  const tangent = new THREE.Vector3();
  const out = new THREE.Vector3();
  const up = new THREE.Vector3();
  const point = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    loop.getPointAt(i / count, point);
    loop.getTangentAt(i / count, tangent);
    out.set(point.x, 0, point.z - anchors.headZ).addScaledVector(tangent, -tangent.x * point.x - tangent.z * (point.z - anchors.headZ)).normalize();
    up.crossVectors(out, tangent).normalize();
    const link = new THREE.TorusGeometry(0.05, 0.019, q.tubeRad, q.link);
    link.scale(1.25, 0.85, 1);
    // 链环交替：一个贴着脖子平放，一个竖起来
    matrix.makeBasis(tangent, i % 2 ? out : up, i % 2 ? up.clone().negate() : out).setPosition(point);
    link.applyMatrix4(matrix);
    parts.push(paint(link, '#ffc42e'));
  }
  const front = loop.getPointAt(0);
  const medal = new THREE.CylinderGeometry(0.095, 0.095, 0.036, q.hat);
  medal.rotateX(Math.PI / 2 - 0.12);
  medal.translate(front.x, front.y - 0.115, front.z + 0.045);
  parts.push(paint(medal, '#ffd04a'));
  const gem = new THREE.OctahedronGeometry(0.042);
  gem.translate(front.x, front.y - 0.115, front.z + 0.075);
  const indexedGem = mergeVertices(gem);
  indexedGem.computeVertexNormals();
  parts.push(paint(indexedGem, '#fff3b0'));
  return mergeGeometries(parts);
}

// 蛋形小零件：缩放后的球
function blob(q, color, [sx, sy, sz], [x, y, z], roll = 0) {
  const geo = new THREE.SphereGeometry(1, q.lens, Math.max(5, q.lens - 5));
  geo.scale(sx, sy, sz);
  geo.rotateZ(roll);
  geo.translate(x, y, z);
  return paint(geo, color);
}

// 带动画的配饰：几何以支点为原点，支点记在 userData 上
function pivoted(parts, pivot) {
  const geo = mergeGeometries(parts);
  geo.userData.pivot = pivot;
  return geo;
}

function propellerGeometry(q, anchors) {
  const stem = new THREE.CylinderGeometry(0.02, 0.026, 0.2, q.tubeRad + 2);
  stem.translate(0, 0.1, 0);
  const parts = [paint(stem, '#e8442e'), blob(q, '#e8442e', [0.055, 0.04, 0.055], [0, 0.21, 0])];
  for (const side of [-1, 1]) {
    const blade = new THREE.SphereGeometry(1, q.lens, 6);
    blade.scale(0.24, 0.016, 0.075);
    blade.rotateX(side * 0.35);
    blade.translate(side * 0.25, 0.205, 0);
    parts.push(paint(blade, '#ffe21a'));
  }
  for (const part of parts) part.scale(1.3, 1.3, 1.3);
  return pivoted(parts, new THREE.Vector3(0, anchors.headTop - 0.035, anchors.headZ));
}

function sproutGeometry(q, anchors) {
  const stem = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.015, 0.12, 0), new THREE.Vector3(0, 0.23, 0)];
  const parts = [paint(taperedTube(stem, 0.024, 0.016, q.tubeSeg, q.tubeRad), '#4fae2c')];
  for (const side of [-1, 1]) parts.push(blob(q, side < 0 ? '#58c432' : '#7ddd48', [0.13, 0.026, 0.072], [side * 0.11, 0.255, 0], side * 0.38));
  return pivoted(parts, new THREE.Vector3(0, anchors.headTop - 0.035, anchors.headZ));
}

function gogglesGeometry(q, anchors) {
  const ring = anchors.forehead;
  const strap = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring, true), q.tubeSeg * 5, 0.028, q.tubeRad + 1, true);
  strap.deleteAttribute('uv');
  const parts = [paint(strap, '#1f7fd8')];
  const front = ring[0];
  const forward = new THREE.Vector3(0, 0, 1);
  // 两片荧光蓝镜片推在额头上
  for (const side of [-1, 1]) {
    const i = side > 0 ? 2 : ring.length - 2;
    const at = ring[i].clone();
    const normal = new THREE.Vector3(at.x, 0.12, at.z - anchors.headZ).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(forward, normal);
    at.addScaledVector(normal, 0.045);
    const frame = new THREE.TorusGeometry(0.09, 0.028, q.tubeRad + 1, q.link * 2);
    frame.applyQuaternion(turn).translate(at.x, at.y, at.z);
    parts.push(paint(frame, '#19e6d0'));
    const lens = new THREE.SphereGeometry(0.088, q.lens, Math.max(5, q.lens - 5));
    lens.scale(1, 1, 0.34).applyQuaternion(turn).translate(at.x, at.y, at.z);
    parts.push(paint(lens, '#35a8ff'));
    const glint = new THREE.TorusGeometry(0.052, 0.01, 4, q.link, 1.1);
    glint.rotateZ(1.6).translate(0, 0, 0.034).applyQuaternion(turn).translate(at.x, at.y, at.z);
    parts.push(paint(glint, '#ffffff'));
  }
  parts.push(blob(q, '#19e6d0', [0.05, 0.026, 0.035], [front.x, front.y, front.z + 0.045]));
  // 呼吸管：嘴角向上沿头侧绕过头顶
  const eyeY = anchors.eyes[0].point.y;
  const r = anchors.headRadius;
  const z = anchors.headZ;
  const pipe = [[r * 0.6, eyeY - 0.24, z + r * 0.82], [r + 0.08, eyeY - 0.15, z + r * 0.4], [r + 0.075, eyeY + 0.1, z - 0.04], [r + 0.02, anchors.headTop + 0.17, z - 0.09]]
    .map((p) => new THREE.Vector3(...p));
  parts.push(paint(taperedTube(pipe, 0.034, 0.034, q.tubeSeg * 2, q.tubeRad + 2), '#c8ff2e'));
  parts.push(blob(q, '#ff7a1e', [0.052, 0.062, 0.052], pipe[3].toArray()));
  return mergeGeometries(parts);
}

function fishGeometry(q, anchors) {
  const parts = [
    blob(q, '#8fb8d8', [0.29, 0.1, 0.12], [0, 0, 0]),
    blob(q, '#e8f2fb', [0.24, 0.07, 0.105], [0.01, -0.035, 0.012])
  ];
  for (const k of [-1, 1]) parts.push(blob(q, '#5b86ad', [0.11, 0.035, 0.02], [-0.33, k * 0.045, 0], k * 0.62));
  parts.push(blob(q, '#5b86ad', [0.09, 0.045, 0.018], [-0.03, 0.105, 0], -0.2));
  // 翻着白眼：眼珠挤在最上沿
  parts.push(blob(q, '#ffffff', [0.058, 0.058, 0.03], [0.16, 0.035, 0.105]), blob(q, '#14141a', [0.019, 0.019, 0.014], [0.163, 0.076, 0.13]));
  parts.push(blob(q, '#3f5f80', [0.05, 0.012, 0.012], [0.24, -0.035, 0.085], -0.35));
  for (const x of [0.07, -0.06, -0.15]) {
    const gill = new THREE.TorusGeometry(0.062, 0.006, 3, 10, 2.2);
    gill.rotateZ(-1.1).translate(x, 0, 0.108);
    parts.push(paint(gill, '#4f7aa3'));
  }
  const fish = mergeGeometries(parts);
  fish.rotateY(-0.18);
  fish.rotateZ(-0.12);
  fish.translate(0.02, anchors.headTop + 0.045, anchors.headZ + 0.02);
  return fish;
}

function headphonesGeometry(q, anchors) {
  const r = anchors.headRadius;
  const y = anchors.eyes[0].point.y;
  const z = anchors.headZ - 0.1;
  const parts = [];
  for (const side of [-1, 1]) {
    const cup = new THREE.CylinderGeometry(0.15, 0.16, 0.12, q.hat);
    cup.rotateZ(Math.PI / 2).translate(side * (r + 0.05), y, z);
    parts.push(paint(cup, '#1b1e2b'));
    const pad = new THREE.TorusGeometry(0.12, 0.042, q.tubeRad + 1, q.hat);
    pad.rotateY(Math.PI / 2).translate(side * (r - 0.005), y, z);
    parts.push(paint(pad, '#3a3f55'));
    const neon = new THREE.TorusGeometry(0.105, 0.018, q.tubeRad, q.hat);
    neon.rotateY(Math.PI / 2).translate(side * (r + 0.115), y, z);
    parts.push(paint(neon, '#19e6ff'));
    parts.push(blob(q, '#19e6ff', [0.02, 0.045, 0.045], [side * (r + 0.115), y, z]));
  }
  const band = [[-(r + 0.07), y + 0.1], [-r * 0.85, anchors.headTop - 0.04], [0, anchors.headTop + 0.1], [r * 0.85, anchors.headTop - 0.04], [r + 0.07, y + 0.1]]
    .map(([x, by]) => new THREE.Vector3(x, by, z));
  parts.push(paint(taperedTube(band, 0.036, 0.036, q.tubeSeg * 2, q.tubeRad + 2), '#2a2f42'));
  return mergeGeometries(parts);
}

function chefGeometry(q, anchors) {
  const band = new THREE.CylinderGeometry(0.2, 0.19, 0.17, q.hat);
  band.translate(0, 0.07, 0);
  const parts = [paint(band, '#ffffff'), blob(q, '#ffffff', [0.2, 0.17, 0.2], [0, 0.27, 0])];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    parts.push(blob(q, i % 2 ? '#f4f6fa' : '#ffffff', [0.13, 0.125, 0.13], [Math.sin(a) * 0.15, 0.24 + (i % 2) * 0.02, Math.cos(a) * 0.15]));
  }
  const seam = new THREE.TorusGeometry(0.197, 0.012, 4, q.hat);
  seam.rotateX(Math.PI / 2).translate(0, 0.14, 0);
  parts.push(paint(seam, '#d5dae4'));
  const hat = mergeGeometries(parts);
  const scale = anchors.headRadius * 2.1;
  hat.scale(scale, scale, scale);
  hat.rotateX(-0.12);
  hat.rotateZ(0.07);
  hat.translate(0, anchors.headTop - 0.1, anchors.headZ - 0.02);
  return hat;
}

// 全球漂流皇冠：放大的金冠 + 顶上一颗带赤道环的小地球
function globalCrownGeometry(q, anchors) {
  const crown = crownGeometry(q, anchors);
  const base = new THREE.Vector3(0.03, anchors.headTop - 0.045, anchors.headZ);
  crown.translate(-base.x, -base.y, -base.z);
  crown.scale(1.25, 1.35, 1.25);
  const globe = new THREE.SphereGeometry(0.085, q.lens, q.lens - 4);
  globe.translate(0, 0.38, 0);
  const equator = new THREE.TorusGeometry(0.11, 0.012, q.tubeRad, q.hat);
  equator.rotateX(Math.PI / 2 - 0.35);
  equator.translate(0, 0.38, 0);
  const merged = mergeGeometries([crown, paint(globe, '#2f9dff'), paint(equator, '#fff3b0')]);
  merged.translate(base.x, base.y, base.z);
  return merged;
}

// 烈焰王者皇冠：赤红冠体 + 冠尖窜起的火舌
function flameCrownGeometry(q, anchors) {
  const base = new THREE.Vector3(0.03, anchors.headTop - 0.045, anchors.headZ);
  const crown = paint(crownGeometry(q, anchors), '#e0341c');
  crown.translate(-base.x, -base.y, -base.z);
  crown.scale(1.3, 1.25, 1.3);
  const parts = [crown];
  for (let i = 0; i < 5; i++) {
    const a = ((i + 0.5) / 5) * Math.PI * 2;
    for (const [color, radius, height, y] of [['#ff7a1f', 0.055, 0.22, 0.3], ['#ffd83a', 0.028, 0.13, 0.27]]) {
      const flame = new THREE.ConeGeometry(radius, height, q.tubeRad + 3);
      flame.translate(Math.sin(a) * (0.2 + (y < 0.3 ? 0.025 : 0)), y, Math.cos(a) * (0.2 + (y < 0.3 ? 0.025 : 0)));
      parts.push(paint(flame, color));
    }
  }
  const merged = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
  merged.translate(base.x, base.y, base.z);
  return merged;
}

// 战神头盔：青铜盔顶 + 盔沿 + 红缨脊
function warHelmGeometry(q, anchors) {
  const r = anchors.headRadius * 0.86;
  const dome = new THREE.SphereGeometry(r, q.hat, Math.ceil(q.hat / 2), 0, Math.PI * 2, 0, Math.PI * 0.42);
  const rim = new THREE.TorusGeometry(r * Math.sin(Math.PI * 0.42), 0.028, q.tubeRad + 2, q.hat);
  rim.rotateX(Math.PI / 2);
  rim.translate(0, r * Math.cos(Math.PI * 0.42), 0);
  const parts = [paint(dome, '#c9983f'), paint(rim, '#ffd76a')];
  for (let i = 0; i < 9; i++) {
    const a = -0.85 + (i / 8) * 2.0; // 从额前弧向脑后
    const plume = new THREE.ConeGeometry(0.06, 0.2 - Math.abs(i - 4) * 0.012, q.tubeRad + 3);
    plume.scale(0.5, 1, 1);
    plume.translate(0, r + 0.07, 0);
    plume.rotateX(-a);
    parts.push(paint(plume, '#d6202f'));
  }
  const merged = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
  merged.translate(0, anchors.headTop - r + 0.035, anchors.headZ - 0.02);
  return merged;
}

// 白银战翼：背后左右各一排层叠羽刃
function silverWingsGeometry(q, anchors) {
  const parts = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const length = 0.62 - i * 0.075;
      const feather = new THREE.ConeGeometry(0.085 - i * 0.007, length, q.tubeRad + 3);
      feather.scale(1, 1, 0.22);
      feather.translate(0, length / 2, 0);
      feather.rotateZ(-side * (0.55 + i * 0.34));
      feather.rotateY(side * 0.42);
      feather.translate(side * 0.17, 0.66 - i * 0.012, anchors.rear.back + 0.1 - i * 0.012);
      parts.push(paint(feather, i % 2 ? '#aebdd6' : '#eef3fc'));
    }
    const joint = new THREE.SphereGeometry(0.075, q.lens, q.lens - 4);
    joint.translate(side * 0.17, 0.66, anchors.rear.back + 0.1);
    parts.push(paint(joint, '#8fb4ff'));
  }
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}

const BUILDERS = {
  flameCrown: flameCrownGeometry,
  warHelm: warHelmGeometry,
  silverWings: silverWingsGeometry,
  globalCrown: globalCrownGeometry,
  propeller: propellerGeometry,
  goggles: gogglesGeometry,
  fish: fishGeometry,
  headphones: headphonesGeometry,
  sprout: sproutGeometry,
  chef: chefGeometry,
  cowboyHat: cowboyHatGeometry,
  crown: crownGeometry,
  leaf: leafGeometry,
  horns: hornsGeometry,
  halo: haloGeometry,
  sunglasses: sunglassesGeometry,
  pixelShades: pixelShadesGeometry,
  chain: chainGeometry,
  swimRing: swimRingGeometry
};

const accessoryGeometries = (q, anchors) =>
  Object.fromEntries(Object.keys(ACCESSORIES).map((key) => [key, BUILDERS[key](q, anchors)]));

export function accessoryMotion(anim, time, phase, rotation) {
  if (anim === 'spin') rotation.set(0, time * 22 + phase, 0);
  else rotation.set(Math.sin(time * 2.3 + phase) * 0.1, 0, Math.sin(time * 3.2 + phase) * 0.24);
}

/* ---------------------------------------------------------------- 工厂 */

export class DuckFactory {
  // models 来自 loadDuckModels()；time 是特别皮肤着色器共用的时间 uniform
  constructor(models, time, renderer) {
    this.models = models;
    this.time = time;
    this.assets = { gradient: toonGradient(), porcelain: porcelainTexture(), sky: createSkyEnvironment(renderer) };
    this.outlineMaterial = createOutlineMaterial();
    this.accessories = {};
    for (const key of MODEL_KEYS) {
      // 额头一圈的表面点，护目镜沿着它绑
      const base = models[key].anchors;
      const eyeY = (base.eyes[0].point.y + base.eyes[1].point.y) / 2;
      const anchors = { ...base, rear: bodyAnchors(models[key]), forehead: headRing(models[key].full.body, base, Math.min(base.headTop - 0.14, eyeY + 0.19)) };
      this.accessories[key] = {
        hero: accessoryGeometries({ hat: 32, lens: 18, tubeSeg: 14, tubeRad: 6, ring: 48, ringTube: 12, link: 12 }, anchors),
        lite: accessoryGeometries({ hat: 12, lens: 8, tubeSeg: 5, tubeRad: 3, ring: 18, ringTube: 5, link: 6 }, anchors)
      };
    }

    this.heroBodies = new Map(); // 按 皮肤+质感 懒创建并缓存
    this.liteBodies = createLiteMaterials(this.assets);
    this.liteColors = {};
    this.lidColors = {};
    for (const [key, skin] of Object.entries(SKINS)) {
      this.lidColors[key] = new THREE.Color(skin.lid.color);
      for (const finish of Object.keys(FINISHES)) this.liteColors[`${key}|${finish}`] = liteColor(skin, key === 'porcelain' ? 'porcelain' : finish);
    }
    // 五官材质与皮肤无关
    this.beakMaterial = new THREE.MeshStandardMaterial({ color: '#ff7a00', roughness: 0.88, envMapIntensity: 0.35 });
    this.specialBeaks = new Map(); // 限定皮肤的专属鸭嘴，懒创建
    this.blackEyeMaterial = new THREE.MeshPhysicalMaterial({ color: '#111111', roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03 });
    this.whiteEyeMaterial = new THREE.MeshPhysicalMaterial({
      color: '#ffffff', roughness: 0.12, clearcoat: 1, emissive: '#ffffff', emissiveIntensity: 0.12
    });
    // 瞳孔与反光点共用：顶点色区分黑白，白点靠少量自发光保持明亮
    this.pupilMaterial = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.1, clearcoat: 1 });
    this.pupilMaterial.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n totalEmissiveRadiance += smoothstep(0.5, 1.0, vColor.rgb) * 0.7;'
      );
    };
    this.lidMaterials = {};
    for (const [key, skin] of Object.entries(SKINS)) {
      this.lidMaterials[key] = new THREE.MeshPhysicalMaterial({ roughness: 0.22, clearcoat: 0.6, ...skin.lid });
    }
    // 泪滴用 alpha 半透明
    this.tearMaterial = new THREE.MeshPhysicalMaterial({
      color: '#6cc8ff', roughness: 0.02, metalness: 0, ior: 1.33, clearcoat: 1, clearcoatRoughness: 0.02,
      transparent: true, opacity: 0.68, depthWrite: false, envMapIntensity: 2.2, emissive: '#1583d8', emissiveIntensity: 0.4
    });
    this.liteLidMaterial = new THREE.MeshStandardMaterial({ roughness: 0.3 });
    const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 });
    const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 1, emissive: '#3a2600' });
    const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    // 耳机：顶点色里的青色部分自发光，当霓虹灯环
    const neon = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3 });
    neon.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor.rgb * step(0.5, vColor.b - vColor.r) * 1.1;'
      );
    };
    neon.customProgramCacheKey = () => 'acc-neon';
    const silver = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.24, metalness: 0.9, emissive: '#1c2740' });
    const special = { crown: metal, globalCrown: metal, warHelm: metal, flameCrown: glow, silverWings: silver, chain: metal, halo: glow, headphones: neon };
    this.accessoryMaterials = Object.fromEntries(Object.keys(ACCESSORIES).map((key) => [key, special[key] ?? plain]));
    this.bubbleMaterial = createBubbleMaterial();
    this.bubbleGeometry = createBubbles();
  }

  // 限定皮肤可用 beakMaterial 指定专属鸭嘴，其余沿用亮橘色
  beak(skinKey) {
    const spec = SKINS[skinKey].beakMaterial;
    if (!spec) return this.beakMaterial;
    let material = this.specialBeaks.get(skinKey);
    if (!material) this.specialBeaks.set(skinKey, (material = createBeakMaterial(spec)));
    return material;
  }

  heroBody(skinKey, finish, modelKey = MODEL_KEYS[0]) {
    const special = SKINS[skinKey].special;
    // 特别皮肤的衣领高度随造型变化，材质按造型缓存(贴图仍按皮肤名共用)
    const cacheKey = special ? `${skinKey}|${modelKey}` : `${skinKey}|${finish}`;
    let material = this.heroBodies.get(cacheKey);
    if (!material) {
      const skin = SKINS[skinKey];
      if (skinKey === 'porcelain') material = createStyleMaterial('porcelain', this.assets, styleColor(skin, 'porcelain'), { hero: true, time: this.time });
      else if (special) material = createSpecialMaterial(skinKey, this.time, this.models[modelKey]);
      else if (STYLE_FINISHES.includes(finish)) material = createStyleMaterial(finish, this.assets, styleColor(skin, finish), { hero: true, time: this.time });
      else material = heroMaterial(skin, finish);
      this.heroBodies.set(cacheKey, material);
    }
    return material;
  }

  liteColor(skinKey, finish) {
    return this.liteColors[`${skinKey}|${finish}`];
  }

  eyeMaterial(modelKey) {
    return this.models[modelKey].whiteEyes ? this.whiteEyeMaterial : this.blackEyeMaterial;
  }

  // 创建一只高品质独立鸭(玩家 / 镜头附近)，之后用 applyLook 换装
  createHeroDuck() {
    const group = new THREE.Group();
    const first = this.models[MODEL_KEYS[0]].full;
    const parts = {
      body: new THREE.Mesh(first.body, this.heroBody('classic', 'jelly')),
      beak: new THREE.Mesh(first.beak, this.beakMaterial),
      eye: new THREE.Mesh(first.eye, this.blackEyeMaterial),
      tear: new THREE.Mesh(new THREE.BufferGeometry(), this.tearMaterial),
      pupil: new THREE.Mesh(new THREE.BufferGeometry(), this.pupilMaterial),
      lid: new THREE.Mesh(new THREE.BufferGeometry(), this.lidMaterials.classic)
    };
    parts.tear.renderOrder = 1; // 半透明泪滴要画在眼珠之后
    const bubbles = new THREE.Mesh(this.bubbleGeometry, this.bubbleMaterial);
    const outline = new THREE.Mesh(first.outline, this.outlineMaterial);
    group.add(...Object.values(parts), bubbles, outline);
    const accessories = {};
    for (const [key, geometry] of Object.entries(this.accessories[MODEL_KEYS[0]].hero)) {
      accessories[key] = new THREE.Mesh(geometry, this.accessoryMaterials[key]);
      accessories[key].visible = false;
      group.add(accessories[key]);
    }
    group.userData = { parts, bubbles, outline, accessories, specials: new Map(), special: null };
    return group;
  }

  applyLook(group, modelKey, skinKey, finish, accessoryList) {
    const { parts, bubbles, outline, accessories } = group.userData;
    const geometries = this.models[modelKey].full;
    for (const [key, mesh] of Object.entries(parts)) {
      mesh.visible = Boolean(geometries[key]);
      if (geometries[key]) mesh.geometry = geometries[key];
    }
    if (skinKey === 'diy') syncDiy(this);
    parts.body.material = this.heroBody(skinKey, finish, modelKey);
    parts.beak.material = this.beak(skinKey);
    parts.eye.material = this.eyeMaterial(modelKey);
    parts.lid.material = this.lidMaterials[skinKey];
    const skin = SKINS[skinKey];
    bubbles.visible = skin.special ? ['ghost', 'berry', 'soda'].includes(skinKey) : finish === 'jelly' && !skin.stripes;
    outline.geometry = geometries.outline;
    outline.visible = !skin.special && finish === 'toon';
    for (const [key, mesh] of Object.entries(accessories)) {
      const geometry = this.accessories[modelKey].hero[key];
      mesh.geometry = geometry;
      if (geometry.userData.pivot) mesh.position.copy(geometry.userData.pivot);
      // 皮肤自带部件(草帽、恶魔角等)占用的部位，同部位配饰让位
      mesh.visible = accessoryList.includes(key) && !skin.hides?.includes(ACCESSORIES[key].slot);
    }
    this.#applySpecial(group, modelKey, skin.special ? skinKey : null);
  }

  // 竹蜻蜓旋转、小草芽摆动
  animateAccessories(group, time, phase) {
    for (const [key, mesh] of Object.entries(group.userData.accessories)) {
      const { anim } = ACCESSORIES[key];
      if (anim && mesh.visible) accessoryMotion(anim, time, phase, mesh.rotation);
    }
  }

  // 专属挂件按 皮肤+造型 懒创建，挂在各自的高模鸭上
  #applySpecial(group, modelKey, skinKey) {
    const data = group.userData;
    const id = skinKey && (skinKey === 'diy' ? `diy|${modelKey}|${DIY.version}` : `${skinKey}|${modelKey}`);
    // DIY 配置变了：旧挂件整套丢掉重建
    if (skinKey === 'diy') {
      for (const [key, old] of data.specials) {
        if (key.startsWith('diy|') && key !== id) {
          group.remove(old.root);
          data.specials.delete(key);
        }
      }
    }
    let parts = id ? data.specials.get(id) : null;
    if (id && !parts) {
      parts = createSpecialParts(skinKey, this.models[modelKey], this.accessories[modelKey].hero);
      data.specials.set(id, parts);
      group.add(parts.root);
    }
    if (data.special && data.special !== parts) data.special.root.visible = false;
    if (parts) parts.root.visible = true;
    data.special = parts;
  }
}
