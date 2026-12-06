// 跟随相机：竖屏更高更远(看得到前方河道)，横屏更低更宽；冲刺拉广角、碰撞轻震
import * as THREE from 'three';
import { RACE } from './config.js';

const { damp, lerp, smoothstep } = THREE.MathUtils;

export class CameraRig {
  constructor(track, arches) {
    this.track = track;
    this.arches = arches;
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 220);
    this.position = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.goalPosition = new THREE.Vector3();
    this.goalTarget = new THREE.Vector3();
    this.portrait = true;
    this.followS = 0;
    this.baseFov = 50;
    this.boost = 0;
    this.trauma = 0;
    this.lift = 0;
    this.pull = 0; // 冲刺/巨大化时的后拉量
    this.size = { width: 1, height: 1 };
    this.shift = 0;
  }

  resize(width, height) {
    this.size = { width, height };
    this.shift = -1; // 强制重算视口偏移
    this.portrait = height > width;
    this.camera.aspect = width / height;
    this.baseFov = this.portrait ? 64 : 50;
    this.camera.fov = this.baseFov + this.boost;
    this.camera.updateProjectionMatrix();
  }

  shake(amount) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(player, mode, time, dt, snap = false) {
    if (mode === 'menu') {
      // 选装界面：绕到鸭子正面缓慢摆动
      const a = player.heading + Math.sin(time * 0.45) * 0.7;
      const dist = this.portrait ? 5 : 4.4;
      this.goalPosition.set(player.position.x + Math.sin(a) * dist, 2.2, player.position.z + Math.cos(a) * dist);
      // 下方有选装面板：视线压低，让鸭子出现在画面上部
      this.goalTarget.set(player.position.x, this.portrait ? -1.05 : 0.45, player.position.z);
      this.followS = player.s;
    } else {
      const countdown = mode === 'countdown';
      const surgeBack = Math.min(1, Math.max(0, (player.boostMul - 1) / 0.7));
      this.pull = damp(this.pull, surgeBack * 1.5 + (player.size - 1) * 3, 4, dt);
      const back = (this.portrait ? 8.2 : 7.6) + this.pull;
      this.followS = snap ? player.s : damp(this.followS, player.s, 12, dt);
      const lateral = player.l * 0.72;
      let height = (this.portrait ? 8.4 : 5.8) + (player.size - 1) * 1.4;
      // 靠近龙门架时压低机位，从招牌下方穿过
      const cameraS = this.followS - back;
      const gap = Math.min(...this.arches.map((s) => Math.abs(cameraS - s)));
      height = lerp(5.1, height, smoothstep(gap, 3, 22));
      if (countdown) height = 5.1; // 起跑前放低，让招牌入镜
      // 机位随浪轻微起伏
      this.lift = damp(this.lift, player.waterY * 0.3, 3, dt);
      this.air = snap ? 0 : damp(this.air ?? 0, player.lift, 8, dt); // 被抓/顶飞时镜头跟着抬起
      this.track.toWorld(cameraS, lateral * 0.85, this.goalPosition, height + this.lift + this.air * 0.45);
      this.track.toWorld(this.followS + (this.portrait ? 4.5 : 5.5), lateral * 0.7, this.goalTarget, countdown ? 2.6 : 0.4 + this.air * 0.65);
    }
    // 横屏选装时面板占右侧，把画面中心左移，鸭子不被挡住
    const shift = mode === 'menu' && !this.portrait ? Math.round(Math.min(420, this.size.width * 0.52) / 2) : 0;
    if (shift !== this.shift) {
      this.shift = shift;
      const { width, height } = this.size;
      if (shift) this.camera.setViewOffset(width, height, shift, 0, width, height);
      else this.camera.clearViewOffset();
    }
    // 比赛中 followS 已经做过平滑，机位这里跟得紧，避免高速下越落越远
    const k = snap ? 1 : 1 - Math.exp(-(mode === 'race' ? 18 : 3.5) * dt);
    this.position.lerp(this.goalPosition, k);
    this.target.lerp(this.goalTarget, k);
    this.camera.position.copy(this.position);
    this.camera.lookAt(this.target);

    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - dt * 2.4);
      const s = this.trauma ** 2 * 0.45;
      this.camera.position.x += Math.sin(time * 71) * s;
      this.camera.position.y += Math.sin(time * 97 + 1) * s;
      this.camera.rotateZ(Math.sin(time * 53) * s * 0.08);
    }

    // 冲刺时 FOV 略微拉大
    // 漂移喷射瞬间(kick)额外再拉开一截视野
    const wanted = mode === 'race' ? Math.min(1, Math.max(0, (player.boostMul - 1) / 0.7)) * 12 + player.kick * 9 : 0;
    this.boost = snap ? 0 : damp(this.boost, wanted, 5, dt);
    const fov = this.baseFov + this.boost;
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
