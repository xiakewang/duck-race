// 比赛逻辑(纯模拟，不碰渲染)：水流、涌浪、追赶、操控与漂移、机关、水怪与水柱、道具、碰撞打转、CP 羁绊、排名
import { random, unseedRandom } from './rng.js';
import * as THREE from 'three';
import { MONSTER, RACE, COURSE, PLAYER, SKINS, SKILLS, SPIN, ITEMS, DRIFT, HANDLING, COUPLE, RUBBER_BAND, SWAP, RAMP, AI_SKIN_WEIGHTS, AI_FINISH_WEIGHTS, AI_ACCESSORY_CHANCE, ACCESSORIES, MODEL_OPTIONS, CLASSIC, isClassic, BRAWL_COOLDOWN } from './config.js';
import { JellySpring } from './Spring.js';
import { getWaveHeight, surgeAt } from './Track.js';
import { randomNames } from './names.js';
import { Hazards } from './Hazards.js';
import { RiverEvents } from './RiverEvents.js';
import { RESCUE, startRescue, stepRescue, settleRescue } from './net/rescue.js';

const { clamp, damp, smoothstep } = THREE.MathUtils;
const MODELS = Object.keys(MODEL_OPTIONS);
const ITEM_KEYS = Object.keys(ITEMS);
const STEER_SPEED = HANDLING.steerSpeed; // 横向最高速度
const BOX_RESPAWN = 1.5;
const ROULETTE = 0.5;
const SOFT_PUSH = 0.35; // 每步消除的重叠比例
const MAX_PUSH = 0.045; // 单步最大分离位移(米)

function weighted(weights) {
  let r = random() * Object.values(weights).reduce((a, b) => a + b, 0);
  for (const [key, w] of Object.entries(weights)) if ((r -= w) <= 0) return key;
  return Object.keys(weights)[0];
}

// 人机鸭随机混搭配饰，同一部位只戴一件
function randomAccessories() {
  const bySlot = {};
  for (const [key, chance] of Object.entries(AI_ACCESSORY_CHANCE)) {
    if (random() < chance) bySlot[ACCESSORIES[key].slot] = key;
  }
  return Object.values(bySlot);
}

// 一只鸭的完整状态(单机、纯自然、联机共用)
export function makeDuck(fields) {
  return {
    isPlayer: false,
    isPartner: false,
    name: '',
    model: 'normal',
    skin: 'classic',
    finish: 'jelly',
    accessories: [],
    trail: null,
    s: 0,
    l: 0,
    vs: 0,
    vl: 0,
    pace: RACE.playerPace,
    phase: 0,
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
    rank: 1,
    captive: false, // 被水怪抓住/甩飞中
    rescue: null, // 冲出护栏、等待手动拉回({ side, t, progress })
    rescueCool: 0,
    lift: 0, // 离水高度(水怪、水柱)
    flip: 0, // 空翻角度
    hop: 0, // 水柱顶起剩余时间
    hopCooldown: 0,
    drift: 0, // 漂移方向 -1/0/1
    driftCharge: 0,
    giant: 0,
    size: 1,
    slow: 0,
    stun: 0, // 被冲击波震晕：短时间内不能开漂移
    boostPower: DRIFT.multiplier,
    boostDur: 1,
    boostHitT: -9,
    kick: 0, // 漂移喷射瞬间的镜头/速度线冲击
    fenceT: 0,
    item: null,
    itemRoll: 0,
    slimeK: 0, // 黏液减速程度 0~1
    autoFail: 0,
    frozen: 0, // 冰壶：被冻住的剩余秒数
    bomb: 0, // 炸弹倒计时(携带者)
    bombCool: 0,
    bombFrom: null,
    nemesisId: -1, // 最近一次坑过我的鸭
    giantHits: 0,
    stunt: 0, // 腾空(跳台/被撞飞/炸飞)剩余秒数
    stuntDur: 1,
    stuntH: 2,
    stuntKind: '',
    stuntCool: 0,
    autoArmed: false,
    itemTimer: 0,
    spinT: 0,
    spinDur: SPIN.duration,
    spinTurns: 1,
    spinDir: 1,
    immune: 0,
    shield: 0, // 泡泡护盾剩余秒数：免疫道具、撞击与触手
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
    slopeS: 0,
    ...fields
  };
}

export class Race {
  constructor(track) {
    this.track = track;
    this.ducks = [];
    // axis：键盘 -1/0/1；target：拖动时的目标横向位置；drift：漂移键按住；swipe：滑动方向
    this.input = { axis: 0, target: null, drift: false, swipe: 0, steer: 0, pull: 0, pad: 0 }; // steer：体感/滑屏的连续转向(-1..1)；pull/pad：救回时的反向发力
    this.nature = false; // 纯自然漂流：所有鸭(含玩家)全自动
    this.net = null; // 联机会话(见 net/Online.js)：模拟由服务器权威，本地只做预测与插值
    this.autoItems = false; // 手动模式下玩家鸭也自动放技能
    this.focus = null; // 观赛镜头/特效跟随的鸭，默认玩家
    this.reset();
  }

  // 镜头、特效、剔除都围绕它；观赛时可切到任意鸭
  get view() {
    return this.focus ?? this.player;
  }

  // 经典竞速：无河面道具箱，改为定时盲盒技能
  get classic() {
    return isClassic() && !this.net;
  }

  // 自动放技能：纯自然里所有鸭，手动模式里只有开了托管的玩家
  #auto(duck) {
    return this.nature || (duck.isPlayer && this.autoItems);
  }

  // 批量起名(纯自然观赛)：打乱后分给全部鸭子(含自己那只)，名单里的人起跑位置完全随机
  applyNames(list) {
    const names = [...list];
    for (let i = names.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [names[i], names[j]] = [names[j], names[i]];
    }
    names.slice(0, this.ducks.length).forEach((name, i) => (this.ducks[i].name = name));
  }

  // 联机赛场：只有自己，对手由会话按服务器快照填进来；机关位置由会话给出
  resetOnline({ boxes, lairs }) {
    this.focus = null;
    unseedRandom();
    this.track.generateZones();
    this.hazards = new Hazards(this);
    this.hazards.monsters = lairs.map((m) => ({ ...m, state: 'idle', t: 0, warnTime: 1.2, target: null, targets: [], throwTo: 0, from: null }));
    this.river = new RiverEvents(this);
    this.ramps = [];
    this.track.ramps = this.ramps;
    this.hooks = [];
    this.baits = [];
    this.swaps = [];
    this.soaps = [];
    this.running = false;
    this.elapsed = 0;
    this.finishCount = 0;
    this.events = [];
    this.cooldowns = { turbo: 0, shock: 0 };
    this.sprintAnnounced = false;
    this.partner = null;
    this.linked = false;
    this.cooling = [];
    this.boxes = boxes.map((b) => ({ ...b, respawn: 0, position: this.track.toWorld(b.s, b.l) }));
    Object.assign(this.input, { axis: 0, target: null, drift: false, swipe: 0, steer: 0, pull: 0, pad: 0 });
    this.player = makeDuck({
      id: 0, isPlayer: true, name: PLAYER.name, model: PLAYER.model, skin: PLAYER.skin, finish: PLAYER.finish,
      accessories: [...PLAYER.accessories], trail: PLAYER.trail, s: RACE.startS - 6, l: 0
    });
    this.ducks = [this.player];
    this.ranking = [this.player];
    this.updateTransforms(0, 0);
  }

  reset() {
    this.focus = null;
    this.total = null;
    this.leaders = null;
    unseedRandom();
    this.track.generateZones();
    this.hazards = new Hazards(this);
    this.river = new RiverEvents(this);
    this.hooks = []; // 抓钩绳
    this.baits = []; // 毒奶诱饵标记
    this.#buildRamps();
    this.swaps = []; // 正在放电、即将互换的两只鸭
    this.running = false;
    this.elapsed = 0;
    this.finishCount = 0;
    this.events = [];
    this.cooldowns = { turbo: 0, shock: 0 };
    this.soaps = []; // 水面上的滑溜肥皂
    this.sprintAnnounced = false;
    this.leader = null;
    this.lastOvertake = -99;
    this.aiTurboTimer = 2;
    this.partner = null;
    this.linked = false;
    Object.assign(this.input, { axis: 0, target: null, drift: false, swipe: 0, pull: 0, pad: 0 });
    this.skillTimer = CLASSIC.skillInterval; // 距下次盲盒技能刷新的秒数
    this.#buildBoxes();

    const count = RACE.duckCount;
    const names = randomNames(count);
    const columns = Math.min(8, count);
    const slots = Array.from({ length: count }, (_, i) => i);
    // 玩家固定在中后段，给超车留空间；纯自然观赛则完全随机
    const playerSlot = this.nature
      ? Math.floor(random() * count)
      : Math.min(count - 1, Math.floor((count * 0.55) / columns) * columns + 3 + Math.floor(random() * 2));
    slots.splice(playerSlot, 1);
    // 1 号鸭固定排在玩家右手边，选了情侣皮肤时由它当搭子
    const mate = slots.indexOf(playerSlot + 1);
    if (mate >= 0) [slots[0], slots[mate]] = [slots[mate], slots[0]];

    this.ducks = Array.from({ length: count }, (_, id) => {
      const isPlayer = id === 0;
      const asPlayer = isPlayer;
      const slot = isPlayer ? playerSlot : slots[id - 1];
      const row = Math.floor(slot / columns);
      const col = slot % columns;
      const [slow, fast] = RACE.aiPace;
      return makeDuck({
        id,
        isPlayer,
        name: asPlayer ? PLAYER.name : names[id],
        model: asPlayer ? PLAYER.model : MODELS[Math.floor(random() * MODELS.length)],
        skin: asPlayer ? PLAYER.skin : weighted(AI_SKIN_WEIGHTS),
        finish: asPlayer ? PLAYER.finish : weighted(AI_FINISH_WEIGHTS),
        accessories: asPlayer ? [...PLAYER.accessories] : randomAccessories(),
        trail: asPlayer ? PLAYER.trail : null,
        s: RACE.startS - row * 1.8 - random() * 0.5,
        l: (col - (columns - 1) / 2) * 1.9 + (random() - 0.5) * 0.5,
        // 纯自然观赛是公平抽签：玩家鸭和别人一样随机流速
        pace: (asPlayer && !this.nature ? RACE.playerPace : slow + random() * (fast - slow)) * RACE.paceScale,
        phase: random() * Math.PI * 2,
        rank: slot + 1
      });
    });
    this.player = this.ducks[0];
    if (this.nature && PLAYER.batchNames.length) this.applyNames(PLAYER.batchNames);
    this.sorted = [...this.ducks];
    this.ranking = [...this.ducks];
    // 1 号鸭原本的造型，取消情侣皮肤时还原
    const d = this.ducks[1];
    this.mateOriginal = { name: d.name, skin: d.skin, accessories: d.accessories, pace: d.pace };
    this.setupPartner();
    this.updateRanking();
    this.updateTransforms(0, 0);
  }

  // ---------- 新技能与跳台 ----------
  #friend(a, b) {
    return (a.isPlayer && b.isPartner) || (a.isPartner && b.isPlayer);
  }

  // 记录坑害关系；受害者反过来坑到自己的宿敌 → 一雪前耻
  recordHarm(victim, source) {
    if (!source || victim === source || this.#friend(victim, source)) return;
    if (source.nemesisId === victim.id) {
      source.nemesisId = -1;
      this.events.push({ type: 'revenge', a: source, b: victim });
      return;
    }
    victim.nemesisId = source.id;
  }

  #pickTarget(duck, key) {
    const ok = (d) => d !== duck && !d.finishRank && !d.captive && !d.rescue && d.stunt <= 0 && d.shield <= 0 && !this.#friend(duck, d);
    const dist = (d) => Math.hypot(d.s - duck.s, d.l - duck.l);
    if (key === 'bait') {
      const first = this.ranking.find((d) => !d.finishRank);
      if (first && first !== duck) return ok(first) ? first : null;
      return this.ducks.filter((d) => ok(d) && d.s < duck.s && duck.s - d.s < 40).sort((a, b) => dist(a) - dist(b))[0] ?? null;
    }
    if (key === 'hook') {
      const { range } = ITEMS.hook;
      return this.ducks.filter((d) => ok(d) && d.s - duck.s > 1.5 && d.s - duck.s < range && Math.abs(d.l - duck.l) < 9).sort((a, b) => dist(a) - dist(b))[0] ?? null;
    }
    const { range } = ITEMS.bomb;
    return this.ducks
      .filter((d) => ok(d) && d.giant <= 0 && dist(d) < range)
      .sort((a, b) => dist(a) + (a.s > duck.s ? 0 : 1000) - (dist(b) + (b.s > duck.s ? 0 : 1000)))[0] ?? null;
  }

  // 腾空：跳台 / 被巨无霸撞飞 / 被炸飞，共用一套抛物线 + 翻滚
  #launch(duck, dur, height, kind) {
    if (duck.stunt > 0 || duck.captive || duck.rescue || duck.finishRank) return false;
    duck.stunt = duck.stuntDur = dur;
    duck.stuntH = height;
    duck.stuntKind = kind;
    duck.frozen = 0;
    duck.spinT = 0;
    duck.drift = duck.driftCharge = 0;
    duck.turbo = duck.boost = 0;
    duck.wobbleCooldown = 0;
    this.wobble(duck, 3.5);
    return true;
  }

  #fly(duck, dt) {
    duck.stunt = Math.max(0, duck.stunt - dt);
    const u = 1 - duck.stunt / duck.stuntDur;
    const ramp = duck.stuntKind === 'ramp';
    duck.lift = 4 * duck.stuntH * u * (1 - u);
    duck.flip = (duck.stuntKind === 'blast' ? 2 : 1) * Math.PI * 2 * u * u * (3 - 2 * u);
    duck.s = clamp(duck.s + duck.vs * (ramp ? RAMP.leap : 1) * dt, 2, this.track.length - 4);
    duck.l += duck.vl * dt;
    if (!ramp) {
      duck.vs *= Math.exp(-0.8 * dt);
      duck.vl *= Math.exp(-0.8 * dt);
    }
    if (duck.stunt > 0) return;
    duck.lift = duck.flip = 0;
    duck.stuntCool = 1;
    const half = this.track.halfAt(duck.s) - RACE.duckRadius;
    const out = Math.abs(duck.l) > half;
    const side = Math.sign(duck.l);
    duck.l = clamp(duck.l, -half, half);
    this.wobble(duck, 3);
    // 落点在护栏外：玩家有机会手动拉回来
    if (out && this.#startRescue(duck, side)) return;
    this.events.push({ type: 'splash', position: duck.position.clone() });
    if (!ramp) {
      duck.vl = 0;
      duck.slow = 0.8;
      duck.immune = Math.max(duck.immune, 0.8);
    } else if (out) {
      // 歪斜冲出边缘：直接落水，失去加速
      duck.vl = 0;
      duck.slow = 0.8; // 经由目标速度平滑回落，不硬切
      duck.boost = 0;
      this.events.push({ type: 'stuntFail', duck });
    } else {
      // 完美落地：1 秒短促加速喷射
      duck.boost = duck.boostDur = 1;
      duck.boostPower = 1.6;
      duck.kick = 0.8;
      this.events.push({ type: 'stuntLand', duck });
    }
  }

  // 只有手操中的玩家会冲出护栏(人机照旧弹回)。开着体感的悬在栏外等救，其余直接落水复位
  #startRescue(duck, side) {
    if (!duck.isPlayer || this.nature || duck.finishRank || duck.rescueCool > 0 || duck.giant > 0 || duck.shield > 0) return false;
    const half = this.track.halfAt(duck.s) - RACE.duckRadius;
    duck.l = side * half;
    duck.vl = 0;
    duck.drift = duck.driftCharge = 0;
    duck.turbo = duck.nitro = duck.boost = duck.kick = duck.spinT = duck.frozen = duck.slow = 0;
    duck.boostMul = 1;
    duck.wobbleCooldown = 0;
    this.wobble(duck, 3.5);
    if (this.input.gyro) {
      duck.rescue = startRescue(side);
      this.events.push({ type: 'rescueStart', duck, side });
    } else {
      this.events.push({ type: 'fell', duck, position: duck.position.clone() });
      duck.rescueCool = RESCUE.cool;
      settleRescue(duck, side, false, half);
    }
    return true;
  }

  #hang(duck, dt) {
    const { side } = duck.rescue;
    const half = this.track.halfAt(duck.s) - RACE.duckRadius;
    duck.vs = damp(duck.vs, duck.pace * RESCUE.slow, 3, dt);
    duck.s = clamp(duck.s + duck.vs * dt, 2, this.track.length - 4);
    duck.l = side * half;
    duck.vl = 0;
    duck.frozen = 0;
    duck.immune = Math.max(duck.immune, 0.2); // 悬空时不吃撞击、换位
    const result = stepRescue(duck.rescue, this.input, dt);
    if (!result) return;
    duck.rescue = null;
    duck.rescueCool = RESCUE.cool;
    settleRescue(duck, side, result === 'saved', half);
    this.wobble(duck, 3);
    this.events.push({ type: result === 'saved' ? 'rescued' : 'fell', duck, position: duck.position.clone() });
  }

  #checkRamp(duck) {
    const list = this.ramps;
    if (!list.length || duck.stunt > 0 || duck.hop > 0 || duck.captive || duck.finishRank || duck.stuntCool > 0 || duck.vs < RAMP.minSpeed) return;
    let a = 0;
    let b = list.length;
    while (a < b) {
      const mid = (a + b) >> 1;
      if (list[mid].s < duck.s - RAMP.halfS) a = mid + 1;
      else b = mid;
    }
    for (let i = a; i < list.length && list[i].s <= duck.s + RAMP.halfS; i++) {
      if (Math.abs(duck.l - list[i].l) > RAMP.halfL) continue;
      if (this.#launch(duck, RAMP.air, RAMP.height, 'ramp')) this.events.push({ type: 'ramp', duck });
      return;
    }
  }

  // 大 S 弯内侧、河怪巢穴前方放木质斜坡浮板
  #buildRamps() {
    const t = this.track;
    const half = t.halfWidth;
    const ramps = [];
    let last = -1e9;
    for (let s = RACE.startS + 160; s < RACE.finishS - 160; s += 8) {
      if (Math.abs(t.curveAt(s)) < 0.01 || s - last < 150) continue;
      let best = s;
      let peak = 0;
      for (let k = s; k < s + 48; k += 8) {
        const v = Math.abs(t.curveAt(k));
        if (v > peak) {
          peak = v;
          best = k;
        }
      }
      ramps.push({ s: best - 4, l: -Math.sign(t.curveAt(best)) * half * 0.5 });
      last = s = best;
    }
    this.hazards.monsters.forEach((m, i) => {
      const s = m.s - 36;
      if (i % 2 || s < RACE.startS + 100 || ramps.some((r) => Math.abs(r.s - s) < 40)) return;
      ramps.push({ s, l: (m.l > 0 ? -1 : 1) * half * 0.4 });
    });
    ramps.sort((a, b) => a.s - b.s);
    this.ramps = ramps;
    t.ramps = ramps;
  }

  // 河怪触手、滚木扫中：横向扫飞
  sweep(duck, side, dir, duration) {
    if (!this.#canSpin(duck)) return;
    this.#spin(duck, duration, 1, dir || side);
    duck.vl = side * 9;
    duck.vs *= 0.6;
    this.#quip(duck, 'crash');
    this.events.push({ type: 'crash', position: duck.position.clone(), player: duck.isPlayer });
  }

  #passBomb(from, to) {
    to.bomb = from.bomb;
    to.bombFrom = from.bombFrom;
    to.bombCool = ITEMS.bomb.cool;
    from.bomb = 0;
    from.bombFrom = null;
    from.bombCool = ITEMS.bomb.cool;
    this.events.push({ type: 'bombPass', from, to });
  }

  #updateBombs(dt) {
    const { radius, push } = ITEMS.bomb;
    for (const duck of this.ducks) {
      if (duck.bomb <= 0) continue;
      if (duck.finishRank) {
        duck.bomb = 0;
        continue;
      }
      if ((duck.bomb -= dt) > 0) continue;
      const src = duck.bombFrom;
      duck.bomb = 0;
      duck.bombFrom = null;
      let hits = 0;
      for (const d of this.ducks) {
        if (d.finishRank || d.captive || d.giant > 0 || d.shield > 0) continue;
        const ds = d.s - duck.s;
        const dl = d.l - duck.l;
        const dist = Math.hypot(ds, dl);
        if (dist > radius) continue;
        const k = push * (1 - 0.5 * (dist / radius));
        d.vs += (dist > 0.01 ? ds / dist : 0) * k * 0.7;
        d.vl += dist > 0.01 ? (dl / dist) * k : random() < 0.5 ? -k * 0.5 : k * 0.5;
        if (this.#launch(d, 1.3, 4.2, 'blast')) {
          d.immune = Math.max(d.immune, 1.2);
          this.recordHarm(d, src ?? duck);
          hits++;
        }
      }
      this.events.push({ type: 'bombBlast', duck, from: src, hits, position: duck.position.clone(), radius });
    }
  }

  #updateHooks(dt) {
    const { time, pullSelf, pullFoe } = ITEMS.hook;
    for (let i = this.hooks.length - 1; i >= 0; i--) {
      const h = this.hooks[i];
      h.t += dt;
      const { from, target } = h;
      if (h.t > time + 0.25 || from.finishRank || target.finishRank) {
        this.hooks.splice(i, 1);
        continue;
      }
      if (h.t < time && from.stunt <= 0 && !from.captive) {
        const gap = target.s - from.s - 1.8;
        if (gap > 0) from.s = Math.min(from.s + Math.min(gap, pullSelf * dt), this.track.length - 4);
        if (target.stunt <= 0 && !target.captive) target.s = Math.max(2, target.s - pullFoe * dt);
      }
      if (!h.boosted && h.t >= time) {
        h.boosted = true;
        from.boost = from.boostDur = 1;
        from.boostPower = 1.5;
        from.kick = 0.6;
      }
    }
  }

  #updateBaits(dt) {
    for (let i = this.baits.length - 1; i >= 0; i--) {
      const b = this.baits[i];
      if ((b.t -= dt) > 0) continue;
      this.baits.splice(i, 1);
      if (!b.target.finishRank) this.hazards.spawnTentacle(b.target, b.owner);
    }
  }

  // 玩家选了情侣皮肤时，让 1 号鸭变成“我的CP”
  setupPartner() {
    if (this.net || this.nature) {
      this.partner = null;
      Object.assign(this.ducks[1], { isPartner: false });
      return;
    }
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

  // 双排问号箱：每处两排(相隔 8 米)，每排 4~5 个横跨整条河道；激流段排布更密
  #buildBoxes() {
    this.boxes = [];
    this.cooling = []; // 正在重生的箱子
    if (this.classic) return;
    const R = RACE.finishS - RACE.startS;
    for (let s = RACE.startS + 75; s < RACE.finishS - 60;) {
      const k = COURSE.ultra ? 0 : (s - RACE.startS) / R;
      for (const row of [0, 8]) {
        const rs = s + row;
        const half = this.track.halfAt(rs) - 1.2;
        const n = (Math.floor(s / 7) + row) % 2 ? 4 : 5;
        // 大弯道：弯心内侧优先放箱子(奖励漂移切内线)，外侧让出一个位置
        const bend = this.track.curveAt(rs);
        const inner = Math.abs(bend) > 0.01 ? -Math.sign(bend) : 0;
        const lanes = [];
        for (let i = 0; i < n; i++) lanes.push((i / (n - 1) - 0.5) * 2 * half);
        if (inner) {
          lanes.sort((a, b) => a * inner - b * inner); // 外侧(乘 inner 后最小)在前
          lanes.shift();
          lanes.push(inner * (half - 0.2));
        }
        for (const l of lanes) this.boxes.push({ s: rs, l, respawn: 0, position: this.track.toWorld(rs, l) });
      }
      s += k > 0.55 && k < 0.85 ? RACE.boxSpacing * 0.6 : RACE.boxSpacing;
    }
  }

  wobble(duck, force) {
    if (duck.wobbleCooldown > 0) return;
    duck.spring.trigger(force);
    duck.wobbleCooldown = 0.18;
  }

  step(dt, time) {
    if (this.net) {
      this.net.step(dt, time);
      return;
    }
    this.track.updateZones(time);
    if (this.running) {
      this.elapsed += dt;
      this.#classicSkills(dt);
      for (const key in this.cooldowns) this.cooldowns[key] = Math.max(0, this.cooldowns[key] - dt);
      this.#aiTurbo(dt);
      this.#rubberBand(dt);
      for (const duck of this.ducks) {
        if (!duck.captive) this.#drive(duck, dt, time);
      }
      this.hazards.update(dt, time);
      this.#updateSwaps(dt);
      this.river.update(dt);
      this.#updateHooks(dt);
      this.#updateBaits(dt);
      this.#updateBombs(dt);
      this.#collide();
      this.#updateBoxes(dt);
      this.#updateSoaps(dt);
      this.#updateLink();
      this.#checkFinish();
      this.updateRanking();
      this.#watchLeader();
    }
    for (const duck of this.ducks) {
      duck.wobbleCooldown -= dt;
      duck.spring.update(dt);
      duck.spinT = Math.max(0, duck.spinT - dt);
      duck.immune = Math.max(0, duck.immune - dt);
      duck.shield = Math.max(0, duck.shield - dt);
      duck.dash = Math.max(0, duck.dash - dt);
      duck.size = damp(duck.size, duck.giant > 0 ? ITEMS.giant.scale : 1, 7, dt);
      if (duck.faceT > 0 && (duck.faceT -= dt) <= 0) duck.faceModel = null; // 恢复原造型
    }
    this.#sanitize();
    // 模拟只需要每只鸭的水平位置(涌浪判定用)；水面起伏、倾斜、朝向这些纯视觉量由渲染帧每帧只给镜头附近的鸭算一次
    for (const duck of this.ducks) this.track.toWorld(duck.s, duck.l, duck.position);
  }

  // 防 NaN/Infinity 污染：任何一只鸭的位置/速度/体型出现非法数值，立即回退到上一步的有效值(否则会经碰撞传染给全场、再把镜头永久锁死)
  #sanitize() {
    const maxS = this.track.length - 1;
    for (const d of this.ducks) {
      if (Number.isFinite(d.s) && Number.isFinite(d.l) && Number.isFinite(d.vs) && Number.isFinite(d.vl)) {
        d.goodS = d.s;
        d.goodL = d.l;
      } else {
        d.s = d.goodS ?? RACE.startS;
        d.l = d.goodL ?? 0;
        d.vs = Number.isFinite(d.vs) ? d.vs : 0;
        d.vl = 0;
        d.drift = 0;
        d.driftCharge = 0;
        d.stunt = 0;
        d.captive = false;
        d.lift = 0;
        d.frozen = 0;
      }
      if (d.s > maxS) d.s = maxS;
      if (!Number.isFinite(d.size)) d.size = 1;
      if (!Number.isFinite(d.boostMul)) d.boostMul = 1;
      if (!Number.isFinite(d.giant)) d.giant = 0;
      if (!Number.isFinite(d.lift)) d.lift = 0;
      if (!Number.isFinite(d.kick)) d.kick = 0;
      if (!Number.isFinite(d.nitro)) d.nitro = 0;
      if (!Number.isFinite(d.turbo)) d.turbo = 0;
      if (!Number.isFinite(d.waterY)) d.waterY = 0;
    }
  }

  #drive(duck, dt, time) {
    const half = this.track.halfAt(duck.s) - RACE.duckRadius;
    const zone = (duck.zone = this.track.zoneAt(duck.s, duck.l));
    for (const key of ['turbo', 'nitro', 'boost', 'rapid', 'giant', 'slow', 'stun', 'fenceT', 'frozen', 'bombCool', 'stuntCool', 'rescueCool']) duck[key] = Math.max(0, duck[key] - dt);
    duck.kick = Math.max(0, duck.kick - dt * 0.9);
    if (duck.rescue) {
      this.#hang(duck, dt);
      return;
    }
    this.#itemLogic(duck, dt);
    if (duck.giant <= 0 && duck.giantHits > 0) {
      if (duck.giantHits >= 2) this.events.push({ type: 'bowling', duck, count: duck.giantHits });
      duck.giantHits = 0;
    }
    if (duck.stunt > 0) {
      this.#fly(duck, dt);
      return;
    }
    if (duck.frozen > 0) {
      // 冰壶：失去转向，只顺着当前速度惯性直挺挺滑行
      duck.drift = 0;
      duck.vs *= Math.exp(-0.25 * dt);
      duck.vl *= Math.exp(-0.6 * dt);
      duck.s = clamp(duck.s + duck.vs * dt, 2, this.track.length - 4);
      duck.l += duck.vl * dt;
      if (Math.abs(duck.l) > half) {
        duck.l = Math.sign(duck.l) * half;
        duck.vl *= -0.4;
      }
      return;
    }

    // 中心水流快、岸边慢，再叠加每只鸭自己的节奏起伏；追赶系数只作用于基础速度，冲刺漂移照样叠乘
    let target = (duck.pace * (1.05 - 0.1 * (duck.l / half) ** 2) + Math.sin(time * 0.6 + duck.phase) * 0.8) * duck.catchup;
    // CP 搭子紧跟玩家
    if (duck.isPartner && !duck.finishRank) {
      target = Math.max(this.player.vs / Math.max(this.player.boostMul, 1), 8) + clamp((this.player.s + 0.6 - duck.s) * 1.2, -5, 9);
    }

    target *= this.river.speedMul; // 开闸泄洪

    // 涌浪推背：短暂顺流加速
    duck.surge = surgeAt(duck.position.x, duck.position.z, time);
    target *= 1 + 0.25 * duck.surge;

    if (zone?.type === 'rapid') duck.rapid = 0.9;
    // 各种加速取最大值，再缓动逼近：起步快、收尾柔
    let want = 1;
    if (duck.turbo > 0) want = SKILLS.turbo.multiplier;
    if (duck.nitro > 0) want = Math.max(want, ITEMS.nitro.multiplier);
    // 漂移喷射：加成随剩余时间线性衰减回基础速度
    const boostWant = duck.boost > 0 ? 1 + (duck.boostPower - 1) * Math.min(1, duck.boost / (duck.boostDur || 1)) : 1;
    if (duck.boost > 0) want = Math.max(want, boostWant);
    if (duck.rapid > 0) want = Math.max(want, 1.4);
    if (duck.giant > 0) want = Math.max(want, ITEMS.giant.multiplier);
    if (this.linked && (duck.isPlayer || duck.isPartner)) want *= COUPLE.multiplier;
    const boostOnly = duck.boost > 0 && want === boostWant;
    duck.boostMul = damp(duck.boostMul, want, boostOnly ? 14 : want > duck.boostMul ? 7 : 2.2, dt);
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
    // 弯道外侧减速区：高速没漂移就被甩到弯外，贴着外岸跑要吃减速(人机同样适用，漂移中不受影响)
    if (!duck.drift && !armored && duck.vs > 11) {
      const bend = this.track.curveAt(duck.s);
      const outer = (duck.l * Math.sign(bend)) / half;
      if (Math.abs(bend) > 0.008 && outer > 0.45) target *= 1 - (1 - HANDLING.outerSlow) * smoothstep(outer, 0.45, 0.9);
    }
    if (duck.slow > 0) target *= 0.55;
    if (duck.spinT > 0) target *= 0.4;
    if (duck.finishRank) target = Math.max(0, Math.min(6, (this.track.length - 8 - duck.s) * 0.2));

    // 紫色残留区黏液减速：巨无霸/腾空免疫；进入迅速陷入，驶出后约 0.35 s 平滑恢复
    const mired = duck.giant <= 0 && duck.shield <= 0 && duck.lift <= 0.05 && duck.hop <= 0 && !duck.finishRank && this.hazards.inSlime(duck);
    duck.slimeK = mired ? damp(duck.slimeK, 1, 12, dt) : damp(duck.slimeK, 0, 12, dt); // 约 0.25 s 过渡
    if (duck.slimeK < 0.01) duck.slimeK = 0;
    target *= 1 - MONSTER.slimeSlow * duck.slimeK;
    duck.vs = damp(duck.vs, target, 4, dt);

    if (duck.isPlayer && !duck.finishRank && !this.nature) this.#steerPlayer(duck, dt);
    else if (duck.isPartner && !duck.finishRank) {
      const side = this.player.l > 0 ? -2.1 : 2.1;
      duck.vl = damp(duck.vl, clamp((this.player.l + side - duck.l) * 2.2, -6, 6), 5, dt);
    } else {
      duck.vl += Math.sin(time * 0.9 + duck.phase * 3) * 1.4 * dt;
      duck.vl *= Math.exp(-1.4 * dt);
      // 人机也会被离心力轻微甩出，但没有玩家那么夸张
      duck.vl += this.#outward(duck) * 0.22 * 1.4 * dt;
    }

    duck.s = clamp(duck.s + duck.vs * dt, 2, this.track.length - 4);
    duck.l += duck.vl * dt;

    // 护栏：柔和回弹。回弹速度有下限，顶着墙按方向键也不会粘住
    const limit = this.track.halfAt(duck.s) - RACE.duckRadius * Math.min(duck.size, 1.7) * 0.85; // 碰撞半径缩 15%，视觉上贴到岸才算撞
    if (Math.abs(duck.l) > limit) {
      const side = Math.sign(duck.l);
      // 漂移或被撞得太猛：翻出护栏
      const impact = duck.vl * side;
      if (((duck.drift && impact > RESCUE.driftInto) || (duck.spinT > 0 && impact > RESCUE.knockInto)) && this.#startRescue(duck, side)) return;
      if (duck.drift) {
        // 漂移撞墙：立刻中断漂移、蓄力清零(蓝/橙/紫火熄灭)并轻微减速，防止蹭墙攒超级加速
        duck.drift = 0;
        duck.driftCharge = 0;
        duck.vs *= 0.92;
        duck.vl = -side * 1.5;
        this.wobble(duck, 2.4);
        this.events.push({ type: 'driftBreak', duck });
      }
      if (duck.boost > 0) {
        // 喷射中撞岸：立刻终止喷射，速度回到正常巡航
        duck.vs /= Math.max(1, duck.boostMul);
        duck.boost = 0;
        duck.boostMul = 1;
        duck.kick = 0;
      }
      duck.l = side * limit;
      const into = duck.vl * side;
      if (into > 2) this.wobble(duck, 2.2);
      // 高速撞上护栏：火花 + 轻微减速(巨无霸直接撞开，不减速)
      if (into > HANDLING.fenceSparkSpeed && duck.fenceT <= 0 && duck.giant <= 0 && !duck.drift) {
        duck.fenceT = 0.45;
        duck.vs *= HANDLING.fenceSlow;
        duck.boostMul = Math.max(1, duck.boostMul - 0.12);
        this.events.push({ type: 'fence', duck, position: duck.position.clone(), side });
      }
      if (into > 0) duck.vl = duck.drift ? 0 : -side * clamp(into * 0.5, 0.6, 3.5);
    }
    this.#checkRamp(duck);
  }

  // 道具释放：放在 #drive 开头，漂移等分支提前 return 也不会漏掉
  #itemLogic(duck, dt) {
    if (duck.item && !duck.finishRank && !duck.captive) {
      duck.itemRoll = Math.max(0, duck.itemRoll - dt);
      if (duck.isPlayer && !this.nature) {
        // 自动技能托管：持有道具且正常竞速时，缓冲 0.4 s 后自动释放并清空道具槽
        if (this.#auto(duck)) {
          if (!duck.autoArmed) {
            duck.autoArmed = true;
            duck.itemTimer = 0.4;
          }
          if ((duck.itemTimer -= dt) <= 0 && duck.itemRoll <= 0 && this.#useItem(duck) === null && duck.item && ++duck.autoFail >= 3) {
            // 目标一直找不到(换位/抓钩等)：自动模式下也要清空道具槽，不让技能卡在手里
            duck.item = null;
            duck.autoFail = 0;
          }
        } else duck.autoArmed = false;
      } else if ((duck.itemTimer -= dt) <= 0) this.#useItem(duck);
    } else if (!duck.item) {
      duck.autoArmed = false;
      duck.autoFail = 0;
    }
  }

  // 按名次与到第 1 名的距离决定基础速度系数
  #rubberBand(dt) {
    const { leaderFactors, deadZone, fullGap, maxFactor, smoothing, playerReach, leaderBrake } = RUBBER_BAND;
    const order = this.ranking.filter((d) => !d.finishRank);
    if (!order.length) return;
    const front = order[0].s;
    order.forEach((duck, i) => {
      duck.rank = this.finishCount + i + 1;
      // 已有鸭冲线时，名次靠后者不再算领跑
      const leading = leaderFactors[duck.rank - 1];
      let want = leading ?? 1 + (maxFactor - 1) * smoothstep(front - duck.s, deadZone, fullGap);
      // 玩家被甩开太远时，前排集团收一点速，保证领跑者始终在追得上的范围内
      if (!this.nature && !duck.isPlayer && duck.rank <= 10) want -= leaderBrake * smoothstep(front - this.player.s, playerReach, playerReach * 2.6);
      duck.catchup = damp(duck.catchup, want, smoothing, dt);
    });
  }

  // 离心力：弯越急、跑得越快，越往弯外(+l 为右侧，曲率为正表示左转)甩，返回横向速度偏置(米/秒)
  #outward(duck) {
    const curve = this.track.curveAt(duck.s);
    return curve * duck.vs * HANDLING.centrifugal * 12.5;
  }

  #steerPlayer(duck, dt) {
    const { axis, target: drag, drift, swipe, steer } = this.input;
    const dir = axis || swipe;

    if (drift && !duck.drift && dir && duck.spinT <= 0 && duck.stun <= 0) {
      duck.drift = dir;
      duck.driftCharge = 0;
    }
    if (duck.drift) {
      if (!drift || duck.spinT > 0 || duck.stun > 0) {
        // 松开漂移键：按蓄力段位获得小喷(打转/被震中断则作废)
        if (duck.spinT <= 0 && duck.stun <= 0 && duck.driftCharge >= DRIFT.charge) {
          const level = duck.driftCharge >= DRIFT.charge3 ? 3 : duck.driftCharge >= DRIFT.charge2 ? 2 : 1;
          duck.boost = duck.boostDur = [0, DRIFT.boost, DRIFT.boost2, DRIFT.boost3][level];
          duck.boostPower = [0, DRIFT.multiplier, DRIFT.multiplier2, DRIFT.multiplier3][level];
          duck.kick = [0, 1, 1.4, 1.9][level];
          duck.dash = 0.35;
          this.wobble(duck, 2.8);
          this.events.push({ type: 'miniBoost', duck, level });
          this.#quip(duck, 'boost');
        }
        duck.drift = 0;
        duck.driftCharge = 0;
      } else {
        duck.driftCharge += dt;
        // 方向锁定、转向灵敏：顺打加大弧线，反打收窄；不受离心力影响
        const steer = dir === duck.drift ? 1 : dir === -duck.drift ? 0.3 : 0.7;
        // 转向角速度较旧版降 35%，再用平滑阻尼 + 侧滑角上限(vl ≤ vs·tan(maxSlip))，轻微操作不会漂过头撞岸
        // 顺着弯心方向漂(切内线)抓地更强：侧滑上限与转向都有加成；弯外仍残留一点离心力
        const bend = this.track.curveAt(duck.s);
        const inward = Math.abs(bend) > 0.004 && -Math.sign(bend) === duck.drift ? DRIFT.grip : 1;
        const slip = Math.min(DRIFT.steer * steer * inward, Math.max(2, duck.vs) * Math.tan(DRIFT.maxSlip) * inward);
        // 同向切内线：不但去掉外甩，还额外向弯心引导(抓地咬弯)；反向/直道只留一点残余离心力
        const pull = inward > 1 ? -DRIFT.guide : DRIFT.residual;
        duck.vl = damp(duck.vl, duck.drift * slip + this.#outward(duck) * pull, DRIFT.damp, dt);
        return;
      }
    }

    // 普通转向：急弯里转向力被削弱，再叠加离心力外甩
    const loss = HANDLING.bendSteerLoss * smoothstep(Math.abs(this.track.curveAt(duck.s)), HANDLING.bendCurve, 0.03);
    const steerSpeed = STEER_SPEED * (1 - loss);
    const bias = this.#outward(duck);
    let wanted = null;
    if (axis) wanted = axis * steerSpeed + bias;
    else if (steer) wanted = steer * steerSpeed + bias;
    else if (drag !== null) wanted = clamp((drag - duck.l) * 7, -steerSpeed * 1.4, steerSpeed * 1.4) + bias;
    if (wanted !== null && duck.spinT <= 0) duck.vl = damp(duck.vl, wanted, 9, dt);
    else duck.vl = damp(duck.vl, duck.isPlayer ? bias : bias + Math.sin(time * 0.45 + duck.phase * 3) * 0.9, 3.5, dt); // 人机各自缓慢横向游移，不抱团
  }

  // 空间哈希网格(s,l)：每只鸭只和相邻 3x3 格里的鸭检测，代替全量两两遍历
  #collide() {
    const list = this.ducks;
    const cell = RACE.duckRadius * 2 * 2.2 * 1.01; // ≥ 两只最大鸭(缩放上限 2.2)的接触距离
    const grid = (this.gridHead ??= new Int32Array(1024)); // 哈希桶(桶内混入别格的鸭无妨，后面按真实距离判定)
    grid.fill(-1);
    if (!this.gridNext || this.gridNext.length < list.length) {
      this.gridNext = new Int32Array(list.length);
      this.gridX = new Int32Array(list.length);
      this.gridY = new Int32Array(list.length);
    }
    const next = this.gridNext;
    const cx = this.gridX;
    const cy = this.gridY;
    for (let i = 0; i < list.length; i++) {
      const d = list[i];
      cx[i] = Math.floor(d.s / cell);
      cy[i] = Math.floor(d.l / cell);
      const key = ((cx[i] * 73856093) ^ (cy[i] * 19349663)) & 1023;
      next[i] = grid[key];
      grid[key] = i;
    }
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let gx = cx[i] - 1; gx <= cx[i] + 1; gx++) {
        for (let gy = cy[i] - 1; gy <= cy[i] + 1; gy++) {
          for (let j = grid[((gx * 73856093) ^ (gy * 19349663)) & 1023]; j !== -1; j = next[j]) {
            if (j > i && cx[j] === gx && cy[j] === gy) this.#collidePair(a, list[j]);
          }
        }
      }
    }
  }

  #collidePair(a, b) {
    const ds = b.s - a.s;
    const dl = b.l - a.l;
    if (a.captive || b.captive || a.rescue || b.rescue || a.hop > 0 || b.hop > 0 || a.stunt > 0 || b.stunt > 0) return;
    const reach = RACE.duckRadius * (Math.min(a.size, 2.2) + Math.min(b.size, 2.2));
    const d2 = ds * ds + dl * dl;
    if (!(d2 < reach * reach) || !(d2 >= 1e-6)) return; // 写成取反形式：NaN 也会在这里被挡掉
    const d = Math.sqrt(d2);
    const ns = ds / d;
    const nl = dl / d;
    // 击鼓传花：携带者碰到别的鸭，炸弹转移给对方(0.4 s 传染冷却防回弹)
    if (a.bomb > 0 && b.bomb <= 0 && a.bombCool <= 0 && !b.finishRank) this.#passBomb(a, b);
    else if (b.bomb > 0 && a.bomb <= 0 && b.bombCool <= 0 && !a.finishRank) this.#passBomb(b, a);
    if (!((a.isPlayer && b.isPartner) || (a.isPartner && b.isPlayer))) {
      this.#boostHit(a);
      this.#boostHit(b);
    }
    const mass = (duck) => (duck.giant > 0 ? 0.05 : duck.nitro > 0 ? 0.05 : duck.turbo > 0 ? 0.35 : duck.isPlayer && !this.nature ? 0.55 : 1); // 质量倒数
    const ia = mass(a);
    const ib = mass(b);
    // 柔和弹性分离：只修正一部分重叠，且单步位移封顶，不再一帧内硬拽开
    const push = Math.min((reach - d) * SOFT_PUSH, MAX_PUSH) / (ia + ib);
    const half = this.track.halfAt((a.s + b.s) / 2) - RACE.duckRadius;
    a.s -= ns * push * ia;
    b.s += ns * push * ib;
    a.l = clamp(a.l - nl * push * ia, -half, half);
    b.l = clamp(b.l + nl * push * ib, -half, half);

    const closing = (a.vs - b.vs) * ns + (a.vl - b.vl) * nl;
    const couple = (a.isPlayer && b.isPartner) || (a.isPartner && b.isPlayer);
    if (!couple && this.#tryCrash(a, b, ns, nl, closing)) return;
    if (closing <= 0) return;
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

  // 喷射加速中撞到别的鸭子：剩余加成削掉 60%(0.4 s 内只算一次)
  #boostHit(duck) {
    if (duck.boost <= 0 || this.elapsed - duck.boostHitT < 0.4) return;
    duck.boostHitT = this.elapsed;
    const keep = 1 - DRIFT.hitCut;
    duck.boost *= keep;
    duck.boostMul = 1 + (duck.boostMul - 1) * keep;
    duck.kick *= keep;
  }

  #canSpin(duck) {
    return duck.spinT <= 0 && duck.immune <= 0 && duck.shield <= 0 && !duck.finishRank && duck.giant <= 0 && duck.nitro <= 0 && !duck.captive && !duck.rescue && duck.hop <= 0 && duck.stunt <= 0;
  }

  // 决定这次接触是否要打转。返回 true 表示已处理
  #tryCrash(a, b, ns, nl, closing) {
    // 巨无霸 / 氮气：只有对方打转，自己不受影响
    for (const [hero, other, dir] of [[a, b, 1], [b, a, -1]]) {
      const heroPower = hero.giant > 0 ? 'giant' : hero.nitro > 0 ? 'nitro' : null;
      if (!heroPower || !this.#canSpin(other)) continue;
      if (heroPower === 'nitro' && closing <= 1) continue;
      const side = this.#sideFor(other, nl * dir);
      if (heroPower === 'giant') {
        // 巨无霸冲撞：直接把对方高高撞飞
        other.frozen = 0;
        other.vl = side * 8.5;
        other.vs = Math.max(other.vs, hero.vs) + 4;
        if (this.#launch(other, 1.25, 4.2, 'fling')) {
          hero.giantHits++;
          other.immune = 1.6;
          this.recordHarm(other, hero);
        }
      } else {
        // 氮气冲刺：直接把对方狠狠撞飞弹开
        other.frozen = 0;
        other.vl = side * 9;
        other.vs = Math.max(other.vs, hero.vs * 0.8) + 6;
        if (this.#launch(other, 1.0, 2.8, 'fling')) {
          other.immune = 1.2;
          this.recordHarm(other, hero);
          hero.giantHits++;
        }
      }
      this.#quip(other, heroPower === 'giant' ? 'flung' : 'crash');
      if (heroPower === 'giant') this.#quip(hero, 'giant');
      this.events.push({ type: 'crash', position: other.position.clone(), player: a.isPlayer || b.isPlayer });
      return true;
    }
    // 涡轮冲刺撞击：双方一起转、弹开
    if (!((a.turbo > 0 || b.turbo > 0) && closing > 1 && this.#canSpin(a) && this.#canSpin(b))) return false;
    const side = this.#sideFor(b, nl);
    const half = this.track.halfAt(a.s) - RACE.duckRadius;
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
    let side = Math.abs(nl) > 0.15 ? Math.sign(nl) : random() < 0.5 ? -1 : 1;
    if (Math.abs(duck.l + side) > this.track.halfAt(duck.s) - RACE.duckRadius) side = -side;
    return side;
  }

  #spin(duck, duration, turns, dir, face, faceTime = SPIN.faceTime) {
    duck.boost = 0; // 被撞得打转：喷射加成作废
    duck.spinT = duck.spinDur = duration;
    duck.spinTurns = turns;
    duck.spinDir = dir;
    duck.immune = Math.max(SPIN.immunity, duration + 1);
    duck.drift = 0;
    const faces = ['derpy', 'cry'].filter((m) => m !== duck.model);
    this.#face(duck, face ?? faces[Math.floor(random() * faces.length)], faceTime);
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

  // 偶尔让玩家附近的一只人机鸭开冲刺；纯自然观赛则在全场均匀抽(人越多抽得越勤)
  #aiTurbo(dt) {
    if ((this.aiTurboTimer -= dt) > 0) return;
    this.aiTurboTimer = (1.8 + random() * 2.4) / (this.nature ? Math.max(1, this.ducks.length / 40) : 1);
    const near = this.ducks.filter((d) => {
      const ahead = d.s - this.player.s;
      return (!d.isPlayer || this.nature) && !d.isPartner && !d.finishRank && d.turbo <= 0 && d.spinT <= 0 && (this.nature || (ahead > -36 && ahead < 44));
    });
    if (near.length) {
      const duck = near[Math.floor(random() * near.length)];
      duck.turbo = SKILLS.turbo.duration;
      duck.dash = 0.35;
    }
  }

  #checkFinish() {
    if (!this.sprintAnnounced && this.player.s >= RACE.finishS - RACE.sprintBanner) {
      this.sprintAnnounced = true;
      this.events.push({ type: 'sprint' });
    }
    const crossed = this.ducks.filter((d) => !d.finishRank && d.s >= RACE.finishS).sort((a, b) => b.s - a.s);
    for (const duck of crossed) {
      duck.finishRank = ++this.finishCount;
      duck.turbo = duck.nitro = duck.boost = duck.giant = duck.drift = duck.hop = duck.lift = duck.flip = 0;
      duck.frozen = duck.bomb = duck.stunt = 0;
      duck.item = null;
      duck.rescue = null;
      this.wobble(duck, 2.5);
      if (duck.isPlayer) this.events.push({ type: 'playerFinish', rank: duck.finishRank, time: this.elapsed });
    }
  }

  // 终点前 100 米领头羊易主：吃瓜导播的高光事件
  #watchLeader() {
    const leader = this.ranking[0];
    if (leader === this.leader) return;
    const prev = this.leader;
    this.leader = leader;
    if (prev && !prev.finishRank && !leader.finishRank && leader.s > RACE.finishS - 100 && this.elapsed - this.lastOvertake > 2.5) {
      this.lastOvertake = this.elapsed;
      this.events.push({ type: 'lastOvertake', duck: leader, from: prev });
    }
  }

  updateRanking() {
    this.ranking.sort((a, b) => {
      if (a.finishRank || b.finishRank) return (a.finishRank || 1e9) - (b.finishRank || 1e9);
      return b.s - a.s;
    });
  }

  rankOf(duck) {
    if (this.net) return duck.rank;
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

  // 箱子按 s 升序排列：每只鸭二分查找自己身边的箱子，几十万米的赛道也只查几个；重生计时只处理“冷却中”的箱子
  #updateBoxes(dt) {
    const cooling = this.cooling;
    for (let i = cooling.length - 1; i >= 0; i--) {
      const box = cooling[i];
      box.respawn -= dt;
      if (box.respawn <= 0) {
        box.respawn = 0;
        cooling[i] = cooling[cooling.length - 1];
        cooling.pop();
      }
    }
    const boxes = this.boxes;
    for (const duck of this.ducks) {
      if (duck.finishRank || duck.captive || duck.rescue || duck.hop > 0) continue;
      const reach = 0.45 + RACE.duckRadius * duck.size;
      let lo = 0;
      let hi = boxes.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (boxes[mid].s < duck.s - reach) lo = mid + 1;
        else hi = mid;
      }
      for (let b = lo; b < boxes.length && boxes[b].s <= duck.s + reach; b++) {
        const box = boxes[b];
        if (box.respawn > 0 || Math.abs(duck.l - box.l) > reach) continue;
        box.respawn = BOX_RESPAWN;
        cooling.push(box);
        this.events.push({ type: 'box', position: box.position.clone(), duck });
        // 手动模式：手里还有没放的道具时，撞到新箱子直接用新道具覆盖旧的(旧的不会被释放)
        const replace = duck.item && duck.isPlayer && !this.#auto(duck);
        if (replace) {
          this.events.push({ type: 'itemReplace', from: duck.item });
          duck.item = null;
        }
        if (!duck.item) {
          duck.item = this.#rollItem(duck);
          duck.itemRoll = ROULETTE;
          // 自动释放：拿到后 0.5~1.5 秒内触发
          duck.itemTimer = this.#auto(duck) ? 0.5 + random() : 0.6 + random() * 2.4;
        }
        break;
      }
    }
  }

  // 经典竞速：每隔 skillInterval 秒，为所有「手里没技能」的鸭子随机刷新 1 个技能
  #classicSkills(dt) {
    if (!this.classic) return;
    this.skillTimer -= dt;
    if (this.skillTimer > 0) return;
    this.skillTimer += CLASSIC.skillInterval;
    for (const duck of this.ducks) {
      if (duck.finishRank || duck.captive || duck.item) continue;
      duck.item = this.#rollItem(duck);
      duck.itemRoll = ROULETTE;
      duck.itemTimer = this.#auto(duck) ? 0.5 + random() : 0.6 + random() * 2.4;
      if (duck.isPlayer) this.events.push({ type: 'skillGrant', duck });
    }
  }

  // 名次越靠后，乾坤换位 / 巨无霸 / 全屏墨汁的权重越高；领跑者更常拿到肥皂和冲击波
  #rollItem(duck) {
    const behind = (duck.rank - 1) / (this.ducks.length - 1);
    const lead = 1 - behind;
    const auto = this.nature;
    const weights = {
      nitro: 1, zap: 1,
      shield: 0.5 + 0.5 * lead,
      soap: 0.8 + 0.6 * lead,
      shockwave: 0.6 + 0.6 * lead,
      giant: 0.35 + 1.9 * behind,
      ink: 0.3 + 1.6 * behind,
      bomb: 0.8,
      freeze: 0.7,
      bait: 0.2 + 1.3 * behind,
      hook: 0.6 + 0.5 * behind,
      swap: SWAP.weight + SWAP.rankBonus * behind
    };
    // 经典竞速：排名靠后时略微提高「巨无霸」与「位置互换」的权重
    if (this.classic) {
      weights.giant *= 1 + CLASSIC.giantBonus * behind;
      weights.swap *= 1 + CLASSIC.swapBonus * behind;
    }
    // 自动场：前 3 名约 10% 开出乾坤换位(并会和后排互换)，其余名次按原权重
    if (auto && duck.rank <= 3) {
      delete weights.swap;
      if (random() < 0.1) return 'swap';
    }
    return weighted(weights);
  }

  usePlayerItem() {
    if (this.net) return this.net.useItem();
    const p = this.player;
    if (!this.running || p.finishRank || p.captive || p.rescue || !p.item || p.itemRoll > 0) return null;
    return this.#useItem(p);
  }

  #useItem(duck) {
    const key = duck.item;
    let aim = null;
    if (key === 'bomb' || key === 'hook' || key === 'bait') {
      aim = this.#pickTarget(duck, key);
      if (!aim) {
        // 没有合适目标：道具保留，稍后再试
        duck.itemTimer = duck.isPlayer ? 0.5 : 1;
        if (duck.isPlayer) this.events.push({ type: 'noTarget', key });
        return null;
      }
    }
    if (key === 'swap') {
      const target = this.#pickSwapTarget(duck);
      if (!target) {
        // 冷却中或没有合适目标：道具保留，稍后再试
        duck.itemTimer = duck.isPlayer ? 0.5 : 1;
        if (duck.isPlayer) this.events.push({ type: 'swapBlocked' });
        return null;
      }
      this.swaps.push({ a: duck, b: target, t: 0 });
      this.events.push({ type: 'swapStart', a: duck, b: target });
    }
    duck.item = null;
    if (key === 'shield') {
      duck.shield = ITEMS.shield.duration;
      duck.slow = duck.frozen = 0;
      this.wobble(duck, 2);
    } else if (key === 'giant') {
      duck.giant = ITEMS.giant.duration;
      duck.giantHits = 0;
      duck.frozen = 0;
      duck.captive = false;
      duck.spinT = 0;
      this.wobble(duck, 3);
      this.#quip(duck, 'giant');
    } else if (key === 'nitro') {
      duck.nitro = ITEMS.nitro.duration;
      duck.dash = 0.35;
      duck.vs += 9; // 瞬间爆发
      duck.kick = 1;
      this.#quip(duck, 'boost');
    } else if (key === 'ink') {
      this.#useInk(duck);
    } else if (key === 'shockwave') {
      this.#useShockwave(duck);
    } else if (key === 'soap') {
      const l = clamp(duck.l, -this.track.halfAt(duck.s) + 0.8, this.track.halfAt(duck.s) - 0.8);
      const s = duck.s - 4.5;
      this.soaps.push({ s, l, owner: duck, age: 0, from: duck.position.clone(), position: duck.position.clone() });
    } else if (key === 'bomb') {
      aim.bomb = ITEMS.bomb.fuse;
      aim.bombFrom = duck;
      aim.bombCool = ITEMS.bomb.cool;
      this.recordHarm(aim, duck);
      this.#quip(aim, 'zap');
      this.events.push({ type: 'bombThrow', from: duck, target: aim });
    } else if (key === 'freeze') {
      const frozen = [];
      for (const d of this.ducks) {
        if (d === duck || d.finishRank || d.giant > 0 || d.shield > 0 || d.captive || d.stunt > 0 || this.#friend(duck, d)) continue;
        if (Math.hypot(d.s - duck.s, d.l - duck.l) > ITEMS.freeze.radius) continue;
        d.frozen = ITEMS.freeze.duration;
        d.turbo = d.nitro = d.boost = d.kick = 0;
        d.drift = d.driftCharge = 0;
        d.wobbleCooldown = 0;
        this.wobble(d, 3);
        this.recordHarm(d, duck);
        frozen.push(d);
      }
      this.events.push({ type: 'freeze', from: duck, targets: frozen, radius: ITEMS.freeze.radius });
    } else if (key === 'bait') {
      this.baits.push({ owner: duck, target: aim, t: ITEMS.bait.delay });
      this.events.push({ type: 'baitDrop', from: duck, target: aim });
    } else if (key === 'hook') {
      this.hooks.push({ from: duck, target: aim, t: 0 });
      duck.vs += 5;
      aim.vs = Math.max(0, aim.vs - 6);
      aim.slow = Math.max(aim.slow, 1.2);
      aim.turbo = aim.boost = 0;
      aim.wobbleCooldown = 0;
      this.wobble(aim, 3.5);
      this.recordHarm(aim, duck);
      this.#quip(aim, 'zap');
      this.events.push({ type: 'hook', from: duck, target: aim });
    } else if (key === 'zap') {
      const targets = this.ducks
        .filter((d) => d !== duck && !d.finishRank && d.giant <= 0 && d.shield <= 0 && d.s > duck.s && d.s - duck.s < ITEMS.zap.range)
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
        this.recordHarm(target, duck);
      }
      this.events.push({ type: 'zap', from: duck, targets });
    }
    this.events.push({ type: 'item', duck, key });
    return key;
  }

  // 整蛊墨汁弹：自己在前三 → 打最近的前/后对手；否则打前三名里最近的一只
  #useInk(duck) {
    const rivals = this.ranking.filter((d) => d !== duck && !d.finishRank && !d.captive && d.shield <= 0 && !((duck.isPlayer && d.isPartner) || (duck.isPartner && d.isPlayer)));
    const near = (d) => Math.hypot(d.s - duck.s, d.l - duck.l);
    const pool = duck.rank <= ITEMS.ink.rank ? rivals.filter((d) => Math.abs(d.s - duck.s) < 100) : rivals.filter((d) => d.rank <= ITEMS.ink.rank);
    const target = pool.sort((a, b) => near(a) - near(b))[0];
    if (!target) {
      this.events.push({ type: 'inkMiss', from: duck });
      return;
    }
    // 主目标之外，周围/前方最多再有 3 只一起中招
    const extras = rivals.filter((d) => d !== target && near(d) < 16).sort((x, y) => near(x) - near(y)).slice(0, 3);
    const targets = [target, ...extras];
    for (const t of targets) {
      // AI 被打中：糊一脸看不清，减速并斗鸡眼；玩家被打中的是屏幕上的墨团
      if ((!t.isPlayer || this.nature) && t.giant <= 0) {
        t.slow = Math.max(t.slow, 1.6);
        t.turbo = t.boost = 0;
        this.#face(t, 'derpy', 2);
        this.wobble(t, 3.5);
      }
      this.#quip(t, 'inked');
      this.recordHarm(t, duck);
    }
    this.events.push({ type: 'ink', from: duck, target, targets });
  }

  // 震荡冲击波：以自己为中心震开范围内所有鸭，打断它们的加速与漂移
  #useShockwave(duck) {
    const { radius, push, stun } = ITEMS.shockwave;
    let hits = 0;
    for (const d of this.ducks) {
      if (d === duck || d.finishRank || d.giant > 0 || d.shield > 0 || d.captive || (duck.isPlayer && d.isPartner) || (duck.isPartner && d.isPlayer)) continue;
      const ds = d.s - duck.s;
      const dl = d.l - duck.l;
      const dist = Math.hypot(ds, dl);
      if (dist > radius) continue;
      const k = push * (1 - 0.45 * (dist / radius));
      d.vs += (ds / (dist || 1)) * k * 0.7;
      d.vl += (dl / (dist || 1) || (random() < 0.5 ? -1 : 1)) * k * 1.1;
      d.turbo = d.nitro = d.boost = d.kick = 0;
      d.boostMul = Math.min(d.boostMul, 1);
      d.drift = 0;
      d.driftCharge = 0;
      d.stun = stun;
      d.wobbleCooldown = 0;
      this.wobble(d, 3.8);
      this.recordHarm(d, duck);
      if (this.#launch(d, 1.25, 3.6, 'blast')) d.immune = Math.max(d.immune, 1);
      hits++;
    }
    this.wobble(duck, 2.5);
    this.events.push({ type: 'shockwave', from: duck, hits, radius });
  }

  // 乾坤换位的目标：落后时抢前排，领先时和附近名次互换
  #pickSwapTarget(user) {
    const order = this.ranking.filter((d) => !d.finishRank);
    const index = order.indexOf(user);
    if (index < 0 || user.captive) return null;
    // 刚换过位的鸭子有 SWAP.protect 秒保护，不会被连续换(只作用于目标鸭，与使用者的道具栏无关)
    const usable = (d) => d !== user && !d.captive && d.immune <= 0 && d.shield <= 0 && !this.swaps.some((s) => s.a === d || s.b === d) &&
      !((user.isPlayer && d.isPartner) || (user.isPartner && d.isPlayer));
    const rank = user.rank;
    // 自动场里前 3 名发动换位：只和后 20 名互换(大冤种节目效果)
    if (this.nature && rank <= 3) {
      const back = order.filter((d) => usable(d) && d.rank > this.ducks.length - 20);
      return back.length ? back[Math.floor(random() * back.length)] : null;
    }
    const pool = order.filter((d) => {
      if (!usable(d)) return false;
      if (rank > SWAP.protectedRank) return d.rank <= SWAP.topTargets && d.rank < rank;
      return Math.abs(d.rank - rank) <= SWAP.window;
    });
    return pool.length ? pool[Math.floor(random() * pool.length)] : null;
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
      const oldRank = this.ranking.indexOf(a) + 1;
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
      const newRank = this.ranking.indexOf(a) + 1;
      // 前 3 名反向换到后 20 名：弹“天选大冤种”播报
      if (oldRank <= 3 && newRank > this.ducks.length - 20) this.events.push({ type: 'victim', duck: a, from: oldRank, to: newRank });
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
        this.#spin(hit, ITEMS.soap.spin, 1, random() < 0.5 ? -1 : 1, 'cry', ITEMS.soap.face);
        hit.turbo = hit.boost = 0;
        hit.slow = ITEMS.soap.slow;
        this.#quip(hit, 'soap');
        this.recordHarm(hit, soap.owner);
        this.events.push({ type: 'crash', position: hit.position.clone(), player: hit.isPlayer });
      }
      if (hit || soap.age > ITEMS.soap.life) this.soaps.splice(i, 1);
    }
  }

  /* ---------------- 技能 ---------------- */

  #ready(key) {
    return this.running && this.cooldowns[key] <= 0 && !this.player.finishRank && !this.player.rescue;
  }

  // 技能满冷却：大乱斗(单机与联机)更短
  cooldownMax(key) {
    if (this.net) return key === 'turbo' ? this.net.rules.turboCooldown : this.net.rules.shockCooldown;
    return SKILLS[key].cooldown * (this.classic ? 1 : BRAWL_COOLDOWN);
  }

  useTurbo() {
    if (this.net) return this.net.turbo();
    if (!this.#ready('turbo')) return false;
    const p = this.player;
    this.cooldowns.turbo = this.cooldownMax('turbo');
    p.turbo = SKILLS.turbo.duration;
    p.dash = 0.35;
    this.wobble(p, 2);
    return true;
  }

  // 环形水波弹开周围的鸭。返回命中数，不可用时返回 -1
  useShock() {
    if (this.net) return this.net.shock();
    if (!this.#ready('shock')) return -1;
    const p = this.player;
    this.cooldowns.shock = this.cooldownMax('shock');
    const { radius, push } = SKILLS.shock;
    let hits = 0;
    for (const d of this.ducks) {
      if (d === p || d.isPartner || d.finishRank || d.giant > 0 || d.shield > 0) continue;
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
      if (this.#launch(d, 1.0, 2.4, 'blast')) d.immune = Math.max(d.immune, 0.8);
      hits++;
    }
    this.wobble(p, 2);
    this.events.push({ type: 'shock', hits, position: p.position.clone() });
    return hits;
  }

  // 视觉姿态：focusS 不为空时，只处理 focusS ± range 以内的鸭(其余在雾里，不会被画出来)
  updateTransforms(time, dt, focusS = null, range = 140) {
    const forward = 0.65;
    const side = 0.45;
    for (const duck of this.ducks) {
      if (focusS !== null && Math.abs(duck.s - focusS) > range) continue;
      // 人机的视觉坐标独立于物理坐标：指数平滑跟随，碰撞分离/帧时间抖动不会直接显示成抽搐
      let vs = duck.s;
      let vl = duck.l;
      {
        if (duck.visS === undefined || !dt || Math.abs(duck.visS - duck.s) > 4 || Math.abs(duck.visL - duck.l) > 4) {
          duck.visS = duck.s;
          duck.visL = duck.l;
        } else {
          // 主角：s 几乎不加延迟；横向带死区，贴身推挤的高频微颤被滤掉
          const me = duck.isPlayer;
          const ks = 1 - Math.exp(-(me ? 45 : 22) * dt);
          const errL = duck.l - duck.visL;
          const kl = 1 - Math.exp(-(me ? (Math.abs(errL) < 0.07 ? 6 : 20) : 14) * dt);
          duck.visS += (duck.s - duck.visS) * ks;
          duck.visL += errL * kl;
        }
        vs = duck.visS;
        vl = duck.visL;
      }
      // 联机近景的弹性推挤只偏移画面位置(见 net/separate.js)
      vs += duck.pushS || 0;
      vl += duck.pushL || 0;
      const hang = duck.rescue;
      if (hang) vl += hang.side * RESCUE.over * (1 - 0.85 * Math.min(1, hang.progress));
      const p = this.track.toWorld(vs, vl, duck.position);
      const heading = this.track.headingAt(vs);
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
      // 水面随波浮动：波高之外再叠一层细腻的上下起伏
      p.y = duck.waterY - RACE.draft * duck.size * RACE.visualScale + duck.lift + Math.sin(time * 2.7 + duck.phase) * 0.035 * duck.size;

      // 漂移时车头明显甩向弯心
      const turn = duck.drift ? duck.drift * 0.88 : clamp(duck.vl * 0.06, -0.45, 0.45);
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
      duck.roll = Math.atan(duck.slopeS) * 1.0 + duck.lean + Math.sin(time * 2.1 + duck.phase) * 0.065 + whirl;
      const pushing = clamp((duck.boostMul - 1) / 0.7, 0, 1);
      duck.pitch = -Math.atan(duck.slopeF) * 0.9 + Math.cos(time * 1.8 + duck.phase) * 0.045 - pushing * 0.14 + duck.flip;
      if (hang) {
        const k = 1 - 0.7 * Math.min(1, hang.progress);
        duck.roll += hang.side * 0.75 * k + Math.sin(time * 17) * 0.16 * k;
        duck.pitch += Math.sin(time * 11) * 0.12 * k;
        p.y += 0.75 * k;
      }
      // 被水怪举起时扭头朝向后方镜头，哭脸看得见
      if (duck.captive && duck.flip < 0.5 && duck.flip > -0.5) duck.yaw += Math.PI + Math.sin(time * 19) * 0.45;
    }
  }
}
