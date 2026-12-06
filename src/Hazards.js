// 河道动态障碍的纯逻辑(不碰渲染)：深渊触手水怪、间歇冲天水柱
import { random } from './rng.js';
import { RACE, MONSTER, GEYSER, SPIN } from './config.js';

const between = ([a, b]) => a + random() * (b - a);
const raceS = (k) => RACE.startS + (RACE.finishS - RACE.startS) * k;

export class Hazards {
  constructor(race) {
    this.race = race;
    // state: idle → warn → rise → hold → throw → cooldown
    this.monsters = MONSTER.lairs.map((k) => ({ s: raceS(k), l: 0, state: 'idle', t: 0, target: null, throwTo: 0, from: null }));
    const count = Math.round(between(GEYSER.count));
    const [lo, hi] = GEYSER.range;
    this.geysers = Array.from({ length: count }, (_, i) => {
      // 分段随机，避开水怪巢穴
      let s = raceS(lo + ((hi - lo) * (i + 0.2 + random() * 0.6)) / count);
      for (const m of this.monsters) if (Math.abs(s - m.s) < 22) s = m.s - 24;
      return { s, l: (random() * 2 - 1) * 3.6, period: between(GEYSER.period), phase: random() * 6, level: 0 };
    });
    // 巢穴和水柱周围不放固定机关
    race.track.zones = race.track.zones.filter(
      (z) => z.patrol || (this.monsters.every((m) => Math.abs(z.s - m.s) > 20) && this.geysers.every((g) => Math.abs(z.s - g.s) > 9))
    );
  }

  update(dt, time) {
    for (const monster of this.monsters) this.#monster(monster, dt);
    for (const geyser of this.geysers) this.#geyser(geyser, time);
    this.#airborne(dt);
  }

  // 巢穴范围内排名最靠前的领跑鸭
  #prey(monster, slack = 0) {
    let best = null;
    for (const duck of this.race.ducks) {
      if (duck.finishRank || duck.captive || duck.giant > 0 || duck.rank > MONSTER.leaderRanks) continue;
      const ds = (duck.s - monster.s) / (MONSTER.radiusS + slack);
      const dl = (duck.l - monster.l) / (MONSTER.radiusL + slack * 0.2);
      if (ds * ds + dl * dl < 1 && (!best || duck.rank < best.rank)) best = duck;
    }
    return best;
  }

  #monster(m, dt) {
    m.t += dt;
    const { race } = this;
    const next = (state) => {
      m.state = state;
      m.t = 0;
    };
    if (m.state === 'idle') {
      // 领跑者再有约一个警示时长就到巢穴时开始预警
      const coming = race.ducks.some(
        (d) => !d.finishRank && d.rank <= MONSTER.leaderRanks && m.s - d.s > 0 && m.s - d.s < Math.max(d.vs, 8) * MONSTER.warn
      );
      if (coming) {
        next('warn');
        race.events.push({ type: 'monsterWarn', monster: m });
      }
    } else if (m.state === 'warn') {
      if (m.t < MONSTER.warn) return;
      const target = this.#prey(m);
      if (target) {
        m.target = target;
        next('rise');
        this.#seize(target);
        m.from = { s: target.s, l: target.l };
        race.events.push({ type: 'monsterStrike', monster: m, duck: target });
      } else if (m.t > MONSTER.warn + 0.6) {
        // 扑空：露个头就缩回去
        m.target = null;
        next('cooldown');
        race.events.push({ type: 'monsterMiss', monster: m });
      }
    } else if (m.state === 'rise') {
      if (m.t >= MONSTER.rise) next('hold');
    } else if (m.state === 'hold') {
      const duck = m.target;
      const k = Math.min(1, m.t / (MONSTER.hold * 0.45));
      duck.lift = MONSTER.liftHeight * (1 - (1 - k) ** 2);
      duck.l = m.from.l + (m.l - m.from.l) * k * 0.5 + Math.sin(m.t * 34) * 0.18; // 剧烈挣扎
      duck.flip = Math.sin(m.t * 26) * 0.35;
      race.wobble(duck, 2.2);
      if (m.t >= MONSTER.hold) {
        m.from = { s: duck.s, l: duck.l };
        m.throwTo = Math.max(RACE.startS, duck.s - between(MONSTER.throwBack));
        next('throw');
        race.events.push({ type: 'monsterThrow', monster: m, duck });
      }
    } else if (m.state === 'throw') {
      const duck = m.target;
      const u = Math.min(1, m.t / MONSTER.flight);
      duck.s = m.from.s + (m.throwTo - m.from.s) * u;
      duck.l = m.from.l * (1 - u * 0.5);
      duck.lift = MONSTER.liftHeight * (1 - u) + 4 * MONSTER.flightArc * u * (1 - u);
      duck.flip = -Math.PI * 4 * u;
      if (u >= 1) {
        duck.captive = false;
        duck.lift = duck.flip = 0;
        duck.vs = duck.pace * 0.5;
        duck.vl = 0;
        duck.immune = SPIN.immunity;
        duck.wobbleCooldown = 0;
        race.wobble(duck, 4);
        race.events.push({ type: 'slam', duck });
        next('cooldown');
      }
    } else if (m.t >= MONSTER.cooldown) {
      m.target = null;
      next('idle');
    }
  }

  #seize(duck) {
    duck.captive = true;
    duck.turbo = duck.nitro = duck.boost = duck.drift = duck.spinT = duck.hop = duck.slow = 0;
    duck.vs = duck.vl = 0;
    duck.boostMul = 1;
    this.race.face(duck, 'cry', MONSTER.rise + MONSTER.hold + MONSTER.flight + 0.4);
    this.race.quip(duck, 'monster');
  }

  #geyser(g, time) {
    const t = (time + g.phase) % g.period;
    g.level = t < GEYSER.active ? Math.sin((t / GEYSER.active) * Math.PI) ** 0.5 : 0;
    g.charging = t > g.period - 0.8; // 喷发前冒泡
    if (g.level < 0.5) return;
    for (const duck of this.race.ducks) {
      if (duck.captive || duck.hop > 0 || duck.hopCooldown > 0 || duck.finishRank) continue;
      if (Math.hypot(duck.s - g.s, duck.l - g.l) > GEYSER.radius + RACE.duckRadius * duck.size) continue;
      duck.hop = GEYSER.airTime;
      duck.hopCooldown = GEYSER.again;
      duck.drift = 0;
      duck.wobbleCooldown = 0;
      this.race.wobble(duck, 3);
      this.race.quip(duck, 'geyser');
      this.race.events.push({ type: 'geyserHit', duck });
    }
  }

  // 水柱顶起：抛物线加一个前空翻，不影响前进
  #airborne(dt) {
    for (const duck of this.race.ducks) {
      duck.hopCooldown = Math.max(0, duck.hopCooldown - dt);
      if (duck.hop <= 0) continue;
      duck.hop = Math.max(0, duck.hop - dt);
      const u = 1 - duck.hop / GEYSER.airTime;
      duck.lift = 4 * GEYSER.height * u * (1 - u);
      duck.flip = Math.PI * 2 * u * u * (3 - 2 * u);
      if (duck.hop === 0) {
        duck.lift = duck.flip = 0;
        duck.wobbleCooldown = 0;
        this.race.wobble(duck, 3);
        this.race.events.push({ type: 'splash', position: duck.position.clone() });
      }
    }
  }
}
