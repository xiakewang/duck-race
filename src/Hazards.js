// 河道动态障碍的纯逻辑(不碰渲染)：深渊触手水怪、间歇冲天水柱
import { random } from './rng.js';
import { RACE, MONSTER, GEYSER, SPIN } from './config.js';

const between = ([a, b]) => a + random() * (b - a);
const raceS = (k) => RACE.startS + (RACE.finishS - RACE.startS) * k;

export class Hazards {
  constructor(race) {
    this.race = race;
    this.slimes = []; // 触手已缩回、紫色残留区尚未消散的水怪
    this.rage = 1; // 河怪狂暴期：动作节奏与触发频率倍增
    // state: idle → warn → rise → hold → throw → cooldown
    const lairS = [];
    if (MONSTER.lairEvery) {
      // 超长赛程：每 lairEvery 米一个巢穴，铺满全程
      for (let s = RACE.startS + 500 + random() * 200; s < RACE.finishS - 400; s += MONSTER.lairEvery * (0.8 + random() * 0.4)) lairS.push(s);
    } else {
      for (const k of MONSTER.lairs) lairS.push(raceS(k));
    }
    // 左 / 中 / 右三个点位交错：更宽的河面上不能总守在中线
    const half = race.track.halfWidth;
    const spots = [-0.42, 0.05, 0.42];
    this.monsters = lairS.map((s, i) => ({ s, l: spots[(i + Math.floor(random() * 2)) % 3] * half, state: 'idle', t: 0, warnTime: MONSTER.warn, target: null, targets: [], throwTo: 0, from: null }));
    const geyserAt = (s) => {
      for (const m of this.monsters) if (Math.abs(s - m.s) < 22) s = m.s - 24;
      return { s, l: (random() * 2 - 1) * 3.6 * (race.track.halfWidth / 6.5), period: between(GEYSER.period), phase: random() * 6, level: 0 };
    };
    if (GEYSER.every) {
      this.geysers = [];
      for (let s = RACE.startS + 260; s < RACE.finishS - 300; s += GEYSER.every * (0.7 + random() * 0.6)) this.geysers.push(geyserAt(s));
    } else {
      const count = Math.round(between(GEYSER.count));
      const [lo, hi] = GEYSER.range;
      // 分段随机，避开水怪巢穴
      this.geysers = Array.from({ length: count }, (_, i) => geyserAt(raceS(lo + ((hi - lo) * (i + 0.2 + random() * 0.6)) / count)));
    }
    this.geysers.sort((a, b) => a.s - b.s);
    // 巢穴和水柱周围不放固定机关
    race.track.zones = race.track.zones.filter(
      (z) => z.patrol || (this.monsters.every((m) => Math.abs(z.s - m.s) > 20) && this.geysers.every((g) => Math.abs(z.s - g.s) > 9))
    );
  }

  update(dt, time) {
    // 只有鸭群所在区段(±80 m)的机关需要判定；水怪动作进行到一半(非 idle)的照常更新
    let lo = Infinity;
    let hi = -Infinity;
    for (const d of this.race.ducks) {
      if (d.finishRank) continue;
      if (d.s < lo) lo = d.s;
      if (d.s > hi) hi = d.s;
    }
    lo -= 80;
    hi += 80;
    let hasTemp = false;
    for (const monster of this.monsters) {
      if (monster.state === 'idle' && !monster.temp && (monster.s < lo || monster.s > hi)) continue;
      this.#monster(monster, dt);
      if (monster.temp) hasTemp = true;
    }
    this.slimes.length = 0;
    for (const m of this.monsters) if (m.state === 'cooldown' && m.t < MONSTER.slime) this.slimes.push(m);
    // 毒奶诱饵召出的临时触手用完即收
    if (hasTemp) this.monsters = this.monsters.filter((m) => !m.temp || m.state !== 'idle');
    for (const geyser of this.geysers) this.#geyser(geyser, time, geyser.s >= lo && geyser.s <= hi);
    this.#airborne(dt);
  }

  // 在目标脚下强行钻出一根专属触手(临时水怪)，沿用同一套 预警→抓取→甩飞 状态机
  spawnTentacle(target, owner) {
    const s = Math.min(target.s + Math.max(target.vs, 6) * 0.45, this.race.track.length - 20);
    const m = { s, l: target.l, state: 'warn', t: 0, warnTime: 0.45, target: null, targets: [], throwTo: 0, from: null, temp: true, owner };
    let i = this.monsters.findIndex((x) => x.s > s);
    if (i < 0) i = this.monsters.length;
    this.monsters.splice(i, 0, m);
    this.race.events.push({ type: 'monsterWarn', monster: m });
  }

  // 鸭子是否正游在紫色残留区里(黏液减速)
  inSlime(duck) {
    const R = MONSTER.radiusS * MONSTER.slimeRadius;
    for (const m of this.slimes) {
      if (Math.abs(duck.s - m.s) < R && Math.hypot(duck.s - m.s, duck.l - m.l) < R) return true;
    }
    return false;
  }

  // 镜头附近 [s0, s1] 内的水怪/水柱(按 s 升序)，供渲染层挑选
  near(list, s0, s1) {
    let a = 0;
    let b = list.length;
    while (a < b) {
      const mid = (a + b) >> 1;
      if (list[mid].s < s0) a = mid + 1;
      else b = mid;
    }
    const out = [];
    for (let i = a; i < list.length && list[i].s <= s1; i++) out.push(list[i]);
    return out;
  }

  // 圆形抓取范围内的所有鸭子(巨无霸、已冲线、已被抓的除外)，按 s 从大到小排
  #prey(monster, slack = 0) {
    const R = MONSTER.radiusS + slack;
    const found = [];
    for (const duck of this.race.ducks) {
      if (duck.finishRank || duck.captive || duck.rescue || duck.giant > 0 || duck.shield > 0 || duck.stunt > 0) continue;
      if (Math.abs(duck.s - monster.s) > R + 1) continue;
      if (Math.hypot(duck.s - monster.s, duck.l - monster.l) < R + RACE.duckRadius * 0.5) found.push(duck);
    }
    return found.sort((a, b) => b.s - a.s);
  }

  #monster(m, dt) {
    m.t += dt * this.rage;
    const { race } = this;
    const next = (state) => {
      m.state = state;
      m.t = 0;
    };
    if (m.state === 'idle') {
      // 第 1~3 名领跑鸭、或 3 只以上扎堆的鸭群快到巢穴时开始预警：优先触发的话预警圈更快亮起
      const reach = 1.35;
      let leaders = 0;
      let pack = 0;
      for (const d of race.ducks) {
        if (d.finishRank || d.captive || d.rescue) continue;
        const gap = m.s - d.s;
        if (gap <= 0 || gap > Math.max(d.vs, 8) * MONSTER.warn * reach) continue;
        pack++;
        if (d.rank <= MONSTER.leaderRanks) leaders++;
      }
      if (leaders > 0 || pack >= (this.rage > 1 ? 1 : MONSTER.cluster)) {
        m.warnTime = MONSTER.warnFast;
        next('warn');
        race.events.push({ type: 'monsterWarn', monster: m });
      }
    } else if (m.state === 'warn') {
      if (m.t < m.warnTime) return;
      const prey = this.#prey(m);
      if (prey.length) {
        // 圈内全抓：每只鸭各自记下起点，触手以最靠前的一只为主抓
        m.targets = prey.map((duck) => ({ duck, from: { s: duck.s, l: duck.l }, to: 0, phase: random() * 6.28 }));
        m.target = prey[0];
        next('rise');
        for (const { duck } of m.targets) {
          this.#seize(duck);
          if (m.owner) race.recordHarm(duck, m.owner);
        }
        m.from = m.targets[0].from;
        race.events.push({ type: 'monsterStrike', monster: m, duck: prey[0], ducks: prey, count: prey.length, owner: m.owner });
      } else if (m.t > m.warnTime + 0.8) {
        // 扑空：露个头就缩回去
        m.target = null;
        m.targets = [];
        next('cooldown');
        race.events.push({ type: 'monsterMiss', monster: m });
      }
    } else if (m.state === 'rise') {
      if (m.t >= MONSTER.rise) next('hold');
    } else if (m.state === 'hold') {
      const k = Math.min(1, m.t / (MONSTER.hold * 0.45));
      for (const g of m.targets) {
        const { duck } = g;
        duck.lift = MONSTER.liftHeight * (1 - (1 - k) ** 2);
        duck.l = g.from.l + (m.l - g.from.l) * k * 0.5 + Math.sin(m.t * 34 + g.phase) * 0.18; // 剧烈挣扎
        duck.flip = Math.sin(m.t * 26 + g.phase) * 0.35;
        race.wobble(duck, 2.2);
      }
      if (m.t >= MONSTER.hold) {
        for (const g of m.targets) {
          g.from = { s: g.duck.s, l: g.duck.l };
          g.to = Math.max(RACE.startS, g.duck.s - between(MONSTER.throwBack)); // 往赛道后方(里程变小)用力甩
        }
        m.from = m.targets[0].from;
        m.throwTo = m.targets[0].to;
        next('throw');
        race.events.push({ type: 'monsterThrow', monster: m, duck: m.target, ducks: m.targets.map((g) => g.duck) });
      }
    } else if (m.state === 'throw') {
      const u = Math.min(1, m.t / MONSTER.flight);
      for (const g of m.targets) {
        const { duck } = g;
        duck.s = g.from.s + (g.to - g.from.s) * u;
        duck.l = g.from.l * (1 - u * 0.5);
        duck.lift = MONSTER.liftHeight * (1 - u) + 4 * MONSTER.flightArc * u * (1 - u);
        duck.flip = -Math.PI * 4 * u;
      }
      if (u >= 1) {
        for (const { duck } of m.targets) {
          duck.captive = false;
          duck.lift = duck.flip = 0;
          duck.vs = duck.pace * 0.5;
          duck.vl = 0;
          duck.immune = SPIN.immunity;
          duck.wobbleCooldown = 0;
          race.wobble(duck, 4);
          race.events.push({ type: 'slam', duck });
        }
        next('cooldown');
      }
    } else if (m.t >= MONSTER.cooldown) {
      m.target = null;
      m.targets = [];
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

  #geyser(g, time, active) {
    const t = (time + g.phase) % g.period;
    g.level = t < GEYSER.active ? Math.sin((t / GEYSER.active) * Math.PI) ** 0.5 : 0;
    g.charging = t > g.period - 0.8; // 喷发前冒泡
    if (g.level < 0.5 || !active) return;
    for (const duck of this.race.ducks) {
      if (duck.captive || duck.rescue || duck.hop > 0 || duck.stunt > 0 || duck.hopCooldown > 0 || duck.finishRank) continue;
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
