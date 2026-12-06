// 8 款影视风格原创限定皮肤：高清程序化贴图 + 专属鸭嘴 + 一两件干净利落的配件
import * as THREE from 'three';
import { paint, taperedTube } from '../DuckModels.js';
import {
  TW, TH, TAU, V, px, py, orm, rand, pick, skinTextures, skinMaterial, cachedTexture, circle, polyline, grain, voronoi, shade,
  basic, glowing, standard, painted, gold, mesh, fuse, headInfo, headPoint, headShell, frontPoint, topPoint,
  surface, blade, ribbon, flutter, cape, collarRing, eyeFrames
} from './kit.js';

const { lerp } = THREE.MathUtils;
const DEG = Math.PI / 180;
const X = (deg) => px(deg * DEG);

const band = (L, y0, y1, color, o, e) => L.band(y0, y1, color, o, e);

// 贴着额头的一圈点(0 号在正前方)
const headLoop = (model, pitch, lift, count = 40) => Array.from({ length: count }, (_, i) => headPoint(model, (i / count) * TAU, pitch * DEG, lift).point);

/* ================================================================ 金箍行者 */

const monkeyTextures = () => skinTextures('monkey', { rough: 0.76, metal: 0.25, base: '#3d2614' }, (L, r) => {
  grain(L.c, 10, r, 2);
  // 哑光古铜甲片：叠瓦
  const w = TW / 26;
  for (let row = 0; row < 24; row++) {
    const y = row * 24;
    for (let i = 0; i < 26; i++) {
      const x = (i + (row % 2) * 0.5) * w;
      const plate = new Path2D();
      plate.moveTo(x - w * 0.48, y);
      plate.lineTo(x + w * 0.48, y);
      plate.lineTo(x + w * 0.48, y + 17);
      plate.quadraticCurveTo(x, y + 36, x - w * 0.48, y + 17);
      plate.closePath();
      L.fill(plate, r() < 0.5 ? '#4a2d17' : '#563519', orm(0.72, 0.4, 0.55));
      L.line(plate, 2, '#241408', orm(0.8, 0.2, 0.05));
      L.fill(circle(x, y + 7, 2.2), '#8a6330', orm(0.35, 0.9, 0.95));
    }
  }
  // 肩胸烫金锁子甲(山字纹)
  const mail = (points) => {
    const region = polyline(points.map(([a, y]) => [X(a), py(y)]), true);
    for (const g of [L.c, L.o]) {
      for (const dx of [-TW, 0, TW]) {
        g.save();
        g.translate(dx, 0);
        g.clip(region);
        g.fillStyle = g === L.c ? '#24150a' : orm(0.7, 0.2, 0.2);
        g.fillRect(-TW, 0, TW * 3, TH);
        g.strokeStyle = g === L.c ? '#e4b450' : orm(0.2, 1, 0.95);
        g.lineWidth = 3.2;
        for (let row = 0; row < TH / 11; row++) {
          for (let i = -2; i < TW / 20 + 2; i++) {
            const x = i * 20 + (row % 2) * 10;
            const y = row * 11;
            g.beginPath();
            g.moveTo(x - 9, y + 9);
            g.lineTo(x, y);
            g.lineTo(x + 9, y + 9);
            g.moveTo(x, y);
            g.lineTo(x, y + 8);
            g.stroke();
          }
        }
        g.restore();
      }
    }
    L.line(region, 8, '#c8933a', orm(0.22, 1, 0.9));
    L.line(region, 2, '#5a3a12', orm(0.5, 0.8, 0.5));
  };
  mail([[-46, 0.68], [0, 0.6], [46, 0.68], [34, 0.4], [0, 0.29], [-34, 0.4]]);
  for (const s of [-1, 1]) mail([[s * 60, 0.76], [s * 124, 0.78], [s * 118, 0.5], [s * 92, 0.42], [s * 66, 0.52]]);
  // 护心镜
  L.fill(circle(X(0), py(0.47), 27), '#f0c15a', orm(0.15, 1, 1));
  L.fill(circle(X(0), py(0.47), 18), '#7a4e1c', orm(0.3, 0.9, 0.5));
  L.fill(circle(X(0), py(0.47), 10), '#ffd978', orm(0.1, 1, 1));
  // 束腰与下摆
  band(L, 0.215, 0.275, '#701612', orm(0.8, 0, 0.7));
  for (const y of [0.215, 0.268]) band(L, y, y + 0.009, '#d9a843', orm(0.22, 1, 0.95));
  for (let i = 0; i < 30; i++) L.fill(circle((i + 0.5) * (TW / 30), py(0.245), 5), '#e8bd5c', orm(0.2, 1, 1));
});

const monkeyMaterial = (time, model) => skinMaterial('monkey', time, {
  model, textures: monkeyTextures(), bump: 1.5, metalGlow: 0.08, top: [0.02, 0.66, 1 / 1.5],
  emissive: 'totalEmissiveRadiance += diffuseColor.rgb * 0.05 + vec3(0.9, 0.55, 0.15) * pow(facing, 3.2) * 0.28;'
});

function monkeyParts(root, model) {
  const head = headInfo(model);
  const metal = gold('#ffcc4a', { emissiveIntensity: 0.55, roughness: 0.18 });
  // 紧箍：额前收口处向两侧卷起
  const pitch = Math.atan2(head.up * 0.55, head.r);
  const at = (yaw, dy = 0, lift = 0.03) => headPoint(model, yaw, pitch, lift).point.add(V(0, dy, 0));
  for (const [dy, radius] of [[0.018, 0.017], [-0.018, 0.011]]) {
    const points = Array.from({ length: 40 }, (_, i) => at(0.18 + (i / 39) * (TAU - 0.36), dy));
    mesh(root, taperedTube(points, radius, radius, 120, 8), metal);
  }
  const curls = [-1, 1].map((s) => {
    const points = [at(s * 0.18, 0.018), at(s * 0.07, 0.034, 0.04)];
    const centre = at(s * 0.1, 0.072, 0.045);
    for (let i = 1; i <= 16; i++) {
      const t = i / 16;
      const a = -Math.PI / 2 + t * 4.6;
      const radius = 0.043 * (1 - t * 0.7);
      points.push(V(centre.x - s * Math.cos(a) * radius, centre.y + Math.sin(a) * radius, centre.z));
    }
    return taperedTube(points, 0.016, 0.007, 60, 7);
  });
  mesh(root, fuse(curls), metal);
  mesh(root, new THREE.SphereGeometry(0.026, 14, 10), basic('#ff5a2a'), at(0, 0.008, 0.045));
  const glow = mesh(root, taperedTube(headLoop(model, pitch / DEG, 0.032).concat(at(0, 0, 0.032)), 0.045, 0.045, 100, 8), glowing('#ffb81f', 0.14));
  // 暗红领口与短披风
  const red = standard('#7c1410', { roughness: 0.85, side: THREE.DoubleSide });
  const neck = model.anchors.neck;
  mesh(root, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(neck, true), 72, 0.055, 10, true), red);
  mesh(root, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(neck.map((p) => p.clone().add(V(p.x * 0.05, -0.062, (p.z - head.z) * 0.05))), true), 72, 0.03, 8, true), red);
  const sway = cape(root, model, { color: '#8a1712', lining: '#4c0a08', length: 0.82, near: 0.42, far: 0.78 });
  return (time, duck) => {
    sway(time, duck);
    glow.material.opacity = 0.11 + Math.sin(time * 4) * 0.06;
  };
}

/* ================================================================ 古宅贴符 */

const talismanTextures = () => skinTextures('talisman', { rough: 0.68, base: '#151d45' }, (L, r) => {
  const GOLD = '#a8894a';
  const gilt = orm(0.38, 0.75, 0.75);
  const dim = '#37457c';
  const silk = orm(0.5, 0.1, 0.65);
  // 缎面暗纹团花
  const medallion = (x, y, R) => {
    L.line(circle(x, y, R), 3, dim, silk);
    L.line(circle(x, y, R * 0.8), 1.6, dim, silk);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      L.line(circle(x + Math.cos(a) * R * 0.52, y + Math.sin(a) * R * 0.52, R * 0.2), 2.6, dim, silk);
      L.fill(circle(x + Math.cos(a + 0.39) * R * 0.68, y + Math.sin(a + 0.39) * R * 0.68, 3), dim, silk);
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU - 1.57;
      L.fill(circle(x + Math.cos(a) * R * 0.17, y + Math.sin(a) * R * 0.17, R * 0.13), dim, silk);
    }
    L.fill(circle(x, y, R * 0.09), GOLD, gilt);
  };
  for (const [a, y, R] of [[0, 0.46, 44], [-72, 0.5, 48], [72, 0.5, 48], [-128, 0.46, 44], [128, 0.46, 44], [180, 0.56, 48]]) medallion(X(a), py(y), R);
  // 下摆：海水江崖
  const base = py(0.25);
  for (let i = 0; i < 70; i++) {
    const color = ['#8f7440', '#2f6a74', '#7a2f2c', '#33518a'][i % 4];
    const x = (i * TW) / 70;
    L.line(polyline([[x, TH], [x + 22, base + 6]]), 5, color, silk, null);
  }
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 26; i++) {
      for (const [radius, color] of [[22, GOLD], [17, '#1b3358'], [12, '#7d97a8'], [7, '#1b3358']]) {
        const arc = new Path2D();
        arc.arc((i + row * 0.5) * (TW / 26), py(0.215 - row * 0.045), radius, Math.PI, TAU);
        L.line(arc, 3, color, color === GOLD ? gilt : silk);
      }
    }
  }
  for (let i = 0; i < 8; i++) {
    const x = (i + 0.5) * (TW / 8);
    const rock = polyline([[x - 34, py(0.2)], [x - 18, py(0.29)], [x - 9, py(0.265)], [x, py(0.35)], [x + 10, py(0.27)], [x + 20, py(0.3)], [x + 34, py(0.2)]], true);
    L.fill(rock, '#21406a', silk);
    L.line(rock, 2.6, GOLD, gilt);
  }
  band(L, 0.352, 0.356, GOLD, gilt);
  grain(L.c, 6, r);
});

const talismanMaterial = (time, model) => skinMaterial('talisman', time, {
  model, textures: talismanTextures(), bump: 1, top: [0.1, 0.43, 0.08],
  params: { sheen: 0.4, sheenColor: '#6a7ac0', envMapIntensity: 0.65 },
  // 脖线以上是温润的青白玉色
  color: `float jade = smoothstep(neckY - 0.005, neckY + 0.005, vObj.y);
    float vein = n3(vObj * 5.5) * 0.65 + n3(vObj * 13.0) * 0.35;
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.36, 0.62, 0.53), vec3(0.8, 0.9, 0.83), smoothstep(0.25, 0.75, vein)), jade);
    skinOrm = mix(skinOrm, vec3(0.5, 0.2, 0.0), jade);`,
  emissive: 'totalEmissiveRadiance += diffuseColor.rgb * (0.04 + 0.08 * jade) + vec3(0.2, 0.5, 0.45) * pow(facing, 2.6) * 0.4 * jade;'
});

const charmTexture = () => cachedTexture('talisman-charm', 192, 512, (g, w, h) => {
  g.fillStyle = '#ffd831';
  g.fillRect(0, 0, w, h);
  const random = (i) => Math.sin(i * 127.1) * 43758.5 % 1;
  for (let i = 0; i < 600; i++) {
    g.fillStyle = i % 2 ? 'rgba(190,130,0,0.14)' : 'rgba(255,255,210,0.2)';
    g.fillRect(Math.abs(random(i)) * w, Math.abs(random(i + 600)) * h, 3, 3);
  }
  g.strokeStyle = g.fillStyle = '#c21a12';
  g.lineCap = g.lineJoin = 'round';
  g.lineWidth = 7;
  g.strokeRect(11, 11, w - 22, h - 22);
  g.lineWidth = 3;
  g.strokeRect(22, 22, w - 44, h - 44);
  const stroke = (points, width = 9) => {
    g.lineWidth = width;
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  };
  // 三清点、敕令字头、连笔符胆
  for (const [x, y] of [[62, 58], [96, 44], [130, 58]]) {
    g.beginPath();
    g.arc(x, y, 9, 0, TAU);
    g.fill();
  }
  g.font = '900 62px "KaiTi", "STKaiti", "SimSun", serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('敕', w / 2, 112);
  g.fillText('令', w / 2, 178);
  stroke([[40, 220], [152, 220], [58, 258], [140, 262], [52, 300]]);
  stroke([[96, 214], [96, 418]], 8);
  for (let i = 0; i < 4; i++) {
    g.lineWidth = 6;
    g.beginPath();
    g.ellipse(96 + (i % 2 ? 22 : -22), 292 + i * 32, 25, 15, i % 2 ? 0.4 : -0.4, 0, TAU * 0.86);
    g.stroke();
  }
  stroke([[96, 418], [52, 478], [78, 448], [96, 482], [114, 448], [142, 478], [96, 418]], 7);
});

function talismanParts(root, model) {
  const head = headInfo(model);
  // 官帽：深蓝帽胎 + 上翻黑檐 + 红顶珠
  const hat = new THREE.Group();
  hat.position.set(0, head.top - 0.085, head.z - 0.045);
  hat.rotation.x = -0.13;
  const R = head.r * 0.86;
  const blue = standard('#121d4a', { roughness: 0.82 });
  const lathe = (profile, material) => mesh(hat, new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 48), material);
  lathe([[R * 0.88, 0.04], [R * 0.84, 0.1], [R * 0.62, 0.185], [R * 0.32, 0.225], [0.001, 0.235]], blue);
  const brim = standard('#07090f', { roughness: 0.9, side: THREE.DoubleSide });
  lathe([[R * 0.88, 0.0], [R * 1.1, 0.002], [R * 1.17, 0.04], [R * 1.18, 0.085], [R * 1.1, 0.082], [R * 1.05, 0.045], [R * 0.9, 0.038]], brim);
  mesh(hat, new THREE.TorusGeometry(R * 0.865, 0.014, 8, 56), gold('#b8954e'), V(0, 0.085, 0)).rotation.x = Math.PI / 2;
  // 红缨与顶珠
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    const points = [V(0, 0.238, 0), V(Math.sin(a) * R * 0.3, 0.232, Math.cos(a) * R * 0.3), V(Math.sin(a) * R * 0.6, 0.19, Math.cos(a) * R * 0.6)];
    mesh(hat, taperedTube(points, 0.011, 0.004, 8, 4), standard('#b4161a', { roughness: 0.7 }));
  }
  mesh(hat, new THREE.CylinderGeometry(0.026, 0.046, 0.045, 14), gold('#c9a353'), V(0, 0.25, 0));
  mesh(hat, new THREE.SphereGeometry(0.052, 20, 14), new THREE.MeshPhysicalMaterial({ color: '#e5141f', roughness: 0.08, clearcoat: 1, emissive: '#5a0006' }), V(0, 0.31, 0));
  root.add(hat);
  // 帽檐前垂下的朱砂符纸：窄条落在两眼之间，只向外摆，不遮眼
  const eyes = model.anchors.eyes;
  const gap = Math.abs(eyes[0].point.x - eyes[1].point.x) - Math.max(eyes[0].width, eyes[1].width);
  const width = Math.min(0.18, gap * 0.62);
  hat.updateMatrix();
  const top = V(0, 0.015, R * 1.12).applyMatrix4(hat.matrix);
  const length = Math.max(0.34, top.y - (head.eyeY - 0.12));
  const face = Math.max(...[0, 0.3, 0.6, 1].map((v) => frontPoint(model, 0, top.y - length * v).z));
  const bottomZ = Math.max(top.z + 0.02, face + 0.05);
  const paper = flutter(
    4, 14,
    (u, v) => V((u - 0.5) * width + v * 0.035, top.y - v * length, lerp(top.z, bottomZ, Math.sin(v * Math.PI * 0.5))),
    (u, v, time, power, out) => out.set(Math.sin(time * 3.1 - v * 2) * 0.012 * v, 0, (0.5 + 0.5 * Math.sin(time * 6.5 - v * 4 + u)) * 0.055 * v * power),
    basic('#ffffff', { map: charmTexture(), side: THREE.DoubleSide })
  );
  root.add(paper.mesh);
  return (time, duck) => paper.update(time, 0.7 + Math.max(0, duck.boostMul - 1) * 1.2);
}

/* ================================================================ 红金动力 */

const ironTextures = () => skinTextures('ironduck', { rough: 0.18, metal: 0.85, base: '#8e0a14', glow: true }, (L, r) => {
  grain(L.c, 5, r);
  const CHAMPAGNE = '#d9b66c';
  const paintStyle = orm(0.16, 0.85, 0.75);
  const plate = (points) => {
    const path = polyline(points.map(([a, y]) => [X(a), py(y)]), true);
    L.fill(path, CHAMPAGNE, paintStyle);
    L.line(path, 4.5, '#2a0306', orm(0.5, 0.6, 0.1));
    L.line(path, 1.4, '#ffe3a8', orm(0.14, 0.9, 0.5));
  };
  const seam = (points) => {
    const path = polyline(points.map(([a, y]) => [X(a), py(y)]));
    L.line(path, 4.5, '#2a0306', orm(0.5, 0.6, 0.05));
    L.line(path, 1.3, '#c4313c', orm(0.15, 0.9, 0.6));
  };
  plate([[-38, 0.66], [-14, 0.62], [14, 0.62], [38, 0.66], [25, 0.4], [0, 0.32], [-25, 0.4]]);
  for (const s of [-1, 1]) {
    plate([[s * 72, 0.64], [s * 112, 0.68], [s * 138, 0.5], [s * 112, 0.34], [s * 84, 0.4]]);
    plate([[s * 40, 0.3], [s * 66, 0.34], [s * 72, 0.18], [s * 46, 0.17]]);
    plate([[s * 92, 1.34], [s * 118, 1.3], [s * 132, 0.96], [s * 104, 0.9]]);
    seam([[s * 38, 0.66], [s * 72, 0.64], [s * 80, 0.76]]);
    seam([[s * 25, 0.4], [s * 40, 0.3], [s * 14, 0.14]]);
    seam([[s * 112, 0.34], [s * 150, 0.26], [s * 180, 0.34]]);
    seam([[s * 138, 0.5], [s * 180, 0.56]]);
    seam([[s * 80, 0.76], [s * 88, 1.12], [s * 120, 1.42]]);
    seam([[s * 150, 0.26], [s * 160, 0.12]]);
  }
  plate([[-166, 0.74], [166, 0.74], [172, 0.54], [180, 0.48], [188, 0.54], [194, 0.74]].map(([a, y]) => [a < 0 ? a + 360 : a, y]));
  band(L, 0.2, 0.212, '#2a0306', orm(0.5, 0.6, 0.05));
  // 胸甲两侧对称的 V 型斜向散热光条：左右各三根，尖端都朝胸口下方收拢
  for (const s of [-1, 1]) {
    [[0.64, 36, 8], [0.545, 32, 9], [0.45, 27, 10]].forEach(([y, outer, inner]) => {
      const bar = polyline([[X(s * outer), py(y + 0.1)], [X(s * inner), py(y - 0.01)]]);
      L.line(bar, 15, '#10131a', orm(0.4, 0.9, 0.2), '#000000');
      L.line(bar, 8, '#bff4ff', orm(0.08, 0, 0.4), '#7fe6ff');
      L.line(bar, 3, '#ffffff', null, '#ffffff');
    });
  }
});

const ironMaterial = (time, model) => skinMaterial('ironduck', time, {
  model, textures: ironTextures(), bump: 1.3, emissiveGain: 0, params: { clearcoat: 1, clearcoatRoughness: 0.04 },
  top: [0.04, 0.66, 0.2],
  emissive: `totalEmissiveRadiance += SKIN(uEmis).rgb * (1.5 + 0.35 * sin(uTime * 3.4)) + diffuseColor.rgb * 0.05;`
});

function ironParts(root, model, anchors) {
  // 双翼外侧的推进光点
  const thrusters = [-1, 1].flatMap((s) => [[0.52, -0.22], [0.46, -0.42]].map(([y, z]) => {
    const spot = V(s * anchors.side, y, z);
    const ring = mesh(root, new THREE.TorusGeometry(0.045, 0.012, 8, 20), gold('#d9b66c'), spot);
    ring.rotation.y = Math.PI / 2;
    mesh(root, new THREE.SphereGeometry(0.03, 12, 9), basic('#d8f8ff'), spot);
    return mesh(root, new THREE.SphereGeometry(0.075, 14, 10), glowing('#3fb8ff', 0.45), spot);
  }));
  return (time, duck) => {
    const power = 0.8 + Math.max(0, duck.boostMul - 1) * 1.5;
    thrusters.forEach((glow, i) => glow.scale.setScalar(power * (0.85 + Math.sin(time * 19 + i * 1.7) * 0.2)));
  };
}

/* ================================================================ 魔法学徒 */

const wizardTextures = () => skinTextures('wizard', { rough: 0.96, base: '#1f1f25' }, (L, r) => {
  grain(L.c, 13, r, 2);
  for (let i = 0; i < 3200; i++) {
    const x = r(0, TW);
    const y = r(0, TH);
    const a = r(-1, 1) + Math.PI / 2;
    L.line(polyline([[x, y], [x + Math.cos(a) * 8, y + Math.sin(a) * 8]]), 1, i % 2 ? 'rgba(150,150,165,0.16)' : 'rgba(0,0,0,0.35)', orm(0.96, 0, r(0.2, 0.8)));
  }
  // 长袍前襟与下摆缝线
  for (const s of [-1, 1]) {
    const lapel = polyline([[X(s * 30), py(0.68)], [X(s * 5), py(0.36)], [X(s * 5), py(0.1)]]);
    L.line(lapel, 10, '#0b0b0f', orm(0.9, 0, 0.9));
    L.line(lapel, 2, '#4a1420', orm(0.8, 0, 0.9));
  }
  band(L, 0.19, 0.197, '#5c1b26', orm(0.85, 0, 0.8));
});

const wizardMaterial = (time, model) => skinMaterial('wizard', time, {
  model, textures: wizardTextures(), bump: 1.2, params: { sheen: 0.6, sheenColor: '#55566a', sheenRoughness: 0.7, envMapIntensity: 0.5 },
  top: [0.3, 0.5, 1 / 1.5],
  emissive: 'totalEmissiveRadiance += diffuseColor.rgb * 0.05 + vec3(0.35, 0.3, 0.5) * pow(facing, 3.0) * 0.22;'
});

const scarfColor = (stripe) => (stripe % 2 ? '#d59a2c' : '#781626');

function wizardParts(root, model) {
  const head = headInfo(model);
  const wool = painted({ roughness: 0.92, side: THREE.DoubleSide });
  // 酒红 × 暖金条纹围巾：绕颈一圈 + 垂下一截
  const loop = new THREE.CatmullRomCurve3(model.anchors.neck, true);
  const c = new THREE.Color();
  const wrap = surface(112, 10, (u, v) => {
    const p = loop.getPointAt(u % 1);
    const out = V(p.x, 0, p.z - head.z).normalize();
    const a = v * TAU;
    return p.addScaledVector(out, 0.004 + Math.cos(a) * 0.042).add(V(0, Math.sin(a) * 0.07, 0));
  }, (u) => c.set(scarfColor(Math.floor(u * 20))));
  mesh(root, wrap, wool);
  const start = loop.getPointAt(0.07);
  const points = [0, 0.33, 0.66, 1].map((k) => {
    const y = start.y - 0.01 - k * 0.3;
    return frontPoint(model, start.x + k * 0.05, y, 0.045);
  });
  const path = new THREE.CatmullRomCurve3(points);
  const tail = surface(6, 36, (u, v) => path.getPointAt(v).add(V((u - 0.5) * 0.13, 0, Math.sin(u * Math.PI) * 0.014)), (u, v) => c.set(v > 0.94 ? '#d59a2c' : scarfColor(Math.floor(v * 7))));
  mesh(root, tail, wool);
  // 额头一侧的淡金闪电暗纹
  const bolt = [[-21, 43], [-27, 34], [-22, 34], [-28, 25]].map(([yaw, pitch]) => headPoint(model, yaw * DEG, pitch * DEG, 0.012).point);
  const strokes = bolt.slice(1).map((p, i) => paint(taperedTube([bolt[i], bolt[i].clone().lerp(p, 0.5), p], 0.0095, i === 2 ? 0.003 : 0.0095, 6, 5), '#f0cf6a'));
  mesh(root, fuse(strokes), basic('#ffffff', { vertexColors: true }));
  // 圆形金丝眼镜
  const wire = gold('#e6bd62', { roughness: 0.2 });
  const frames = eyeFrames(model, 0.036);
  const radius = Math.max(0.092, Math.max(...frames.map((f) => f.width)) * 0.66);
  frames.forEach((frame, i) => {
    mesh(root, new THREE.TorusGeometry(radius, 0.0085, 8, 40), wire, frame.centre).quaternion.copy(frame.turn);
    mesh(root, new THREE.CircleGeometry(radius, 32), basic('#cfe8ff', { transparent: true, opacity: 0.1, depthWrite: false }), frame.centre).quaternion.copy(frame.turn);
    const side = i ? 1 : -1;
    const from = frame.centre.clone().add(V(side * radius, 0, -0.01));
    const arm = [from, ...model.anchors.arms[i].map((p) => p.clone().add(V(side * 0.022, 0, 0)))];
    if (arm.length > 2) mesh(root, taperedTube(arm, 0.008, 0.006, 24, 5), wire);
  });
  const inner = frames.map((f) => f.centre.clone().add(V(-f.side * radius, 0.015, 0)));
  mesh(root, taperedTube([inner[0], inner[0].clone().lerp(inner[1], 0.5).add(V(0, 0.045, 0.025)), inner[1]], 0.008, 0.008, 16, 6), wire);
  // 歪戴的褶皱尖顶帽：宽檐 + 逐段弯折的帽身
  const hat = new THREE.Group();
  hat.position.set(0.015, head.top - 0.07, head.z - 0.06);
  hat.rotation.set(-0.2, 0, -0.17);
  const R = head.r * 0.72;
  const spine = new THREE.CatmullRomCurve3([V(0, 0, 0), V(0, 0.17, -0.01), V(0.035, 0.34, -0.045), V(0.13, 0.44, -0.12), V(0.24, 0.43, -0.19)]);
  const felt = standard('#16141b', { roughness: 0.95, side: THREE.DoubleSide });
  mesh(hat, surface(40, 40, (u, v) => {
    const a = u * TAU;
    const p = spine.getPointAt(v);
    const t = spine.getTangentAt(v);
    const side = V(1, 0, 0).addScaledVector(t, -t.x).normalize();
    const other = V().crossVectors(side, t);
    // 横向褶皱 + 轻微的不规则
    const crease = 1 + 0.11 * Math.sin(v * 42 + Math.sin(a * 2) * 1.6) * Math.sin(Math.min(1, v * 1.5) * Math.PI) + 0.035 * Math.sin(a * 5 + v * 9);
    const r = Math.max(0.004, R * (1 - v) ** 1.15 * crease);
    return p.addScaledVector(side, Math.cos(a) * r).addScaledVector(other, Math.sin(a) * r);
  }), felt);
  mesh(hat, surface(56, 5, (u, v) => {
    const a = u * TAU;
    const r = lerp(R * 0.92, R * 1.75, v);
    return V(Math.sin(a) * r, 0.006 - v * v * 0.045 + Math.sin(a * 3 + 1) * 0.022 * v, Math.cos(a) * r);
  }), felt);
  mesh(hat, new THREE.CylinderGeometry(R * 0.93, R * 1.02, 0.055, 40, 1, true), standard('#5c1622', { roughness: 0.7 }), V(0, 0.04, 0));
  mesh(hat, new THREE.TorusGeometry(0.034, 0.008, 6, 4), wire, V(0, 0.04, R * 1.01)).rotation.z = Math.PI / 4;
  root.add(hat);
  return () => {};
}

/* ================================================================ 暗夜骑士 */

const knightTextures = () => skinTextures('knight', { rough: 0.82, metal: 0.15, base: '#23262d', glow: true }, (L, r) => {
  // 碳纤维斜纹编织
  const s = 8;
  for (let y = 0; y < TH; y += s) {
    for (let x = 0; x < TW; x += s) {
      const phase = ((x / s + y / s) % 4 + 4) % 4;
      const across = phase < 2;
      const cell = new Path2D();
      cell.rect(x + 0.5, y + 0.5, s - 1, s - 1);
      L.fill(cell, across ? '#2b2f37' : '#1b1d23', orm(0.82, 0.15, across ? 0.7 : 0.35), null, false);
    }
  }
  grain(L.c, 4, r);
  const armor = (points) => {
    const path = polyline(points.map(([a, y]) => [X(a), py(y)]), true);
    L.fill(path, 'rgba(48,52,62,0.55)', orm(0.74, 0.35, 0.9));
    L.line(path, 5, '#0a0b0e', orm(0.85, 0.2, 0.05));
    L.line(path, 1.4, '#58606e', orm(0.45, 0.7, 0.6), '#0a6f9c');
  };
  for (const s2 of [-1, 1]) {
    armor([[s2 * 2, 0.66], [s2 * 42, 0.68], [s2 * 36, 0.46], [s2 * 2, 0.42]]);
    armor([[s2 * 2, 0.4], [s2 * 26, 0.43], [s2 * 22, 0.3], [s2 * 2, 0.3]]);
    armor([[s2 * 66, 0.72], [s2 * 122, 0.74], [s2 * 130, 0.5], [s2 * 96, 0.4], [s2 * 70, 0.5]]);
  }
  // 暗古铜战术腰带
  band(L, 0.215, 0.285, '#5c4a2a', orm(0.55, 0.65, 0.85));
  for (const y of [0.222, 0.274]) band(L, y, y + 0.005, '#2c2314', orm(0.7, 0.5, 0.5));
  for (let i = 0; i < 18; i++) {
    const pouch = new Path2D();
    pouch.roundRect((i + 0.2) * (TW / 18), py(0.272), 30, py(0.228) - py(0.272), 3);
    L.fill(pouch, i % 3 ? '#6b5731' : '#4a3b20', orm(0.45, 0.7, 1));
  }
});

const knightMaterial = (time, model) => skinMaterial('knight', time, {
  model, textures: knightTextures(), bump: 1.3, params: { envMapIntensity: 0.65 }, top: [0.25, 0.62, 0.3],
  emissive: 'totalEmissiveRadiance += vec3(0.2, 0.27, 0.42) * pow(facing, 2.8) * 0.4 + SKIN(uEmis).rgb * (0.9 + 0.3 * sin(uTime * 2.6));'
});

function knightParts(root, model, anchors) {
  const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.25, side: THREE.DoubleSide, envMapIntensity: 0.8 });
  // 紧贴头部轮廓延伸出的锐利尖耳
  const ears = [-1, 1].map((s) => {
    const root0 = headPoint(model, s * 62 * DEG, 54 * DEG, -0.06).point;
    return blade([root0, root0.clone().add(V(s * 0.025, 0.13, -0.008)), root0.clone().add(V(s * 0.05, 0.24, -0.03)), root0.clone().add(V(s * 0.07, 0.34, -0.065))], {
      width: (t) => 0.17 * (1 - t ** 1.1) + 0.002, thick: 0.38, side: V(1, 0, -s * 0.25).normalize(), colors: ['#16181e', '#1b1e25', '#0d0e12'], segments: 18, radial: 12
    });
  });
  mesh(root, fuse(ears), matte);
  // 头顶面罩：顺着头型盖到眉上
  const cowl = headShell(model, {
    hairline: (yaw) => {
      const a = Math.abs(yaw) / DEG;
      return (a < 14 ? lerp(24, 34, a / 14) : a < 80 ? lerp(34, 24, (a - 14) / 66) : lerp(24, -26, (a - 80) / 100)) * DEG;
    },
    lift: 0.016, columns: 56, color: '#191c23'
  });
  mesh(root, cowl, matte);
  const buckle = frontPoint(model, 0, 0.25, 0.018);
  mesh(root, new THREE.BoxGeometry(0.11, 0.075, 0.025), gold('#7a6234', { roughness: 0.45 }), buckle);
  mesh(root, new THREE.OctahedronGeometry(0.026), standard('#14161c', { roughness: 0.4 }), buckle.clone().add(V(0, 0, 0.016))).scale.set(1.6, 0.8, 0.5);
  mesh(root, collarRing(model, { height: 0.07, flare: 0.012, lift: 0.015, color: '#111319' }), painted({ roughness: 0.8, side: THREE.DoubleSide }));
  // 重装机甲肩甲：两层棱角装甲板 + 一条青蓝导光边
  const armour = standard('#15171d', { roughness: 0.5, metalness: 0.55, side: THREE.DoubleSide, envMapIntensity: 0.9 });
  const lightEdge = glowing('#2ec8ff', 0.95);
  const plateShape = (points, depth) => {
    const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    return g;
  };
  const lower = plateShape([[0, 0.17], [0.12, 0.2], [0.24, 0.09], [0.27, -0.1], [0.15, -0.23], [0, -0.2]], 0.04);
  const upper = plateShape([[0, 0.11], [0.1, 0.13], [0.18, 0.05], [0.2, -0.08], [0.11, -0.16], [0, -0.14]], 0.04);
  const strip = plateShape([[0.13, 0.205], [0.245, 0.095], [0.275, -0.1], [0.265, -0.1], [0.235, 0.09], [0.125, 0.19]], 0.012);
  for (const s of [-1, 1]) {
    const pad = new THREE.Group();
    pad.position.set(s * anchors.side * 0.72, 0.63, -0.1);
    pad.rotation.z = -s * 0.5;
    pad.scale.x = s;
    mesh(pad, lower, armour);
    mesh(pad, strip, lightEdge, V(0, -0.006, 0));
    mesh(pad, upper, armour, V(0.01, 0.045, 0));
    root.add(pad);
  }
  const sway = cape(root, model, { color: '#14161d', lining: '#0a0b0f', roughness: 0.9, length: 1.15, near: 0.44, far: 1.15, jagged: 0.32 });
  return sway;
}

/* ================================================================ 矩阵特工 */

const matrixTextures = () => skinTextures('matrix', { rough: 0.1, metal: 0.25, base: '#030705', glow: true }, (L, r) => {
  const glyphs = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎ0123456789Z:=+*<>';
  const cols = 64;
  const cw = TW / cols;
  const rows = 32;
  const ch = TH / rows;
  for (const g of [L.c, L.e]) {
    g.font = `700 ${Math.round(ch * 0.95)}px Consolas, "MS Gothic", monospace`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
  }
  for (let i = 0; i < cols; i++) {
    // 每列一到两串，头亮尾淡；纵向首尾相接便于滚动
    const heads = [Math.floor(r(0, rows)), Math.floor(r(0, rows))];
    const tail = Math.floor(r(8, 18));
    for (let j = 0; j < rows; j++) {
      const age = Math.min(...heads.map((h) => (h - j + rows) % rows));
      if (age >= tail) continue;
      const k = 1 - age / tail;
      const color = age === 0 ? '#e6fff0' : `rgb(${Math.round(20 * k)},${Math.round(70 + 185 * k)},${Math.round(40 + 60 * k)})`;
      const glyph = glyphs[Math.floor(r(0, glyphs.length))];
      for (const g of [L.c, L.e]) {
        g.globalAlpha = 0.25 + 0.75 * k;
        g.fillStyle = color;
        g.fillText(glyph, (i + 0.5) * cw, (j + 0.5) * ch);
        g.globalAlpha = 1;
      }
    }
  }
});

const matrixMaterial = (time, model) => skinMaterial('matrix', time, {
  model, textures: matrixTextures(), emissiveGain: 0, params: { clearcoat: 1, clearcoatRoughness: 0.03 },
  top: [0.5, 0.5, 1 / 1.5],
  // 代码雨整列向下滚动，各列快慢不一
  color: `float column = floor(fract(skinUv.x) * 64.0);
    float speed = 0.07 + 0.2 * h31(vec3(column, 3.0, 1.0));
    vec2 rainUv = mix(skinUv, skinTop, step(0.5, skinTopK)) + vec2(0.0, uTime * speed);
    vec3 rain = textureGrad(uEmis, rainUv, dFdx(mix(skinUv, skinTop, step(0.5, skinTopK))), dFdy(mix(skinUv, skinTop, step(0.5, skinTopK)))).rgb;
    diffuseColor.rgb = vec3(0.003, 0.009, 0.006) + rain * 0.25;`,
  emissive: 'totalEmissiveRadiance += rain * 1.05 + vec3(0.05, 0.5, 0.22) * pow(facing, 3.0) * 0.55;'
});

function matrixParts(root, model) {
  // 极窄无框黑墨镜：一条贴着眼前弧面的镜片
  const frames = eyeFrames(model, 0.052);
  const y = (frames[0].centre.y + frames[1].centre.y) / 2 + 0.012;
  const front = Math.max(frames[0].centre.z, frames[1].centre.z) + 0.012;
  const span = Math.abs(frames[0].centre.x - frames[1].centre.x) / 2 + 0.115;
  const curve = (x) => front - x * x * 0.6;
  const lensMaterial = new THREE.MeshPhysicalMaterial({ color: '#050608', roughness: 0.03, metalness: 0.7, clearcoat: 1, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const lens = surface(16, 4, (u, v) => {
      const x = s * lerp(0.028, span, u);
      const half = 0.043 * (1 - 0.35 * u ** 3) * (0.82 + 0.18 * Math.min(1, u * 5));
      return V(x, y + lerp(-half, half, v), curve(x) + Math.sin(v * Math.PI) * 0.01);
    });
    mesh(root, lens, lensMaterial);
  }
  const metal = standard('#c8ced8', { metalness: 1, roughness: 0.15 });
  const top = Array.from({ length: 11 }, (_, i) => {
    const x = lerp(-span, span, i / 10);
    return V(x, y + 0.037, curve(x) + 0.006);
  });
  mesh(root, taperedTube(top, 0.0065, 0.0065, 40, 5), metal);
  model.anchors.arms.forEach((points, i) => {
    const side = i ? 1 : -1;
    const from = V(side * span, y + 0.025, curve(span));
    const arm = [from, ...points.map((p) => p.clone().add(V(side * 0.022, 0.025, 0)))];
    if (arm.length > 2) mesh(root, taperedTube(arm, 0.009, 0.007, 24, 5), lensMaterial);
  });
  return () => {};
}

/* ================================================================ 深海船长 */

const captainTextures = () => skinTextures('captain', { rough: 0.62, base: '#4a2a17' }, (L, r) => {
  // 做旧皮革：深浅斑驳 + 细裂纹
  const cell = voronoi(11, r);
  const tone = Array.from({ length: 5000 }, () => r(0.86, 1.14));
  const blot = voronoi(120, r);
  const wear = Array.from({ length: 200 }, () => r(0.72, 1.3));
  shade({ c: L.c, o: L.o, e: null }, (x, y) => {
    const a = cell(x, y);
    const b = blot(x, y);
    const crease = Math.min(1, a.edge / 2);
    const k = tone[a.id % 5000] * lerp(1, wear[b.id % 200], Math.min(1, b.edge / 30)) * (0.72 + 0.28 * crease);
    return [[80 * k, 45 * k, 24 * k], [0.35 + 0.35 * crease, 0.5 + 0.2 * (1 - crease), 0.04]];
  });
  const dash = (pattern) => [L.c, L.o].forEach((g) => g.setLineDash(pattern));
  const stitch = (points) => {
    const path = polyline(points.map(([a, y]) => [X(a), py(y)]));
    L.line(path, 9, '#2b170b', orm(0.7, 0, 0.15));
    dash([7, 6]);
    L.line(path, 2, '#b99a66', orm(0.6, 0.2, 0.8));
    dash([]);
  };
  for (const s of [-1, 1]) {
    stitch([[s * 24, 0.72], [s * 8, 0.46], [s * 8, 0.1]]);
    stitch([[s * 120, 0.74], [s * 126, 0.12]]);
    for (const y of [0.52, 0.43, 0.17]) {
      L.fill(circle(X(s * 17), py(y), 7), '#b8903c', orm(0.35, 0.95, 1));
      L.fill(circle(X(s * 17), py(y), 3), '#6a4f1c', orm(0.5, 0.9, 0.6));
    }
  }
  // 暗红布腰带
  band(L, 0.235, 0.335, '#6e1418', orm(0.86, 0, 0.8));
  for (let i = 0; i < 26; i++) {
    const x = r(0, TW);
    L.line(polyline([[x, py(r(0.245, 0.325))], [x + r(50, 120), py(r(0.245, 0.325))]]), r(2, 4), 'rgba(40,4,8,0.55)', orm(0.9, 0, 0.5));
  }
});

const captainMaterial = (time, model) => skinMaterial('captain', time, {
  model, textures: captainTextures(), bump: 1.8, params: { envMapIntensity: 0.65 }, top: [0.2, 0.7, 0.35],
  emissive: 'totalEmissiveRadiance += diffuseColor.rgb * 0.06 + vec3(0.5, 0.32, 0.15) * pow(facing, 3.0) * 0.22;'
});

function captainParts(root, model) {
  const head = headInfo(model);
  const brass = gold('#b7914a', { roughness: 0.42, emissiveIntensity: 0.1 });
  const leather = standard('#241309', { roughness: 0.65, side: THREE.DoubleSide });
  // 胸前斜挂皮带与金属扣
  const neckY = model.anchors.neck[0].y;
  const strap = [0, 0.2, 0.4, 0.6, 0.8, 1].map((k) => frontPoint(model, lerp(-0.37, 0.32, k), lerp(neckY - 0.02, 0.29, k), 0.016));
  mesh(root, ribbon(strap, 0.075, () => V(0.6, 0.8, 0), { segments: 40 }), leather);
  const mid = frontPoint(model, lerp(-0.37, 0.32, 0.52), lerp(neckY - 0.02, 0.29, 0.52), 0.035);
  const buckle = new THREE.Group();
  buckle.position.copy(mid);
  buckle.rotation.z = -0.65;
  for (const [w, h, x, y] of [[0.13, 0.018, 0, 0.05], [0.13, 0.018, 0, -0.05], [0.018, 0.11, -0.056, 0], [0.018, 0.11, 0.056, 0], [0.012, 0.09, 0.006, 0]]) mesh(buckle, new THREE.BoxGeometry(w, h, 0.022), brass, V(x, y, 0));
  root.add(buckle);
  // 单侧黑色眼罩 + 绑带(另一只眼保持原样)
  const frame = eyeFrames(model, 0.042)[0];
  const patchRadius = Math.max(0.1, frame.width * 0.74);
  const black = standard('#0c0b0d', { roughness: 0.55, side: THREE.DoubleSide });
  const patch = mesh(root, new THREE.SphereGeometry(patchRadius, 28, 14), black, frame.centre);
  patch.quaternion.copy(frame.turn);
  patch.scale.set(1, 0.9, 0.24);
  mesh(root, new THREE.TorusGeometry(patchRadius * 0.95, 0.008, 6, 36), standard('#33282a'), frame.centre.clone().addScaledVector(frame.normal, 0.006)).quaternion.copy(frame.turn);
  const yaw = Math.atan2(frame.centre.x, frame.centre.z - head.z) / DEG;
  const eyePitch = 4;
  // 绑带：从眼罩斜向另一侧上方绕到脑后
  const route = [[yaw, eyePitch + 8], [yaw * 0.3, 27], [28, 33], [75, 28], [130, 14], [180, 4], [-130, 2], [-85, 2], [yaw - 6, eyePitch]];
  const band2 = route.map(([a, p]) => headPoint(model, a * DEG, p * DEG, 0.022).point);
  mesh(root, taperedTube(band2, 0.012, 0.012, 90, 5), black);
  // 三折船长帽
  const hat = new THREE.Group();
  hat.position.set(0, head.top - 0.085, head.z - 0.045);
  hat.rotation.set(-0.1, 0, 0.06);
  const R = head.r * 0.78;
  const felt = standard('#121015', { roughness: 0.82, side: THREE.DoubleSide });
  const brimPoint = (a, v) => {
    // 三面帽檐上翻，三个角朝前和左右后方
    const corner = 0.5 + 0.5 * Math.cos(a * 3);
    const r = lerp(R * 0.9, R * (1.3 + 0.52 * corner ** 1.6), v);
    const lift = v ** 1.7 * (0.045 + 0.17 * (1 - corner) ** 0.8);
    const fold = 1 - v * v * 0.2 * (1 - corner);
    return V(Math.sin(a) * r * fold, lift, Math.cos(a) * r * fold);
  };
  mesh(hat, surface(72, 7, (u, v) => brimPoint(u * TAU, v)), felt);
  mesh(hat, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 72 }, (_, i) => brimPoint((i / 72) * TAU, 1)), true), 144, 0.014, 6, true), brass);
  mesh(hat, new THREE.LatheGeometry([[R * 0.96, 0], [R * 0.94, 0.12], [R * 0.72, 0.21], [R * 0.4, 0.245], [0.001, 0.255]].map(([x, y]) => new THREE.Vector2(x, y)), 48), felt);
  mesh(hat, new THREE.TorusGeometry(R * 0.955, 0.011, 6, 56), brass, V(0, 0.07, 0)).rotation.x = Math.PI / 2;
  // 帽徽
  const emblem = new THREE.Group();
  emblem.position.set(0, 0.13, R * 0.95);
  mesh(emblem, new THREE.TorusGeometry(0.036, 0.007, 6, 28), brass);
  mesh(emblem, new THREE.BoxGeometry(0.011, 0.1, 0.012), brass);
  mesh(emblem, new THREE.BoxGeometry(0.1, 0.011, 0.012), brass);
  hat.add(emblem);
  root.add(hat);
  return () => {};
}

/* ================================================================ 核能巨兽 */

const kaijuTextures = () => skinTextures('kaiju', { rough: 0.86, base: '#1e2125', glow: true }, (L, r) => {
  const scales = voronoi(27, r);
  const plates = voronoi(104, r);
  const tone = Array.from({ length: 1200 }, () => r(0.75, 1.3));
  shade(L, (x, y) => {
    const a = scales(x, y);
    const b = plates(x + Math.sin(y * 0.09) * 7, y);
    const dome = Math.min(1, a.edge / 8) ** 0.6;
    const k = tone[a.id % 1200] * (0.45 + 0.65 * dome);
    // 大块鳞甲之间的缝隙透出青蓝微光
    const gap = Math.max(0, 1 - b.edge / 3.6) * (0.45 + 0.55 * Math.max(0, Math.sin(x * 0.021 + y * 0.034)));
    return [
      [34 * k + 6 * gap, 37 * k + 70 * gap, 42 * k + 90 * gap],
      [dome * (1 - gap), 0.86, 0.02],
      [10 * gap, 190 * gap * gap, 255 * gap * gap]
    ];
  });
});

const kaijuMaterial = (time, model) => skinMaterial('kaiju', time, {
  model, textures: kaijuTextures(), bump: 2.0, emissiveGain: 0, params: { envMapIntensity: 0.55 }, top: [0.1, 0.6, 1 / 1.5],
  emissive: `float surge = 0.55 + 0.5 * sin(uTime * 2.4 - vObj.z * 4.0 + vObj.y * 2.0);
    totalEmissiveRadiance += SKIN(uEmis).rgb * surge * 1.15 + vec3(0.05, 0.4, 0.62) * pow(facing, 3.4) * 0.45;`
});

// 参差的水晶背鳍剪影
function crystalFin(height, width) {
  const shape = new THREE.Shape();
  [[-0.55, 0], [-0.42, 0.36], [-0.56, 0.5], [-0.22, 0.55], [-0.3, 1], [0.02, 0.62], [0.2, 0.8], [0.22, 0.44], [0.46, 0.4], [0.55, 0]].forEach(([x, y], i) => {
    shape[i ? 'lineTo' : 'moveTo'](x * width, y * height - 0.04);
  });
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.022, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 });
  geometry.translate(0, 0, -0.011);
  geometry.rotateY(-Math.PI / 2); // 剪影落在身体中线平面，x 朝前后
  return geometry;
}

function kaijuParts(root, model) {
  const crystal = new THREE.MeshStandardMaterial({
    color: '#37c8ff', emissive: '#0aa0ff', emissiveIntensity: 1.1, roughness: 0.08, metalness: 0.2,
    transparent: true, opacity: 0.78, flatShading: true
  });
  const edges = new THREE.LineBasicMaterial({ color: '#d8fbff', toneMapped: false });
  const back = model.anchors.neck[model.anchors.neck.length >> 1].z;
  // [落点, 法线, 高, 宽]：后脑两片，背上到尾部三片
  const spots = [
    ...[[66, 0.2, 0.23], [24, 0.28, 0.27]].map(([pitch, height, width]) => {
      const p = headPoint(model, Math.PI, pitch * DEG, 0);
      return { point: p.point, tilt: -(90 - pitch) * DEG, height, width };
    }),
    ...[[-0.04, 0.34, 0.3, -0.35], [-0.24, 0.27, 0.27, -0.5], [-0.42, 0.19, 0.22, -0.75]].map(([dz, height, width, tilt]) => ({
      point: topPoint(model, 0, back + dz), tilt, height, width
    }))
  ];
  const fins = spots.map(({ point, tilt, height, width }) => {
    const geometry = crystalFin(height, width);
    const fin = mesh(root, geometry, crystal, point);
    fin.rotation.x = tilt;
    fin.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 20), edges));
    const aura = mesh(fin, geometry, glowing('#2fb8ff', 0.2, { side: THREE.FrontSide }));
    aura.scale.set(2.4, 1.14, 1.14);
    return aura;
  });
  return (time) => {
    crystal.emissiveIntensity = 0.8 + 0.7 * (0.5 + 0.5 * Math.sin(time * 4));
    fins.forEach((aura, i) => (aura.material.opacity = 0.08 + 0.2 * Math.max(0, Math.sin(time * 4 - i * 0.9))));
  };
}

/* ---------------------------------------------------------------- 导出 */

export const CINEMA_MATERIALS = {
  monkey: monkeyMaterial,
  talisman: talismanMaterial,
  ironduck: ironMaterial,
  wizard: wizardMaterial,
  knight: knightMaterial,
  matrix: matrixMaterial,
  captain: captainMaterial,
  kaiju: kaijuMaterial
};

export const CINEMA_PARTS = {
  monkey: monkeyParts,
  talisman: talismanParts,
  ironduck: ironParts,
  wizard: wizardParts,
  knight: knightParts,
  matrix: matrixParts,
  captain: captainParts,
  kaiju: kaijuParts
};

export const cinemaTrails = (SHAPE) => ({
  monkey: { rate: 20, make: () => (Math.random() < 0.42
    ? { color: pick(['#ffd35a', '#f4b02a', '#ffe9a0']), shape: SHAPE.cloud, size: 0.28 + Math.random() * 0.2, life: 1.0, vy: 0.25 + rand(0.3), alpha: 0.92, grow: 0.4 }
    : { color: pick(['#ff7a1a', '#ffb81f', '#ffe27a']), shape: SHAPE.spark, size: 0.07 + Math.random() * 0.09, life: 0.7, vy: 0.7 + Math.random(), vx: rand(1.1), vz: rand(1.1) }) },
  talisman: { rate: 18, make: () => ({ color: pick(['#3a8cff', '#62d0ff', '#2b4ae0']), size: 0.2 + Math.random() * 0.22, life: 1.2, vy: 0.45 + Math.random() * 0.4, vx: rand(0.7), vz: rand(0.7), alpha: 0.5, grow: 1.1 }) },
  ironduck: { rate: 40, back: 0.95, make: () => ({ color: pick(['#d8fbff', '#5fd8ff', '#2a9dff']), shape: pick([SHAPE.spark, SHAPE.glow, SHAPE.glow]), size: 0.1 + Math.random() * 0.18, life: 0.4, vy: rand(0.9), vx: rand(0.9), vz: rand(0.9) }) },
  wizard: { rate: 24, make: () => ({ color: pick(['#ffd76a', '#ffecae', '#ffb43a']), shape: pick([SHAPE.star, SHAPE.spark]), size: 0.07 + Math.random() * 0.17, life: 1.1, vy: 0.2 + rand(0.8), vx: rand(0.8), vz: rand(0.8), spin: 4 }) },
  knight: { rate: 22, make: () => (Math.random() < 0.3
    ? { color: pick(['#07070b', '#101016', '#1a1a24']), shape: SHAPE.feather, size: 0.2 + Math.random() * 0.12, life: 1.3, vy: 0.4 + Math.random() * 0.6, vx: rand(1.4), vz: rand(1.4), spin: 2.5, gravity: 0.8 }
    : { color: pick(['#2a1450', '#3a1d6e', '#1c0f38', '#4b2a86']), size: 0.3 + Math.random() * 0.26, life: 1.0, vy: 0.25 + rand(0.35), alpha: 0.5, grow: 1.5 }) },
  matrix: { rate: 30, make: () => ({ color: pick(['#2cff7a', '#0fbf55', '#b8ffd2']), shape: SHAPE.square, size: 0.06 + Math.random() * 0.1, life: 0.8, vy: -0.5 + Math.random() * 1.3, vx: rand(0.5), vz: rand(0.5) }) },
  captain: { rate: 18, make: () => (Math.random() < 0.45
    ? { color: pick(['#e0ac38', '#c9912a']), shape: SHAPE.coin, size: 0.2, life: 1.0, vy: 1.6 + Math.random() * 1.4, vx: rand(1.6), vz: rand(1.6), gravity: 6.5, spin: 9 }
    : { color: pick(['#d8f4ff', '#9fdcf0']), shape: SHAPE.bubble, size: 0.14 + Math.random() * 0.18, life: 1.0, vy: 0.6 + Math.random() * 0.5, vx: rand(0.6), vz: rand(0.6) }) },
  kaiju: { rate: 24, make: () => ({ color: pick(['#7ff0ff', '#2ab8ff', '#e0fcff']), size: 0.28 + Math.random() * 0.3, life: 0.9, vy: 0.3 + rand(0.5), vx: rand(0.8), vz: rand(0.8), alpha: 0.48, grow: 1.5 }) }
});
