// 河道突发事件(纯逻辑)：开闸泄洪 / 河怪狂暴 / 水上滚木阵。每局重开 Race.reset 时整体重建，没有遗留定时器
import { random } from './rng.js';
import { RACE, RIVER_EVENTS, RAMP, SPIN } from './config.js';

const KINDS = ['flood', 'rage', 'logs'];

export class RiverEvents {
  constructor(race) {
    this.race = race;
    this.timer = RIVER_EVENTS.first + random() * 3; // 距下一次事件
    this.bag = [];
    this.last = null;
    this.active = null; // { kind, t, duration }
    this.speedMul = 1; // 全员基础前冲倍率(平滑)
    this.floodK = 0; // 0~1，渲染用
    this.rageK = 0;
    this.logs = []; // { s, l, angle, k(0~1 升起/沉没), age, duration, hit: Map }
  }

  // 洗牌轮换：一轮三种都出现一遍才会重洗，且不与上一次相同
  #pick() {
    if (!this.bag.length) {
      this.bag = [...KINDS].sort(() => random() - 0.5);
      if (this.bag[0] === this.last) this.bag.push(this.bag.shift());
    }
    return this.bag.shift();
  }

  update(dt) {
    const { race } = this;
    const a = this.active;
    if (!a) {
      this.timer -= dt;
      const room = race.track.length - RIVER_EVENTS.noLastMeters;
      if (this.timer <= 0 && race.ranking[0] && race.ranking[0].s < room - 60) this.#start(this.#pick());
    } else {
      a.t += dt;
      if (a.t >= a.duration) this.#end();
    }
    const flood = a?.kind === 'flood' ? 1 : 0;
    const rage = a?.kind === 'rage' ? 1 : 0;
    this.floodK += (flood - this.floodK) * Math.min(1, dt * 2.5);
    this.rageK += (rage - this.rageK) * Math.min(1, dt * 2);
    this.speedMul = 1 + (RIVER_EVENTS.flood.speed - 1) * this.floodK;
    race.hazards.rage = rage ? RIVER_EVENTS.rage.speed : 1;
    this.#updateLogs(dt);
  }

  #start(kind) {
    const cfg = RIVER_EVENTS[kind];
    this.active = { kind, t: 0, duration: cfg.duration };
    this.last = kind;
    this.timer = RIVER_EVENTS.gap[0] + random() * (RIVER_EVENTS.gap[1] - RIVER_EVENTS.gap[0]);
    if (kind === 'logs') this.#spawnLogs();
    this.race.events.push({ type: 'riverEvent', kind, text: cfg.text, duration: cfg.duration });
  }

  #end() {
    const { kind } = this.active;
    this.active = null;
    for (const log of this.logs) log.age = Math.max(log.age, log.duration - 1); // 平滑沉入水底
    this.race.events.push({ type: 'riverEventEnd', kind });
  }

  // 领跑集团与玩家前方各放一两根，纵向错开 ≥28 米，横向一左一中一右留出绕行缝
  #spawnLogs() {
    const { race } = this;
    const live = race.ranking.filter((d) => !d.finishRank);
    const leader = live[0] ?? race.player;
    const limit = race.track.length - 40;
    const bases = [race.player.s + 42, leader.s + 48, leader.s + 82].map((s) => Math.min(s, limit));
    const half = race.track.halfWidth;
    const lanes = [0, -0.34 * half, 0.34 * half].sort(() => random() - 0.5);
    const placed = [];
    for (const s of bases) {
      if (placed.some((p) => Math.abs(p - s) < 28)) continue;
      placed.push(s);
      const duration = RIVER_EVENTS.logs.duration + 1;
      this.logs.push({ s, l: lanes[placed.length - 1], angle: random() * Math.PI, k: 0, age: 0, duration, spin: random() < 0.5 ? -1 : 1 });
    }
  }

  #updateLogs(dt) {
    const { race } = this;
    const { length: L, omega } = RIVER_EVENTS.logs;
    for (let i = this.logs.length - 1; i >= 0; i--) {
      const log = this.logs[i];
      log.age += dt;
      log.angle += log.spin * omega * dt;
      log.k = Math.min(1, log.age / 1, (log.duration - log.age) / 1); // 前 1 秒升起，最后 1 秒下沉
      if (log.age >= log.duration) {
        this.logs.splice(i, 1);
        continue;
      }
      if (log.k < 0.8) continue;
      const dirS = Math.cos(log.angle);
      const dirL = Math.sin(log.angle);
      for (const duck of race.ducks) {
        if (duck.finishRank || duck.captive || duck.rescue || duck.stunt > 0 || duck.hop > 0) continue;
        const ds = duck.s - log.s;
        if (Math.abs(ds) > L + 2) continue;
        const dl = duck.l - log.l;
        // 点到线段最近点
        const t = Math.max(-L, Math.min(L, ds * dirS + dl * dirL));
        const px = ds - dirS * t;
        const pl = dl - dirL * t;
        const dist = Math.hypot(px, pl);
        if (dist > 0.4 + RACE.duckRadius * Math.min(duck.size, 2.2)) continue;
        if (duck.immune > 0 || duck.giant > 0) {
          // 巨无霸直接顶开，不受影响
          continue;
        }
        // 木头扫过的方向：沿着旋转切向，把鸭子横向扫飞
        const side = Math.sign(pl) || (random() < 0.5 ? -1 : 1);
        race.sweep(duck, side, -log.spin * dirL, SPIN.duration);
      }
    }
  }

  clear() {
    this.logs.length = 0;
    this.active = null;
  }
}
