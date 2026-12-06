// 动态障碍的画面：水怪巢穴与警示圈/水下暗影、深渊触手群与浪花环、间歇水柱
import * as THREE from 'three';
import { MONSTER, GEYSER, RACE } from './config.js';
import { getWaveHeight } from './Track.js';
import { SHAPE } from './Particles.js';
import { Tentacle } from './Tentacle.js';

const VIEW = 95; // 只更新玩家附近的
const rand = (k = 1) => (Math.random() - 0.5) * k;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const V = () => new THREE.Vector3();
const smooth = (v) => v * v * (3 - 2 * v);
// 两条副触手相对主触手的偏移(横向, 沿河)与相位
const MINIONS = [
  { l: -2.4, s: 0.9, girth: 0.52, height: 0.56, phase: 1.7 },
  { l: 2.3, s: -0.5, girth: 0.44, height: 0.46, phase: 4.1 }
];
// 自由姿态的控制点(横向, 高度)：S 型扭动，末端向内卷成钩
const FREE = [
  [0, -2.2], [0.4, 0], [0.95, 1.4], [0.2, 2.4], [-0.75, 3.2], [-0.6, 4.1], [0.1, 4.8],
  [0.65, 5.4], [1.25, 5.55], [1.7, 5.2], [1.72, 4.65], [1.38, 4.34], [1.0, 4.42], [0.96, 4.76]
];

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

export class HazardsView {
  constructor(scene, track) {
    this.track = track;
    // 水下暗影：若隐若现的触腕轮廓，随警示进度渐显
    const shadowMaterial = () =>
      decalMaterial(
        { uTime: { value: 0 }, uAlert: { value: 0 } },
        `float reach = 0.56 + 0.24 * sin(a * 5.0 + sin(r * 5.0 - uTime * 3.0) * 1.8 + uTime * 0.9) + 0.1 * sin(a * 3.0 - uTime * 1.7);
         float blob = 1.0 - smoothstep(reach - 0.22, reach + 0.12, r);
         gl_FragColor = vec4(vec3(0.012, 0.0, 0.045), blob * uAlert * 0.86);`
      );
    // 触手破水处翻滚的白色泡沫环
    const churn = decalMaterial(
      { uTime: { value: 0 } },
      `float wob = 0.07 * sin(a * 7.0 + uTime * 5.0) + 0.05 * sin(a * 13.0 - uTime * 8.0);
       float ring = smoothstep(0.26, 0.45, r - wob) * (1.0 - smoothstep(0.66, 0.97, r - wob));
       float lumps = sin(a * 11.0 + r * 9.0 - uTime * 4.0) * sin(a * 6.0 - r * 19.0 + uTime * 7.0);
       float spray = step(0.72, sin(a * 23.0 + uTime * 2.0) * sin(r * 31.0 - uTime * 9.0)) * (1.0 - smoothstep(0.8, 1.0, r)) * step(0.4, r);
       float alpha = max(ring * smoothstep(-0.55, 0.35, lumps + ring * 0.45), spray * 0.8);
       gl_FragColor = vec4(mix(vec3(0.72, 0.86, 1.0), vec3(1.0), smoothstep(-0.2, 0.6, lumps)), alpha * 0.96);`
    );
    this.churnTime = churn.uniforms.uTime;
    this.back = V();
    this.right = V();
    this.focus = V();
    this.point = V();
    this.euler = new THREE.Euler();
    this.turn = new THREE.Quaternion();

    this.lairs = Array.from({ length: MONSTER.maxLairs }, () => {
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
           float dash = step(0.3, fract(a * 4.0 + uTime * 1.2));
           float pulse = smoothstep(0.8, 1.0, sin(r * 10.0 - uTime * 9.0)) * (1.0 - r);
           float blink = 0.7 + 0.3 * sin(uTime * 14.0);
           // 暗红色圆形预警区：实心暗红底 + 亮红虚线外环 + 向外扩散的波纹
           vec3 color = mix(vec3(0.42, 0.0, 0.03), vec3(1.0, 0.16, 0.1), max(edge * dash, pulse * 0.6));
           float body = 0.42 + 0.1 * (1.0 - r);
           gl_FragColor = vec4(color, uAlert * max(body * blink, edge * (0.9 + 0.1 * blink)));`
        )
      );
      warning.renderOrder = 3;
      const shadow = waterDisc(shadowMaterial(), 8, 48);
      shadow.renderOrder = 2.5;
      const tentacles = [new Tentacle(1), ...MINIONS.map((spec) => new Tentacle(spec.girth))];
      const foams = tentacles.map(() => {
        const foam = waterDisc(churn, 5, 36);
        foam.renderOrder = 3.5;
        foam.visible = false;
        return foam;
      });
      scene.add(swirl, warning, shadow, ...foams, ...tentacles.map((t) => t.group));
      return {
        swirl, warning, shadow, tentacles, foams,
        centre: V(), emerge: V(), anchorS: 0, anchorL: 0, side: 1, state: 'idle', burst: false,
        control: tentacles.map(() => FREE.map(() => V())),
        held: FREE.map(() => V()), gripped: false
      };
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
    this.geysers = Array.from({ length: GEYSER.max }, () => {
      const column = new THREE.Mesh(columnGeometry, this.columnMaterial);
      column.renderOrder = 4;
      const foam = waterDisc(this.foamMaterial, 4, 28);
      column.visible = foam.visible = false;
      scene.add(column, foam);
      return { column, foam, centre: V() };
    });
  }

  update(dt, time, race, particles, focusS) {
    // 只挑镜头附近的水怪/水柱占用视图池(超长赛程有上百个)；已占用的视图保持绑定，避免动画跳变
    const hz = race.hazards;
    const monsters = hz.near(hz.monsters, focusS - VIEW - 30, focusS + VIEW + 30);
    const geysers = hz.near(hz.geysers, focusS - VIEW - 30, focusS + VIEW + 30);
    this.#assign(this.lairs, monsters);
    this.#assign(this.geysers, geysers);
    this.columnTime.value = time;
    this.foamMaterial.uniforms.uTime.value = time;
    this.churnTime.value = time;
    this.lairs.forEach((view) => this.#lair(view, view.owner, dt, time, particles, focusS));
    this.geysers.forEach((view) => this.#geyser(view, view.owner, dt, time, particles, focusS));
  }

  #assign(views, items) {
    const wanted = new Set(items);
    const owned = new Set();
    for (const view of views) {
      if (view.owner && !wanted.has(view.owner)) view.owner = null;
      if (view.owner) owned.add(view.owner);
    }
    for (const item of items) {
      if (owned.has(item)) continue;
      const free = views.find((v) => !v.owner);
      if (!free) break;
      free.owner = item;
      free.state = null;
      owned.add(item);
    }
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
    if (!m) {
      view.swirl.visible = view.warning.visible = view.shadow.visible = false;
      this.#hide(view);
      return;
    }
    const near = Math.abs(m.s - focusS) < VIEW;
    view.swirl.visible = near;
    const warning = m.state === 'warn';
    view.warning.visible = near && warning;
    if (m.state !== view.state) {
      // 出手/扑空瞬间定下破水位置，之后整套动作都从这里长出来
      if (m.state === 'rise' && m.target) {
        view.side = m.target.l > m.l ? -1 : 1;
        view.anchorS = m.target.s + 0.4;
        view.anchorL = m.target.l + view.side * 1.9;
        view.gripped = false;
      } else if (m.state === 'cooldown' && !m.target) {
        view.side = 1;
        view.anchorS = m.s;
        view.anchorL = m.l;
      }
      view.state = m.state;
    }
    if (!near) {
      this.#hide(view);
      view.shadow.visible = false;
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
    // 暗影：警示期由小到大渐显，破水后随触手缩回而消散
    // 触手缩回后紫色暗影不立刻消失：按残留区时长慢慢淡去(此期间踩进去会被黏液减速)
    const linger = m.state === 'cooldown' ? 0.9 * (1 - smooth(clamp01(m.t / MONSTER.slime))) : 0;
    const dread = warning ? smooth(clamp01(m.t / m.warnTime)) : Math.max(this.#presence(m), linger);
    view.shadow.visible = dread > 0.01;
    if (view.shadow.visible) {
      const grow = 0.45 + 0.55 * dread;
      drape(view.shadow, this.track, m.s, m.l, MONSTER.radiusS * 0.72 * grow, MONSTER.radiusL * 1.15 * grow, time, 0.1);
      view.shadow.material.uniforms.uTime.value = time * (warning ? 1 + dread : 1);
      view.shadow.material.uniforms.uAlert.value = dread;
    }
    if (Math.random() < dt * (warning ? 36 : 7)) {
      particles.emit(c.x + rand(MONSTER.radiusL * 1.6), c.y + 0.1, c.z + rand(MONSTER.radiusS), {
        color: Math.random() < 0.5 ? '#a05cff' : '#6a2bc8', shape: SHAPE.bubble, size: 0.2 + Math.random() * (warning ? 0.45 : 0.25), life: 0.9, vy: warning ? 2 : 0.8
      });
    }
    this.#tentacles(view, m, dt, time, particles);
  }

  // 触手露出水面的程度 0~1
  #presence(m) {
    if (m.state === 'rise' && m.target) return smooth(clamp01(m.t / MONSTER.rise));
    if (m.state === 'hold' && m.target) return 1;
    if (m.state === 'throw' && m.target) return 1 - smooth(clamp01((m.t - 0.45) / 0.6));
    if (m.state === 'cooldown' && !m.target && m.t < 1.1) return Math.sin(clamp01(m.t / 1.1) * Math.PI);
    return 0;
  }

  #hide(view) {
    for (const t of view.tentacles) t.group.visible = false;
    for (const foam of view.foams) foam.visible = false;
  }

  // S 型自由姿态：写入 out；sunk 为整体下沉量
  #free(out, base, { mirror, height, phase, time, sunk }) {
    FREE.forEach(([x, y], i) => {
      const k = i / (FREE.length - 1);
      const sway = Math.sin(time * 3.4 + phase - k * 4.2) * 0.55 * k;
      const nod = Math.sin(time * 2.3 + phase * 2 - k * 3) * 0.25 * k;
      out[i].copy(base)
        .addScaledVector(this.right, (x * height + sway) * mirror)
        .addScaledVector(this.back, nod * 1.4);
      out[i].y += (y > 0 ? y * height : y) + nod * 0.5 - sunk;
    });
  }

  // 缠腰姿态：破水 → S 型上探 → 绕鸭身一圈多，控制点按鸭子当前的姿态变换
  #grab(out, base, duck, time) {
    const { point, turn } = this;
    const size = duck.size * RACE.visualScale;
    turn.setFromEuler(this.euler.set(duck.pitch, duck.yaw, duck.roll));
    const pivot = duck.flip ? 0.75 * size : 0;
    const toWorld = (target, x, y, z) => {
      target.set(x * size, y * size - pivot, z * size).applyQuaternion(turn).add(duck.position);
      target.y += pivot;
      return target;
    };
    // 从底座一侧切入
    const facing = this.track.headingAt(duck.s) + Math.PI;
    const entry = Math.atan2(base.x - duck.position.x, base.z - duck.position.z) - facing;
    for (let n = 0; n < 10; n++) {
      const angle = entry + n * 0.84;
      const loose = n > 7 ? (n - 7) * 0.07 : 0;
      const girth = 0.16 * (1 - n / 14);
      toWorld(out[4 + n], Math.sin(angle) * (0.55 + girth + loose), 0.2 + n * 0.033 + loose * 0.7, -0.08 + Math.cos(angle) * (0.68 + girth + loose));
    }
    toWorld(out[3], Math.sin(entry - 0.75) * 1.25, 0.02, -0.08 + Math.cos(entry - 0.75) * 1.3);
    // 茎干：左右挣扎摆动的 S 弯
    const struggle = Math.sin(time * 8.5) * 0.4;
    out[0].copy(base);
    out[0].y -= 2.2;
    point.subVectors(out[3], out[0]);
    out[1].copy(out[0]).addScaledVector(point, 0.34).addScaledVector(this.right, (1.15 + struggle) * this.mirror);
    out[2].copy(out[0]).addScaledVector(point, 0.72).addScaledVector(this.right, (-0.45 - struggle * 0.7) * this.mirror);
    toWorld(this.focus, 0, 0.46, -0.08);
  }

  // 根据状态摆出主触手与两条副触手
  #tentacles(view, m, dt, time, particles) {
    const presence = this.#presence(m);
    const visible = presence > 0.01;
    const [main] = view.tentacles;
    if (!visible) {
      this.#hide(view);
      return;
    }
    const heading = this.track.headingAt(view.anchorS);
    this.back.set(-Math.sin(heading), 0, -Math.cos(heading));
    this.right.set(-Math.cos(heading), 0, Math.sin(heading));
    const base = this.track.toWorld(view.anchorS, view.anchorL, view.emerge, 0);
    base.y = getWaveHeight(base.x, base.z, time);
    // 让钩尖朝向鸭子一侧卷
    const toDuck = this.track.toWorld(view.anchorS, view.anchorL - view.side, this.point, 0).sub(base);
    this.mirror = -Math.sign(toDuck.dot(this.right)) || 1;

    const control = view.control[0];
    const duck = m.target;
    const free = { mirror: -this.mirror, height: 1, phase: 0, time, sunk: 0 };
    if (duck && (m.state === 'rise' || m.state === 'hold')) {
      const reach = m.state === 'rise' ? smooth(clamp01(m.t / MONSTER.rise)) : 1;
      this.#grab(control, base, duck, time);
      if (reach < 1) {
        this.#free(view.held, base, { ...free, sunk: 4 });
        control.forEach((p, i) => p.lerpVectors(view.held[i], p, reach));
      }
      control.forEach((p, i) => view.held[i].copy(p));
      view.gripped = true;
    } else if (duck && m.state === 'throw') {
      // 松开后向身后猛甩，再沉回深渊
      // 抓取过程不在视野内时没有可衔接的姿态，直接用甩尾姿态
      const whip = view.gripped ? smooth(clamp01(m.t / 0.3)) : 1;
      const sink = 1 - presence;
      this.#free(control, base, { ...free, height: 1.15 });
      control.forEach((p, i) => {
        const k = i / (control.length - 1);
        p.addScaledVector(this.back, k * k * 3.6 * Math.sin(clamp01(m.t / 0.7) * Math.PI * 0.8));
        p.lerpVectors(view.held[i], p, whip);
        p.y -= sink * 9;
      });
      this.focus.copy(control[10]);
    } else {
      this.#free(control, base, { ...free, sunk: (1 - presence) * 6.5 });
      this.focus.copy(control[8]).add(control[12]).multiplyScalar(0.5);
    }

    if (!main.group.visible) view.burst = true; // 破水大水花
    const squeeze = duck && m.state === 'hold' ? 1 : duck && m.state === 'rise' ? clamp01(m.t / MONSTER.rise) : duck && m.state === 'throw' ? 1 - clamp01(m.t / 0.3) : 0;
    this.#place(view, 0, control, base.y, dt, time, particles, squeeze);

    MINIONS.forEach((spec, n) => {
      const at = this.track.toWorld(view.anchorS + spec.s, THREE.MathUtils.clamp(view.anchorL + spec.l, -this.track.halfWidth + 0.4, this.track.halfWidth - 0.4), this.point, 0);
      at.y = getWaveHeight(at.x, at.z, time);
      const level = at.y;
      const points = view.control[n + 1];
      this.#free(points, at, { mirror: n ? -1 : 1, height: spec.height, phase: spec.phase, time: time * 1.35, sunk: (1 - presence) * 4.5 });
      this.focus.copy(points[8]).add(points[12]).multiplyScalar(0.5);
      this.#place(view, n + 1, points, level, dt, time, particles);
    });
  }

  #place(view, index, control, level, dt, time, particles, squeeze = 0) {
    const tentacle = view.tentacles[index];
    const foam = view.foams[index];
    tentacle.group.visible = true;
    tentacle.shape(control, { back: this.back, focus: this.focus, time, squeeze });
    const at = foam.userData.at ?? (foam.userData.at = V());
    const girth = tentacle.surfacePoint(level, at);
    foam.visible = girth > 0;
    if (!foam.visible) return;
    const radius = 0.55 + girth * 2.1;
    this.#drapeAt(foam, at, radius, time);
    if (Math.random() < dt * (index ? 10 : 34)) {
      const angle = Math.random() * Math.PI * 2;
      particles.emit(at.x + Math.cos(angle) * girth * 1.3, level + 0.15, at.z + Math.sin(angle) * girth * 1.3, {
        color: '#f4fbff', shape: Math.random() < 0.5 ? SHAPE.bubble : SHAPE.glow, size: 0.14 + Math.random() * 0.22, life: 0.55,
        vx: Math.cos(angle) * 2.2, vy: 1.2 + Math.random() * 2.6, vz: Math.sin(angle) * 2.2, gravity: 9
      });
    }
  }

  // 以世界坐标为圆心铺水面圆盘
  #drapeAt(mesh, centre, radius, time) {
    const { base } = mesh.userData;
    const attr = mesh.geometry.attributes.position;
    for (let i = 0; i < attr.count; i++) {
      const x = centre.x + base[i * 3] * radius;
      const z = centre.z + base[i * 3 + 2] * radius;
      attr.setXYZ(i, x, getWaveHeight(x, z, time) + 0.14, z);
    }
    attr.needsUpdate = true;
  }

  // 刚破水的巢穴(供外部喷大水花)
  takeBursts() {
    const list = this.lairs.filter((v) => v.burst);
    for (const v of list) v.burst = false;
    return list.map((v) => v.emerge);
  }
}
