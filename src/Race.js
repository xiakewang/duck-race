// 比赛逻辑(纯模拟，不碰渲染)：水流、涌浪、追赶、操控与漂移、机关、水怪与水柱、道具、碰撞打转、CP 羁绊、排名
import * as THREE from 'three';
import { RACE, PLAYER, SKINS, SKILLS, SPIN, ITEMS, DRIFT, COUPLE, RUBBER_BAND, SWAP, AI_SKIN_WEIGHTS, AI_FINISH_WEIGHTS, AI_ACCESSORY_CHANCE, ACCESSORIES, MODEL_OPTIONS } from './config.js';
import { JellySpring } from './Spring.js';
import { getWaveHeight, surgeAt } from './Track.js';
import { randomNames } from './names.js';
import { Hazards } from './Hazards.js';

const { clamp, damp, smoothstep } = THREE.MathUtils;
const MODELS = Object.keys(MODEL_OPTIONS);
const ITEM_KEYS = Object.keys(ITEMS);
const STEER_SPEED = 8; // 横向最高速度
const BOX_RESPAWN = 4;
const ROULETTE = 0.5;

function weighted(weights) {
  let r = Math.random() * Object.values(weights).reduce((a, b) => a + b, 0);
  for (const [key, w] of Object.entries(weights)) if ((r -= w) <= 0) return key;
  return Object.keys(weights)[0];
}

// 人机鸭随机混搭配饰，同一部位只戴一件
function randomAccessories() {
  const bySlot = {};
  for (const [key, chance] of Object.entries(AI_ACCESSORY_CHANCE)) {
    if (Math.random() < chance) bySlot[ACCESSORIES[key].slot] = key;
  }
  return Object.values(bySlot);
}

export class Race {
  constructor(track) {
    this.track = track;
    this.ducks = [];
    // axis：键盘 -1/0/1；target：拖动时的目标横向位置；drift：漂移键按住；swipe：滑动方向
    this.input = { axis: 0, target: null, drift: false, swipe: 0 };
    this.reset();
  }

  reset() {
    this.track.generateZones();
    this.hazards = new Hazards(this);
    this.swaps = []; // 正在放电、即将互换的两只鸭
    this.swapCooldown = 0;
    this.running = false;
    this.elapsed = 0;
    this.finishCount = 0;
    this.events = [];
    this.cooldowns = { turbo: 0, shock: 0 };
    this.soaps = []; // 水面上的滑溜肥皂
    this.aiTurboTimer = 2;
    this.partner = null;
    this.linked = false;
    Object.assign(this.input, { axis: 0, target: null, drift: false, swipe: 0 });
    this.#buildBoxes();

    const count = RACE.duckCount;
    const names = randomNames(count - 1);
    const columns = 8;
    const slots = Array.from({ length: count }, (_, i) => i);
    // 玩家固定在中后段，给超车留空间
    const playerSlot = Math.floor((count * 0.55) / columns) * columns + 3 + Math.floor(Math.random() * 2);
    slots.splice(playerSlot, 1);
    // 1 号鸭固定排在玩家右手边，选了情侣皮肤时由它当搭子
    const mate = slots.indexOf(playerSlot + 1);
    [slots[0], slots[mate]] = [slots[mate], slots[0]];

    this.ducks = Array.from({ length: count }, (_, id) => {
      const isPlayer = id === 0;
      const slot = isPlayer ? playerSlot : slots[id - 1];
      const row = Math.floor(slot / columns);
      const col = slot % columns;
      const [slow, fast] = RACE.aiPace;
      return {
        id,
        isPlayer,
        isPartner: false,
        name: isPlayer ? PLAYER.name : names[id - 1],
        model: isPlayer ? PLAYER.model : MODELS[Math.floor(Math.random() * MODELS.length)],
        skin: isPlayer ? PLAYER.skin : weighted(AI_SKIN_WEIGHTS),
        finish: isPlayer ? PLAYER.finish : weighted(AI_FINISH_WEIGHTS),
        accessories: isPlayer ? [...PLAYER.accessories] : randomAccessories(),
        s: RACE.startS - row * 1.4 - Math.random() * 0.2,
        l: (col - (columns - 1) / 2) * 1.5 + (Math.random() - 0.5) * 0.2,
        vs: 0,
        vl: 0,
        pace: isPlayer ? RACE.playerPace : slow + Math.random() * (fast - slow),
        phase: Math.random() * Math.PI * 2,
        spring: new JellySpring(),
        wobbleCooldown: 0,
        // 加速来源(剩余秒数)与缓动后的实际倍率
        turbo: 0,
        nitro: 0,
        boost: 0, // 出弯小喷
        rapid: 0,
        boostMul: 1,
        dash: 0, // 起步挤压拉伸动画
        catchup: 1, // 追赶/领跑阻尼系数
        rank: slot + 1,
        captive: false, // 被水怪抓住/甩飞中
        lift: 0, // 离水高度(水怪、水柱)
        flip: 0, // 空翻角度
        hop: 0, // 水柱顶起剩余时间
        hopCooldown: 0,
        drift: 0, // 漂移方向 -1/0/1
        driftCharge: 0,
        giant: 0,
        size: 1,
        slow: 0,
        item: null,
        itemRoll: 0,
        itemTimer: 0,
        spinT: 0,
        spinDur: SPIN.duration,
        spinTurns: 1,
        spinDir: 1,
        immune: 0,
        faceT: 0,
        faceModel: null,
        swirl: 0,
        zone: null,
        surge: 0,
        finishRank: 0,
        position: new THREE.Vector3(),
        waterY: 0,
        heading: 0, // 行进朝向(不含打转)，尾流用
        yaw: 0,
        pitch: 0,
        roll: 0,
        slopeF: 0,
        slopeS: 0
      };
    });
    this.player = this.ducks[0];
    this.sorted = [...this.ducks];
    this.ranking = [...this.ducks];
    // 1 号鸭原本的造型，取消情侣皮肤时还原
    const d = this.ducks[1];
    this.mateOriginal = { name: d.name, skin: d.skin, accessories: d.accessories, pace: d.pace };
    this.setupPartner();
    this.updateRanking();
    this.updateTransforms(0, 0);
  }

  // 玩家选了情侣皮肤时，让 1 号鸭变成“我的CP”
  setupPartner() {
    const partnerSkin = SKINS[this.player.skin].couple;
    const mate = this.ducks[1];
    if (partnerSkin) {
      Object.assign(mate, { isPartner: true, name: COUPLE.name, skin: partnerSkin, accessories: [], pace: RACE.playerPace });
      this.partner = mate;
    } else {
      Object.assign(mate, { isPartner: false }, this.mateOriginal);
      this.partner = null;
    }
  }

  #buildBoxes() {
    this.boxes = [];
    for (let s = RACE.startS + 75; s < RACE.finishS - 40; s += RACE.boxSpacing) {
      const n = Math.random() < 0.5 ? 3 : 4;
      for (let i = 0; i < n; i++) {
        this.boxes.push({ s, l: (i - (n - 1) / 2) * (n === 3 ? 3.4 : 2.8), respawn: 0, position: this.track.toWorld(s, (i - (n - 1) / 2) * (n === 3 ? 3.4 : 2.8)) });
      }
    }
  }

  wobble(duck, force) {
    if (duck.wobbleCooldown > 0) return;
    duck.spring.trigger(force);
    duck.wobbleCooldown = 0.18;
  }

  step(dt, time) {
    this.track.updateZones(time);
    if (this.running) {
      this.elapsed += dt;
      for (const key in this.cooldowns) this.cooldowns[key] = Math.max(0, this.cooldowns[key] - dt);
      this.swapCooldown = Math.max(0, this.swapCooldown - dt);
      this.#aiTurbo(dt);
      this.#rubberBand(dt);
      for (const duck of this.ducks) {
        if (!duck.captive) this.#drive(duck, dt, time);
      }
      this.hazards.update(dt, time);
      this.#updateSwaps(dt);
      this.#collide();
      this.#updateBoxes(dt);
      this.#updateSoaps(dt);
      this.#updateLink();
      this.#checkFinish();
      this.updateRanking();
    }
    for (const duck of this.ducks) {
      duck.wobbleCooldown -= dt;
      duck.spring.update(dt);
      duck.spinT = Math.max(0, duck.spinT - dt);
      duck.immune = Math.max(0, duck.immune - dt);
      duck.dash = Math.max(0, duck.dash - dt);
      duck.size = damp(duck.size, duck.giant > 0 ? ITEMS.giant.scale : 1, 7, dt);
      if (duck.faceT > 0 && (duck.faceT -= dt) <= 0) duck.faceModel = null; // 恢复原造型
    }
    this.updateTransforms(time, dt);
  }

  #drive(duck, dt, time) {
    const half = this.track.halfWidth - RACE.duckRadius;
    const zone = (duck.zone = this.track.zoneAt(duck.s, duck.l));
    for (const key of ['turbo', 'nitro', 'boost', 'rapid', 'giant', 'slow']) duck[key] = Math.max(0, duck[key] - dt);

    // 中心水流快、岸边慢，再叠加每只鸭自己的节奏起伏；追赶系数只作用于基础速度，冲刺漂移照样叠乘
    let target = (duck.pace * (1.05 - 0.1 * (duck.l / half) ** 2) + Math.sin(time * 0.6 + duck.phase) * 0.8) * duck.catchup;
    // CP 搭子紧跟玩家
    if (duck.isPartner && !duck.finishRank) {
      target = Math.max(this.player.vs / Math.max(this.player.boostMul, 1), 8) + clamp((this.player.s + 0.6 - duck.s) * 1.2, -5, 9);
    }

    // 涌浪推背：短暂顺流加速
    duck.surge = surgeAt(duck.position.x, duck.position.z, time);
    target *= 1 + 0.25 * duck.surge;

    if (zone?.type === 'rapid') duck.rapid = 0.9;
    // 各种加速取最大值，再缓动逼近：起步快、收尾柔
    let want = 1;
    if (duck.turbo > 0) want = SKILLS.turbo.multiplier;
    if (duck.nitro > 0) want = Math.max(want, ITEMS.nitro.multiplier);
    if (duck.boost > 0) want = Math.max(want, DRIFT.multiplier);
    if (duck.rapid > 0) want = Math.max(want, 1.4);
    if (duck.giant > 0) want = Math.max(want, ITEMS.giant.multiplier);
    if (this.linked && (duck.isPlayer || duck.isPartner)) want *= COUPLE.multiplier;
    duck.boostMul = damp(duck.boostMul, want, want > duck.boostMul ? 7 : 2.2, dt);
    target *= duck.boostMul;

    const armored = duck.turbo > 0 || duck.nitro > 0 || duck.giant > 0;
    if (zone?.type === 'whirlpool' && !armored) {
      target *= 0.55;
      duck.vl += (zone.l - duck.l) * 2.4 * dt + Math.sin(time * 7 + duck.phase) * 7 * dt;
      duck.swirl += 4.5 * dt;
      this.wobble(duck, 1.1);
    } else {
      const wrapped = Math.atan2(Math.sin(duck.swirl), Math.cos(duck.swirl));
      duck.swirl = damp(wrapped, 0, 5, dt); // 转回正面
    }
    if (duck.slow > 0) target *= 0.55;
    if (duck.spinT > 0) target *= 0.4;
    if (duck.finishRank) target = Math.max(0, Math.min(6, (this.track.length - 8 - duck.s) * 0.2));

    duck.vs = damp(duck.vs, target, 4, dt);

    if (duck.isPlayer && !duck.finishRank) this.#steerPlayer(duck, dt);
    else if (duck.isPartner && !duck.finishRank) {
      const side = this.player.l > 0 ? -2.1 : 2.1;
      duck.vl = damp(duck.vl, clamp((this.player.l + side - duck.l) * 2.2, -6, 6), 5, dt);
    } else {
      duck.vl += Math.sin(time * 0.9 + duck.phase * 3) * 1.4 * dt;
      duck.vl *= Math.exp(-1.4 * dt);
    }

    duck.s = clamp(duck.s + duck.vs * dt, 2, this.track.length - 4);
    duck.l += duck.vl * dt;

    // 护栏：柔和回弹。回弹速度有下限，顶着墙按方向键也不会粘住
    const limit = this.track.halfWidth - RACE.duckRadius * Math.min(duck.size, 1.7);
    if (Math.abs(duck.l) > limit) {
      const side = Math.sign(duck.l);
      duck.l = side * limit;
      const into = duck.vl * side;
      if (into > 2) this.wobble(duck, 2.2);
      if (into > 0) duck.vl = duck.drift ? 0 : -side * clamp(into * 0.5, 0.6, 3.5);
    }

    // 人机鸭拿到道具后过一会儿随机使用
    if (duck.item) {
      duck.itemRoll = Math.max(0, duck.itemRoll - dt);
      if (!duck.isPlayer && (duck.itemTimer -= dt) <= 0) this.#useItem(duck);
    }
  }

  // 按名次与到第 1 名的距离决定基础速度系数
  #rubberBand(dt) {
    const { leaderFactors, deadZone, fullGap, maxFactor, smoothing } = RUBBER_BAND;
    const order = this.ranking.filter((d) => !d.finishRank);
    if (!order.length) return;
    const front = order[0].s;
    order.forEach((duck, i) => {
      duck.rank = this.finishCount + i + 1;
      // 已有鸭冲线时，名次靠后者不再算领跑
      const leading = leaderFactors[duck.rank - 1];
      const want = leading ?? 1 + (maxFactor - 1) * smoothstep(front - duck.s, deadZone, fullGap);
      duck.catchup = damp(duck.catchup, want, smoothing, dt);
    });
  }

  #steerPlayer(duck, dt) {
    const { axis, target: drag, drift, swipe } = this.input;
    const dir = axis || swipe;

    if (drift && !duck.drift && dir && duck.spinT <= 0) {
      duck.drift = dir;
      duck.driftCharge = 0;
    }
    if (duck.drift) {
      if (!drift || duck.spinT > 0) {
        // 松开漂移键：蓄力够了就出弯小喷(打转中断则作废)
        if (duck.spinT <= 0 && duck.driftCharge >= DRIFT.charge) {
          duck.boost = DRIFT.boost;
          duck.dash = 0.35;
          this.wobble(duck, 2.4);
          this.events.push({ type: 'miniBoost', duck });
          this.#quip(duck, 'boost');
        }
        duck.drift = 0;
        duck.driftCharge = 0;
      } else {
        duck.driftCharge += dt;
        // 方向锁定；反打收窄弧线，顺打加大
        const steer = dir === duck.drift ? 0.95 : dir === -duck.drift ? 0.25 : 0.65;
        duck.vl = damp(duck.vl, duck.drift * STEER_SPEED * steer, 6, dt);
        return;
      }
    }

    let wanted = null;
    if (axis) wanted = axis * STEER_SPEED;
    else if (drag !== null) wanted = clamp((drag - duck.l) * 7, -STEER_SPEED * 1.4, STEER_SPEED * 1.4);
    if (wanted !== null && duck.spinT <= 0) duck.vl = damp(duck.vl, wanted, 9, dt);
    else duck.vl *= Math.exp(-3.5 * dt);
  }

  // 按 s 排序后做邻域扫描，圆形碰撞 + 弹性冲量
  #collide() {
    const list = this.sorted.sort((a, b) => a.s - b.s);
    const maxReach = RACE.duckRadius * (1 + ITEMS.giant.scale);
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        const ds = b.s - a.s;
        if (ds >= maxReach) break;
        const dl = b.l - a.l;
        if (a.captive || b.captive || a.hop > 0 || b.hop > 0) continue;
        const reach = RACE.duckRadius * (Math.min(a.size, 2.2) + Math.min(b.size, 2.2));
        const d2 = ds * ds + dl * dl;
        if (d2 >= reach * reach || d2 < 1e-6) continue;
        const d = Math.sqrt(d2);
        const ns = ds / d;
        const nl = dl / d;
        const mass = (duck) => (duck.giant > 0 ? 0.05 : duck.nitro > 0 ? 0.05 : duck.turbo > 0 ? 0.35 : duck.isPlayer ? 0.55 : 1); // 质量倒数
        const ia = mass(a);
        const ib = mass(b);
        const push = (reach - d) / (ia + ib);
        const half = this.track.halfWidth - RACE.duckRadius;
        a.s -= ns * push * ia;
        b.s += ns * push * ib;
        a.l = clamp(a.l - nl * push * ia, -half, half);
        b.l = clamp(b.l + nl * push * ib, -half, half);

        const closing = (a.vs - b.vs) * ns + (a.vl - b.vl) * nl;
        const couple = (a.isPlayer && b.isPartner) || (a.isPartner && b.isPlayer);
        if (!couple && this.#tryCrash(a, b, ns, nl, closing)) continue;
        if (closing <= 0) continue;
        const impulse = (closing * (couple ? 1 : 1.5)) / (ia + ib);
        a.vs -= impulse * ia * ns;
        a.vl -= impulse * ia * nl;
        b.vs += impulse * ib * ns;
        b.vl += impulse * ib * nl;
        if (closing > 1) {
          const force = clamp(closing * 0.8, 1, 4);
          this.wobble(a, force);
          this.wobble(b, force);
        }
      }
    }
  }

  #canSpin(duck) {
    return duck.spinT <= 0 && duck.immune <= 0 && !duck.finishRank && duck.giant <= 0 && duck.nitro <= 0 && !duck.captive && duck.hop <= 0;
  }

  // 决定这次接触是否要打转。返回 true 表示已处理
  #tryCrash(a, b, ns, nl, closing) {
    // 巨无霸 / 氮气：只有对方打转，自己不受影响
    for (const [hero, other, dir] of [[a, b, 1], [b, a, -1]]) {
      const heroPower = hero.giant > 0 ? 'giant' : hero.nitro > 0 ? 'nitro' : null;
      if (!heroPower || !this.#canSpin(other)) continue;
      if (heroPower === 'nitro' && closing <= 1) continue;
      const side = this.#sideFor(other, nl * dir);
      this.#spin(other, SPIN.duration, 1, side);
      other.vl = side * (heroPower === 'giant' ? 8.5 : 5);
      other.vs += ns * dir * (heroPower === 'giant' ? 7 : 3);
      this.#quip(other, heroPower === 'giant' ? 'flung' : 'crash');
      if (heroPower === 'giant') this.#quip(hero, 'giant');
      this.events.push({ type: 'crash', position: other.position.clone(), player: a.isPlayer || b.isPlayer });
      return true;
    }
    // 涡轮冲刺撞击：双方一起转、弹开
    if (!((a.turbo > 0 || b.turbo > 0) && closing > 1 && this.#canSpin(a) && this.#canSpin(b))) return false;
    const side = this.#sideFor(b, nl);
    const half = this.track.halfWidth - RACE.duckRadius;
    [a, b].forEach((duck, i) => {
      const dir = i === 0 ? -1 : 1;
      this.#spin(duck, SPIN.duration, 1, dir * side);
      duck.vl = dir * side * 4.5;
      duck.l = clamp(duck.l + dir * side * 0.25, -half, half);
      duck.s += dir * ns * 0.25;
    });
    this.#quip(a.isPlayer ? a : b, 'crash');
    this.events.push({
      type: 'crash',
      position: a.position.clone().add(b.position).multiplyScalar(0.5),
      player: a.isPlayer || b.isPlayer
    });
    return true;
  }

  // 弹开方向：几乎正后方追尾时也要给出横向分量，贴岸时往河心弹
  #sideFor(duck, nl) {
    let side = Math.abs(nl) > 0.15 ? Math.sign(nl) : Math.random() < 0.5 ? -1 : 1;
    if (Math.abs(duck.l + side) > this.track.halfWidth - RACE.duckRadius) side = -side;
    return side;
  }

  #spin(duck, duration, turns, dir, face, faceTime = SPIN.faceTime) {
    duck.spinT = duck.spinDur = duration;
    duck.spinTurns = turns;
    duck.spinDir = dir;
    duck.immune = Math.max(SPIN.immunity, duration + 1);
    duck.drift = 0;
    const faces = ['derpy', 'cry'].filter((m) => m !== duck.model);
    this.#face(duck, face ?? faces[Math.floor(Math.random() * faces.length)], faceTime);
    duck.wobbleCooldown = 0;
    this.wobble(duck, 4);
  }

  #face(duck, model, time) {
    duck.faceModel = model;
    duck.faceT = time;
  }

  #quip(duck, key) {
    this.events.push({ type: 'quip', duck, key });
  }

  // 偶尔让玩家附近的一只人机鸭开冲刺
  #aiTurbo(dt) {
    if ((this.aiTurboTimer -= dt) > 0) return;
    this.aiTurboTimer = 1.8 + Math.random() * 2.4;
    const near = this.ducks.filter((d) => {
      const ahead = d.s - this.player.s;
      return !d.isPlayer && !d.isPartner && !d.finishRank && d.turbo <= 0 && d.spinT <= 0 && ahead > -18 && ahead < 22;
    });
    if (near.length) {
      const duck = near[Math.floor(Math.random() * near.length)];
      duck.turbo = SKILLS.turbo.duration;
      duck.dash = 0.35;
    }
  }

  #checkFinish() {
    const crossed = this.ducks.filter((d) => !d.finishRank && d.s >= RACE.finishS).sort((a, b) => b.s - a.s);
    for (const duck of crossed) {
      duck.finishRank = ++this.finishCount;
      duck.turbo = duck.nitro = duck.boost = duck.giant = duck.drift = duck.hop = duck.lift = duck.flip = 0;
      duck.item = null;
      this.wobble(duck, 2.5);
      if (duck.isPlayer) this.events.push({ type: 'playerFinish', rank: duck.finishRank, time: this.elapsed });
    }
  }

  updateRanking() {
    this.ranking.sort((a, b) => {
      if (a.finishRank || b.finishRank) return (a.finishRank || 1e9) - (b.finishRank || 1e9);
      return b.s - a.s;
    });
  }

  rankOf(duck) {
    return this.ranking.indexOf(duck) + 1;
  }

  /* ---------------- CP 羁绊 ---------------- */

  #updateLink() {
    const p = this.player;
    const mate = this.partner;
    const linked = Boolean(mate && !p.finishRank && !mate.finishRank && Math.hypot(p.s - mate.s, p.l - mate.l) < COUPLE.range);
    if (linked && !this.linked) this.#quip(mate, 'love');
    this.linked = linked;
  }

  /* ---------------- 问号箱与道具 ---------------- */

  #updateBoxes(dt) {
    for (const box of this.boxes) {
      if (box.respawn > 0) {
        box.respawn -= dt;
        continue;
      }
      for (const duck of this.ducks) {
        const reach = 0.45 + RACE.duckRadius * duck.size;
        if (Math.abs(duck.s - box.s) > reach || Math.abs(duck.l - box.l) > reach || duck.finishRank || duck.captive || duck.hop > 0) continue;
        box.respawn = BOX_RESPAWN;
        this.events.push({ type: 'box', position: box.position.clone(), duck });
        if (!duck.item) {
          duck.item = this.#rollItem(duck);
          duck.itemRoll = ROULETTE;
          duck.itemTimer = 0.6 + Math.random() * 2.4;
        }
        break;
      }
    }
  }

  #rollItem(duck) {
    const behind = (duck.rank - 1) / (this.ducks.length - 1);
    return weighted(Object.fromEntries(ITEM_KEYS.map((k) => [k, k === 'swap' ? SWAP.weight + SWAP.rankBonus * behind : 1])));
  }

  usePlayerItem() {
    const p = this.player;
    if (!this.running || p.finishRank || p.captive || !p.item || p.itemRoll > 0) return null;
    return this.#useItem(p);
  }

  #useItem(duck) {
    const key = duck.item;
    if (key === 'swap') {
      const target = this.swapCooldown > 0 ? null : this.#pickSwapTarget(duck);
      if (!target) {
        // 冷却中或没有合适目标：道具保留，稍后再试
        duck.itemTimer = 1;
        if (duck.isPlayer) this.events.push({ type: 'swapBlocked', cooldown: this.swapCooldown });
        return null;
      }
      this.swapCooldown = SWAP.cooldown;
      this.swaps.push({ a: duck, b: target, t: 0 });
      this.events.push({ type: 'swapStart', a: duck, b: target });
    }
    duck.item = null;
    if (key === 'giant') {
      duck.giant = ITEMS.giant.duration;
      duck.spinT = 0;
      this.wobble(duck, 3);
      this.#quip(duck, 'giant');
    } else if (key === 'nitro') {
      duck.nitro = ITEMS.nitro.duration;
      duck.dash = 0.35;
      this.#quip(duck, 'boost');
    } else if (key === 'soap') {
      const l = clamp(duck.l, -this.track.halfWidth + 0.8, this.track.halfWidth - 0.8);
      const s = duck.s - 4.5;
      this.soaps.push({ s, l, owner: duck, age: 0, from: duck.position.clone(), position: duck.position.clone() });
    } else if (key === 'zap') {
      const targets = this.ducks
        .filter((d) => d !== duck && !d.finishRank && d.giant <= 0 && d.s > duck.s && d.s - duck.s < ITEMS.zap.range)
        .filter((d) => !((duck.isPlayer && d.isPartner) || (duck.isPartner && d.isPlayer)))
        .sort((a, b) => Math.hypot(a.s - duck.s, a.l - duck.l) - Math.hypot(b.s - duck.s, b.l - duck.l))
        .slice(0, ITEMS.zap.targets);
      for (const target of targets) {
        target.slow = ITEMS.zap.duration;
        target.turbo = target.boost = 0;
        target.drift = 0;
        this.#face(target, 'derpy', ITEMS.zap.duration);
        target.wobbleCooldown = 0;
        this.wobble(target, 3.5);
        this.#quip(target, 'zap');
      }
      this.events.push({ type: 'zap', from: duck, targets });
    }
    this.events.push({ type: 'item', duck, key });
    return key;
  }

  // 乾坤换位的目标：落后时抢前排，领先时和附近名次互换
  #pickSwapTarget(user) {
    const order = this.ranking.filter((d) => !d.finishRank);
    const index = order.indexOf(user);
    if (index < 0 || user.captive) return null;
    const usable = (d) => d !== user && !d.captive && !this.swaps.some((s) => s.a === d || s.b === d) &&
      !((user.isPlayer && d.isPartner) || (user.isPartner && d.isPlayer));
    const rank = user.rank;
    const pool = order.filter((d) => {
      if (!usable(d)) return false;
      if (rank > SWAP.protectedRank) return d.rank <= SWAP.topTargets && d.rank < rank;
      return Math.abs(d.rank - rank) <= SWAP.window;
    });
    return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
  }

  #updateSwaps(dt) {
    for (let i = this.swaps.length - 1; i >= 0; i--) {
      const swap = this.swaps[i];
      if ((swap.t += dt) < SWAP.beam) continue;
      this.swaps.splice(i, 1);
      const { a, b } = swap;
      // 放电期间有一方冲线或被水怪抓走就作废
      if (a.finishRank || b.finishRank || a.captive || b.captive) continue;
      const winner = a.s < b.s ? a : b; // 原本靠后的一方赚到了
      const loser = winner === a ? b : a;
      const loserWasFirst = loser.rank === 1;
      for (const key of ['s', 'l', 'vs', 'vl', 'headingOffset', 'lean', 'catchup']) [a[key], b[key]] = [b[key], a[key]];
      for (const duck of [a, b]) {
        duck.drift = 0;
        duck.spinT = 0;
        duck.hop = duck.lift = duck.flip = 0;
        duck.immune = SWAP.protect;
        this.#face(duck, 'derpy', SWAP.face);
        duck.wobbleCooldown = 0;
        this.wobble(duck, 3.5);
      }
      this.#quip(winner, 'swapUp');
      this.#quip(loser, loserWasFirst ? 'swapFirst' : 'swapDown');
      this.events.push({ type: 'swapDone', a, b });
      this.updateRanking();
    }
  }

  // 供水怪/水柱使用
  face(duck, model, time) {
    this.#face(duck, model, time);
  }

  quip(duck, key) {
    this.#quip(duck, key);
  }

  // 肥皂：抛出 0.5 秒后落水，踩中者 720° 打转并哭哭脸
  #updateSoaps(dt) {
    const to = new THREE.Vector3();
    for (let i = this.soaps.length - 1; i >= 0; i--) {
      const soap = this.soaps[i];
      const wasFlying = soap.age < 0.5;
      soap.age += dt;
      this.track.toWorld(soap.s, soap.l, to);
      if (soap.age < 0.5) {
        const k = soap.age / 0.5;
        soap.position.lerpVectors(soap.from, to, k);
        soap.position.y += 0.8 + Math.sin(k * Math.PI) * 2.4 - k * 0.6;
        continue;
      }
      soap.position.copy(to);
      if (wasFlying) this.events.push({ type: 'splash', position: to.clone() });
      let hit = null;
      for (const duck of this.ducks) {
        if (duck === soap.owner && soap.age < 2) continue;
        const reach = 0.55 + RACE.duckRadius * duck.size;
        if (Math.hypot(duck.s - soap.s, duck.l - soap.l) < reach && this.#canSpin(duck)) {
          hit = duck;
          break;
        }
      }
      if (hit) {
        this.#spin(hit, ITEMS.soap.spin, 2, Math.random() < 0.5 ? -1 : 1, 'cry', ITEMS.soap.face);
        hit.turbo = hit.boost = 0;
        this.#quip(hit, 'soap');
        this.events.push({ type: 'crash', position: hit.position.clone(), player: hit.isPlayer });
      }
      if (hit || soap.age > ITEMS.soap.life) this.soaps.splice(i, 1);
    }
  }

  /* ---------------- 技能 ---------------- */

  #ready(key) {
    return this.running && this.cooldowns[key] <= 0 && !this.player.finishRank;
  }

  useTurbo() {
    if (!this.#ready('turbo')) return false;
    const p = this.player;
    this.cooldowns.turbo = SKILLS.turbo.cooldown;
    p.turbo = SKILLS.turbo.duration;
    p.dash = 0.35;
    this.wobble(p, 2);
    return true;
  }

  // 环形水波弹开周围的鸭。返回命中数，不可用时返回 -1
  useShock() {
    if (!this.#ready('shock')) return -1;
    const p = this.player;
    this.cooldowns.shock = SKILLS.shock.cooldown;
    const { radius, push } = SKILLS.shock;
    let hits = 0;
    for (const d of this.ducks) {
      if (d === p || d.isPartner || d.finishRank || d.giant > 0) continue;
      const ds = d.s - p.s;
      const dl = d.l - p.l;
      const dist = Math.hypot(ds, dl);
      if (dist > radius) continue;
      const k = push * (1 - 0.5 * (dist / radius));
      d.vs += (ds / (dist || 1)) * k;
      d.vl += (dl / (dist || 1)) * k * 1.2;
      d.turbo = 0;
      d.wobbleCooldown = 0;
      this.wobble(d, 3.5);
      hits++;
    }
    this.wobble(p, 2);
    this.events.push({ type: 'shock', hits, position: p.position.clone() });
    return hits;
  }

  updateTransforms(time, dt) {
    const forward = 0.65;
    const side = 0.45;
    for (const duck of this.ducks) {
      const p = this.track.toWorld(duck.s, duck.l, duck.position);
      const heading = this.track.headingAt(duck.s);
      const sin = Math.sin(heading);
      const cos = Math.cos(heading);
      const h = (dx, dz) => getWaveHeight(p.x + dx, p.z + dz, time);
      // 沿船身前后/左右采样水面坡度(局部 +Z 朝前，局部 +X = (cos, -sin))
      const slopeF = (h(sin * forward, cos * forward) - h(-sin * forward, -cos * forward)) / (2 * forward);
      const slopeS = (h(cos * side, -sin * side) - h(-cos * side, sin * side)) / (2 * side);
      const k = dt ? 1 - Math.exp(-14 * dt) : 1;
      duck.slopeF += (slopeF - duck.slopeF) * k;
      duck.slopeS += (slopeS - duck.slopeS) * k;

      duck.waterY = h(0, 0);
      p.y = duck.waterY - RACE.draft * duck.size + duck.lift;

      // 漂移时车头明显甩向弯心
      const turn = duck.drift ? duck.drift * 0.5 : clamp(duck.vl * 0.06, -0.45, 0.45);
      duck.heading = damp(duck.headingOffset ?? 0, turn, 12, dt || 1);
      duck.headingOffset = duck.heading;
      duck.heading = heading - duck.headingOffset;
      let yaw = duck.heading + duck.swirl;
      if (duck.spinT > 0) {
        const u = 1 - duck.spinT / duck.spinDur;
        yaw += duck.spinDir * Math.PI * 2 * duck.spinTurns * (u * u * (3 - 2 * u));
      }
      duck.yaw = yaw;
      // 压弯侧倾(漂移约 30°) + 随波左右微倾
      const lean = duck.drift ? duck.drift * DRIFT.lean : clamp(duck.vl * 0.045, -0.35, 0.35);
      duck.lean = damp(duck.lean ?? 0, lean, 10, dt || 1);
      const whirl = duck.zone?.type === 'whirlpool' ? Math.sin(time * 9 + duck.phase) * 0.18 : 0;
      duck.roll = Math.atan(duck.slopeS) * 0.85 + duck.lean + Math.sin(time * 2.1 + duck.phase) * 0.04 + whirl;
      const pushing = clamp((duck.boostMul - 1) / 0.7, 0, 1);
      duck.pitch = -Math.atan(duck.slopeF) * 0.9 + Math.cos(time * 1.8 + duck.phase) * 0.03 - pushing * 0.14 + duck.flip;
      // 被水怪举起时扭头朝向后方镜头，哭脸看得见
      if (duck.captive && duck.flip < 0.5 && duck.flip > -0.5) duck.yaw += Math.PI + Math.sin(time * 19) * 0.45;
    }
  }
}
