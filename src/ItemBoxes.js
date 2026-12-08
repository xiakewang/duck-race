// 问号道具箱：旋转发光的彩色盒子+外圈光晕，各一次绘制；被撞碎后隐藏，刷新时弹出
import { gfx } from './gfx.js';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { getWaveHeight } from './Track.js';
import { ITEM_BOX } from './config.js';

const CAPACITY = 72;
const FLOAT = 1.2;    // 盒心离水面高度：底面高出水花
const HALO = 4.8;     // 光晕点精灵尺寸(点精灵不按视角换算，实际约为盒子的两倍)
const POP = 0.5; // 刷新前的弹出时长

function questionTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#d8d8d8';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 14;
  g.strokeRect(9, 9, 110, 110);
  g.font = '900 92px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 12;
  g.strokeStyle = '#26324d';
  g.strokeText('?', 64, 70);
  g.fillStyle = '#ffffff';
  g.fillText('?', 64, 70);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = gfx.aniso;
  return texture;
}

function haloTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const glow = g.createRadialGradient(64, 64, 20, 64, 64, 64);
  glow.addColorStop(0, 'rgba(255,255,255,0.9)');
  glow.addColorStop(0.55, 'rgba(255,255,255,0.45)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(64, 64, 52, 0, Math.PI * 2);
  g.stroke();
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class ItemBoxes {
  constructor(scene) {
    const map = questionTexture();
    this.mesh = new THREE.InstancedMesh(
      new RoundedBoxGeometry(ITEM_BOX.size, ITEM_BOX.size, ITEM_BOX.size, 2, 0.17),
      new THREE.MeshBasicMaterial({ map, toneMapped: false }),
      CAPACITY
    );
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    const white = new THREE.Color('#ffffff');
    for (let i = 0; i < CAPACITY; i++) this.mesh.setColorAt(i, white);
    this.mesh.count = 0;
    scene.add(this.mesh);
    // 光晕不受雾影响，远处也看得见
    const geometry = new THREE.BufferGeometry();
    for (const name of ['position', 'color']) {
      geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage));
    }
    this.halo = new THREE.Points(geometry, new THREE.PointsMaterial({
      map: haloTexture(), size: HALO, vertexColors: true, transparent: true, depthWrite: false, fog: false, toneMapped: false
    }));
    this.halo.frustumCulled = false;
    this.halo.renderOrder = 3; // 画在半透明水面之后，否则被水盖掉
    geometry.setDrawRange(0, 0);
    scene.add(this.halo);
    this.dummy = new THREE.Object3D();
    this.color = new THREE.Color();
  }

  update(time, boxes, focusS) {
    const { dummy, color, mesh, halo } = this;
    const { position: points, color: tints } = halo.geometry.attributes;
    let n = 0;
    boxes.forEach((box, i) => {
      if (n >= CAPACITY || box.s < focusS - 20 || box.s > focusS + 110 || box.respawn > POP) return;
      const { x, z } = box.position;
      // 刷新前 0.5 秒弹性弹出(过冲回弹)
      const u = box.respawn > 0 ? 1 - box.respawn / POP : 1;
      const k = u >= 1 ? 1 : 1 + 2.70158 * (u - 1) ** 3 + 1.70158 * (u - 1) ** 2;
      dummy.position.set(x, getWaveHeight(x, z, time) + FLOAT + Math.sin(time * 3 + i) * 0.12, z);
      dummy.rotation.set(Math.sin(time * 1.7 + i) * 0.3, time * 1.8 + i, Math.cos(time * 1.3 + i) * 0.25);
      dummy.scale.setScalar(k);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
      mesh.setColorAt(n, color.setHSL((time * 0.22 + i * 0.17) % 1, 0.95, 0.6));
      points.setXYZ(n, x, dummy.position.y, z);
      tints.setXYZ(n, color.r, color.g, color.b);
      n++;
    });
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    halo.geometry.setDrawRange(0, n);
    points.needsUpdate = tints.needsUpdate = true;
  }
}
