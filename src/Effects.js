// 特效：水花、涡轮/漂移/小喷尾流、震波环、滑溜肥皂、闪电链、换位光束与传送环、水怪与水柱、CP 爱心连线、特别皮肤尾流、风线
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SKILLS, SKINS, DRIFT, SWAP, RACE } from './config.js';

const V = RACE.visualScale;
import { getWaveHeight } from './Track.js';
import { Particles, SHAPE } from './Particles.js';
import { emitTrail, trailKeyOf } from './SpecialSkins.js';
import { HazardsView } from './HazardsView.js';
import { SkillFx } from './SkillFx.js';
import { LightningFx } from './LightningFx.js';

const DROPS = 480;
const STREAKS = 26;
const RINGS = 4;
const ZAP_TIME = 0.55;
const BEAM_JOINTS = 28;
const PORTALS = 6;
const PORTAL_TIME = SWAP.beam + 0.5;
const rand = (k = 1) => (Math.random() - 0.5) * k;
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export class Effects {
  constructor(scene, track) {
    this.scene = scene;
    this.hazards = new HazardsView(scene, track);
    this.#createSwapFx(scene);
    this.particles = new Particles(scene);
    this.skillFx = new SkillFx(scene, track, this.particles);
    this.lightning = new LightningFx(scene);
    this.soapGeometry = new RoundedBoxGeometry(1.5, 0.52, 1.0, 4, 0.24);
    this.soapMaterial = new THREE.MeshStandardMaterial({ color: '#ff9ccf', roughness: 0.12, emissive: '#ff3d9a', emissiveIntensity: 0.85 });
    this.soapPool = [];

    // 水花：一个实例化批次，环形缓冲
    this.drops = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: '#f2fcff', transparent: true, opacity: 0.85, depthWrite: false }),
      DROPS
    );
    this.drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.drops.frustumCulled = false;
    this.drops.count = 0;
    this.water = [];

    this.rings = Array.from({ length: RINGS }, () => {
      const geometry = new THREE.RingGeometry(0.78, 1, 64, 1);
      geometry.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshBasicMaterial({ color: '#d9fbff', transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })
      );
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      mesh.userData = { age: 1, base: geometry.attributes.position.array.slice() };
      scene.add(mesh);
      return mesh;
    });
    this.nextRing = 0;
    this.zaps = [];
    this.inks = [];

    this.streaks = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.035, 0.035, 1.8),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false }),
      STREAKS
    );
    this.streaks.frustumCulled = false;
    this.streaks.visible = false;
    this.streakSeeds = Array.from({ length: STREAKS }, () => ({
      x: (Math.random() - 0.5) * 5, y: 0.2 + Math.random() * 2.4, z: Math.random(), speed: 1.8 + Math.random()
    }));

    this.dummy = new THREE.Object3D();
    this.clock = 0;
    scene.add(this.drops, this.streaks);
  }

  // 换位：紫金折线光束(细盒子拼成) + 旋转传送环
  #createSwapFx(scene) {
    // 亮水面上用叠加混合会发白，这里用普通混合保住紫金色
    const glow = (extra) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, ...extra });
    const strand = new THREE.BoxGeometry(1, 1, 1);
    strand.translate(0, 0, 0.5);
    this.beam = new THREE.InstancedMesh(strand, glow({ opacity: 0.95 }), BEAM_JOINTS * 3);
    this.beam.frustumCulled = false;
    this.beam.count = 0;
    this.beam.renderOrder = 5;
    const colors = ['#8a1fe8', '#ffb400', '#fff2c4'].map((c) => new THREE.Color(c));
    for (let i = 0; i < BEAM_JOINTS * 3; i++) this.beam.setColorAt(i, colors[Math.floor(i / BEAM_JOINTS)]);
    scene.add(this.beam);

    const ring = new THREE.TorusGeometry(1, 0.055, 6, 40);
    ring.rotateX(Math.PI / 2);
    const dash = new THREE.TorusGeometry(1.28, 0.04, 4, 8);
    dash.rotateX(Math.PI / 2);
    this.portals = Array.from({ length: PORTALS }, () => {
      const group = new THREE.Group();
      const rings = [ring, dash, ring].map((geometry, i) => {
        const mesh = new THREE.Mesh(geometry, glow({ color: i === 1 ? '#ffb400' : '#8a1fe8' }));
        group.add(mesh);
        return mesh;
      });
      group.visible = false;
      scene.add(group);
      return { group, rings, duck: null, age: 0 };
    });
    this.nextPortal = 0;
  }

  swapStart(a, b) {
    for (const duck of [a, b]) {
      const portal = this.portals[this.nextPortal++ % PORTALS];
      portal.duck = duck;
      portal.age = 0;
    }
  }

  #swapFx(dt, time, race) {
    let n = 0;
    const { dummy } = this;
    for (const { a, b } of race.swaps.slice(0, 1)) {
      const from = a.position;
      const to = b.position;
      const frame = Math.floor(time * 30);
      const points = (strand) =>
        Array.from({ length: BEAM_JOINTS + 1 }, (_, k) => {
          const u = k / BEAM_JOINTS;
          const wiggle = k === 0 || k === BEAM_JOINTS ? 0 : strand === 2 ? 0.25 : 0.8;
          const noise = (c) => (((Math.sin((frame * 37 + strand * 11 + k * 5 + c) * 91.7) * 43758.5) % 1)) * wiggle;
          return new THREE.Vector3(
            from.x + (to.x - from.x) * u + noise(0),
            from.y + (to.y - from.y) * u + 1 + Math.sin(u * Math.PI) * 1.8 + noise(1),
            from.z + (to.z - from.z) * u + noise(2)
          );
        });
      for (let strand = 0; strand < 3; strand++) {
        const path = points(strand);
        const width = strand === 2 ? 0.06 : 0.2;
        for (let k = 0; k < BEAM_JOINTS; k++) {
          dummy.position.copy(path[k]);
          dummy.lookAt(path[k + 1]);
          dummy.scale.set(width, width, path[k].distanceTo(path[k + 1]));
          dummy.updateMatrix();
          this.beam.setMatrixAt(n++, dummy.matrix);
        }
      }
      for (const p of [from, to]) this.particles.draw(p.x, p.y + 1, p.z, '#ffe38a', 1.6, SHAPE.star, 1);
    }
    this.beam.count = n;
    this.beam.instanceMatrix.needsUpdate = true;
    dummy.scale.setScalar(1);

    for (const portal of this.portals) {
      const { group, rings, duck } = portal;
      if (!duck) continue;
      if ((portal.age += dt) > PORTAL_TIME) {
        portal.duck = null;
        group.visible = false;
        continue;
      }
      group.visible = true;
      group.position.copy(duck.position);
      const fade = Math.min(1, portal.age * 8, (PORTAL_TIME - portal.age) * 3);
      rings.forEach((ring, i) => {
        ring.position.y = i === 1 ? 0.25 : i * 0.55 + 0.35 + Math.sin(time * 9 + i) * 0.18;
        ring.rotation.set(i === 2 ? 0.28 : i === 0 ? -0.2 : 0, time * (i === 1 ? -6 : 8), 0);
        ring.scale.setScalar(duck.size * V * (1.05 - i * 0.08));
        ring.material.opacity = fade * 0.9;
      });
      if (Math.random() < dt * 24) {
        this.particles.emit(duck.position.x + rand(1.6), duck.position.y + 0.2, duck.position.z + rand(1.6), {
          color: pick(['#c77dff', '#ffd23f']), shape: SHAPE.star, size: 0.28, life: 0.5, vy: 2.5, spin: 8
        });
      }
    }
  }

  #drop(x, y, z, vx, vy, vz, r, life) {
    this.water.push({ x, y, z, vx, vy, vz, r, life });
    if (this.water.length > DROPS) this.water.shift();
  }

  // 水花爆裂
  splash(position, amount = 34, power = 1) {
    for (let i = 0; i < amount; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = (1.5 + Math.random() * 3.5) * power;
      this.#drop(
        position.x + Math.cos(a) * 0.4, position.y + 0.3, position.z + Math.sin(a) * 0.4,
        Math.cos(a) * speed, 2 + Math.random() * 4.5 * power, Math.sin(a) * speed,
        0.05 + Math.random() * 0.12, 0.45 + Math.random() * 0.45
      );
    }
  }

  // 技能震波：贴着水面扩散的圆环
  shockwave(position, { radius = SKILLS.shock.radius, color = '#d9fbff', amount = 50 } = {}) {
    const ring = this.rings[this.nextRing++ % RINGS];
    ring.userData.age = 0;
    ring.userData.radius = radius;
    ring.material.color.set(color);
    ring.position.set(position.x, 0, position.z);
    ring.visible = true;
    this.splash(position, amount, 1.4);
  }

  // 震荡冲击波道具：青紫双环向外扩散 + 青紫火星
  quake(position, radius) {
    this.shockwave(position, { radius, color: '#38e6ff', amount: 70 });
    this.shockwave(position, { radius: radius * 0.72, color: '#a65bff', amount: 20 });
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 4 + Math.random() * 9;
      this.particles.emit(position.x, position.y + 0.5, position.z, {
        color: pick(['#38e6ff', '#a65bff', '#e8d5ff']), shape: SHAPE.spark, size: 0.2 + Math.random() * 0.22, life: 0.6,
        vx: Math.cos(a) * v, vy: 1 + Math.random() * 3, vz: Math.sin(a) * v, gravity: 6
      });
    }
  }

  // 撞护栏的黄白火花：沿护栏朝河心迸出
  fenceSparks(duck, side) {
    const sin = Math.sin(duck.heading);
    const cos = Math.cos(duck.heading);
    // +l 的世界方向是 (-cos, sin)；火花朝河心(-side)和前进方向喷
    const ox = cos * side;
    const oz = -sin * side;
    for (let i = 0; i < 26; i++) {
      const v = 3 + Math.random() * 6;
      this.particles.emit(duck.position.x - cos * side * 0.55 * duck.size * V, duck.position.y + 0.4 + Math.random() * 0.4, duck.position.z + (sin * side) * 0.55 * duck.size * V, {
        color: pick(['#fff3a8', '#ffd23f', '#ff9a2e', '#ffffff']), shape: SHAPE.spark, size: 0.1 + Math.random() * 0.14, life: 0.35 + Math.random() * 0.3,
        vx: ox * v + sin * duck.vs * 0.7 + rand(2), vy: 1 + Math.random() * 3, vz: oz * v + cos * duck.vs * 0.7 + rand(2), gravity: 9
      });
    }
    this.splash(duck.position, 14, 0.9);
  }

  // 墨汁弹：一团黑墨从施放者飞向目标
  inkShot(from, target) {
    this.inks.push({ from, target, age: 0 });
  }

  // 道具箱撞碎的彩色碎片
  confetti(position) {
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 1.5 + Math.random() * 3.5;
      this.particles.emit(position.x, position.y + 0.8, position.z, {
        color: pick(['#ff5470', '#ffd23f', '#4de1a8', '#4db8ff', '#c77dff']),
        shape: pick([SHAPE.star, SHAPE.spark]), size: 0.18 + Math.random() * 0.16, life: 0.7,
        vx: Math.cos(a) * v, vy: 1.5 + Math.random() * 4, vz: Math.sin(a) * v, gravity: 9, spin: 8
      });
    }
  }

  // 出弯小喷 / 氮气起步的蓝色爆发
  burst(duck) {
    const sin = Math.sin(duck.heading);
    const cos = Math.cos(duck.heading);
    for (let i = 0; i < 40; i++) {
      const v = 3 + Math.random() * 7;
      this.particles.emit(duck.position.x - sin * 0.9, duck.position.y + 0.45, duck.position.z - cos * 0.9, {
        color: pick(['#2a8cff', '#35d8ff', '#d8f6ff']), size: 0.24 + Math.random() * 0.24, life: 0.4 + Math.random() * 0.3,
        vx: -sin * v + rand(3) + sin * duck.vs * 0.7, vy: rand(2) + 0.8, vz: -cos * v + rand(3) + cos * duck.vs * 0.7
      });
    }
  }

  // 从施放者依次连到目标的电链；目标脚下先预警，0.2 秒后紫雷劈下。onImpact 在劈中瞬间逐个回调
  zap(from, targets, onImpact) {
    if (!targets.length) {
      this.zaps.push({ chain: [from], age: 0 });
      return;
    }
    this.zaps.push({ chain: [from, ...targets], age: 0 });
    for (const duck of targets) {
      this.lightning.strike(duck, (hit) => {
        this.#zapBurst(hit);
        onImpact?.(hit);
      });
    }
  }

  // 劈中：紫电冲击波 + 大片紫白电火花
  #zapBurst(duck) {
    this.shockwave(duck.position, { radius: 4.5, color: '#b45cff', amount: 14 });
    const forward = (duck.vs || 0) * 0.8;
    for (let i = 0; i < 54; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 3 + Math.random() * 10;
      this.particles.emit(duck.position.x, duck.position.y + 0.8, duck.position.z, {
        color: pick(['#f5e6ff', '#c084fc', '#a855f7', '#9333ea', '#9333ea']), shape: pick([SHAPE.orb, SHAPE.star, SHAPE.spark]),
        size: 0.14 + Math.random() * 0.26, life: 0.35 + Math.random() * 0.5,
        vx: Math.cos(a) * v + Math.sin(duck.heading) * forward, vy: 1 + Math.random() * 8, vz: Math.sin(a) * v + Math.cos(duck.heading) * forward,
        gravity: 14, spin: 10
      });
    }
  }

  // 烈焰王者皇冠：冠顶持续向上飘散的火星
  #crownSparks(duck, dt) {
    if (!duck.accessories.includes('flameCrown')) return;
    duck.sparkClock = (duck.sparkClock ?? 0) + dt * (duck.isPlayer ? 22 : 9);
    const size = duck.size * V;
    const sin = Math.sin(duck.heading);
    const cos = Math.cos(duck.heading);
    const speed = Math.max(0, duck.vs || 0) * 0.92; // 跟着鸭子走，高速时不会甩成一条线
    for (; duck.sparkClock >= 1; duck.sparkClock--) {
      const x = rand(0.5) * size;
      const z = (0.2 + rand(0.5)) * size;
      this.particles.emit(
        duck.position.x + sin * z + cos * x, duck.position.y + (1.75 + Math.random() * 0.2) * size, duck.position.z + cos * z - sin * x,
        {
          color: Math.random() < 0.5 ? '#ff4a00' : '#ffb000', shape: Math.random() < 0.7 ? SHAPE.orb : SHAPE.star,
          size: (0.05 + Math.random() * 0.07) * size, life: 0.7 + Math.random() * 0.5,
          vx: sin * speed + rand(0.35), vy: 0.7 + Math.random() * 0.9, vz: cos * speed + rand(0.35), spin: 4
        }
      );
    }
  }

  reset() {
    this.water.length = 0;
    this.zaps.length = 0;
    this.lightning.reset();
    this.inks.length = 0;
    this.particles.clear();
    this.beam.count = 0;
    for (const portal of this.portals) {
      portal.duck = null;
      portal.group.visible = false;
    }
    for (const ring of this.rings) ring.visible = false;
    this.skillFx.reset();
  }

  // 冲刺鸭鸭尾的白色泡沫水柱
  #jet(duck, color) {
    const sin = Math.sin(duck.heading);
    const cos = Math.cos(duck.heading);
    for (let i = 0; i < 3; i++) {
      const back = (0.8 + Math.random() * 0.2) * duck.size * V;
      const speed = duck.vs * 0.45 + Math.random() * 3;
      this.#drop(
        duck.position.x - sin * back, duck.waterY + 0.15, duck.position.z - cos * back,
        sin * speed + rand(2.4), 2 + Math.random() * 3, cos * speed + rand(2.4),
        0.07 + Math.random() * 0.13, 0.3 + Math.random() * 0.3
      );
    }
    if (color) {
      this.particles.emit(duck.position.x - sin * 0.95, duck.position.y + 0.4, duck.position.z - cos * 0.95, {
        color, size: 0.5, life: 0.22, vx: sin * duck.vs * 0.6, vz: cos * duck.vs * 0.6, grow: 0.8, alpha: 0.85
      });
    }
  }

  // 漂移：鸭尾向外侧甩出扇形大水花
  #fan(duck) {
    const sin = Math.sin(duck.heading);
    const cos = Math.cos(duck.heading);
    const side = -duck.drift; // 弯外侧。+l 方向的世界坐标是 (-cos, sin)
    const ox = -cos * side;
    const oz = sin * side;
    const stage = duck.driftCharge >= DRIFT.charge3 ? 3 : duck.driftCharge >= DRIFT.charge2 ? 2 : duck.driftCharge >= DRIFT.charge ? 1 : 0;
    // 更宽的白色水花：扇面张得更开、数量翻倍
    for (let i = 0; i < 8 * DRIFT.spray; i++) {
      const fan = Math.random();
      const speed = 2.5 + Math.random() * 4.5;
      const dx = ox * (0.2 + fan * 2.2) - sin * (1.1 - fan * 0.8);
      const dz = oz * (0.2 + fan * 2.2) - cos * (1.1 - fan * 0.8);
      this.#drop(
        duck.position.x - sin * 0.7, duck.waterY + 0.12, duck.position.z - cos * 0.7,
        dx * speed + sin * duck.vs * 0.55, 1.6 + Math.random() * 3.4, dz * speed + cos * duck.vs * 0.55,
        0.07 + Math.random() * 0.14, 0.3 + Math.random() * 0.35
      );
    }
    // 蓄力光环脉冲：水面上一圈向外扩散的发光环(一阶亮青 / 二阶紫 / 三阶金白)，频率随段位提高
    if (stage > 0 && Math.random() < 0.035 + stage * 0.02) {
      const ring = [null, ['#35e8ff', '#bff9ff'], ['#b455ff', '#ffd23f'], ['#ffd23f', '#fff6c2']][stage];
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        const v = 2.6 + stage * 0.8;
        this.particles.emit(duck.position.x, duck.waterY + 0.18, duck.position.z, {
          color: ring[k % 2], shape: SHAPE.glow, size: 0.42 + stage * 0.08, life: 0.4, vx: Math.cos(a) * v, vy: 0.2, vz: Math.sin(a) * v, grow: 0.4, alpha: 0.9
        });
      }
    }
    // 第一段：亮青火花；第二段：紫火 + 金光；第三段：紫金爆燃
    const tail = { x: duck.position.x - sin * 0.95 * duck.size * V, z: duck.position.z - cos * 0.95 * duck.size * V };
    if (stage === 1) {
      this.particles.emit(tail.x + rand(0.5), duck.position.y + 0.3 + Math.random() * 0.25, tail.z + rand(0.5), {
        color: pick(['#35e8ff', '#7ff3ff', '#dff8ff']), shape: pick([SHAPE.star, SHAPE.spark, SHAPE.glow]), size: 0.42, life: 0.32, vy: 1.2, vx: sin * duck.vs * 0.6 + ox * 1.5, vz: cos * duck.vs * 0.6 + oz * 1.5, spin: 6
      });
    } else if (stage === 3) {
      // 第三段：紫火，火花更密更大
      for (let k = 0; k < 4; k++) {
        this.particles.emit(tail.x + rand(0.6), duck.position.y + 0.25 + Math.random() * 0.35, tail.z + rand(0.6), {
          color: pick(['#b455ff', '#ffd23f', '#ff7bf0', '#fff6c2']), shape: pick([SHAPE.glow, SHAPE.spark, SHAPE.star]), size: 0.5 + Math.random() * 0.35, life: 0.38, vy: 2, vx: sin * duck.vs * 0.5 + ox * 2.4, vz: cos * duck.vs * 0.5 + oz * 2.4, grow: 0.6, spin: 5
        });
      }
    } else if (stage === 2) {
      for (let k = 0; k < 3; k++) {
        this.particles.emit(tail.x + rand(0.5), duck.position.y + 0.25 + Math.random() * 0.3, tail.z + rand(0.5), {
          color: pick(['#9b4dff', '#c77dff', '#ffd23f', '#fff0a0']), shape: pick([SHAPE.glow, SHAPE.spark]), size: 0.46 + Math.random() * 0.3, life: 0.34, vy: 1.8, vx: sin * duck.vs * 0.5 + ox * 2, vz: cos * duck.vs * 0.5 + oz * 2, grow: 0.6
        });
      }
    }
  }

  #link(a, b, time) {
    const dx = b.position.x - a.position.x;
    const dz = b.position.z - a.position.z;
    const n = 26;
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const heart = (i + Math.floor(time * 12)) % 5 === 0;
      this.particles.draw(
        a.position.x + dx * k,
        a.position.y + (b.position.y - a.position.y) * k + 0.95 + Math.sin(k * Math.PI) * 0.55 + Math.sin(time * 7 + k * 14) * 0.05,
        a.position.z + dz * k,
        heart ? '#ff2f7d' : '#ff9ac4', heart ? 0.36 : 0.17, heart ? SHAPE.heart : SHAPE.glow, 0.95
      );
    }
    if (Math.random() < 0.18) {
      const k = Math.random();
      this.particles.emit(a.position.x + dx * k, a.position.y + 1.2, a.position.z + dz * k, {
        color: '#ff4f93', shape: SHAPE.heart, size: 0.22, life: 0.8, vy: 1.2, vx: Math.sin(a.heading) * a.vs * 0.8, vz: Math.cos(a.heading) * a.vs * 0.8
      });
    }
  }

  #inkShots(dt) {
    for (let i = this.inks.length - 1; i >= 0; i--) {
      const shot = this.inks[i];
      shot.age += dt;
      const u = Math.min(1, shot.age / 0.4);
      const a = shot.from.position;
      const b = shot.target.position;
      const x = a.x + (b.x - a.x) * u;
      const z = a.z + (b.z - a.z) * u;
      const y = a.y + 1.2 + (b.y + 1 - a.y - 1.2) * u + Math.sin(u * Math.PI) * 2.2;
      for (let k = 0; k < 3; k++) this.particles.draw(x + rand(0.3), y + rand(0.3), z + rand(0.3), k ? '#241a3a' : '#0b0712', 0.55 - k * 0.12, SHAPE.glow, 0.95);
      if (u >= 1) {
        this.inks.splice(i, 1);
        this.splash(b, 30, 1);
        for (let k = 0; k < 24; k++) {
          const ang = Math.random() * Math.PI * 2;
          const v = 2 + Math.random() * 4;
          this.particles.emit(b.x, b.y + 1, b.z, { color: pick(['#0b0712', '#241a3a', '#3a2a5a']), size: 0.3 + Math.random() * 0.3, life: 0.7, vx: Math.cos(ang) * v, vy: 1 + Math.random() * 3, vz: Math.sin(ang) * v, gravity: 6, alpha: 0.9 });
        }
      }
    }
  }

  #lightning(dt) {
    for (let i = this.zaps.length - 1; i >= 0; i--) {
      const zap = this.zaps[i];
      if ((zap.age += dt) > ZAP_TIME) {
        this.zaps.splice(i, 1);
        continue;
      }
      const chain = zap.chain.map((d) => [d.position.x, d.position.y + 1.1, d.position.z]);
      if (chain.length === 1) {
        const d = zap.chain[0];
        chain.push([chain[0][0] + Math.sin(d.heading) * 12, chain[0][1], chain[0][2] + Math.cos(d.heading) * 12]);
      }
      const frame = Math.floor(zap.age * 24);
      for (let j = 1; j < chain.length; j++) {
        const [a, b] = [chain[j - 1], chain[j]];
        const joints = 7;
        let prev = a;
        for (let k = 1; k <= joints; k++) {
          // 每 1/24 秒换一组折线
          const wiggle = k === joints ? 0 : 1;
          const noise = (c) => (((Math.sin((frame * 37 + j * 11 + k * 5 + c) * 91.7) * 43758.5) % 1)) * 0.7 * wiggle;
          const next = [0, 1, 2].map((c) => a[c] + (b[c] - a[c]) * (k / joints) + noise(c));
          for (let m = 0; m < 5; m++) {
            const t = m / 5;
            const x = prev[0] + (next[0] - prev[0]) * t;
            const y = prev[1] + (next[1] - prev[1]) * t;
            const z = prev[2] + (next[2] - prev[2]) * t;
            this.particles.draw(x, y, z, '#9333ea', 0.4, SHAPE.orb, 0.85);
            this.particles.draw(x, y, z, '#f5e6ff', 0.18, SHAPE.spark, 1);
          }
          prev = next;
        }
        this.particles.draw(b[0], b[1] + 0.3, b[2], '#d8b4fe', 1.2, SHAPE.star, 1);
      }
    }
  }

  // dt 秒推进一帧；viewHeight 为绘制缓冲高度
  update(dt, time, race, viewHeight, menu) {
    this.clock += dt;
    while (this.clock > 1 / 60) {
      this.clock -= 1 / 60;
      for (const duck of race.ducks) {
        if (Math.abs(duck.s - race.view.s) > 45) continue;
        if (duck.nitro > 0) this.#jet(duck, '#2a9dff');
        else if (duck.boost > 0) this.#jet(duck, '#35b8ff');
        else if (duck.turbo > 0) this.#jet(duck);
        if (duck.drift) this.#fan(duck);
      }
    }

    // 特别皮肤尾流(选装界面里也播放，方便预览)；普通皮肤在大厅也散发微光水泡拖尾
    const { player, partner } = race;
    // 联机时附近带拖尾的对手也看得见(最多 6 只)
    const trailing = race.net ? [player, ...race.ducks.filter((d) => d !== player && (d.trail || d.accessories.includes('flameCrown')) && Math.abs(d.s - race.view.s) < 20).slice(0, 6)] : [player, partner];
    for (const duck of trailing) {
      if (!duck || (menu && duck !== player)) continue;
      this.#crownSparks(duck, dt);
      if (duck.trail || SKINS[duck.skin].special) emitTrail(this.particles, duck, trailKeyOf(duck), dt, time);
      else if (menu && Math.random() < dt * 8) {
        const sin = Math.sin(duck.heading);
        const cos = Math.cos(duck.heading);
        const back = (0.75 + Math.random() * 0.3) * duck.size * V;
        const side = rand(0.6) * duck.size * V;
        this.particles.emit(
          duck.position.x - sin * back + cos * side,
          duck.position.y + 0.25 + Math.random() * 0.25,
          duck.position.z - cos * back - sin * side,
          {
            color: pick(['#dff8ff', '#fff3b0', '#8ceeff']),
            shape: Math.random() < 0.35 ? SHAPE.star : SHAPE.bubble,
            size: 0.14 + Math.random() * 0.12,
            life: 0.85,
            vx: -sin * 0.7 + rand(0.25),
            vy: 0.35 + Math.random() * 0.35,
            vz: -cos * 0.7 + rand(0.25)
          }
        );
      }
    }
    if (race.linked && !menu) this.#link(player, partner, time);
    this.#lightning(dt);
    this.lightning.update(dt);
    this.skillFx.update(dt, time, race, race.view);
    this.#inkShots(dt);
    this.#swapFx(dt, time, race);
    this.hazards.update(dt, time, race, this.particles, player.s);
    for (const centre of this.hazards.takeBursts()) {
      this.splash(centre, 90, 1.9);
      this.shockwave(centre);
    }

    while (this.soapPool.length < race.soaps.length) {
      const mesh = new THREE.Mesh(this.soapGeometry, this.soapMaterial);
      this.scene.add(mesh);
      this.soapPool.push(mesh);
    }
    this.soapPool.forEach((mesh, i) => {
      const soap = race.soaps[i];
      mesh.visible = Boolean(soap);
      if (!soap) return;
      mesh.position.copy(soap.position);
      if (soap.age < 0.5) mesh.rotation.set(soap.age * 18, soap.age * 14, 0);
      else {
        mesh.position.y = getWaveHeight(soap.position.x, soap.position.z, time) + 0.2;
        mesh.rotation.set(0, time * 1.4 + i, Math.sin(time * 3 + i) * 0.1);
        if (Math.random() < dt * 5) {
          this.particles.emit(mesh.position.x + rand(1.2), mesh.position.y + 0.2, mesh.position.z + rand(1), {
            color: '#ffc2e2', shape: SHAPE.bubble, size: 0.18 + Math.random() * 0.16, life: 0.8, vy: 1
          });
        }
      }
    });

    const { dummy } = this;
    this.water = this.water.filter((p) => (p.life -= dt) > 0);
    dummy.rotation.set(0, 0, 0);
    this.water.forEach((p, i) => {
      p.vy -= 12 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.setScalar(p.r * Math.min(1, p.life * 4));
      dummy.updateMatrix();
      this.drops.setMatrixAt(i, dummy.matrix);
    });
    this.drops.count = this.water.length;
    this.drops.instanceMatrix.needsUpdate = true;

    for (const ring of this.rings) {
      if (!ring.visible) continue;
      const age = (ring.userData.age += dt / 0.65);
      if (age >= 1) {
        ring.visible = false;
        continue;
      }
      const radius = 0.8 + ((ring.userData.radius ?? SKILLS.shock.radius) + 0.8) * (1 - (1 - age) ** 2);
      const attr = ring.geometry.attributes.position;
      const { base } = ring.userData;
      for (let i = 0; i < attr.count; i++) {
        const x = base[i * 3] * radius;
        const z = base[i * 3 + 2] * radius;
        attr.setXYZ(i, x, getWaveHeight(ring.position.x + x, ring.position.z + z, time) + 0.1, z);
      }
      attr.needsUpdate = true;
      ring.material.opacity = (1 - age) * 0.95;
    }

    this.particles.update(dt, viewHeight);

    this.streaks.visible = player.boostMul > 1.2;
    if (!this.streaks.visible) return;
    const heading = race.track.headingAt(player.s);
    const sin = Math.sin(heading);
    const cos = Math.cos(heading);
    this.streakSeeds.forEach((seed, i) => {
      const z = 3 - ((seed.z + time * seed.speed) % 1) * 8;
      dummy.position.set(
        player.position.x + seed.x * cos + z * sin,
        player.position.y + seed.y,
        player.position.z - seed.x * sin + z * cos
      );
      dummy.rotation.set(0, heading, 0);
      dummy.scale.set(1, 1, 0.5 + seed.speed * 0.4);
      dummy.updateMatrix();
      this.streaks.setMatrixAt(i, dummy.matrix);
    });
    this.streaks.instanceMatrix.needsUpdate = true;
  }
}
