// 特效：水花、涡轮/漂移/小喷尾流、震波环、滑溜肥皂、闪电链、换位光束与传送环、水怪与水柱、CP 爱心连线、特别皮肤尾流、风线
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { SKILLS, SKINS, DRIFT, SWAP } from './config.js';
import { getWaveHeight } from './Track.js';
import { Particles, SHAPE } from './Particles.js';
import { emitTrail } from './SpecialSkins.js';
import { HazardsView } from './HazardsView.js';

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
        ring.scale.setScalar(duck.size * (1.05 - i * 0.08));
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
  shockwave(position) {
    const ring = this.rings[this.nextRing++ % RINGS];
    ring.userData.age = 0;
    ring.position.set(position.x, 0, position.z);
    ring.visible = true;
    this.splash(position, 50, 1.4);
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

  // 从施放者依次连到目标的闪电链
  zap(from, targets) {
    if (!targets.length) {
      this.zaps.push({ chain: [from], age: 0 });
      return;
    }
    this.zaps.push({ chain: [from, ...targets], age: 0 });
  }

  reset() {
    this.water.length = 0;
    this.zaps.length = 0;
    this.particles.clear();
    this.beam.count = 0;
    for (const portal of this.portals) {
      portal.duck = null;
      portal.group.visible = false;
    }
    for (const ring of this.rings) ring.visible = false;
  }

  // 冲刺鸭鸭尾的白色泡沫水柱
  #jet(duck, color) {
    const sin = Math.sin(duck.heading);
    const cos = Math.cos(duck.heading);
    for (let i = 0; i < 3; i++) {
      const back = (0.8 + Math.random() * 0.2) * duck.size;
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
    const charged = duck.driftCharge >= DRIFT.charge;
    for (let i = 0; i < 5; i++) {
      const fan = Math.random();
      const speed = 2.5 + Math.random() * 3.5;
      const dx = ox * (0.35 + fan) - sin * (1.1 - fan * 0.6);
      const dz = oz * (0.35 + fan) - cos * (1.1 - fan * 0.6);
      this.#drop(
        duck.position.x - sin * 0.7, duck.waterY + 0.12, duck.position.z - cos * 0.7,
        dx * speed + sin * duck.vs * 0.55, 1.6 + Math.random() * 3.4, dz * speed + cos * duck.vs * 0.55,
        0.07 + Math.random() * 0.14, 0.3 + Math.random() * 0.35
      );
    }
    if (charged) {
      this.particles.emit(duck.position.x - sin * 0.8 + ox * 0.4, duck.position.y + 0.25, duck.position.z - cos * 0.8 + oz * 0.4, {
        color: pick(['#35d8ff', '#6a8bff']), shape: SHAPE.star, size: 0.34, life: 0.3, vy: 1, vx: sin * duck.vs * 0.6, vz: cos * duck.vs * 0.6, spin: 6
      });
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
            this.particles.draw(x, y, z, '#ffe93b', 0.3, SHAPE.glow, 1);
            this.particles.draw(x, y, z, '#ffffff', 0.12, SHAPE.spark, 1);
          }
          prev = next;
        }
        this.particles.draw(b[0], b[1] + 0.3, b[2], '#fff46b', 1.1, SHAPE.star, 1);
      }
    }
  }

  // dt 秒推进一帧；viewHeight 为绘制缓冲高度
  update(dt, time, race, viewHeight, menu) {
    this.clock += dt;
    while (this.clock > 1 / 60) {
      this.clock -= 1 / 60;
      for (const duck of race.ducks) {
        if (Math.abs(duck.s - race.player.s) > 45) continue;
        if (duck.nitro > 0) this.#jet(duck, '#2a9dff');
        else if (duck.boost > 0) this.#jet(duck, '#35b8ff');
        else if (duck.turbo > 0) this.#jet(duck);
        if (duck.drift) this.#fan(duck);
      }
    }

    // 特别皮肤尾流(选装界面里也播放，方便预览)
    const { player, partner } = race;
    for (const duck of [player, partner]) {
      if (!duck || (menu && duck !== player)) continue;
      if (SKINS[duck.skin].special) emitTrail(this.particles, duck, duck.skin, dt, time);
    }
    if (race.linked && !menu) this.#link(player, partner, time);
    this.#lightning(dt);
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
      const radius = 0.8 + (SKILLS.shock.radius + 0.8) * (1 - (1 - age) ** 2);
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
