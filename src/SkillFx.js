// 新技能 / 突发事件的渲染：冰块、滚木用共享几何体 + 材质的小对象池；炸弹圈、诱饵、抓钩绳、巨无霸金边全部走粒子系统的即时点绘，不额外增加 Draw Call
import * as THREE from 'three';
import { RACE, RIVER_EVENTS, ITEMS } from './config.js';
import { getWaveHeight } from './Track.js';
import { SHAPE } from './Particles.js';

const V = RACE.visualScale;
const ICE_POOL = 10;
const LOG_POOL = 3;
const TAU = Math.PI * 2;

export class SkillFx {
  constructor(scene, track, particles) {
    this.scene = scene;
    this.track = track;
    this.particles = particles;
    const iceGeo = new THREE.BoxGeometry(1, 1, 1);
    const iceMat = new THREE.MeshStandardMaterial({ color: '#b9ecff', roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.55, emissive: '#3aa0ff', emissiveIntensity: 0.35, depthWrite: false });
    this.ice = Array.from({ length: ICE_POOL }, () => {
      const m = new THREE.Mesh(iceGeo, iceMat);
      m.visible = false;
      m.renderOrder = 6;
      scene.add(m);
      return m;
    });
    const logGeo = new THREE.CylinderGeometry(0.42, 0.42, 1, 10);
    logGeo.rotateX(Math.PI / 2); // 圆柱轴线沿 +Z，方便 lookAt
    const logMat = new THREE.MeshStandardMaterial({ color: '#8a5a34', roughness: 0.85 });
    this.logs = Array.from({ length: LOG_POOL }, () => {
      const m = new THREE.Mesh(logGeo, logMat);
      m.visible = false;
      scene.add(m);
      return m;
    });
    this.a = new THREE.Vector3();
    this.b = new THREE.Vector3();
  }

  reset() {
    for (const m of this.ice) m.visible = false;
    for (const m of this.logs) m.visible = false;
  }

  #ring(centre, y, radius, color, size, shape, n, spin, alpha = 1) {
    for (let i = 0; i < n; i++) {
      const a = spin + (i / n) * TAU;
      this.particles.draw(centre.x + Math.cos(a) * radius, y, centre.z + Math.sin(a) * radius, color, size, shape, alpha);
    }
  }

  update(dt, time, race, focus) {
    const view = focus.position;
    let ice = 0;
    let aura = 0;
    for (const d of race.ducks) {
      if (d.frozen <= 0 && d.bomb <= 0 && d.giant <= 0) continue;
      if (d.position.distanceToSquared(view) > 70 * 70) continue;
      const r = d.size * V;
      if (d.frozen > 0 && ice < ICE_POOL) {
        const m = this.ice[ice++];
        const pop = Math.min(1, (ITEMS.freeze.duration - d.frozen) * 8 + 0.35);
        const fade = Math.min(1, d.frozen * 4);
        m.visible = true;
        m.position.set(d.position.x, d.position.y + 0.72 * r, d.position.z);
        m.rotation.y = d.heading;
        m.scale.set(1.7 * r * pop * fade, 1.5 * r * pop * fade, 2.0 * r * pop * fade);
      }
      if (d.bomb > 0) {
        // 头顶：闪烁红圈 + 冒火星的炸弹，越接近引爆闪得越快
        const rate = 4 + (ITEMS.bomb.fuse - d.bomb) * 4;
        const on = Math.sin(time * rate * TAU * 0.5) > 0;
        const y = d.position.y + 2.5 * r + 0.25;
        this.particles.draw(d.position.x, y, d.position.z, on ? '#ff3b30' : '#2a2a2a', 0.75, SHAPE.glow, 1);
        this.#ring(d.position, y - 0.1, 0.55 + 0.1 * Math.sin(time * 14), on ? '#ff3b30' : '#ff9a3c', 0.22, SHAPE.glow, 10, time * 3, 0.95);
        if (Math.random() < 0.6) {
          this.particles.emit(d.position.x + 0.1, y + 0.45, d.position.z, { color: '#ffb347', shape: SHAPE.spark, size: 0.2, life: 0.35, vy: 2.2, vx: (Math.random() - 0.5) * 1.6, vz: (Math.random() - 0.5) * 1.6 });
        }
      }
      if (d.giant > 0 && aura < 6) {
        // 金光边缘：沿身体轮廓绕一圈会呼吸的金色光点
        aura++;
        const yy = d.position.y + 1.1 * r;
        const pulse = 0.85 + 0.15 * Math.sin(time * 9);
        this.#ring(d.position, yy, 1.05 * r, '#ffd23f', 0.3 * pulse, SHAPE.glow, 12, time * 1.5, 0.8);
        this.#ring(d.position, yy + 0.7 * r, 0.72 * r, '#fff1a8', 0.24 * pulse, SHAPE.glow, 8, -time * 2, 0.75);
        if (Math.random() < 0.5) this.particles.emit(d.position.x, yy + r, d.position.z, { color: '#ffe066', shape: SHAPE.star, size: 0.3, life: 0.6, vy: 1.5, vx: (Math.random() - 0.5) * 1.5, vz: (Math.random() - 0.5) * 1.5 });
      }
    }
    for (let i = ice; i < ICE_POOL; i++) this.ice[i].visible = false;

    // 主角陷入紫色残留区：脚下冒紫色黏液泡(每帧最多 2 颗，复用共享粒子)
    const me = focus;
    if (me.slimeK > 0.25) {
      const n = Math.random() < dt * 26 ? 2 : Math.random() < dt * 26 ? 1 : 0;
      for (let i = 0; i < n; i++) {
        this.particles.emit(me.position.x + (Math.random() - 0.5) * 1.6, me.position.y + 0.15, me.position.z + (Math.random() - 0.5) * 1.6, {
          color: Math.random() < 0.5 ? '#b57bff' : '#7a35d8', shape: SHAPE.bubble, size: 0.22 + Math.random() * 0.28, life: 0.7, vy: 1.3 + Math.random()
        });
      }
    }

    // 毒奶诱饵：脚下发光鱼饵标记，临近触发时闪得更急
    for (const bait of race.baits) {
      const p = bait.target.position;
      const urgency = 1 - bait.t / ITEMS.bait.delay;
      const pulse = 0.5 + 0.5 * Math.sin(time * (10 + 14 * urgency));
      this.#ring(p, p.y + 0.15, 1.1 + 0.5 * urgency, '#ffe14d', 0.3, SHAPE.glow, 14, time * 4, 0.6 + 0.4 * pulse);
      this.particles.draw(p.x, p.y + 0.35, p.z, '#ff7a3d', 0.7 + 0.3 * pulse, SHAPE.glow, 1);
    }

    // 抓钩弹力绳：两端之间一串发光点，带一点弹性抖动
    for (const h of race.hooks) {
      const a = h.from.position;
      const b = h.target.position;
      const n = 22;
      const k = Math.min(1, h.t / 0.12); // 射出
      for (let i = 0; i <= n; i++) {
        const u = (i / n) * k;
        const wobble = Math.sin(u * Math.PI) * Math.sin(time * 40 + i) * 0.18 * (1 - Math.min(1, h.t / 0.7));
        this.particles.draw(a.x + (b.x - a.x) * u, a.y + 0.7 + (b.y - a.y) * u + wobble, a.z + (b.z - a.z) * u, i % 4 === 0 ? '#fff4b0' : '#ffcf1f', i % 4 === 0 ? 0.3 : 0.2, SHAPE.glow, 0.95);
      }
      this.particles.draw(b.x, b.y + 0.7, b.z, '#ffffff', 0.55, SHAPE.star, 1);
    }

    // 水上滚木阵
    const logs = race.river.logs;
    const { length: L } = RIVER_EVENTS.logs;
    for (let i = 0; i < LOG_POOL; i++) {
      const m = this.logs[i];
      const log = logs[i];
      if (!log || log.k <= 0.01) {
        m.visible = false;
        continue;
      }
      const dS = Math.cos(log.angle) * L;
      const dL = Math.sin(log.angle) * L;
      this.track.toWorld(log.s + dS, log.l + dL, this.a);
      this.track.toWorld(log.s - dS, log.l - dL, this.b);
      const y = getWaveHeight(this.a.x, this.a.z, time) + 0.2 - (1 - log.k) * 1.4;
      m.visible = true;
      m.position.addVectors(this.a, this.b).multiplyScalar(0.5);
      m.position.y = y;
      m.lookAt(this.b.x, y, this.b.z);
      m.scale.set(1, 1, this.a.distanceTo(this.b));
      // 拨起水花
      if (log.k > 0.8 && Math.random() < 0.5) {
        const t = (Math.random() * 2 - 1) * L;
        this.track.toWorld(log.s + Math.cos(log.angle) * t, log.l + Math.sin(log.angle) * t, this.a);
        this.particles.emit(this.a.x, y + 0.3, this.a.z, { color: '#e8fbff', shape: SHAPE.bubble, size: 0.2, life: 0.5, vy: 1.6 });
      }
    }
  }
}
