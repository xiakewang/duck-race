// 问号道具箱：旋转发光的彩色盒子，实例化一次绘制；被撞碎后隐藏，刷新时弹出
import { gfx } from './gfx.js';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { getWaveHeight } from './Track.js';

const CAPACITY = 72;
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

export class ItemBoxes {
  constructor(scene) {
    const map = questionTexture();
    this.mesh = new THREE.InstancedMesh(
      new RoundedBoxGeometry(0.86, 0.86, 0.86, 2, 0.12),
      new THREE.MeshBasicMaterial({ map, toneMapped: false }),
      CAPACITY
    );
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    const white = new THREE.Color('#ffffff');
    for (let i = 0; i < CAPACITY; i++) this.mesh.setColorAt(i, white);
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.dummy = new THREE.Object3D();
    this.color = new THREE.Color();
  }

  update(time, boxes, focusS) {
    const { dummy, color, mesh } = this;
    let n = 0;
    boxes.forEach((box, i) => {
      if (n >= CAPACITY || box.s < focusS - 20 || box.s > focusS + 110 || box.respawn > POP) return;
      const { x, z } = box.position;
      // 刷新前 0.5 秒弹性弹出(过冲回弹)
      const u = box.respawn > 0 ? 1 - box.respawn / POP : 1;
      const k = u >= 1 ? 1 : 1 + 2.70158 * (u - 1) ** 3 + 1.70158 * (u - 1) ** 2;
      dummy.position.set(x, getWaveHeight(x, z, time) + 0.78 + Math.sin(time * 3 + i) * 0.12, z);
      dummy.rotation.set(Math.sin(time * 1.7 + i) * 0.3, time * 1.8 + i, Math.cos(time * 1.3 + i) * 0.25);
      dummy.scale.setScalar(k);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
      mesh.setColorAt(n, color.setHSL((time * 0.22 + i * 0.17) % 1, 0.95, 0.6));
      n++;
    });
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  }
}
