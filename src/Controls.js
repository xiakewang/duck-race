// 移动端操控：陀螺仪体感转向 + 自动漂移，以及【触屏】备用模式(长按左/右半屏持续转向)
// 输出写进 race.input：steer(-1..1 连续转向)、drift(是否漂移)、swipe(漂移方向)
import { GYRO } from './config.js';
import { RESCUE } from './net/rescue.js';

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
    this.mode = 'gyro'; // gyro | touch
    this.raw = 0; // 当前传感器倾角(未减零点)
    this.zero = 0;
    this.manualTilt = null; // 调试用的虚拟倾角
    this.vt = 0; // 触屏模式的平滑虚拟倾角(松手后平滑回正)
    this.active = false;
    this.state = { on: false, dir: 0 };
    this.hold = null; // { id(touch.identifier), side, t }
    this.hasSensor = false;
    this.listening = false;
    this.denied = false;
    if (!isTouch) return;
    this.#bindTouch();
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
          return this.#fail('未授权体感，已切换触屏');
        }
      } catch {
        return this.#fail('体感授权失败，已切换触屏');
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
    if (!this.hasSensor) return this.#fail('未检测到陀螺仪，已切换触屏');
    this.calibrate();
    this.#set('gyro');
    return true;
  }

  #fail(message) {
    this.toast?.(message);
    this.#set('touch');
    return false;
  }

  #set(mode) {
    this.mode = mode;
    this.state.on = false;
    this.state.dir = 0;
    this.hold = null;
    this.onModeChange?.(mode);
  }

  // 【体感 / 触屏】切换接口
  async setMode(mode) {
    if (mode === 'gyro') return this.enableGyro();
    this.#set('touch');
    return true;
  }

  toggle() {
    return this.setMode(this.mode === 'gyro' ? 'touch' : 'gyro');
  }

  // 以当前握持姿势为“正”
  calibrate() {
    this.zero = this.raw;
  }

  /* 触屏模式：长按左半屏持续左转、右半屏持续右转；按得越久倾得越大，松手平滑回正。
     多指隔离：只追踪第一根落在画布上的手指(touch.identifier)，其余手指(如右手点技能键)互不干扰 */
  #bindTouch() {
    const canvas = document.querySelector('#app canvas');
    if (!canvas) return;
    const option = { passive: false };
    canvas.addEventListener('touchstart', (e) => {
      if (this.mode !== 'touch' || !this.active) return;
      e.preventDefault();
      if (this.hold) return; // 已有一根手指在转向，新手指忽略
      const t = e.changedTouches[0];
      this.hold = { id: t.identifier, side: t.clientX < innerWidth / 2 ? -1 : 1, t: 0 };
    }, option);
    canvas.addEventListener('touchmove', (e) => {
      if (!this.hold) return;
      for (const t of e.changedTouches) {
        if (t.identifier !== this.hold.id) continue;
        const side = t.clientX < innerWidth / 2 ? -1 : 1;
        if (side !== this.hold.side) this.hold = { ...this.hold, side, t: 0 }; // 手指滑过中线：换方向
      }
    }, option);
    const end = (e) => {
      if (!this.hold) return;
      for (const t of e.changedTouches) if (t.identifier === this.hold.id) this.hold = null;
    };
    canvas.addEventListener('touchend', end, option);
    canvas.addEventListener('touchcancel', end, option);
  }

  // 桌面 ?touch=1 调试：用鼠标指针模拟
  pointerDown(e) {
    if (this.mode !== 'touch' || this.hold || e.pointerType !== 'mouse') return false;
    this.hold = { id: `p${e.pointerId}`, side: e.clientX < innerWidth / 2 ? -1 : 1, t: 0 };
    return true;
  }

  pointerMove(e) {
    if (this.hold && this.hold.id === `p${e.pointerId}`) {
      const side = e.clientX < innerWidth / 2 ? -1 : 1;
      if (side !== this.hold.side) this.hold = { ...this.hold, side, t: 0 };
    }
  }

  pointerUp(e) {
    if (this.hold && this.hold.id === `p${e.pointerId}`) this.hold = null;
  }

  // 每个渲染帧调用，把倾角翻译成 race.input
  update(dt, active) {
    const input = this.race.input;
    this.active = active;
    if (!this.enabled) return;
    if (!active) {
      input.steer = 0;
      input.swipe = 0;
      input.pull = 0;
      if (this.state.on) input.drift = false;
      this.state.on = false;
      return;
    }
    let tilt = 0;
    if (this.manualTilt !== null) tilt = this.manualTilt;
    else if (this.mode === 'gyro') tilt = this.raw - this.zero;
    else {
      // 触屏：按住时虚拟倾角越按越大，松手后按阻尼平滑回到 0
      let target = 0;
      if (this.hold) {
        this.hold.t += dt;
        target = this.hold.side * Math.min(GYRO.fullLock, 6 + this.hold.t * 60);
      }
      this.vt += (target - this.vt) * Math.min(1, dt * (this.hold ? 18 : 8));
      if (Math.abs(this.vt) < 0.3) this.vt = 0;
      tilt = this.vt;
    }
    // 救回要用大幅度倾斜；触屏则是长按对应半屏
    input.pull = this.mode === 'gyro' && this.manualTilt === null
      ? (Math.abs(tilt) >= RESCUE.tilt ? Math.sign(tilt) : 0)
      : this.hold?.side ?? (this.manualTilt !== null && Math.abs(tilt) >= RESCUE.tilt ? Math.sign(tilt) : 0);
    input.steer = steerFromTilt(tilt);
    autoDrift(this.state, tilt, this.race.player.vs);
    input.drift = this.state.on;
    input.swipe = this.state.on ? this.state.dir : 0;
  }
}
