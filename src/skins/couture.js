// 10 款高定盲盒隐藏款：全部 1024×512 程序化贴图(颜色 + 粗糙/金属/凹凸 + 按需自发光)
import * as THREE from 'three';
import {
  TW, TH, TAU, V, px, py, orm, rgb, rand, pick, seeded, skinTextures, skinMaterial, circle, polyline, petal, grain, voronoi, shade,
  basic, glowing, standard, gold, mesh, headInfo, headPoint, probeModel, surface, twinkles
} from './kit.js';

const { lerp } = THREE.MathUtils;
const DEG = Math.PI / 180;
const X = (deg) => px(deg * DEG);

// 卷草的螺旋线：从外向内收，线宽渐细
function spiral(L, x, y, radius, start, dir, width, styles, turns = 1.6) {
  let last = null;
  for (let i = 0; i <= 28; i++) {
    const t = i / 28;
    const a = start + dir * t * turns * TAU;
    const r = radius * (1 - t * 0.82);
    const p = [x + Math.cos(a) * r, y + Math.sin(a) * r];
    if (last) L.line(polyline([last, p]), width * (1 - t * 0.65), ...styles);
    last = p;
  }
  L.fill(circle(last[0], last[1], width * 0.55), ...styles);
}

/* ================================================================ 黑金巴洛克 */

const blackgoldTextures = () => skinTextures('blackgold', { rough: 0.86, base: '#0b090d' }, (L, r) => {
  grain(L.c, 4, r);
  const styles = ['#e9c36c', orm(0.17, 1, 0.92)];
  const leafStyles = ['#d4a94e', orm(0.24, 1, 0.8)];
  const motif = (x, y, s, flip) => {
    for (const m of [-1, 1]) {
      const cx = x + m * 34 * s;
      const cy = y + flip * 8 * s;
      spiral(L, cx, cy, 30 * s, m > 0 ? Math.PI : 0, m * flip, 6 * s, styles);
      spiral(L, cx + m * 24 * s, cy - flip * 34 * s, 17 * s, flip * Math.PI / 2, -m * flip, 4 * s, styles, 1.4);
      for (let k = 0; k < 5; k++) {
        const a = (m > 0 ? 0 : Math.PI) + m * flip * (-1.5 + k * 0.62);
        L.fill(petal(cx + Math.cos(a) * 28 * s, cy + Math.sin(a) * 28 * s, a + m * 0.35, (23 - k * 2) * s, 8 * s), ...leafStyles);
      }
    }
    for (const a of [-0.65, -0.32, 0, 0.32, 0.65]) L.fill(petal(x, y - flip * 6 * s, -flip * Math.PI / 2 + a, (38 - Math.abs(a) * 26) * s, 9 * s), ...styles);
    L.fill(circle(x, y + flip * 6 * s, 7 * s), ...styles);
    for (let k = 1; k <= 3; k++) L.fill(circle(x, y + flip * (10 + k * 11) * s, (4.4 - k) * s), ...styles);
  };
  for (let i = 0; i < 5; i++) {
    const x = (i + 0.5) * (TW / 5);
    motif(x, py(0.47), 1.08, 1);
    motif(x + TW / 10, py(0.98), 0.9, -1);
    motif(x, py(1.34), 0.66, 1);
  }
  for (const [y0, y1] of [[0.19, 0.2], [0.215, 0.219], [0.705, 0.712]]) L.band(y0, y1, ...styles);
  for (let i = 0; i < 64; i++) L.fill(circle((i + 0.5) * 16, py(0.165), 3.2), ...styles);
});

const blackgoldMaterial = (time, model) => skinMaterial('blackgold', time, {
  model, textures: blackgoldTextures(), bump: 1.8, metalGlow: 0.1, top: [0.1, 0.69, 1 / 1.5],
  params: { sheen: 0.4, sheenColor: '#4a3a52', sheenRoughness: 0.5 },
  emissive: `float sweep = smoothstep(0.93, 1.0, sin((vObj.y + vObj.z + vObj.x * 0.4) * 4.0 - uTime * 1.8));
    totalEmissiveRadiance += vec3(1.0, 0.78, 0.35) * sweep * skinOrm.b * 0.55;`
});

function blackgoldParts(root, model) {
  const head = headInfo(model);
  const crown = new THREE.Group();
  crown.position.set(0.07, head.top - 0.012, head.z - 0.02);
  crown.rotation.set(-0.12, 0, -0.2);
  const wall = (radius, tint, lift) => surface(60, 1, (u, v) => {
    const a = u * TAU;
    const peak = Math.abs(((u * 6) % 1) - 0.5) * 2;
    const h = lift + v * (0.045 + 0.075 * peak ** 2.2);
    return V(Math.sin(a) * radius * (1 + v * 0.18), h, Math.cos(a) * radius * (1 + v * 0.18));
  }, () => tint);
  const black = new THREE.MeshPhysicalMaterial({ color: '#100d12', roughness: 0.25, metalness: 0.7, clearcoat: 1, side: THREE.DoubleSide });
  mesh(crown, wall(0.115, '#ffffff', 0), black);
  const rim = gold('#ecc66a');
  for (const [r, y] of [[0.119, 0.0], [0.126, 0.04]]) mesh(crown, new THREE.TorusGeometry(r, 0.012, 8, 48), rim, V(0, y, 0)).rotation.x = Math.PI / 2;
  const diamond = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.02, emissive: '#8fb4ff', emissiveIntensity: 0.45, flatShading: true });
  const stone = new THREE.OctahedronGeometry(0.019);
  const sparks = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const tip = V(Math.sin(a) * 0.137, 0.126, Math.cos(a) * 0.137);
    mesh(crown, stone, diamond, tip).scale.setScalar(1.1);
    mesh(crown, stone, diamond, V(Math.sin(a + 0.52) * 0.132, 0.022, Math.cos(a + 0.52) * 0.132));
    sparks.push({ point: tip.clone().multiplyScalar(1.12), normal: V(Math.sin(a), 0.2, Math.cos(a)).normalize() });
  }
  root.add(crown);
  return twinkles(crown, sparks, '#fff6d8', 0.06);
}

/* ================================================================ 敦煌飞天 */

const dunhuangTextures = () => skinTextures('dunhuang', { rough: 0.62, base: '#1d6f8e' }, (L, r) => {
  const AZURITE = '#17597e';
  const CINNABAR = '#c4392a';
  const GREEN = '#2f9d8a';
  const GOLD = '#dba93f';
  const paint = orm(0.62, 0, 0.45);
  const gilt = orm(0.4, 0.92, 0.85);
  for (let i = 0; i < 260; i++) L.fill(circle(r(0, TW), r(0, TH), r(8, 34)), i % 2 ? 'rgba(23,89,126,0.28)' : 'rgba(47,157,138,0.18)');
  // 祥云：几团卷涡 + 拖尾
  const cloud = (x, y, s, dir) => {
    for (const [dx, dy, cr] of [[0, 0, 15], [21, 3, 11], [-19, 4, 10]]) L.fill(circle(x + dx * s, y + dy * s, cr * s), '#e9dcc0', paint);
    const tail = new Path2D();
    tail.moveTo(x - dir * 24 * s, y + 12 * s);
    tail.quadraticCurveTo(x - dir * 48 * s, y + 16 * s, x - dir * 66 * s, y + 2 * s);
    tail.quadraticCurveTo(x - dir * 46 * s, y + 6 * s, x - dir * 20 * s, y + 1 * s);
    L.fill(tail, '#e9dcc0', paint);
    spiral(L, x, y, 14 * s, 0, dir, 3 * s, [GOLD, gilt], 1.5);
    spiral(L, x + 21 * s, y + 3 * s, 10 * s, Math.PI, -dir, 2.4 * s, [GOLD, gilt], 1.4);
    spiral(L, x - 19 * s, y + 4 * s, 9 * s, 1, dir, 2.4 * s, [CINNABAR, paint], 1.4);
  };
  // 宝相花：层层莲瓣的团花
  const bloom = (x, y, R) => {
    const ring = (count, from, length, width, fill, twist = 0) => {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + twist;
        const p = petal(x + Math.cos(a) * from, y + Math.sin(a) * from, a, length, width);
        L.fill(p, fill, paint);
        L.line(p, 2.2, GOLD, gilt);
      }
    };
    L.fill(circle(x, y, R * 1.06), AZURITE, paint);
    L.line(circle(x, y, R * 1.06), 3.5, GOLD, gilt);
    ring(8, R * 0.42, R * 0.6, R * 0.34, CINNABAR);
    ring(8, R * 0.4, R * 0.5, R * 0.2, GREEN, TAU / 16);
    ring(8, R * 0.16, R * 0.38, R * 0.22, '#f0e2c4');
    L.fill(circle(x, y, R * 0.25), GOLD, gilt);
    L.fill(circle(x, y, R * 0.13), CINNABAR, paint);
    for (let i = 0; i < 16; i++) L.fill(circle(x + Math.cos((i / 16) * TAU) * R * 0.19, y + Math.sin((i / 16) * TAU) * R * 0.19, 1.8), '#fff0c0', gilt);
  };
  for (const [a, y, s, d] of [[-52, 0.64, 0.9, 1], [52, 0.64, 0.9, -1], [-140, 0.72, 1.1, 1], [138, 0.34, 1, -1], [-45, 0.3, 0.8, -1], [48, 0.3, 0.8, 1], [-105, 1.12, 0.8, 1], [108, 1.1, 0.8, -1], [180, 1.22, 0.9, 1], [-150, 0.36, 0.9, 1]]) cloud(X(a), py(y), s, d);
  bloom(X(0), py(0.47), 52);
  for (const s of [-1, 1]) bloom(X(s * 96), py(0.46), 62);
  bloom(X(180), py(0.52), 54);
  for (const s of [-1, 1]) bloom(X(s * 142), py(1.0), 34);
  // 朱砂下摆 + 泥金水纹
  L.band(0, 0.23, CINNABAR, paint);
  L.band(0.23, 0.248, GOLD, gilt);
  L.band(0.262, 0.268, GOLD, gilt);
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 28; i++) {
      for (const radius of [17, 11, 5]) {
        const arc = new Path2D();
        arc.arc((i + (row % 2) * 0.5) * (TW / 28), py(0.19 - row * 0.05), radius, Math.PI, TAU);
        L.line(arc, 2.2, GOLD, gilt);
      }
    }
  }
  grain(L.c, 7, r, 2);
});

const dunhuangMaterial = (time, model) => skinMaterial('dunhuang', time, {
  model, textures: dunhuangTextures(), bump: 1.4, metalGlow: 0.12, params: { envMapIntensity: 0.8 },
  top: [0.13, 0.66, 0.4],
  emissive: 'totalEmissiveRadiance += diffuseColor.rgb * 0.07 + vec3(1.0, 0.75, 0.35) * pow(facing, 3.5) * 0.2;'
});

// 飘带：TubeGeometry 压扁成绸带，两侧环绕、尾端向后飘
function silkRibbon(root, points, { width, color, opacity, phase }) {
  const curve = new THREE.CatmullRomCurve3(points);
  const segments = 90;
  const radial = 8;
  const geometry = new THREE.TubeGeometry(curve, segments, 1, radial, false);
  const centres = Array.from({ length: segments + 1 }, (_, i) => curve.getPointAt(i / segments));
  const axes = centres.map((_, i) => {
    const t = curve.getTangentAt(i / segments);
    const lean = V(Math.sin(i * 0.12) * 0.5, 1, 0.35);
    const across = lean.addScaledVector(t, -lean.dot(t)).normalize();
    return [across, V().crossVectors(t, across).normalize()];
  });
  const silk = new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.3, emissive: color, emissiveIntensity: 0.4, transparent: true, opacity, depthWrite: false });
  const m = mesh(root, geometry, silk);
  m.frustumCulled = false;
  return (time, power) => {
    const attr = geometry.attributes.position;
    const sway = V();
    for (let i = 0, k = 0; i <= segments; i++) {
      const t = i / segments;
      const end = Math.abs(t - 0.5) * 2; // 两端飘得厉害
      const amp = (0.025 + 0.13 * end ** 3) * power;
      sway.set(Math.sin(time * 3.2 - t * 11 + phase) * amp * 0.6, Math.sin(time * 4.1 - t * 14 + phase) * amp, 0);
      const w = width * Math.sin(Math.PI * (0.04 + t * 0.92)) ** 0.4 * (0.75 + 0.25 * Math.sin(t * 17 + time * 2));
      const [across, normal] = axes[i];
      for (let j = 0; j <= radial; j++, k++) {
        const a = (j / radial) * TAU;
        attr.setXYZ(k,
          centres[i].x + sway.x + across.x * Math.cos(a) * w + normal.x * Math.sin(a) * 0.006,
          centres[i].y + sway.y + across.y * Math.cos(a) * w + normal.y * Math.sin(a) * 0.006,
          centres[i].z + sway.z + across.z * Math.cos(a) * w + normal.z * Math.sin(a) * 0.006);
      }
    }
    attr.needsUpdate = true;
    geometry.computeVertexNormals();
  };
}

function dunhuangParts(root) {
  const path = [[-0.55, 0.82, -1.5], [-0.86, 0.38, -0.8], [-0.84, 0.6, -0.02], [-0.55, 1.02, -0.35], [0, 1.3, -0.56], [0.55, 1.02, -0.35], [0.84, 0.6, -0.02], [0.86, 0.38, -0.8], [0.55, 0.82, -1.5]].map((p) => V(...p));
  const main = silkRibbon(root, path, { width: 0.085, color: '#ffc94a', opacity: 0.68, phase: 0 });
  const edge = silkRibbon(root, path.map((p) => p.clone().add(V(0, -0.1, 0.02))), { width: 0.02, color: '#ff6a4a', opacity: 0.75, phase: 0.5 });
  return (time, duck) => {
    const power = 0.8 + Math.max(0, duck.boostMul - 1) * 1.3;
    main(time, power);
    edge(time, power);
  };
}

/* ================================================================ 星月梵高 */

const vangoghTextures = () => skinTextures('vangogh', { rough: 0.42, base: '#152a66', glow: true }, (L, r) => {
  const stars = [[X(68), py(0.58), 34], [X(-70), py(0.46), 28], [X(128), py(1.02), 30], [X(-135), py(1.1), 36], [X(172), py(0.6), 40], [X(28), py(0.37), 18], [X(-25), py(1.33), 16]];
  const swirls = [[X(110), py(0.55), 1], [X(-105), py(0.72), -1], [X(180), py(0.95), 1], [X(15), py(0.45), -1], [X(-160), py(0.4), 1]];
  const wrapDx = (a, b) => ((((a - b) % TW) + TW * 1.5) % TW) - TW / 2;
  const flow = (x, y) => {
    let vx = 1;
    let vy = Math.sin((x / TW) * TAU * 3) * 0.45;
    let near = Infinity;
    for (const [sx, sy, dir] of [...swirls, ...stars.map(([sx, sy]) => [sx, sy, 1])]) {
      const dx = wrapDx(x, sx);
      const dy = y - sy;
      const d = Math.hypot(dx, dy) + 1;
      const k = 5200 / (d * d + 900);
      vx += (-dy / d) * dir * k;
      vy += (dx / d) * dir * k;
      near = Math.min(near, d);
    }
    return { angle: Math.atan2(vy, vx), near };
  };
  const blues = ['#101f52', '#16317a', '#2250a8', '#2f74c2', '#2f9fae', '#7fbfd8'];
  const yellows = ['#fff1b0', '#ffd45a', '#f4ae2c', '#ffe27a'];
  const stroke = (x, y, angle, length, width, color, emit) => {
    const dx = Math.cos(angle) * length * 0.5;
    const dy = Math.sin(angle) * length * 0.5;
    const path = polyline([[x - dx, y - dy], [x + dx, y + dy]]);
    const h = r(0.25, 0.8);
    L.line(path, width, color, orm(0.42, 0.05, h), emit ?? '#000000');
    L.line(polyline([[x - dx * 0.7, y - dy * 0.7 - 1], [x + dx * 0.7, y + dy * 0.7 - 1]]), width * 0.3, 'rgba(255,255,255,0.16)', orm(0.34, 0.05, Math.min(1, h + 0.2)));
  };
  for (let i = 0; i < 6200; i++) {
    const x = r(0, TW);
    const y = r(0, TH);
    const { angle, near } = flow(x, y);
    const band = Math.floor((Math.sin(near / 13 + x / 90) * 0.5 + 0.5) * 3.2 + r(0, 2.4));
    stroke(x, y, angle, r(13, 26), r(4.5, 7), blues[Math.min(5, band)]);
  }
  // 星与月：暖鹅黄的同心笔触
  for (const [sx, sy, radius] of stars) {
    for (let ring = radius; ring > 3; ring -= 6) {
      const count = Math.round((TAU * ring) / 11);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + ring;
        const inner = ring < radius * 0.62;
        stroke(sx + Math.cos(a) * ring, sy + Math.sin(a) * ring, a + Math.PI / 2, 12, 4.6, inner ? pick(yellows) : r() < 0.45 ? pick(yellows) : '#6fc4bc', inner ? '#8a6a16' : '#241c04');
      }
    }
    L.fill(circle(sx, sy, radius * 0.28), '#fff3c0', orm(0.35, 0.1, 0.9), '#c89a30');
  }
  const [mx, my] = [X(-48), py(0.6)];
  L.fill(circle(mx, my, 22), '#ffcf45', orm(0.35, 0.1, 0.9), '#a87a18');
  L.fill(circle(mx + 11, my - 6, 18), '#1c3c8c', orm(0.45, 0, 0.5), '#000000');
  // 山丘村落与柏树
  const hill = [];
  for (let x = 0; x <= TW; x += 16) hill.push([x, py(0.24 + 0.035 * Math.sin((x / TW) * TAU * 4) + 0.02 * Math.sin((x / TW) * TAU * 9))]);
  L.fill(polyline([...hill, [TW, TH], [0, TH]], true), '#0b1636', orm(0.6, 0, 0.3), '#000000', false);
  for (let i = 0; i < 900; i++) stroke(r(0, TW), r(py(0.24), TH), r(-0.3, 0.3), r(8, 18), r(3, 5), pick(['#122657', '#1a3a4e', '#0d1c40']));
  for (let i = 0; i < 46; i++) {
    const window = new Path2D();
    window.rect(r(0, TW), r(py(0.2), py(0.1)), 5, 6);
    L.fill(window, '#ffc84a', orm(0.4, 0, 0.8), '#b07a10');
  }
  for (const [x, top] of [[X(-100), py(0.66)], [X(-113), py(0.52)]]) {
    for (let i = 0; i < 260; i++) {
      const t = r();
      const y = lerp(top, py(0.1), t);
      stroke(x + r(-1, 1) * (4 + 22 * t) + Math.sin(t * 12) * 5, y, -Math.PI / 2 + r(-0.35, 0.35), r(10, 20), r(3, 5), pick(['#0a1c1c', '#16362a', '#061014']));
    }
  }
});

const vangoghMaterial = (time, model) => skinMaterial('vangogh', time, {
  model, textures: vangoghTextures(), bump: 2.6, params: { clearcoat: 0.25, clearcoatRoughness: 0.3 },
  top: [0.16, 0.62, 1 / 1.5],
  emissive: `totalEmissiveRadiance += SKIN(uEmis).rgb * (0.2 + 0.35 * sin(uTime * 2.4 + vObj.x * 9.0 + vObj.z * 7.0)) + diffuseColor.rgb * 0.08;`
});

function orbitingStars(root, { count = 5, color = '#ffe27a', radius = 0.95 }) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + Math.PI / 2;
    const r = i % 2 ? 0.42 : 1;
    shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: false });
  geometry.center();
  const stars = Array.from({ length: count }, () => mesh(root, geometry, basic(color)));
  return (time) => stars.forEach((star, i) => {
    const a = time * 0.9 + (i / count) * TAU;
    star.position.set(Math.cos(a) * radius, 0.62 + Math.sin(time * 1.7 + i * 2.2) * 0.38, Math.sin(a) * radius);
    star.rotation.set(0, time * 2 + i, time * 1.4);
    star.scale.setScalar(0.042 + 0.014 * Math.sin(time * 6 + i * 3));
  });
}

/* ================================================================ 极光人鱼 */

const mermaidTextures = () => skinTextures('mermaid', { rough: 0.24, metal: 0.55, base: '#c8b0f4' }, (L, r) => {
  const fill = L.c.createLinearGradient(0, py(1.45), 0, py(0.15));
  [[0, '#f2a8e4'], [0.3, '#d3a4f4'], [0.6, '#a9b4fa'], [1, '#9fe8fb']].forEach(([k, color]) => fill.addColorStop(k, color));
  L.c.fillStyle = fill;
  L.c.fillRect(0, 0, TW, TH);
  for (let i = 0; i < 70; i++) {
    const x = r(0, TW);
    const y = r(0, TH);
    const wash = L.c.createRadialGradient(x, y, 0, x, y, 60);
    const tint = pick(['170,255,236', '255,180,240', '170,200,255', '255,240,196']);
    wash.addColorStop(0, `rgba(${tint},0.5)`);
    wash.addColorStop(1, `rgba(${tint},0)`);
    L.c.fillStyle = wash;
    L.c.fillRect(x - 60, y - 60, 120, 120);
  }
  // 叠瓦状鱼鳞：下排压着上排
  const R = TW / 42 / 2;
  for (let row = 0; row * R * 1.15 < TH + R; row++) {
    const y = row * R * 1.15;
    for (let i = 0; i < 42; i++) {
      const x = (i + (row % 2) * 0.5) * R * 2;
      const dome = L.o.createRadialGradient(x, y, 0, x, y, R * 1.08);
      dome.addColorStop(0, orm(0.2, 0.55, 1));
      dome.addColorStop(1, orm(0.3, 0.55, 0.25));
      const half = new Path2D();
      half.arc(x, y, R * 1.08, 0, Math.PI);
      half.closePath();
      L.fill(half, 'rgba(255,255,255,0.05)', dome);
      const rim = new Path2D();
      rim.arc(x, y, R * 1.04, 0.1, Math.PI - 0.1);
      L.line(rim, 2.4, 'rgba(112,76,190,0.55)', orm(0.18, 0.85, 0.1));
      const shine = new Path2D();
      shine.arc(x, y - 1.8, R * 0.92, 0.35, Math.PI - 0.35);
      L.line(shine, 1.6, 'rgba(255,255,255,0.75)', orm(0.12, 0.9, 0.75));
    }
  }
});

const mermaidMaterial = (time, model) => skinMaterial('mermaid', time, {
  model, textures: mermaidTextures(), bump: 1.1,
  params: { clearcoat: 1, clearcoatRoughness: 0.05, iridescence: 1, iridescenceIOR: 1.5, iridescenceThicknessMinimum: 240, iridescenceThicknessMaximum: 640 },
  top: [0.2, 0.7, 1 / 1.5],
  emissive: `vec3 hue = 0.5 + 0.5 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + facing * 1.1 + vObj.y * 0.6 + uTime * 0.07));
    totalEmissiveRadiance += diffuseColor.rgb * 0.08 + hue * (0.03 + 0.3 * facing * facing);`
});

function shellTiara(root, model) {
  const pearl = new THREE.MeshPhysicalMaterial({ color: '#fff6f2', roughness: 0.12, metalness: 0.25, clearcoat: 1, iridescence: 1 });
  const deep = new THREE.Color('#f7a8cc');
  const light = new THREE.Color('#fff4f6');
  const c = new THREE.Color();
  const scallop = surface(56, 10, (u, v) => {
    const a = lerp(-1.25, 1.25, u);
    const rib = Math.abs(Math.sin(u * Math.PI * 7));
    const r = v * 0.17 * (0.9 + 0.1 * rib) * (1 - 0.12 * Math.abs(u - 0.5));
    return V(Math.sin(a) * r, Math.cos(a) * r, v * v * 0.035 + rib * 0.016 * v);
  }, (u, v) => c.lerpColors(light, deep, v * 0.85 + 0.15 * (1 - Math.abs(Math.sin(u * Math.PI * 7)))));
  const tiara = new THREE.Group();
  const spot = headPoint(model, 0, 56 * DEG, 0.01);
  tiara.position.copy(spot.point);
  tiara.rotation.x = -0.28;
  mesh(tiara, scallop, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.2, clearcoat: 1, iridescence: 0.8, side: THREE.DoubleSide }));
  mesh(tiara, new THREE.SphereGeometry(0.035, 16, 12), pearl, V(0, 0.012, 0.025));
  root.add(tiara);
  // 沿额顶的一串珍珠
  const bead = new THREE.SphereGeometry(1, 12, 9);
  for (let i = -5; i <= 5; i++) {
    if (!i) continue;
    const p = headPoint(model, i * 13 * DEG, (55 - Math.abs(i) * 3.4) * DEG, 0.012).point;
    mesh(root, bead, pearl, p).scale.setScalar(0.024 - Math.abs(i) * 0.0022);
  }
  return () => {};
}

/* ================================================================ 浮世绘浪花 */

const ukiyoTextures = () => skinTextures('ukiyo', { rough: 0.8, base: '#e9dcbb' }, (L, r) => {
  grain(L.c, 8, r, 2);
  for (let i = 0; i < 900; i++) {
    const x = r(0, TW);
    const y = r(0, TH);
    L.line(polyline([[x, y], [x + r(-9, 9), y + r(-3, 3)]]), 1, 'rgba(150,120,80,0.2)');
  }
  const INDIGO = '#132c63';
  const SEA = '#1d6c86';
  const PALE = '#7db4c4';
  const FOAM = '#fbf8ee';
  const ink = orm(0.6, 0.05, 0.55);
  const foam = orm(0.72, 0, 0.85);
  // 朱红落日
  const [sx, sy] = [X(0), py(0.56)];
  L.fill(circle(sx, sy, 47), '#b81602', orm(0.62, 0.05, 0.6));
  L.line(circle(sx, sy, 54), 2.5, '#c2401f', orm(0.6, 0.05, 0.6));
  // 浮世绘的横条霞云与头后巨浪纹
  for (const [a, y, w] of [[150, 1.2, 150], [-140, 1.1, 130], [95, 0.98, 90], [-100, 1.3, 100], [180, 0.92, 170]]) {
    for (let k = 0; k < 3; k++) {
      const cloud = new Path2D();
      cloud.roundRect(X(a) - w / 2 + k * 22, py(y) + k * 11, w, 8, 4);
      L.fill(cloud, k === 1 ? '#c8693f' : '#c9a878', orm(0.75, 0, 0.55));
    }
  }
  // 浪爪：一串内卷的白色小钩
  const claw = (x, y, angle, size) => {
    const path = new Path2D();
    path.moveTo(x, y);
    path.quadraticCurveTo(x + Math.cos(angle) * size, y + Math.sin(angle) * size, x + Math.cos(angle + 0.9) * size * 1.15, y + Math.sin(angle + 0.9) * size * 1.15);
    L.line(path, size * 0.34, FOAM, foam);
    L.fill(circle(x + Math.cos(angle + 0.9) * size * 1.15, y + Math.sin(angle + 0.9) * size * 1.15, size * 0.24), FOAM, foam);
  };
  // 翻卷巨浪：dir 为浪头朝向
  const wave = (x, w, h, dir) => {
    const base = py(0.12);
    const at = (u, v) => [x + dir * u * w, base - v * h];
    const body = new Path2D();
    body.moveTo(...at(-0.75, 0));
    body.bezierCurveTo(...at(-0.35, 0.15), ...at(-0.3, 0.95), ...at(0.12, 1));
    body.bezierCurveTo(...at(0.42, 1.04), ...at(0.58, 0.82), ...at(0.5, 0.64));
    body.bezierCurveTo(...at(0.38, 0.82), ...at(0.14, 0.8), ...at(0.1, 0.56));
    body.bezierCurveTo(...at(0.06, 0.28), ...at(0.32, 0.14), ...at(0.7, 0));
    body.closePath();
    L.fill(body, INDIGO, ink);
    for (const [k, color, width] of [[0.82, SEA, 9], [0.66, PALE, 4], [0.5, SEA, 7], [0.34, PALE, 3]]) {
      const stripe = new Path2D();
      stripe.moveTo(...at(-0.75 + (1 - k) * 0.7, 0));
      stripe.bezierCurveTo(...at(-0.35 + (1 - k) * 0.4, 0.15 * k), ...at(-0.3 + (1 - k) * 0.3, 0.95 * k), ...at(0.12, k));
      stripe.quadraticCurveTo(...at(0.3, k + 0.01), ...at(0.4, k - 0.09));
      L.line(stripe, width, color, ink);
    }
    const lip = new Path2D();
    lip.moveTo(...at(-0.2, 0.74));
    lip.bezierCurveTo(...at(-0.08, 0.98), ...at(0.06, 1.01), ...at(0.14, 1));
    lip.bezierCurveTo(...at(0.42, 1.04), ...at(0.58, 0.82), ...at(0.5, 0.64));
    L.line(lip, 11, FOAM, foam);
    const turn = (a) => (dir > 0 ? a : Math.PI - a);
    for (const [u, v, a, s] of [[0.5, 0.66, 1.7, 15], [0.55, 0.76, 0.9, 14], [0.53, 0.9, 0.2, 13], [0.38, 1.0, -0.5, 13], [0.2, 1.03, -1.1, 11], [0.03, 0.99, -1.7, 9]]) {
      claw(...at(u, v), turn(a), s);
    }
    for (let i = 0; i < 16; i++) L.fill(circle(...at(r(0.52, 0.85), r(0.6, 1.12)), r(1.5, 4.5)), FOAM, foam);
  };
  wave(X(78), 160, 215, 1);
  wave(X(-78), 160, 215, -1);
  wave(X(160), 190, 230, 1);
  wave(X(-160), 140, 175, -1);
  // 头顶后侧的小卷浪
  for (const [a, y, s] of [[132, 1.02, 1], [-128, 1.2, -1], [180, 1.18, 1]]) {
    for (const [radius, color, width] of [[30, INDIGO, 10], [19, SEA, 7], [9, PALE, 5]]) {
      const curl = new Path2D();
      curl.arc(X(a), py(y), radius, s > 0 ? Math.PI * 0.75 : Math.PI * 1.6, s > 0 ? Math.PI * 2.4 : Math.PI * 3.25);
      L.line(curl, width, color, ink);
    }
    for (let k = 0; k < 5; k++) claw(X(a) + s * (k * 9 - 6), py(y) - 30 + k * k * 1.8, -1.4 * s + (s > 0 ? 0 : Math.PI), 10);
  }
  // 下摆层层小浪
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 17; i++) {
      const x = (i + (row % 2) * 0.5) * (TW / 16);
      const y = py(0.27 - row * 0.09);
      for (const [radius, color] of [[38, FOAM], [33, row % 2 ? SEA : INDIGO], [23, PALE], [18, INDIGO], [9, SEA]]) {
        const hump = new Path2D();
        hump.arc(x, y + 22, radius, Math.PI, TAU);
        hump.closePath();
        L.fill(hump, color, color === FOAM ? foam : ink);
      }
    }
  }
  L.band(0, 0.1, INDIGO, ink);
  // 飞溅的浪沫
  for (let i = 0; i < 130; i++) L.fill(circle(r(0, TW), r(py(0.9), py(0.34)), r(0.8, 2.4)), 'rgba(29,108,134,0.55)', ink);
});

const ukiyoMaterial = (time, model) => skinMaterial('ukiyo', time, {
  model, textures: ukiyoTextures(), bump: 0.9, params: { envMapIntensity: 0.3 },
  top: [0.0, 0.66, 0.35],
  emissive: 'totalEmissiveRadiance += diffuseColor.rgb * 0.015;'
});

/* ================================================================ 江南水墨 */

const inkwashTextures = () => skinTextures('inkwash', { rough: 0.86, base: '#e8e0c8' }, (L, r) => {
  grain(L.c, 9, r, 2);
  // 远山：多层淡墨，山脊浓、向下晕开
  const g = L.c;
  [[0.68, 0.11, 0.34, 5], [0.56, 0.1, 0.56, 7], [0.41, 0.08, 0.8, 11]].forEach(([height, swing, alpha, freq], layer) => {
    const ridge = [];
    for (let x = 0; x <= TW; x += 6) {
      const t = (x / TW) * TAU;
      const peak = Math.abs(Math.sin(t * freq * 0.5 + layer)) ** 1.8;
      ridge.push([x, py(height - swing + swing * 1.7 * peak + 0.014 * Math.sin(t * 23 + layer * 4))]);
    }
    const wash = g.createLinearGradient(0, py(height + swing * 0.7), 0, py(height - 0.3));
    wash.addColorStop(0, `rgba(16,26,32,${Math.min(1, alpha + 0.22)})`);
    wash.addColorStop(0.4, `rgba(40,58,66,${alpha * 0.72})`);
    wash.addColorStop(1, 'rgba(90,112,112,0)');
    g.fillStyle = wash;
    g.fill(polyline([...ridge, [TW, TH], [0, TH]], true));
    g.strokeStyle = `rgba(24,32,36,${alpha})`;
    g.lineWidth = 2.5 + layer;
    g.stroke(polyline(ridge));
  });
  // 水面留白与淡墨横扫
  for (let i = 0; i < 90; i++) {
    const x = r(0, TW);
    const y = r(py(0.22), py(0.06));
    L.line(polyline([[x, y], [x + r(20, 90), y + r(-2, 2)]]), r(1, 3.5), 'rgba(50,70,78,0.28)');
  }
  // 墨竹
  const bamboo = (x, top, lean, scale) => {
    let cx = x;
    let cy = py(0.12);
    const step = (cy - top) / 4;
    for (let i = 0; i < 4; i++) {
      const nx = cx + lean * step * (0.6 + i * 0.3);
      const ny = cy - step;
      L.line(polyline([[cx, cy], [nx, ny + 4]]), (9 - i * 1.4) * scale, i % 2 ? '#2f5c3a' : '#3b6f45');
      L.line(polyline([[nx - 6 * scale, ny + 2], [nx + 6 * scale, ny]]), 3.2 * scale, '#17301f');
      if (i > 0) {
        for (let k = 0; k < 4; k++) {
          const side = k % 2 ? 1 : -1;
          L.fill(petal(nx + side * 3, ny, (side > 0 ? 0.35 : Math.PI - 0.35) + r(-0.55, 0.75) * side, r(34, 62) * scale, r(8, 11) * scale), pick(['#1f4a2e', '#4c8a52', 'rgba(24,44,30,0.88)', '#35703f']), orm(0.7, 0, 0.7));
        }
      }
      cx = nx;
      cy = ny;
    }
  };
  bamboo(X(84), py(0.68), 0.1, 1);
  bamboo(X(100), py(0.52), -0.12, 0.72);
  bamboo(X(-88), py(0.7), -0.1, 1);
  bamboo(X(-74), py(0.46), 0.16, 0.65);
  bamboo(X(158), py(0.62), 0.06, 0.85);
  // 头后一枝斜出的墨竹与淡墨云气
  for (const [a, y, w] of [[135, 1.0, 120], [-125, 0.96, 110], [180, 0.86, 150]]) {
    const mist = g.createRadialGradient(X(a), py(y), 0, X(a), py(y), w / 2);
    mist.addColorStop(0, 'rgba(50,66,72,0.4)');
    mist.addColorStop(1, 'rgba(50,66,72,0)');
    g.fillStyle = mist;
    g.fillRect(X(a) - w / 2, py(y) - w / 2, w, w);
  }
  for (const [a, y, dir] of [[126, 1.18, 1], [-142, 1.26, -1]]) {
    L.line(polyline([[X(a) - dir * 40, py(y) + 28], [X(a), py(y) + 6], [X(a) + dir * 46, py(y)]]), 4.5, '#24482f');
    for (let k = 0; k < 9; k++) L.fill(petal(X(a) + dir * (k * 9 - 24), py(y) + 14 - k * 1.8, 1.57 - dir * r(0.2, 1.2), r(28, 46), r(7, 9)), pick(['#16321f', '#3f7a46', '#28583a']), orm(0.7, 0, 0.7));
  }
  // 飞鸟
  for (const [x, y, s] of [[X(-130), py(1.08), 13], [X(-122), py(1.14), 9], [X(132), py(1.02), 11]]) {
    const bird = new Path2D();
    bird.moveTo(x - s, y);
    bird.quadraticCurveTo(x - s * 0.4, y - s * 0.7, x, y);
    bird.quadraticCurveTo(x + s * 0.4, y - s * 0.7, x + s, y);
    L.line(bird, 2.4, 'rgba(28,36,40,0.8)');
  }
  // 朱砂方印
  for (const [a, y, size] of [[55, 0.55, 40], [-142, 0.7, 30]]) {
    const x = X(a) - size / 2;
    const top = py(y) - size / 2;
    const seal = new Path2D();
    seal.roundRect(x, top, size, size, 4);
    L.fill(seal, '#bd2a1c', orm(0.5, 0, 0.8));
    L.c.fillStyle = '#fbeee0';
    L.c.font = `700 ${Math.round(size * 0.74)}px "KaiTi", "STKaiti", "SimSun", serif`;
    L.c.textAlign = 'center';
    L.c.textBaseline = 'middle';
    L.c.fillText('鸭', X(a), py(y) + 1);
  }
});

const inkwashMaterial = (time, model) => skinMaterial('inkwash', time, {
  model, textures: inkwashTextures(), bump: 0.5, params: { envMapIntensity: 0.3 },
  top: [0.3, 0.8, 0.12],
  emissive: 'totalEmissiveRadiance += diffuseColor.rgb * 0.015;'
});

/* ================================================================ 教堂彩绘玻璃 */

const GLASS = ['#b30d33', '#1540bd', '#07844d', '#e09210', '#8c0f2a', '#0d2c8a'];

const stainedTextures = () => skinTextures('stained', { rough: 0.07, glow: true, base: '#101010' }, (L) => {
  const cell = voronoi(46, seeded(33));
  const palette = GLASS.map(rgb);
  shade(L, (x, y) => {
    const { id, edge } = cell(x, y);
    if (edge < 2.6) return [[14, 12, 12], [edge / 2.6 * 0.35, 0.42, 0.75], [0, 0, 0]];
    const base = palette[(id * 7 + (id >> 3)) % palette.length];
    // 每块玻璃中心更透亮，带一点流纹
    const k = 0.72 + Math.min(0.55, edge / 34) + 0.09 * Math.sin(x * 0.11 + id) * Math.sin(y * 0.14 + id * 2);
    const color = base.map((c) => Math.min(255, c * k));
    return [color, [0.55 + 0.25 * Math.min(1, edge / 14), 0.06, 0.1], color.map((c) => c * 0.3)];
  });
  const lead = ['#0e0c0c', orm(0.42, 0.75, 0.95), '#000000'];
  const glass = (path, color) => {
    const dim = '#' + rgb(color).map((c) => Math.round(c * 0.36).toString(16).padStart(2, '0')).join('');
    L.fill(path, color, orm(0.06, 0.1, 0.65), dim);
    L.line(path, 4, ...lead);
  };
  // 玫瑰花窗
  const rose = (x, y, R) => {
    glass(circle(x, y, R), '#0d2c8a');
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      glass(petal(x + Math.cos(a) * R * 0.34, y + Math.sin(a) * R * 0.34, a, R * 0.62, R * 0.2), GLASS[i % 2 ? 0 : 3]);
      glass(circle(x + Math.cos(a + TAU / 24) * R * 0.84, y + Math.sin(a + TAU / 24) * R * 0.84, R * 0.085), GLASS[2]);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.26;
      glass(petal(x, y, a, R * 0.4, R * 0.23), i % 2 ? '#2f7ae0' : '#0aa862');
    }
    glass(circle(x, y, R * 0.13), '#ffc233');
    L.line(circle(x, y, R), 7, ...lead);
    L.line(circle(x, y, R * 1.1), 3.5, ...lead);
  };
  rose(X(0), py(0.45), 56);
  for (const s of [-1, 1]) rose(X(s * 98), py(0.5), 72);
  rose(X(180), py(0.56), 68);
  for (const s of [-1, 1]) rose(X(s * 130), py(1.08), 36);
  for (const y of [0.17, 0.74]) {
    L.band(y - 0.012, y + 0.012, ...lead);
    for (let i = 0; i < 36; i++) glass(circle((i + 0.5) * (TW / 36), py(y), 7), GLASS[i % 4]);
  }
});

const stainedMaterial = (time, model) => skinMaterial('stained', time, {
  model, textures: stainedTextures(), bump: 1.6, emissiveGain: 0,
  params: { clearcoat: 1, clearcoatRoughness: 0.02 }, top: [0.18, 0.64, 1 / 1.5],
  emissive: `float light = 0.8 + 0.7 * smoothstep(0.5, 1.0, sin((vObj.y * 1.4 + vObj.x + vObj.z) * 3.0 - uTime * 1.5));
    totalEmissiveRadiance += SKIN(uEmis).rgb * light * (0.9 + facing) + diffuseColor.rgb * pow(facing, 2.4) * 0.6;`
});

/* ================================================================ 迪斯科镜球 */

const TILES = 48;
const discoTextures = () => skinTextures('disco', { rough: 0.6, metal: 0.9, base: '#1d2028' }, (L, r) => {
  const size = TW / TILES;
  for (let j = 0; j * size < TH; j++) {
    for (let i = 0; i < TILES; i++) {
      const tile = new Path2D();
      tile.rect(i * size + 1.2, TH - (j + 1) * size + 1.2, size - 2.4, size - 2.4);
      const v = Math.round(r(178, 252));
      const color = r() < 0.2 ? pick(['#c9e4ff', '#ffd0ee', '#d4ffe8', '#fff0c2', '#e0d2ff']) : `rgb(${v - 6},${v},${Math.min(255, v + 8)})`;
      L.fill(tile, color, orm(0.12, 0.92, 1), null, false);
    }
  }
});

const discoMaterial = (time, model) => skinMaterial('disco', time, {
  model, textures: discoTextures(), bump: 1.4, params: { envMapIntensity: 1.5 },
  top: [0.5, 0.5, 1 / 1.5],
  normal: `vec3 tile = vec3(floor(skinUv * vec2(${TILES}.0, ${TILES / 2}.0)), 1.0);
    // 每块小镜片朝向略有不同，高光一格一格地跳
    normal = normalize(normal + (vec3(h31(tile), h31(tile + 7.0), h31(tile + 13.0)) - 0.5) * 0.42);`,
  emissive: `float beat = floor(uTime * 5.0 + h31(tile + 3.0) * 5.0);
    float flash = step(0.94, h31(tile + beat * 0.37));
    vec3 hue = 0.5 + 0.5 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + h31(tile + beat) + uTime * 0.1));
    totalEmissiveRadiance += mix(vec3(1.0), hue, 0.55) * flash * 0.9 * skinOrm.b + hue * 0.07;`
});

function discoParts(root, model) {
  const ray = probeModel(model);
  const random = seeded(77);
  const centre = V(0, 0.65, 0);
  const points = [];
  while (points.length < 18) {
    const dir = V(random(-1, 1), random(-0.25, 1), random(-1, 1)).normalize();
    const hit = ray(centre.clone().addScaledVector(dir, 3), dir.clone().negate());
    if (hit) points.push({ point: hit.point.addScaledVector(dir, 0.03), normal: dir });
  }
  return twinkles(root, points, '#ffffff', 0.17);
}

/* ================================================================ 太空宇航 */

const astronautTextures = () => skinTextures('astronaut', { rough: 0.48, base: '#f1f2f5', glow: true }, (L, r) => {
  grain(L.c, 4, r, 3);
  const seam = (points) => {
    const path = polyline(points.map(([a, y]) => [X(a), py(y)]));
    L.line(path, 5, '#c3c8d2', orm(0.6, 0, 0.15));
    L.line(path, 1.4, '#8c94a2', orm(0.6, 0, 0.05));
  };
  for (const y of [0.22, 0.68]) seam([[-180, y], [180, y]]);
  for (const s of [-1, 1]) {
    seam([[s * 46, 0.68], [s * 56, 0.22]]);
    seam([[s * 128, 0.68], [s * 128, 0.22]]);
    seam([[s * 100, 0.68], [s * 104, 1.2], [s * 180, 1.26]]);
    for (let k = 0; k < 9; k++) L.fill(circle(X(s * (52 + k * 8.5)), py(0.65), 2.4), '#9aa2b0', orm(0.3, 0.8, 0.9));
    // 体侧红蓝条纹与臂章
    L.fill(polyline([[X(s * 68), py(0.55)], [X(s * 112), py(0.55)], [X(s * 112), py(0.505)], [X(s * 68), py(0.505)]], true), '#d93a2e', orm(0.5, 0, 0.6));
    L.fill(polyline([[X(s * 68), py(0.495)], [X(s * 112), py(0.495)], [X(s * 112), py(0.465)], [X(s * 68), py(0.465)]], true), '#2358c8', orm(0.5, 0, 0.6));
    const patch = new Path2D();
    patch.roundRect(X(s * 90) - 27, py(0.43), 54, 34, 5);
    L.fill(patch, '#2358c8', orm(0.6, 0, 0.7));
    L.line(patch, 3, '#e9b949', orm(0.4, 0.7, 0.8));
  }
  // 胸口红蓝任务徽章
  const [bx, by] = [X(-17), py(0.5)];
  L.fill(circle(bx, by, 34), '#e9b949', orm(0.3, 0.8, 0.9));
  L.fill(circle(bx, by, 29), '#163a8c', orm(0.5, 0, 0.8));
  const swoosh = new Path2D();
  swoosh.moveTo(bx - 28, by + 8);
  swoosh.quadraticCurveTo(bx - 2, by + 2, bx + 24, by - 17);
  swoosh.quadraticCurveTo(bx + 4, by + 12, bx - 26, by + 16);
  L.fill(swoosh, '#e0382c', orm(0.45, 0, 0.9));
  for (let i = 0; i < 8; i++) L.fill(circle(bx + r(-20, 20), by + r(-22, 4), 1.4), '#ffffff', null);
  L.fill(circle(bx - 8, by - 9, 6), '#ffd21f', orm(0.4, 0.2, 1));
  L.c.fillStyle = '#ffffff';
  L.c.font = '800 10px system-ui, sans-serif';
  L.c.textAlign = 'center';
  L.c.fillText('DUCK-1', bx, by + 25);
  // 金属控制面板
  const [cx, cy] = [X(19), py(0.43)];
  const panel = new Path2D();
  panel.roundRect(cx - 38, cy - 26, 76, 56, 8);
  L.fill(panel, '#8d96a6', orm(0.3, 0.85, 0.9));
  L.line(panel, 3, '#4c5464', orm(0.35, 0.8, 0.6));
  const screen = new Path2D();
  screen.rect(cx - 30, cy - 18, 38, 22);
  L.fill(screen, '#0c2418', orm(0.15, 0, 0.5), '#06180e');
  L.line(polyline([[cx - 27, cy - 5], [cx - 18, cy - 5], [cx - 13, cy - 13], [cx - 7, cy + 1], [cx - 2, cy - 5], [cx + 6, cy - 5]]), 2, '#5dff9a', null, '#42e080');
  [['#ff4438', -14], ['#ffc52e', -2], ['#38a8ff', 10]].forEach(([color, dy]) => L.fill(circle(cx + 22, cy + dy, 5), color, orm(0.2, 0.1, 1), color));
  for (let k = 0; k < 4; k++) {
    const toggle = new Path2D();
    toggle.rect(cx - 30 + k * 13, cy + 11, 8, 13);
    L.fill(toggle, k % 2 ? '#e8ecf2' : '#3a4150', orm(0.3, 0.7, 1));
  }
  L.band(0, 0.14, '#9098a6', orm(0.55, 0.3, 0.5));
  L.band(0.14, 0.155, '#2358c8', orm(0.5, 0, 0.7));
});

const astronautMaterial = (time, model) => skinMaterial('astronaut', time, {
  model, textures: astronautTextures(), bump: 1.4, emissiveGain: 0, params: { clearcoat: 0.3 },
  top: [0.02, 0.72, 0.1],
  emissive: `totalEmissiveRadiance += SKIN(uEmis).rgb * (0.8 + 0.5 * step(0.0, sin(uTime * 5.0 + vObj.y * 40.0))) + diffuseColor.rgb * 0.05;`
});

function spaceSuit(root, model) {
  // 头盔要罩住脸和嘴：取头部与嘴所有顶点的外接球
  const box = new THREE.Box3();
  const v = V();
  const neckY = model.anchors.neck[0].y;
  const points = [];
  for (const key of ['body', 'beak', 'eye']) {
    const attr = model.full[key].attributes.position;
    for (let i = 0; i < attr.count; i++) {
      v.fromBufferAttribute(attr, i);
      if (v.y < neckY + 0.12 || v.z < -0.34) continue;
      box.expandByPoint(v);
      if (i % 7 === 0) points.push(v.clone());
    }
  }
  const centre = box.getCenter(V());
  const radius = Math.max(...points.map((p) => p.distanceTo(centre))) + 0.035;
  const visor = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uFloor: { value: neckY + 0.02 } },
    vertexShader: `varying vec3 vN; varying vec3 vView; varying float vY; uniform float uFloor;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vView = -mv.xyz;
        vY = position.y;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec3 vN; varying vec3 vView; varying float vY;
      void main() {
        vec3 n = normalize(vN);
        float rim = pow(1.0 - abs(dot(n, normalize(vView))), 2.2);
        float streak = smoothstep(0.9, 0.97, dot(n, normalize(vec3(-0.5, 0.62, 0.6))));
        float small = smoothstep(0.965, 0.99, dot(n, normalize(vec3(0.62, 0.2, 0.75))));
        float a = 0.045 + rim * 0.55 + streak * 0.6 + small * 0.45;
        vec3 color = mix(vec3(1.0, 0.8, 0.36), vec3(1.0, 0.98, 0.9), streak + small);
        gl_FragColor = vec4(color, min(0.8, a));
        #include <colorspace_fragment>
      }`
  });
  const cut = Math.acos(THREE.MathUtils.clamp((neckY + 0.03 - centre.y) / radius, -1, 1));
  const bubble = mesh(root, new THREE.SphereGeometry(radius, 48, 28, 0, TAU, 0, cut), visor, centre);
  bubble.renderOrder = 4;
  const metal = standard('#dfe4ec', { metalness: 0.85, roughness: 0.25 });
  const ringRadius = radius * Math.sin(cut);
  const collar = mesh(root, new THREE.TorusGeometry(ringRadius, 0.04, 12, 64), metal, V(centre.x, centre.y + radius * Math.cos(cut), centre.z));
  collar.rotation.x = Math.PI / 2;
  mesh(root, new THREE.TorusGeometry(ringRadius + 0.012, 0.012, 8, 64), gold('#e9b949'), collar.position.clone().add(V(0, -0.035, 0))).rotation.x = Math.PI / 2;
  // 背后的双氧推进背包
  const pack = new THREE.Group();
  pack.position.set(0, 0.74, model.anchors.neck[model.anchors.neck.length >> 1].z - 0.36);
  const white = new THREE.MeshPhysicalMaterial({ color: '#f4f5f8', roughness: 0.3, clearcoat: 0.6 });
  mesh(pack, new THREE.BoxGeometry(0.3, 0.34, 0.14), white, V(0, 0, 0.03));
  const flames = [];
  for (const s of [-1, 1]) {
    mesh(pack, new THREE.CapsuleGeometry(0.095, 0.24, 6, 18), white, V(s * 0.15, 0.02, -0.07));
    for (const y of [0.09, -0.06]) mesh(pack, new THREE.TorusGeometry(0.097, 0.012, 6, 24), standard(y > 0 ? '#2358c8' : '#d93a2e'), V(s * 0.15, y, -0.07)).rotation.x = Math.PI / 2;
    mesh(pack, new THREE.CylinderGeometry(0.04, 0.06, 0.07, 14), metal, V(s * 0.15, -0.22, -0.07));
    const flame = mesh(pack, new THREE.ConeGeometry(0.04, 0.2, 12, 1, true).translate(0, 0.1, 0).rotateX(Math.PI), glowing('#8fd4ff', 0.75), V(s * 0.15, -0.255, -0.07));
    flames.push(flame);
  }
  mesh(pack, new THREE.SphereGeometry(0.022, 10, 8), basic('#ff4438'), V(0, 0.1, -0.05));
  root.add(pack);
  return (time, duck) => {
    const power = 0.6 + Math.max(0, duck.boostMul - 1) * 1.8;
    flames.forEach((f, i) => f.scale.set(1, power * (1 + Math.sin(time * 41 + i * 2) * 0.2), 1));
  };
}

/* ================================================================ 金箔琥珀 */

const amberTextures = () => skinTextures('amber', { rough: 0.16, base: '#f09a0c' }, (L, r) => {
  const fill = L.c.createLinearGradient(0, py(1.4), 0, py(0.1));
  [[0, '#ffab14'], [0.45, '#f59408'], [1, '#c96400']].forEach(([k, color]) => fill.addColorStop(k, color));
  L.c.fillStyle = fill;
  L.c.fillRect(0, 0, TW, TH);
  L.band(0, 1.5, null, orm(0.2, 0, 0.2));
  // 顶部垂落的蜂蜜：长短不一的圆头流挂
  const edge = [[0, 0]];
  const tips = [];
  const count = 19;
  for (let i = 0; i < count; i++) {
    const x = (i * TW) / count;
    const w = TW / count;
    const low = py(r(0.9, 1.26));
    const high = py(r(1.3, 1.37));
    edge.push([x, high], [x + w * 0.28, high + 4], [x + w * 0.36, low - 8], [x + w * 0.5, low], [x + w * 0.64, low - 8], [x + w * 0.72, high + 4]);
    tips.push([x + w * 0.5, low - 8, w * 0.17]);
  }
  const honey = new Path2D();
  edge.forEach(([x, y], i) => (i ? honey.lineTo(x, y) : honey.moveTo(x, y)));
  honey.lineTo(TW, py(1.33));
  honey.lineTo(TW, 0);
  honey.closePath();
  L.fill(honey, '#d97400', orm(0.05, 0, 0.8), null, false);
  for (const [x, y, radius] of tips) {
    L.fill(circle(x, y, radius), '#d97400', orm(0.05, 0, 0.9));
    L.line(polyline([[x - radius * 0.35, y - 26], [x - radius * 0.35, y - 2]]), 3.4, 'rgba(255,236,170,0.85)', orm(0.03, 0, 1));
    L.fill(circle(x - radius * 0.35, y + 2, 2.6), '#fff4c8', null);
  }
});

const amberMaterial = (time, model) => skinMaterial('amber', time, {
  model, textures: amberTextures(), bump: 2.4, top: [0.03, 0.95, 0.03],
  params: { clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.8 },
  color: 'diffuseColor.rgb *= vec3(0.56, 0.62, 0.4);',
  // 中心深、边缘透亮模拟蜂蜜的厚薄；沿视线分层取样，碎金箔像悬浮在内部
  emissive: `vec3 sight = normalize(vObj - vObjEye);
    float thin = pow(facing, 1.3);
    float caustic = pow(max(0.0, dot(normal, normalize(vec3(-0.45, -0.6, 0.62)))), 3.0);
    float swirl = n3(vObj * 3.2 + sight * 0.6);
    totalEmissiveRadiance += vec3(0.2, 0.045, 0.0) * smoothstep(0.3, 0.75, swirl) + vec3(0.92, 0.62, 0.02) * (thin * 0.85 + caustic * 0.55);
    for (int k = 3; k >= 0; k--) {
      float depth = 0.02 + float(k) * 0.08;
      vec3 p = (vObj + sight * depth) * 10.5 + float(k) * 3.7;
      vec3 cell = floor(p);
      float seed = h31(cell);
      if (seed < 0.7) continue;
      vec3 q = fract(p) - 0.5;
      q += (vec3(h31(cell + 1.0), h31(cell + 2.0), h31(cell + 3.0)) - 0.5) * 0.4;
      // 三个随机方向的平面相截，得到棱角分明的不规则箔片
      vec3 d1 = normalize(vec3(h31(cell + 4.0), h31(cell + 5.0), h31(cell + 6.0)) - 0.5);
      vec3 d2 = normalize(cross(d1, vec3(0.3, 1.0, 0.2)));
      vec3 d3 = cross(d1, d2);
      float ragged = max(max(abs(dot(q, d1)) * 3.0, abs(dot(q, d2) + dot(q, d3) * 0.5)), abs(dot(q, d3) - dot(q, d2) * 0.7));
      float size = 0.14 + (seed - 0.7) * 0.75;
      float flake = (1.0 - smoothstep(size - 0.035, size, ragged)) * (1.0 - float(k) * 0.2);
      float glint = pow(0.5 + 0.5 * sin(uTime * 2.6 + seed * 71.0 + dot(d1, normal) * 7.0), 4.0);
      vec3 leaf = mix(vec3(0.62, 0.34, 0.0), vec3(1.0, 0.78, 0.12), 0.5 + 0.5 * dot(d1, normalize(vec3(0.4, 0.8, 0.5))));
      leaf = mix(leaf, vec3(1.9, 1.65, 0.8), glint);
      diffuseColor.rgb *= 1.0 - flake;
      totalEmissiveRadiance = mix(totalEmissiveRadiance, leaf, flake);
    }`
});

/* ---------------------------------------------------------------- 导出 */

export const COUTURE_MATERIALS = {
  blackgold: blackgoldMaterial,
  dunhuang: dunhuangMaterial,
  vangogh: vangoghMaterial,
  mermaid: mermaidMaterial,
  ukiyo: ukiyoMaterial,
  inkwash: inkwashMaterial,
  stained: stainedMaterial,
  disco: discoMaterial,
  astronaut: astronautMaterial,
  amber: amberMaterial
};

export const COUTURE_PARTS = {
  blackgold: blackgoldParts,
  dunhuang: dunhuangParts,
  vangogh: (root) => orbitingStars(root, {}),
  mermaid: shellTiara,
  disco: discoParts,
  astronaut: spaceSuit
};

const bubbles = (SHAPE, colors) => ({ color: pick(colors), shape: SHAPE.bubble, size: 0.14 + Math.random() * 0.2, life: 1.1, vy: 0.7 + Math.random() * 0.7, vx: rand(0.7), vz: rand(0.7) });

export const coutureTrails = (SHAPE) => ({
  blackgold: { rate: 42, make: () => ({ color: pick(['#ffd76a', '#e9b23c', '#fff1bc']), shape: pick([SHAPE.spark, SHAPE.spark, SHAPE.star]), size: 0.05 + Math.random() * 0.12, life: 0.9, vy: 0.2 + rand(0.7), vx: rand(0.7), vz: rand(0.7), gravity: 0.5, spin: 3 }) },
  dunhuang: { rate: 14, make: () => ({ color: pick(['#ffd35a', '#ffb53a', '#ffe9a0']), shape: pick([SHAPE.lotus, SHAPE.lotus, SHAPE.glow]), size: 0.18 + Math.random() * 0.16, life: 1.3, vy: 0.3 + Math.random() * 0.4, vx: rand(0.4), vz: rand(0.4), spin: rand(2.5) }) },
  vangogh: { rate: 20, around: true, make: () => ({ color: pick(['#ffe27a', '#fff3c0', '#6fb4ff', '#3fd0c8']), shape: SHAPE.star, size: 0.14 + Math.random() * 0.2, life: 1.0, vy: 0.3 + rand(0.6), vx: rand(0.6), vz: rand(0.6), spin: 5 }) },
  mermaid: { rate: 18, make: () => bubbles(SHAPE, ['#ff9ee0', '#a8c8ff', '#9ff0e6', '#d8b4ff']) },
  ukiyo: { rate: 24, height: 0.2, make: () => (Math.random() < 0.65
    ? { color: pick(['#17397a', '#1d6c86', '#3f8fb4']), shape: SHAPE.wave, size: 0.28 + Math.random() * 0.24, life: 0.9, vy: 0.45 + rand(0.4), grow: 0.5 }
    : { color: '#fbf8ee', size: 0.09 + Math.random() * 0.09, life: 0.7, vy: 0.9 + Math.random(), vx: rand(1.2), vz: rand(1.2), gravity: 3 }) },
  inkwash: { rate: 20, make: () => ({ color: pick(['#2c3438', '#4a565c', '#1a2024']), size: 0.24 + Math.random() * 0.24, life: 1.1, vy: 0.12 + rand(0.2), alpha: 0.34, grow: 1.5 }) },
  stained: { rate: 22, around: true, make: () => ({ color: pick(['#ff2f55', '#2f6bff', '#18c878', '#ffb41f']), shape: pick([SHAPE.square, SHAPE.spark]), size: 0.08 + Math.random() * 0.1, life: 0.9, vy: 0.4 + Math.random() * 0.5, vx: rand(0.7), vz: rand(0.7), spin: 4 }) },
  disco: { rate: 26, make: () => (Math.random() < 0.5
    ? { color: pick(['#ff2fd0', '#19e6ff', '#b4ff2a', '#ffb000', '#9a5cff']), size: 0.36 + Math.random() * 0.3, life: 0.7, vy: rand(0.3), alpha: 0.75, grow: 0.5 }
    : { color: '#ffffff', shape: SHAPE.star, size: 0.14 + Math.random() * 0.14, life: 0.5, vy: 0.4 + rand(0.8), vx: rand(1), vz: rand(1), spin: 6 }) },
  astronaut: { rate: 28, back: 1.0, height: 0.45, make: () => ({ color: pick(['#ffffff', '#cfeaff', '#8fd4ff']), size: 0.14 + Math.random() * 0.14, life: 0.55, vy: -0.4 + rand(0.4), vx: rand(0.4), vz: rand(0.4), alpha: 0.75, grow: 1.2 }) },
  amber: { rate: 22, make: () => ({ color: pick(['#ffd45a', '#ffb81f', '#fff0b0']), shape: pick([SHAPE.square, SHAPE.spark]), size: 0.07 + Math.random() * 0.1, life: 1.0, vy: 0.2 + rand(0.5), vx: rand(0.6), vz: rand(0.6), gravity: 0.8, spin: 5 }) }
});
