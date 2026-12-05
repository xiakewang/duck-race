// 动态障碍的画面：水怪巢穴与警示圈、深渊触手、间歇水柱
import * as THREE from 'three';
import { MONSTER, GEYSER } from './config.js';
import { getWaveHeight } from './Track.js';
import { SHAPE } from './Particles.js';

const SEGMENTS = 44; // 触手分段(圆锥台)
const SUCKERS = 40;
const VIEW = 95; // 只更新玩家附近的
const rand = (k = 1) => (Math.random() - 0.5) * k;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const V = () => new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

// 贴着波浪起伏的圆盘：uv 以中心为原点
function waterDisc(material, rings = 8, sectors = 40) {
  const geometry = new THREE.RingGeometry(0.001, 1, sectors, rings);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.userData.base = geometry.attributes.position.array.slice();
  return mesh;
}

function drape(mesh, track, s, l, halfS, halfL, time, y = 0.09) {
  const { base } = mesh.userData;
  const attr = mesh.geometry.attributes.position;
  const centre = track.toWorld(s, l, mesh.userData.centre ?? (mesh.userData.centre = V()), 0);
  const heading = track.headingAt(s);
  const sin = Math.sin(heading);
  const cos = Math.cos(heading);
  for (let i = 0; i < attr.count; i++) {
    const across = base[i * 3] * halfL;
    const along = base[i * 3 + 2] * halfS;
    const x = centre.x + along * sin - across * cos;
    const z = centre.z + along * cos + across * sin;
    attr.setXYZ(i, x, getWaveHeight(x, z, time) + y, z);
  }
  attr.needsUpdate = true;
}

const decalMaterial = (uniforms, fragment) =>
  new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide, // 沿河道摆放时坐标是镜像的
    vertexShader: 'varying vec2 vP; void main() { vP = (uv - 0.5) * 2.0; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vP; ${Object.keys(uniforms).map((k) => `uniform float ${k};`).join(' ')}
      void main() {
        float r = length(vP);
        if (r > 1.0) discard;
        float a = atan(vP.y, vP.x);
        ${fragment}
        #include <colorspace_fragment>
      }`
  });

function createTentacle() {
  const group = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.15, emissive: '#1a0b38', emissiveIntensity: 0.8 });
  const segment = new THREE.CylinderGeometry(0.86, 1, 1, 14, 1, true);
  segment.translate(0, 0.5, 0);
  const body = new THREE.InstancedMesh(segment, skin, SEGMENTS);
  const joints = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), skin, SEGMENTS + 1);
  const suckers = new THREE.InstancedMesh(
    new THREE.TorusGeometry(0.62, 0.34, 6, 12),
    new THREE.MeshStandardMaterial({ color: '#f09ad8', roughness: 0.35, emissive: '#7a2468', emissiveIntensity: 0.7 }),
    SUCKERS
  );
  const dark = new THREE.Color('#3a1670');
  const teal = new THREE.Color('#12707a');
  const color = new THREE.Color();
  for (let i = 0; i <= SEGMENTS; i++) {
    color.lerpColors(dark, teal, (i / SEGMENTS) * 0.8 + (i % 4 < 2 ? 0 : 0.2));
    if (i < SEGMENTS) body.setColorAt(i, color);
    joints.setColorAt(i, color);
  }
  for (const mesh of [body, joints, suckers]) {
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
  }
  group.visible = false;
  return { group, body, joints, suckers };
}

export class HazardsView {
  constructor(scene, track) {
    this.track = track;
    this.dummy = new THREE.Object3D();
    this.curve = new THREE.CatmullRomCurve3([V(), V()], false, 'centripetal');
    this.a = V();
    this.b = V();
    this.tangent = V();
    this.side = V();

    this.lairs = Array.from({ length: MONSTER.lairs.length }, () => {
      const swirl = waterDisc(
        decalMaterial(
          { uTime: { value: 0 }, uAlert: { value: 0 } },
          `float arm = sin(a * 3.0 + r * 11.0 - uTime * (2.2 + uAlert * 5.0));
           float ring = smoothstep(0.75, 1.0, sin(r * 20.0 - uTime * 4.0)) * 0.45;
           float body = (1.0 - smoothstep(0.55, 1.0, r)) * (0.5 + 0.28 * smoothstep(0.1, 0.9, arm));
           vec3 color = mix(vec3(0.07, 0.01, 0.16), vec3(0.42, 0.12, 0.72), smoothstep(0.2, 1.0, arm));
           color = mix(color, vec3(0.75, 0.45, 1.0), ring);
           gl_FragColor = vec4(color, max(body, ring * (1.0 - r)));`
        )
      );
      // 警示圈覆盖实际抓取范围
      const warning = waterDisc(
        decalMaterial(
          { uTime: { value: 0 }, uAlert: { value: 0 } },
          `float edge = smoothstep(0.86, 0.9, r) * (1.0 - smoothstep(0.97, 1.0, r));
           float dash = step(0.35, fract(a * 3.0 + uTime * 1.6));
           float pulse = smoothstep(0.8, 1.0, sin(r * 12.0 - uTime * 11.0)) * (1.0 - r);
           float blink = 0.65 + 0.35 * sin(uTime * 16.0);
           vec3 color = mix(vec3(1.0, 0.12, 0.35), vec3(1.0, 0.85, 0.2), edge * dash);
           gl_FragColor = vec4(color, uAlert * max(edge * (0.85 + 0.15 * blink), (pulse * 0.8 + 0.18) * blink));`
        )
      );
      warning.renderOrder = 3;
      const tentacle = createTentacle();
      scene.add(swirl, warning, tentacle.group);
      return { swirl, warning, tentacle, centre: V(), state: 'idle', anchor: V() };
    });

    this.columnTime = { value: 0 };
    const columnGeometry = new THREE.CylinderGeometry(0.55, 0.95, 1, 22, 12, true);
    columnGeometry.translate(0, 0.5, 0);
    this.columnMaterial = new THREE.ShaderMaterial({
      uniforms: { uTime: this.columnTime },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vN;
        void main() {
          vUv = uv;
          vec3 p = position;
          p.xz *= 1.0 + 0.16 * sin(p.y * 22.0 - uTime * 18.0 + atan(p.z, p.x) * 3.0) + smoothstep(0.82, 1.0, p.y) * 0.7;
          vN = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vN;
        void main() {
          float streak = sin(vUv.x * 62.83 + sin(vUv.y * 9.0)) * 0.5 + sin(vUv.y * 26.0 - uTime * 20.0 + vUv.x * 25.13) * 0.5;
          vec3 color = mix(vec3(0.62, 0.9, 1.0), vec3(1.0), smoothstep(-0.3, 0.6, streak));
          float alpha = (0.5 + 0.42 * smoothstep(-0.2, 0.7, streak)) * (1.0 - smoothstep(0.86, 1.0, vUv.y)) * (0.55 + 0.45 * abs(vN.z));
          gl_FragColor = vec4(color, alpha);
          #include <colorspace_fragment>
        }
      `
    });
    this.columnGeometry = columnGeometry;
    this.foamMaterial = decalMaterial(
      { uTime: { value: 0 } },
      `float foam = 0.5 + 0.5 * sin(a * 9.0 + r * 8.0 - uTime * 3.0) * sin(r * 16.0 - uTime * 6.0);
       float ring = smoothstep(0.55, 0.75, r) * (1.0 - smoothstep(0.85, 1.0, r));
       gl_FragColor = vec4(vec3(0.92, 0.99, 1.0), ring * (0.35 + 0.5 * foam) + (1.0 - r) * foam * 0.3);`
    );
    this.geysers = Array.from({ length: GEYSER.count[1] }, () => {
      const column = new THREE.Mesh(columnGeometry, this.columnMaterial);
      column.renderOrder = 4;
      const foam = waterDisc(this.foamMaterial, 4, 28);
      column.visible = foam.visible = false;
      scene.add(column, foam);
      return { column, foam, centre: V() };
    });
  }

  update(dt, time, race, particles, focusS) {
    const { monsters, geysers } = race.hazards;
    this.columnTime.value = time;
    this.foamMaterial.uniforms.uTime.value = time;
    this.lairs.forEach((view, i) => this.#lair(view, monsters[i], dt, time, particles, focusS));
    this.geysers.forEach((view, i) => this.#geyser(view, geysers[i], dt, time, particles, focusS));
  }

  #geyser(view, g, dt, time, particles, focusS) {
    const near = g && Math.abs(g.s - focusS) < VIEW;
    view.foam.visible = near;
    view.column.visible = near && g.level > 0.02;
    if (!near) return;
    drape(view.foam, this.track, g.s, g.l, GEYSER.radius * 1.15, GEYSER.radius * 1.15, time);
    const c = this.track.toWorld(g.s, g.l, view.centre, 0);
    c.y = getWaveHeight(c.x, c.z, time);
    if (g.charging && Math.random() < dt * 30) {
      particles.emit(c.x + rand(1.6), c.y + 0.1, c.z + rand(1.6), { color: '#e8fbff', shape: SHAPE.bubble, size: 0.16 + Math.random() * 0.2, life: 0.5, vy: 1.4 });
    }
    if (!view.column.visible) return;
    view.column.position.set(c.x, c.y - 0.1, c.z);
    view.column.scale.set(0.6 + 0.4 * g.level, GEYSER.height * g.level, 0.6 + 0.4 * g.level);
    const top = c.y + GEYSER.height * g.level;
    for (let k = 0; k < 2; k++) {
      if (Math.random() > dt * 40) continue;
      particles.emit(c.x + rand(0.9), top - 0.2, c.z + rand(0.9), {
        color: '#ffffff', shape: SHAPE.glow, size: 0.24 + Math.random() * 0.3, life: 0.65, vx: rand(4), vy: 1 + Math.random() * 3, vz: rand(4), gravity: 11
      });
    }
  }

  #lair(view, m, dt, time, particles, focusS) {
    const near = Math.abs(m.s - focusS) < VIEW;
    view.swirl.visible = near;
    const warning = m.state === 'warn';
    view.warning.visible = near && warning;
    if (m.state !== view.state) {
      view.state = m.state;
      if (m.state === 'cooldown') view.anchor.copy(view.tip ?? view.centre);
    }
    if (!near) {
      view.tentacle.group.visible = false;
      return;
    }
    const c = this.track.toWorld(m.s, m.l, view.centre, 0);
    c.y = getWaveHeight(c.x, c.z, time);
    drape(view.swirl, this.track, m.s, m.l, MONSTER.radiusS * 0.8, MONSTER.radiusL * 1.1, time, 0.07);
    view.swirl.material.uniforms.uTime.value = time;
    view.swirl.material.uniforms.uAlert.value = warning ? 1 : 0;
    if (warning) {
      drape(view.warning, this.track, m.s, m.l, MONSTER.radiusS, MONSTER.radiusL, time, 0.12);
      view.warning.material.uniforms.uTime.value = time;
      view.warning.material.uniforms.uAlert.value = 1;
    }
    if (Math.random() < dt * (warning ? 36 : 7)) {
      particles.emit(c.x + rand(MONSTER.radiusL * 1.6), c.y + 0.1, c.z + rand(MONSTER.radiusS), {
        color: Math.random() < 0.5 ? '#a05cff' : '#6a2bc8', shape: SHAPE.bubble, size: 0.2 + Math.random() * (warning ? 0.45 : 0.25), life: 0.9, vy: warning ? 2 : 0.8
      });
    }
    this.#tentacle(view, m, c, time, particles);
  }

  // 根据状态摆出触手的控制点：底部在巢穴水下，末端缠住目标或缩回水里
  #tentacle(view, m, c, time, particles) {
    const { group } = view.tentacle;
    const duck = m.target;
    const base = V().set(c.x, c.y - 1.8, c.z);
    let points = null;
    let coil = 0;
    if ((m.state === 'rise' || m.state === 'hold') && duck) {
      const reach = m.state === 'rise' ? clamp01(m.t / MONSTER.rise) : 1;
      const size = duck.size;
      const grip = V().copy(duck.position);
      grip.y += 0.08 * size;
      // 末端从水下伸到鸭子脚下
      const end = V().lerpVectors(base, grip, reach);
      const sway = Math.sin(time * 9) * 0.35;
      points = [
        base,
        V().set(c.x + 1.5 + sway, c.y + Math.max(0.2, (end.y - c.y) * 0.35), c.z - 0.8),
        V().set((c.x + end.x) / 2 + 1.1, c.y + (end.y - c.y) * 0.7, (c.z + end.z) / 2 - sway),
        end
      ];
      // 缠绕一圈半
      coil = clamp01((reach - 0.7) / 0.3);
      const start = Math.atan2(points[2].z - end.z, points[2].x - end.x);
      for (let k = 1; k <= 12 * coil; k++) {
        const a = start + (k / 12) * Math.PI * 3;
        const r = 0.78 * size;
        points.push(V().set(end.x + Math.cos(a) * r * Math.min(1, k / 3), end.y + (k / 12) * 0.42 * size, end.z + Math.sin(a) * r * Math.min(1, k / 3)));
      }
    } else if (m.state === 'throw' && duck) {
      // 甩出去后抽回：末端先向后猛挥再沉下去
      const k = clamp01(m.t / 0.3);
      const sink = clamp01((m.t - 0.4) / 0.6);
      const back = this.track.toWorld(m.s - 6, m.l, this.a, 0);
      const tip = V().set(c.x, c.y + MONSTER.liftHeight + 0.5, c.z).lerp(V().set(back.x, c.y + 2.2, back.z), k);
      tip.y += Math.sin(k * Math.PI) * 1.6 - sink * 7;
      points = [base, V().set(c.x + 1.2, c.y + 1.8 - sink * 4, c.z), V().set((c.x + tip.x) / 2, c.y + 4.2 - sink * 6, (c.z + tip.z) / 2), tip];
    } else if (m.state === 'cooldown' && !m.target && m.t < 1.1) {
      // 扑空：冒个尖又缩回去
      const up = Math.sin(clamp01(m.t / 1.1) * Math.PI);
      const wave = Math.sin(time * 11) * 0.8;
      points = [base, V().set(c.x + 0.5, c.y - 1 + up * 2, c.z), V().set(c.x - 0.4 + wave * 0.4, c.y - 1.4 + up * 4, c.z), V().set(c.x + wave, c.y - 1.8 + up * 4.8, c.z + 0.4)];
    }

    const visible = Boolean(points);
    if (visible !== group.visible) {
      group.visible = visible;
      // 破水大水花
      if (visible) view.burst = true;
    }
    if (!visible) return;
    view.tip = points[points.length - 1];
    this.#shape(view.tentacle, points, time);
  }

  #shape({ body, joints, suckers }, points, time) {
    const { curve, dummy, a, b, tangent, side } = this;
    curve.points = points;
    curve.updateArcLengths();
    const radius = (k) => 0.76 * (1 - k) ** 1.25 + 0.1;
    curve.getPointAt(0, a);
    for (let i = 0; i <= SEGMENTS; i++) {
      const k = i / SEGMENTS;
      const r = radius(k);
      dummy.position.copy(a);
      dummy.quaternion.identity();
      dummy.scale.setScalar(r * 0.88);
      dummy.updateMatrix();
      joints.setMatrixAt(i, dummy.matrix);
      if (i === SEGMENTS) break;
      curve.getPointAt((i + 1) / SEGMENTS, b);
      tangent.subVectors(b, a);
      const length = tangent.length();
      dummy.quaternion.setFromUnitVectors(UP, tangent.normalize());
      dummy.scale.set(r, length * 1.05, r);
      dummy.updateMatrix();
      body.setMatrixAt(i, dummy.matrix);
      a.copy(b);
    }
    // 两排吸盘朝向镜头一侧(河道上游方向)
    for (let i = 0; i < SUCKERS; i++) {
      const k = 0.06 + (Math.floor(i / 2) / (SUCKERS / 2)) * 0.9;
      const r = radius(k);
      curve.getPointAt(k, a);
      curve.getTangentAt(k, tangent);
      side.set(0, 0, -1).addScaledVector(tangent, tangent.z).normalize();
      b.crossVectors(tangent, side).normalize();
      side.addScaledVector(b, i % 2 ? 0.55 : -0.55).normalize();
      dummy.position.copy(a).addScaledVector(side, r * 0.94);
      dummy.quaternion.setFromUnitVectors(b.set(0, 0, 1), side);
      dummy.scale.setScalar(r * 0.36 * (1 + 0.08 * Math.sin(time * 8 + i)));
      dummy.updateMatrix();
      suckers.setMatrixAt(i, dummy.matrix);
    }
    for (const mesh of [body, joints, suckers]) mesh.instanceMatrix.needsUpdate = true;
  }

  // 刚破水的巢穴(供外部喷大水花)
  takeBursts() {
    const list = this.lairs.filter((v) => v.burst);
    for (const v of list) v.burst = false;
    return list.map((v) => v.centre);
  }
}
