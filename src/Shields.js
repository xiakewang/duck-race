// 泡泡护盾外观：少量复用的半透明球罩，只套在镜头附近带盾的鸭身上
import * as THREE from 'three';

const POOL = 12;

export class Shields {
  constructor(scene) {
    const geometry = new THREE.SphereGeometry(1.35, 20, 14);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vView;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vView = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vView;
        void main() {
          float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.0);
          gl_FragColor = vec4(mix(vec3(0.35, 0.8, 1.0), vec3(1.0), rim), 0.1 + rim * 0.75);
        }`
    });
    this.bubbles = Array.from({ length: POOL }, () => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.visible = false;
      scene.add(mesh);
      return mesh;
    });
  }

  update(ducks, view, time) {
    let used = 0;
    for (const duck of ducks) {
      if (used >= POOL) break;
      if (!(duck.shield > 0) || Math.abs(duck.s - view.s) > 60) continue;
      // 快到期时闪烁提醒
      if (duck.shield < 1 && Math.sin(time * 28) < 0) continue;
      const mesh = this.bubbles[used++];
      mesh.visible = true;
      mesh.position.copy(duck.position).y += 0.8 * duck.size;
      mesh.scale.setScalar((duck.size || 1) * (1 + Math.sin(time * 6 + duck.id) * 0.03));
    }
    for (; used < POOL; used++) this.bubbles[used].visible = false;
  }
}
