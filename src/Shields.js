// 泡泡护盾外观：少量复用的半透明球罩，只套在镜头附近带盾的鸭身上
import * as THREE from 'three';

const POOL = 12;
const RADIUS = 1.7;
const TALL = ['flameCrown', 'globalCrown', 'warHelm', 'propeller'];

export class Shields {
  constructor(scene) {
    const geometry = new THREE.SphereGeometry(RADIUS, 36, 24);
    this.time = { value: 0 };
    // 中间通透不挡视线，水波纹在球面上流动，边缘一圈亮青转七彩的菲涅尔高光
    const material = new THREE.ShaderMaterial({
      uniforms: { uTime: this.time },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vNormal;
        varying vec3 vView;
        varying vec3 vObj;
        void main() {
          vObj = position;
          float wobble = sin(position.y * 5.0 + uTime * 5.0) * sin(position.x * 4.0 - uTime * 3.6) * 0.018;
          vec4 mv = modelViewMatrix * vec4(position * (1.0 + wobble), 1.0);
          vNormal = normalize(normalMatrix * normal);
          vView = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vNormal;
        varying vec3 vView;
        varying vec3 vObj;
        void main() {
          float facing = 1.0 - abs(dot(normalize(vNormal), normalize(vView)));
          float rim = pow(facing, 2.2);
          float flow = sin(vObj.y * 8.0 - uTime * 4.0 + sin(vObj.x * 5.0 + uTime * 2.0) * 1.8 + sin(vObj.z * 6.0 - uTime * 2.6) * 1.4);
          float ripple = smoothstep(0.78, 1.0, flow);
          // 七彩沿边缘缓慢转动，以亮青为主
          vec3 rainbow = 0.5 + 0.5 * cos(6.2831 * (vObj.y * 0.28 + vObj.x * 0.2 + uTime * 0.25) + vec3(0.0, 2.1, 4.2));
          vec3 color = mix(vec3(0.0, 0.5, 0.95), vec3(0.0, 0.92, 1.0), smoothstep(0.2, 0.65, facing));
          color = mix(color, rainbow, smoothstep(0.6, 0.86, facing) * 0.7);
          color = mix(color, vec3(0.85, 1.0, 1.0), max(ripple * 0.75, smoothstep(0.9, 1.0, facing)));
          float alpha = 0.09 + rim * 0.85 + ripple * (0.2 + facing * 0.4);
          gl_FragColor = vec4(color, min(0.96, alpha));
          #include <colorspace_fragment>
        }`
    });
    this.bubbles = Array.from({ length: POOL }, () => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.visible = false;
      mesh.renderOrder = 5;
      scene.add(mesh);
      return mesh;
    });
  }

  update(ducks, view, time) {
    this.time.value = time;
    let used = 0;
    for (const duck of ducks) {
      if (used >= POOL) break;
      if (!(duck.shield > 0) || Math.abs(duck.s - view.s) > 60) continue;
      // 快到期时闪烁提醒
      if (duck.shield < 1 && Math.sin(time * 28) < 0) continue;
      const mesh = this.bubbles[used++];
      mesh.visible = true;
      // 戴战翼时横向撑宽、戴高头饰时向上撑高，整只鸭连挂件都罩在里面
      const wings = duck.accessories?.includes('silverWings');
      const tall = wings || duck.accessories?.some((key) => TALL.includes(key));
      const size = (duck.size || 1) * (1 + Math.sin(time * 6 + duck.id) * 0.03);
      mesh.position.copy(duck.position).y += (wings ? 1.35 : tall ? 1.25 : 0.95) * duck.size;
      mesh.rotation.y = duck.heading;
      mesh.scale.set(size * (wings ? 1.55 : 1), size * (wings ? 1.3 : tall ? 1.18 : 1), size * (wings ? 1.2 : 1));
    }
    for (; used < POOL; used++) this.bubbles[used].visible = false;
  }
}
