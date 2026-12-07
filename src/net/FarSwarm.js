// 远景大部队：整群一个 InstancedMesh(一次绘制调用)，每只约 80 个三角形，只有颜色和位置。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SKINS, RACE } from '../config.js';
import { SKIN_KEYS } from './protocol.js';

const CAPACITY = 4096;

function paint(geometry, color) {
  const c = new THREE.Color(color);
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const count = g.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) c.toArray(colors, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.deleteAttribute('uv');
  return g;
}

function duckGeometry() {
  const body = new THREE.SphereGeometry(0.6, 7, 4).scale(1, 0.72, 1.2).translate(0, 0.38, 0);
  const head = new THREE.SphereGeometry(0.34, 6, 4).translate(0, 0.98, 0.34);
  const beak = new THREE.ConeGeometry(0.16, 0.34, 4).rotateX(Math.PI / 2).translate(0, 0.94, 0.76);
  // 身体和头用白色承接实例色，嘴固定橙色(乘上实例色后仍偏暖)
  return mergeGeometries([paint(body, '#ffffff'), paint(head, '#ffffff'), paint(beak, '#ff7a1a')]);
}

export class FarSwarm {
  constructor(scene, track) {
    this.track = track;
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.mesh = new THREE.InstancedMesh(duckGeometry(), material, CAPACITY);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    const white = new THREE.Color('#ffffff');
    for (let i = 0; i < CAPACITY; i++) this.mesh.setColorAt(i, white);
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.colors = SKIN_KEYS.map((k) => new THREE.Color(SKINS[k].body ?? SKINS[k].lid?.color ?? '#ffd92e'));
    this.dummy = new THREE.Object3D();
    this.ducks = [];
  }

  clear() {
    this.ducks = [];
    this.mesh.count = 0;
  }

  set(ducks) {
    const now = performance.now();
    const previous = new Map(this.ducks.map((d) => [d.pid, d]));
    this.ducks = ducks.map((d) => {
      const old = previous.get(d.pid);
      // 用两次远景包估算速度，期间匀速外推
      const vs = old ? Math.max(0, Math.min(40, ((d.s - old.s) / Math.max(200, now - old.at)) * 1000)) : 0;
      return { ...d, vs, at: now };
    });
  }

  // skip: 已经用完整模型渲染的 pid；[from, to]: 近景鸭覆盖的里程段。
  // 按排名切近景，远处的鸭本就在这段之外；落进来的只是旧数据外推，画出来会糊住近景
  update(skip, focusS, from, to) {
    const now = performance.now();
    const { dummy, mesh } = this;
    let n = 0;
    for (const d of this.ducks) {
      if (skip.has(d.pid) || n >= CAPACITY) continue;
      const s = d.s + d.vs * Math.min(3, (now - d.at) / 1000);
      if ((s > from && s < to) || s - focusS > 420 || focusS - s > 160) continue; // 雾和身后看不见
      this.track.toWorld(s, d.l, dummy.position);
      dummy.rotation.set(0, this.track.headingAt(s), 0);
      dummy.scale.setScalar(RACE.visualScale * 0.8);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
      mesh.setColorAt(n, this.colors[d.color] ?? this.colors[0]);
      n++;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  }
}
