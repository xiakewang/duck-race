// 联机会话：WebSocket 收发、本机预测、按快照插值最近的 60 名对手。
// 挂到 race.net 上之后，Race 的 step / 技能都转到这里；渲染层照旧读 race.ducks。
import { ITEMS, SKINS, RACE } from '../config.js';
import { BASE_COLORS } from '../catalog.js';
import { state } from '../profile.js';
import { makeDuck } from '../Race.js';
import { api, wsUrl, deviceId } from './api.js';
import { decode, FLAG, SNAP } from './protocol.js';
import { NET, createBody, stepBody, useTurbo, buildBoxes, buildLairs, lairState, lairStrikes, finishS, halfAt, roomMode, rulesOf, wander, grow, slipOn, zapped, bumpedBy } from './sim.js';
import { separate } from './separate.js';

const SLOTS = NET.near + 1; // id 0 是自己，1~60 给对手复用

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function nearestColor(hex) {
  if (!hex) return 'classic';
  const target = rgb(hex);
  const distance = (key) => rgb(SKINS[key].body ?? '#ffd92e').reduce((sum, v, i) => sum + (v - target[i]) ** 2, 0);
  return BASE_COLORS.reduce((best, key) => (distance(key) < distance(best) ? key : best), 'classic');
}

export class Online {
  // hooks: onWelcome / onLobby / onStart / onResult / onClosed(reason) / onFar(ducks) / toast / ink(by) / grab / hit
  constructor({ race, room, look, name, hooks }) {
    this.race = race;
    this.room = room;
    this.look = look;
    this.name = name;
    this.hooks = hooks;
    this.pid = 0;
    this.mode = roomMode(room);
    this.rules = rulesOf(this.mode);
    this.watching = 0; // 观战镜头目标：0 自己，-1 第一名，其余为 pid
    this.leader = 0;
    this.phase = 'lobby';
    this.distance = 0;
    this.total = 1;
    this.time = 0;
    this.body = createBody();
    this.others = new Map(); // pid → duck
    this.profiles = new Map(); // pid → { name, look }
    this.freeIds = Array.from({ length: SLOTS - 1 }, (_, i) => SLOTS - 1 - i);
    this.nearIds = new Set();
    this.lastSent = { steer: 0, drift: false, at: 0 };
    this.done = false;
    this.retries = 0;
    this.#open();
  }

  #open() {
    const ws = new WebSocket(wsUrl(this.room));
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.onopen = () => this.send({ t: 'hello', token: state.token, device: deviceId, name: this.name, look: this.look, rejoin: Boolean(this.joined) });
    ws.onmessage = (e) => {
      if (this.done) return;
      if (typeof e.data === 'string') this.#json(JSON.parse(e.data));
      else this.#binary(decode(e.data));
    };
    ws.onclose = (e) => {
      if (this.done || ws !== this.ws) return;
      // 被同账号的另一个窗口接管就不抢回来；比赛中掉线自动重连，鸭子这段时间在服务器上自由漂流
      if (this.phase === 'racing' && e.reason !== 'replaced' && this.retries++ < 20) {
        this.hooks.toast('连接中断，正在重连…(鸭子自由漂流中)');
        this.timer = setTimeout(() => !this.done && this.#open(), 1500);
      } else if (this.phase === 'lobby' && this.joined && this.mode !== 'private' && !['replaced', 'finished', 'moved', 'err'].includes(e.reason) && this.retries++ < 20) {
        // 候场可能要等很久：掉线后重新进当前这一场(原来那间可能已经发车了)
        this.timer = setTimeout(() => this.#requeue(), 1500);
      } else this.#end(e.reason === 'replaced' ? '已在其他窗口进入房间' : '与房间的连接已断开');
    };
  }

  async #requeue() {
    try {
      this.room = (await api(`open?mode=${this.mode}`)).room;
    } catch {
      // 取不到就还连原来的房间
    }
    if (this.done) return;
    this.joined = false;
    this.#open();
  }

  #end(reason) {
    if (this.done) return;
    this.close();
    this.hooks.onClosed(reason);
  }

  close() {
    this.done = true;
    clearTimeout(this.timer);
    this.ws.close();
  }

  send(message) {
    if (this.ws.readyState === 1) this.ws.send(JSON.stringify(message));
  }

  #json(m) {
    if (m.t === 'welcome') {
      this.pid = m.pid;
      this.retries = 0;
      this.distance = m.distance;
      const rejoin = this.joined;
      this.joined = true;
      if (!rejoin) {
        this.body.s = m.x;
        this.body.l = m.l;
        this.hooks.onWelcome(m);
      }
      if (m.phase === 'racing') this.phase = 'racing';
    } else if (m.t === 'lobby') {
      this.total = m.n;
      this.hooks.onLobby(m);
    } else if (m.t === 'start') {
      this.phase = 'racing';
      this.total = m.n;
      this.distance = m.distance;
      this.snapSelf = true;
      this.hooks.onStart(m);
    } else if (m.t === 'looks') {
      for (const [pid, name, look] of m.list) {
        this.profiles.set(pid, { name, look });
        const duck = this.others.get(pid);
        if (duck) this.#dress(duck, name, look);
      }
    } else if (m.t === 'top') {
      this.leader = m.names[0]?.[0] ?? 0;
      this.race.leaders = m.names.map(([pid, name]) => ({ name, isPlayer: pid === this.pid }));
    } else if (m.t === 'bump') {
      bumpedBy(this.body, m.side);
      this.race.player.spring.trigger(3.4);
      this.race.events.push({ type: 'crash', position: this.race.player.position.clone(), player: true });
      this.hooks.hit();
    } else if (m.t === 'fx') {
      const duck = this.#duckOf(m.pid);
      if (m.k === 'soap') return this.#addSoap(m, duck);
      if (m.k === 'soapHit') return this.#soapHit(m.id, duck);
      if (m.k === 'zap') return this.#zap(duck, m.targets);
      if (!duck) return;
      if (m.k === 'shield') {
        duck.shield = ITEMS.shield.duration;
        if (duck === this.race.player) this.body.shield = ITEMS.shield.duration;
      } else if (m.k === 'giant') {
        duck.giant = ITEMS.giant.duration;
        if (duck === this.race.player) grow(this.body);
        this.race.quip(duck, 'giant');
      } else if (m.k === 'shockwave') this.race.events.push({ type: 'shockwave', from: duck, radius: ITEMS.shockwave.radius });
    } else if (m.t === 'ink') {
      this.hooks.ink(m.by);
    } else if (m.t === 'inkfx') {
      const targets = m.targets.map((pid) => this.others.get(pid)).filter(Boolean);
      if (targets.length) this.race.events.push({ type: 'ink', from: this.race.player, targets });
      else this.hooks.toast(m.targets.length ? `🦑 墨汁命中 ${m.targets.length} 只鸭！` : '附近没有目标…');
    } else if (m.t === 'grab') {
      this.race.events.push({ type: 'monsterStrike', duck: this.race.player, ducks: [this.race.player], count: 1 });
      this.race.player.spring.trigger(3.4);
      this.snapSelf = true;
      this.hooks.grab();
    } else if (m.t === 'result') {
      this.close();
      this.hooks.onResult(m);
    } else if (m.t === 'moved' || m.t === 'err') {
      const moved = m.t === 'moved';
      this.close();
      this.hooks.onClosed(moved ? 'moved' : m.m);
    }
  }

  #duckOf(pid) {
    return pid === this.pid ? this.race.player : this.others.get(pid);
  }

  #addSoap({ id, s, l }, owner) {
    const { track } = this.race;
    const to = track.toWorld(s, l);
    this.race.soaps.push({ id, s, l, age: 0, from: (owner?.position ?? to).clone(), to, position: (owner?.position ?? to).clone() });
  }

  #soapHit(id, duck) {
    const { race } = this;
    const i = race.soaps.findIndex((x) => x.id === id);
    if (i >= 0) race.soaps.splice(i, 1);
    if (!duck) return;
    const me = duck === race.player;
    if (me) {
      slipOn(this.body);
      this.hooks.hit();
    }
    duck.spring.trigger(4);
    race.face(duck, 'cry', ITEMS.soap.face);
    race.quip(duck, 'soap');
    race.events.push({ type: 'crash', position: duck.position.clone(), player: me });
  }

  #zap(from, pids) {
    const { race } = this;
    const targets = pids.map((pid) => this.#duckOf(pid)).filter(Boolean);
    for (const duck of targets) {
      if (duck === race.player) {
        zapped(this.body);
        this.hooks.hit();
      }
      duck.spring.trigger(3.5);
      race.face(duck, 'derpy', ITEMS.zap.duration);
      race.quip(duck, 'zap');
    }
    if (from) race.events.push({ type: 'zap', from, targets });
    if (from === race.player && !pids.length) this.hooks.toast('附近没有目标…');
  }

  #dress(duck, name, look) {
    Object.assign(duck, {
      name,
      model: look.model,
      finish: look.finish,
      // 别人的 DIY 鸭没有照片和部件数据，用主色最接近的基础配色代替
      skin: look.skin === 'diy' ? nearestColor(look.color) : look.skin,
      accessories: [...look.accessories],
      trail: look.trail
    });
  }

  #binary(snap) {
    if (snap.type !== SNAP) {
      this.hooks.onFar(snap.ducks);
      return;
    }
    const { race } = this;
    const player = race.player;
    this.total = snap.total;
    race.total = snap.total;
    this.time = snap.time / 1000;
    player.rank = snap.rank;

    // 本机预测与服务器的偏差：小偏差慢慢拉回，大偏差(被触手甩飞、重连)直接对齐
    const body = this.body;
    const ahead = snap.s + snap.vs * 0.08;
    const errS = ahead - body.s;
    const errL = snap.l - body.l;
    if (this.snapSelf || Math.abs(errS) > 8 || Math.abs(errL) > 5 || this.phase === 'lobby') {
      this.snapSelf = false;
      body.s = snap.s;
      body.l = snap.l;
      body.vs = snap.vs;
    } else {
      body.s += errS * 0.2;
      body.l += errL * 0.15;
    }
    body.finished = Boolean(snap.flags & FLAG.finished);
    body.spin = snap.flags & FLAG.spin ? Math.max(body.spin, 0.3) : 0;
    this.asleep = Boolean(snap.flags & FLAG.asleep);
    if (this.rules.auto) {
      // 零操作场：加速状态全听服务器的
      for (const key of ['turbo', 'nitro', 'boost']) body[key] = snap.flags & FLAG[key] ? 0.35 : 0;
    }
    if (snap.item !== player.item) {
      player.item = snap.item;
      if (snap.item) race.events.push({ type: 'skillGrant', duck: player });
    }

    const seen = new Set(snap.near.map((r) => r.pid));
    seen.delete(this.pid);
    // 先腾出离开近景的名额，再放新来的，否则 60 个槽会被旧鸭占着
    for (const [pid, duck] of this.others) {
      if (seen.has(pid)) continue;
      this.freeIds.push(duck.id);
      this.others.delete(pid);
    }
    const now = performance.now();
    for (const r of snap.near) {
      if (r.pid === this.pid) continue;
      let duck = this.others.get(r.pid);
      if (!duck) {
        const id = this.freeIds.pop();
        if (id === undefined) continue;
        duck = makeDuck({ id, pid: r.pid, s: r.s, l: r.l, phase: r.pid % 6.28, name: '…', rank: 99 });
        const profile = this.profiles.get(r.pid);
        if (profile) this.#dress(duck, profile.name, profile.look);
        this.others.set(r.pid, duck);
      }
      duck.net = { ...r, at: now };
    }
    this.nearIds = seen;
    race.ducks = [player, ...this.others.values()];
    race.ranking = [...race.ducks].sort((a, b) => b.s - a.s);
  }

  // 观战：镜头目标变了就告诉服务器，让它按目标下发周围的鸭
  watch(pid) {
    if (pid === this.watching) return;
    this.watching = pid;
    this.send({ t: 'watch', pid });
  }

  turbo() {
    if (this.rules.auto || !this.race.running || !useTurbo(this.body, this.rules.turboCooldown)) return false;
    this.send({ t: 'turbo' });
    return true;
  }

  useItem() {
    const key = this.race.player.item;
    if (this.rules.auto || !key || !this.race.running) return false;
    this.race.player.item = null;
    this.send({ t: 'item' });
    this.race.events.push({ type: 'item', duck: this.race.player, key });
    if (key === 'nitro') {
      this.body.nitro = ITEMS.nitro.duration;
      this.body.vs += 9;
    } else if (key === 'shield') {
      this.body.shield = this.race.player.shield = ITEMS.shield.duration;
    } else if (key === 'giant') {
      grow(this.body);
      this.race.player.giant = this.body.giant;
      this.race.quip(this.race.player, 'giant');
    } else if (key === 'shockwave') {
      this.race.events.push({ type: 'shockwave', from: this.race.player, radius: ITEMS.shockwave.radius });
    }
    return true;
  }

  // 把操控状态翻成转向量(键盘 > 体感 > 拖动目标)
  #steer() {
    const { input } = this.race;
    if (input.drift && input.swipe) return input.swipe;
    if (input.axis) return input.axis;
    if (Math.abs(input.steer) > 0.12) return input.steer; // 体感死区：手机轻微晃动不算操作
    if (input.target !== null) return Math.max(-1, Math.min(1, (input.target - this.body.l) / 2.4));
    return 0;
  }

  #sendInput(steer, drift) {
    const now = performance.now();
    const last = this.lastSent;
    const active = steer !== 0 || drift;
    const changed = Math.abs(steer - last.steer) > 0.08 || drift !== last.drift || (steer === 0) !== (last.steer === 0);
    if (changed && now - last.at > 60) {
      this.lastSent = { steer, drift, at: now };
      this.send({ t: 'in', st: Math.round(steer * 100) / 100, d: drift });
    } else if (active && now - last.at > 3000) {
      last.at = now;
      this.send({ t: 'a' }); // 按住不动也算在操作
    }
  }

  step(dt) {
    const { race, body } = this;
    const player = race.player;
    const racing = race.running;
    const { auto } = this.rules;
    const steer = auto ? wander(this.pid, race.elapsed) : this.#steer();
    const drift = !auto && Boolean(race.input.drift);
    if (!auto && this.phase === 'racing') this.#sendInput(steer, drift);

    if (racing) {
      race.elapsed += dt;
      // 一有操作立即醒来，不等服务器回包
      if (auto || steer || drift) this.asleep = false;
      const level = stepBody(body, { steer, drift }, dt, this.distance, this.asleep);
      if (level) {
        player.kick = 1;
        race.events.push({ type: 'miniBoost', duck: player, level });
      }
    }
    Object.assign(player, {
      s: body.s, l: body.l, vs: racing ? body.vs : 0, vl: body.vl, drift: body.drift, driftCharge: body.driftT,
      boost: body.boost, boostMul: body.boostMul, turbo: body.turbo, nitro: body.nitro,
      swirl: body.spin > 0 ? body.spin * 9 : 0, shield: body.shield, giant: body.giant, asleep: this.asleep && !auto
    });
    player.kick = Math.max(0, player.kick - dt * 3);
    race.cooldowns.turbo = body.turboCd;
    if (racing && body.s >= finishS(this.distance)) body.finished = true;

    // 对手：按最近一次快照匀速外推，指数追赶
    const now = performance.now();
    const k = 1 - Math.exp(-10 * dt);
    for (const duck of this.others.values()) {
      const t = duck.net;
      const goal = t.s + (racing ? t.vs * Math.min(0.8, (now - t.at) / 1000) : 0);
      if (Math.abs(goal - duck.s) > 12) duck.s = goal;
      else duck.s += (goal - duck.s) * k + (racing ? t.vs * dt * (1 - k) : 0);
      duck.vl = (t.l - duck.l) * 6;
      duck.l += (t.l - duck.l) * k;
      duck.vs = t.vs;
      duck.drift = t.flags & FLAG.left ? -1 : t.flags & FLAG.right ? 1 : 0;
      duck.boost = t.flags & FLAG.boost ? 0.3 : 0;
      duck.nitro = t.flags & FLAG.nitro ? 0.3 : 0;
      duck.turbo = t.flags & FLAG.turbo ? 0.3 : 0;
      duck.swirl = t.flags & FLAG.spin ? duck.swirl + dt * 9 : 0;
      duck.asleep = Boolean(t.flags & FLAG.asleep);
      duck.shield = Math.max(0, (duck.shield ?? 0) - dt);
      duck.giant = Math.max(0, duck.giant - dt);
    }
    // 近景鸭群(含自己)互相推开，避免模型叠在一起
    separate(race.ducks, dt, (s) => halfAt(s, this.distance) - RACE.duckRadius);
    for (const duck of race.ducks) {
      duck.spring.update(dt);
      duck.size += ((duck.giant > 0 ? ITEMS.giant.scale : 1) - duck.size) * (1 - Math.exp(-7 * dt));
      if (duck.faceT > 0 && (duck.faceT -= dt) <= 0) duck.faceModel = null;
      duck.finishRank = duck.isPlayer && body.finished ? duck.rank : 0;
    }
    this.#hazards(dt, racing);
    this.#soaps(dt);
  }

  // 肥皂：抛出 0.5 秒落水，到时间消失；踩没踩中以服务器为准
  #soaps(dt) {
    const list = this.race.soaps;
    for (let i = list.length - 1; i >= 0; i--) {
      const soap = list[i];
      const flying = soap.age < 0.5;
      soap.age += dt;
      if (soap.age < 0.5) {
        const k = soap.age / 0.5;
        soap.position.lerpVectors(soap.from, soap.to, k);
        soap.position.y += 0.8 + Math.sin(k * Math.PI) * 2.4 - k * 0.6;
      } else if (soap.age > ITEMS.soap.life) list.splice(i, 1);
      else {
        soap.position.copy(soap.to);
        if (flying) this.race.events.push({ type: 'splash', position: soap.to.clone() });
      }
    }
  }

  // 触手与道具箱：按开赛时间推算画面，判定以服务器为准
  #hazards(dt, racing) {
    const { race } = this;
    const t = race.elapsed;
    for (const lair of race.hazards.monsters) {
      Object.assign(lair, racing ? lairState(lair, t) : { state: 'idle', t: 0 });
      if (racing && lairStrikes(lair, t - dt, t) && Math.abs(lair.s - race.player.s) < 40) {
        race.events.push({ type: 'splash', position: race.track.toWorld(lair.s, lair.l) });
      }
    }
    for (const box of race.boxes) {
      box.respawn = Math.max(0, box.respawn - dt);
      if (box.respawn <= 0 && race.ducks.some((d) => Math.abs(d.s - box.s) < 1 && Math.abs(d.l - box.l) < 1.6)) {
        box.respawn = 1.5;
        race.events.push({ type: 'box', duck: race.ducks.find((d) => Math.abs(d.s - box.s) < 1) ?? race.player, position: box.position });
      }
    }
  }
}

// 联机赛场的机关布置(给 Race.resetOnline)
export const onlineLayout = (distance, rules) => ({ boxes: buildBoxes(distance, rules.boxSpacing), lairs: buildLairs(distance) });
