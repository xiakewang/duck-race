// 移动端操控：陀螺仪体感转向 + 自动漂移，以及【滑屏】降级模式(按住左/右半屏转向)
// 输出写进 race.input：steer(-1..1 连续转向)、drift(是否漂移)、swipe(漂移方向)
import { GYRO } from './config.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// 屏幕方向角 → 顺时针转动手机为正的倾角(度)。
// 横屏 90°(顶部朝左)：顺时针转动 ⇒ beta 增大；横屏 270°/-90°(顶部朝右)相反；竖屏用 gamma。
export function tiltFromOrientation(beta, gamma, angle) {
  const a = ((Math.round(angle) % 360) + 360) % 360;
  if (a === 90) return beta;
  if (a === 270) return -beta;
  if (a === 180) return -gamma;
  return gamma;
}

// 倾角 → 连续转向量：死区 5°，约 32° 打满
export function steerFromTilt(tilt) {
  const t = Math.abs(tilt);
  if (t <= GYRO.deadzone) return 0;
  return Math.sign(tilt) * clamp((t - GYRO.deadzone) / (GYRO.fullLock - GYRO.deadzone), 0, 1);
}

// 自动漂移状态机(纯函数，便于测试)：
// 速度够 + 倾角超过 22° 且未在漂移 → 进入；倾角回到死区内 → 释放(触发小喷)
export function autoDrift(state, tilt, speed) {
  const t = Math.abs(tilt);
  if (!state.on) {
    if (t >= GYRO.driftTilt && speed >= GYRO.minSpeed) {
      state.on = true;
      state.dir = Math.sign(tilt);
    }
  } else if (t <= GYRO.deadzone || speed < GYRO.minSpeed * 0.5) {
    state.on = false;
    state.dir = 0;
  } else {
    state.dir = Math.sign(tilt); // 漂移中反向打方向只改变转向感，不退出
  }
  return state;
}

export class TouchControls {
  constructor({ race, isTouch, onModeChange, toast }) {
    this.race = race;
    this.enabled = isTouch;
    this.onModeChange = onModeChange;
    this.toast = toast;
    this.mode = 'gyro'; // gyro | swipe
    this.raw = 0; // 当前传感器倾角(未减零点)
    this.zero = 0;
    this.manualTilt = null; // 调试/滑屏模式的虚拟倾角
    this.state = { on: false, dir: 0 };
    this.hold = null; // { id, side, t }
    this.hasSensor = false;
    this.listening = false;
    this.denied = false;
    if (!isTouch) return;
    addEventListener('orientationchange', () => this.calibrate());
    screen.orientation?.addEventListener?.('change', () => this.calibrate());
  }

  get angle() {
    return screen.orientation?.angle ?? window.orientation ?? 0;
  }

  // 返回 Promise<boolean>：体感是否可用。iOS 必须在用户手势(点击)里调用
  async enableGyro() {
    if (typeof DeviceOrientationEvent === 'undefined') return this.#fail('设备不支持体感');
    const Ctor = DeviceOrientationEvent;
    if (typeof Ctor.requestPermission === 'function') {
      try {
        if ((await Ctor.requestPermission()) !== 'granted') {
          this.denied = true;
          return this.#fail('未授权体感，已切换滑屏');
        }
      } catch {
        return this.#fail('体感授权失败，已切换滑屏');
      }
    }
    if (!this.listening) {
      this.listening = true;
      addEventListener('deviceorientation', (e) => {
        if (e.beta === null || e.gamma === null) return;
        this.hasSensor = true;
        this.raw = tiltFromOrientation(e.beta, e.gamma, this.angle);
      });
    }
    // 1.5 秒内收不到任何读数 → 视为传感器不可用(多见于桌面浏览器/非 https)
    await new Promise((r) => setTimeout(r, 1500));
    if (!this.hasSensor) return this.#fail('未检测到陀螺仪，已切换滑屏');
    this.calibrate();
    this.#set('gyro');
    return true;
  }

  #fail(message) {
    this.toast?.(message);
    this.#set('swipe');
    return false;
  }

  #set(mode) {
    this.mode = mode;
    this.state.on = false;
    this.state.dir = 0;
    this.hold = null;
    this.onModeChange?.(mode);
  }

  // 【体感 / 滑屏】切换接口
  async setMode(mode) {
    if (mode === 'gyro') return this.enableGyro();
    this.#set('swipe');
    return true;
  }

  toggle() {
    return this.setMode(this.mode === 'gyro' ? 'swipe' : 'gyro');
  }

  // 以当前握持姿势为“正”
  calibrate() {
    this.zero = this.raw;
  }

  /* 滑屏模式：按住左/右半屏，按得越久倾得越大，抬手即回正 */
  pointerDown(e) {
    if (this.mode !== 'swipe' || this.hold) return false;
    this.hold = { id: e.pointerId, side: e.clientX < innerWidth / 2 ? -1 : 1, t: 0 };
    return true;
  }

  pointerMove(e) {
    if (this.hold && e.pointerId === this.hold.id) {
      const side = e.clientX < innerWidth / 2 ? -1 : 1;
      if (side !== this.hold.side) this.hold = { ...this.hold, side, t: 0 };
    }
  }

  pointerUp(e) {
    if (this.hold && e.pointerId === this.hold.id) this.hold = null;
  }

  // 每个渲染帧调用，把倾角翻译成 race.input
  update(dt, active) {
    const input = this.race.input;
    if (!this.enabled) return;
    if (!active) {
      input.steer = 0;
      input.swipe = 0;
      if (this.state.on) input.drift = false;
      this.state.on = false;
      return;
    }
    let tilt = 0;
    if (this.manualTilt !== null) tilt = this.manualTilt;
    else if (this.mode === 'gyro') tilt = this.raw - this.zero;
    else if (this.hold) {
      this.hold.t += dt;
      tilt = this.hold.side * Math.min(GYRO.fullLock, 6 + this.hold.t * 60);
    }
    input.steer = steerFromTilt(tilt);
    autoDrift(this.state, tilt, this.race.player.vs);
    input.drift = this.state.on;
    input.swipe = this.state.on ? this.state.dir : 0;
  }
}
