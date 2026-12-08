// 跟随相机：竖屏更高更远(看得到前方河道)，横屏更低更宽；冲刺拉广角、碰撞轻震
import { gfx } from './gfx.js';
import * as THREE from 'three';
import { ACCESSORIES, RACE, SKINS } from './config.js';

// 高出头顶一大截的头饰
const TALL = ['flameCrown', 'globalCrown', 'warHelm'];

const { damp, lerp, smoothstep, clamp } = THREE.MathUtils;

export class CameraRig {
  constructor(track, arches) {
    this.track = track;
    this.arches = arches;
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, gfx.far);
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
    this.safe = new THREE.Vector3();
    this.orbitYaw = 0.38;
    this.orbitPitch = 0.2;
    this.orbitVelYaw = 0;
    this.orbitDragging = false;
    this.orbitIdle = 0;
    this.drawerShiftTarget = 0;
    this.drawerShiftCurrent = 0;
    this.closeup = 0; // 高光特写(0~1，越大越近)
    this.closeupGoal = 0;
    this.aerial = 0; // 竖屏录制安全框：拉高俯视(0~1)
    this.aerialGoal = 0;
    this.stretch = 0; // Z 轴弹性：加速后仰(+)、减速/撞墙前倾(-)
    this.vsSm = 0;
    this.giantZoom = 0; // 主角巨无霸时的拉远程度(0~1，平滑)
    // 防卡死：上一帧确认有效的机位/注视点，出现 NaN/Infinity 时回退
    this.lastPos = new THREE.Vector3(0, 6, -6);
    this.lastTarget = new THREE.Vector3();
    this.hasValid = false;
    this.warned = false;
  }

  // 每局重开/换赛程/换模式时调用：清掉所有弹性、特写、巨大化、抖动等残留状态(用户手动开的竖屏安全框 aerial 保留)
  resetState() {
    this.closeup = this.closeupGoal = 0;
    this.aerial = this.aerialGoal;
    this.giantZoom = 0;
    this.pull = 0;
    this.stretch = 0;
    this.vsSm = 0;
    this.lift = 0;
    this.air = 0;
    this.boost = 0;
    this.trauma = 0;
    this.lat = undefined;
    this.shift = -1;
    this.hasValid = false;
  }

  #finite() {
    const v = (a) => Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.z);
    const q = this.camera.quaternion;
    return (
      v(this.position) && v(this.target) && v(this.goalPosition) && v(this.goalTarget) && v(this.camera.position) &&
      Number.isFinite(q.x + q.y + q.z + q.w) && Number.isFinite(this.camera.fov) && this.camera.fov > 5 && this.camera.fov < 150 &&
      Number.isFinite(this.followS + this.pull + this.stretch + this.vsSm + this.lift + this.boost + this.giantZoom + this.closeup + this.aerial + (this.air ?? 0) + (this.lat ?? 0))
    );
  }

  // 坏值恢复：清空弹性状态 → 以快照模式重算标准机位 → 仍然异常就回退到上一帧有效坐标
  #recover(player, mode, time) {
    if (!this.warned) {
      this.warned = true;
      console.warn('[CameraRig] 检测到非法相机数值，已自动重置机位');
    }
    const keepGoal = [this.closeupGoal, this.aerialGoal];
    this.resetState();
    [this.closeupGoal, this.aerialGoal] = keepGoal.map((x) => (x === 1 ? 1 : 0));
    this.baseFov = Number.isFinite(this.baseFov) ? this.baseFov : 50;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    try {
      this.#step(player, mode, time, 0, true);
    } catch {
      // 落到下面的回退
    }
    if (this.#finite()) return;
    this.position.copy(this.lastPos);
    this.target.copy(this.lastTarget);
    this.goalPosition.copy(this.lastPos);
    this.goalTarget.copy(this.lastTarget);
    this.followS = Number.isFinite(player?.s) ? player.s : 0;
    this.camera.position.copy(this.lastPos);
    this.camera.lookAt(this.lastTarget);
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  update(player, mode, time, dt, snap = false) {
    // dt 截断：切后台/弹通知/掉帧后的大间隔不会把弹性插值推到失控
    dt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.05) : 0;
    if (!Number.isFinite(time)) time = 0;
    try {
      this.#step(player, mode, time, dt, snap);
    } catch (error) {
      // 目标鸭/特效对象已被移除等：当帧不让异常中断循环
      if (!this.warned) console.warn('[CameraRig] update 异常', error);
      this.warned = true;
    }
    if (!this.#finite()) {
      this.#recover(player, mode, time);
      return;
    }
    this.lastPos.copy(this.position);
    this.lastTarget.copy(this.target);
    this.hasValid = true;
  }

  setCloseup(on) {
    this.closeupGoal = on ? 1 : 0;
  }

  setAerial(on) {
    this.aerialGoal = on ? 1 : 0;
  }

  setDrawerShift(px) {
    this.drawerShiftTarget = px;
  }

  // 试穿时转到最能看清它的角度，停一会儿再恢复自动巡航
  pose(yaw) {
    this.orbitYaw = yaw;
    this.orbitVelYaw = 0;
    this.orbitIdle = -20;
  }

  orbitStart() {
    this.orbitDragging = true;
    this.orbitVelYaw = 0;
    this.orbitIdle = 0;
  }

  orbitDrag(dx, dy) {
    this.orbitYaw -= dx * 0.0085;
    this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.0045, 0.05, 0.5);
    this.orbitVelYaw = lerp(this.orbitVelYaw, -dx * 0.0085 * 55, 0.45);
  }

  orbitEnd() {
    this.orbitDragging = false;
  }

  resetOrbit() {
    this.orbitYaw = 0.38;
    this.orbitPitch = 0.2;
    this.orbitVelYaw = 0;
    this.orbitIdle = 0;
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

  #step(player, mode, time, dt, snap = false) {
    if (mode === 'menu') {
      // 大厅实时展示：支持 360° 拖拽旋转视角 + 惯性 + 空闲轻柔巡航
      if (!this.orbitDragging) {
        this.orbitYaw += this.orbitVelYaw * dt;
        this.orbitVelYaw *= Math.exp(-5.5 * dt);
        this.orbitIdle += dt;
        if (this.orbitIdle > 2.0 && Math.abs(this.orbitVelYaw) < 0.08) {
          this.orbitYaw += dt * 0.14;
        }
      }
      // 戴着大件(战翼、高头饰)或带拖尾时机位后退一些，整件都进画面
      const slots = player.accessories.map((key) => ACCESSORIES[key].slot);
      const tall = player.accessories.some((key) => TALL.includes(key));
      const wide = slots.includes('back') ? 1.75 : player.trail ? 1.6 : tall ? 1.55 : slots.includes('head') || slots.includes('above') || SKINS[player.skin].special ? 1.2 : 1;
      this.menuZoom = snap || !this.menuZoom ? wide : damp(this.menuZoom, wide, 5, dt);
      const dist = (this.portrait ? 4.5 : 3.7) * this.menuZoom; // 鸭子已放大 1.38 倍，相对原视距实际近约 25%
      const a = player.heading + this.orbitYaw;
      const horiz = Math.cos(this.orbitPitch) * dist;
      const height = 0.85 + Math.sin(this.orbitPitch) * dist + player.waterY * 0.2;
      this.goalPosition.set(player.position.x + Math.sin(a) * horiz, height, player.position.z + Math.cos(a) * horiz);
      this.goalTarget.set(player.position.x, 0.58 + (this.menuZoom - 1) * 0.7 + player.waterY * 0.15, player.position.z);
      this.followS = player.s;
    } else {
      const countdown = mode === 'countdown';
      const surgeBack = Math.min(1, Math.max(0, (player.boostMul - 1) / 0.7));
      this.pull = damp(this.pull, surgeBack * 1.5 + (player.size - 1) * 1.5, 4, dt);
      this.closeup = snap ? this.closeupGoal : damp(this.closeup, this.closeupGoal, 5, dt);
      this.aerial = snap ? this.aerialGoal : damp(this.aerial, this.aerialGoal, 3, dt);
      // 巨无霸：整体拉远约 30%、略抬高，2.8 倍的鸭不会遮住半屏
      this.giantZoom = snap ? (player.giant > 0 ? 1 : 0) : damp(this.giantZoom, player.giant > 0 ? 1 : 0, 3.5, dt);
      const back = ((this.portrait ? 6.0 : 5.5) + this.pull + this.stretch) * (1 + 0.3 * this.giantZoom) * lerp(1, 0.55, this.closeup) + this.aerial * 4;
      // 弹性滞后：用速度相对其慢速均值的变化量拉伸机位
      this.vsSm = snap ? player.vs : damp(this.vsSm, player.vs, 2.2, dt);
      this.stretch = snap ? 0 : damp(this.stretch, clamp((player.vs - this.vsSm) * 0.16, -1.1, 1.6), 4, dt);
      this.followS = snap ? player.s : damp(this.followS, player.s, 9, dt);
      // 横向单独做柔和阻尼：鸭群里被轻微挤一下，镜头不会跟着抖
      this.lat = snap || this.lat === undefined ? player.l : damp(this.lat, player.l, 4.5, dt);
      // 悬在栏外抢救时镜头多跟过去一些，鸭子不会躲到屏幕边的面板后面
      this.hang = snap ? 0 : damp(this.hang ?? 0, player.rescue ? 1 : 0, 6, dt);
      const lateral = this.lat * (0.72 + 0.4 * this.hang);
      let height = ((this.portrait ? 8.4 : 6.0) + (player.size - 1) * 1.4) * (1 + 0.15 * this.giantZoom) * lerp(1, 0.62, this.closeup) + this.aerial * 9;
      // 靠近龙门架时压低机位，从招牌下方穿过
      const cameraS = this.followS - back;
      const gap = Math.min(...this.arches.map((s) => Math.abs(cameraS - s)));
      height = lerp(4.2, height, smoothstep(gap, 3, 22));
      if (countdown) height = 4.2; // 起跑前放低，让招牌入镜
      // 机位随浪轻微起伏
      this.lift = damp(this.lift, player.waterY * 0.3, 3, dt);
      this.air = snap ? 0 : damp(this.air ?? 0, player.lift, 8, dt); // 被抓/顶飞时镜头跟着抬起
      this.track.toWorld(cameraS, lateral * 0.85, this.goalPosition, height + this.lift + this.air * 0.45);
      this.track.toWorld(this.followS + (this.portrait ? 9.5 : 6.2) + this.giantZoom * 3, lateral * 0.7, this.goalTarget, countdown ? 2.6 : (this.portrait ? 1.4 : 1.2) + this.air * 0.65);
    }
    // 右侧工坊抽屉展开时，画面中心平滑左移让鸭子不被遮挡；关闭时居中展示
    const wantedShift = mode === 'menu' && !this.portrait ? this.drawerShiftTarget : 0;
    this.drawerShiftCurrent = snap ? wantedShift : damp(this.drawerShiftCurrent, wantedShift, 9, dt);
    const shift = Math.abs(this.drawerShiftCurrent) < 0.5 ? 0 : Math.round(this.drawerShiftCurrent);
    if (shift !== this.shift) {
      this.shift = shift;
      const { width, height } = this.size;
      if (shift) this.camera.setViewOffset(width, height, shift, 0, width, height);
      else this.camera.clearViewOffset();
    }
    // 比赛中 followS 已经做过平滑，机位这里跟得紧，避免高速下越落越远
    const speedK = mode === 'menu' && this.orbitDragging ? 24 : mode === 'race' ? 18 : 5.5;
    const k = snap ? 1 : 1 - Math.exp(-speedK * dt);
    this.position.lerp(this.goalPosition, k);
    this.target.lerp(this.goalTarget, k);
    this.camera.position.copy(this.position);
    // 被甩飞时鸭子与镜头保持最小安全距离，避免模型穿进镜头糊屏
    if (mode !== 'menu' && player.position) {
      const min = 3.4;
      this.safe.subVectors(this.camera.position, player.position);
      const d = this.safe.length();
      if (d < min) {
        if (d < 1e-4) this.safe.set(0, 0.5, 1);
        this.camera.position.copy(player.position).addScaledVector(this.safe.normalize(), min);
      }
    }
    // 注视点与机位重合会让 lookAt 退化成 NaN 姿态：错开一点
    if (this.camera.position.distanceToSquared(this.target) < 1e-6) this.target.z += 0.05;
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
    const wanted = mode === 'race' ? Math.min(1, Math.max(0, (player.boostMul - 1) / 0.7)) * 12 + player.kick * 9 + (player.nitro > 0 ? 10 : 0) : 0;
    this.boost = snap ? 0 : damp(this.boost, wanted, 5, dt);
    const fov = this.baseFov + this.boost;
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
