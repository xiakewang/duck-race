// 阻尼弹簧 + 体积守恒缩放：Y 压扁时 X/Z 外鼓
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class JellySpring {
  constructor(stiffness = 180, damping = 9) {
    this.stiffness = stiffness;
    this.damping = damping;
    this.squash = 0;
    this.velocity = 0;
  }

  trigger(force = 0.38) {
    this.velocity = -force;
  }

  update(dt) {
    const f = -this.stiffness * this.squash - this.damping * this.velocity;
    this.velocity += f * dt;
    this.squash += this.velocity * dt;
  }

  get scaleY() {
    return clamp(1 + this.squash, 0.55, 1.45);
  }

  get scaleXZ() {
    return 1 / Math.sqrt(this.scaleY);
  }
}
