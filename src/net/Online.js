// 联机会话：WebSocket 收发、本机预测、按快照插值最近的 60 名对手。
// 挂到 race.net 上之后，Race 的 step / 技能都转到这里；渲染层照旧读 race.ducks。
import { ITEMS, SKINS, RACE, SWAP, MONSTER, boxReach } from '../config.js';
import { BASE_COLORS } from '../catalog.js';
import { state } from '../profile.js';
import { makeDuck } from '../Race.js';
import { api, wsUrl, deviceId } from './api.js';
import { decode, FLAG, SNAP } from './protocol.js';
import { NET, createBody, stepBody, useTurbo, buildBoxes, buildLairs, lairState, lairStrikes, finishS, halfAt, roomMode, rulesOf, wander, grow, slipOn, zapped, bumpedBy, useShock, hookPull, BAIT_WARN } from './sim.js';
import { separate } from './separate.js';
import { RESCUE, startRescue, stepRescue, settleRescue } from './rescue.js';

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
    } else if (m.t === 'body') {
      Object.assign(this.body, m.b);
      if ('s' in m.b) Object.assign(this.race.player, { s: m.b.s, l: m.b.l });
    } else if (m.t === 'noTarget') {
      this.race.player.item = m.key;
      this.race.events.push(m.key === 'swap' ? { type: 'swapBlocked' } : { type: 'noTarget', key: m.key });
    } else if (m.t === 'shocked') {
      this.hooks.toast(m.n ? `震开 ${m.n} 只鸭！` : '周围没有鸭');
    } else if (m.t === 'bump') {
      if (this.race.player.rescue) return;
      bumpedBy(this.body, m.side);
      this.race.player.spring.trigger(3.4);
      this.race.events.push({ type: 'crash', position: this.race.player.position.clone(), player: true });
      this.hooks.hit();
    } else if (m.t === 'fx') {
      const duck = this.#duckOf(m.pid);
      if (m.k === 'soap') return this.#addSoap(m, duck);
      if (m.k === 'soapHit') return this.#soapHit(m.id, duck);
      if (m.k === 'zap') return this.#zap(duck, m.targets);
      if (!m.pid) return this.#itemFx(m);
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

  // 消息里的 [pid, s, l, 名次] → 鸭子；不在近景里就按位置造个只用来画特效的替身
  #resolve([pid, s, l, rank]) {
    const real = this.#duckOf(pid);
    if (real) {
      if (!real.isPlayer) real.rank = rank;
      return real;
    }
    const stub = makeDuck({ id: -1, pid, s, l, name: this.profiles.get(pid)?.name ?? '…', rank });
    this.race.track.toWorld(s, l, stub.position);
    return stub;
  }

  #itemFx(m) {
    const { race } = this;
    const me = race.player;
    const from = m.from && this.#resolve(m.from);
    const target = m.target && this.#resolve(m.target);
    const targets = (m.targets ?? []).map((r) => this.#resolve(r));
    const used = (key) => from === me && race.events.push({ type: 'item', duck: me, key });
    const struck = (hit) => hit && this.hooks.hit();
    if (m.k === 'shock') {
      for (const d of targets) d.spring.trigger(3.5);
      struck(targets.includes(me));
      race.events.push({ type: 'shock', position: from.position.clone(), mine: targets.includes(me) });
    } else if (m.k === 'freeze') {
      for (const d of targets) d.frozen = ITEMS.freeze.duration;
      struck(targets.includes(me));
      used('freeze');
      race.events.push({ type: 'freeze', from, targets, radius: ITEMS.freeze.radius });
    } else if (m.k === 'bomb') {
      target.bomb = m.fuse;
      struck(target === me);
      used('bomb');
      race.quip(target, 'zap');
      race.events.push({ type: 'bombThrow', from, target });
    } else if (m.k === 'bombPass') {
      from.bomb = 0;
      target.bomb = m.fuse;
      race.events.push({ type: 'bombPass', from, to: target });
    } else if (m.k === 'blast') {
      from.bomb = 0;
      for (const d of targets) {
        d.air = d.airDur = 1.3;
        d.spring.trigger(3.8);
      }
      struck(targets.includes(me));
      race.events.push({ type: 'bombBlast', duck: from, from: null, hits: targets.length, position: from.position.clone(), radius: ITEMS.bomb.radius });
    } else if (m.k === 'bait') {
      race.baits.push({ target, t: ITEMS.bait.delay });
      used('bait');
      race.events.push({ type: 'baitDrop', from, target });
    } else if (m.k === 'tentacle') {
      const list = race.hazards.monsters;
      const monster = { s: m.s, l: m.l, state: 'warn', t: 0, warnTime: BAIT_WARN, target: null, targets: [], throwTo: 0, from: null, temp: true };
      const i = list.findIndex((x) => x.s > m.s);
      list.splice(i < 0 ? list.length : i, 0, monster);
      race.events.push({ type: 'monsterWarn', monster });
    } else if (m.k === 'hook') {
      race.hooks.push({ from, target, t: 0 });
      if (from === me) this.body.vs += 5;
      struck(target === me);
      used('hook');
      race.events.push({ type: 'hook', from, target });
    } else if (m.k === 'swap') {
      const a = this.#resolve(m.a);
      const b = this.#resolve(m.b);
      race.swaps.push({ a, b, t: 0 });
      if (a === me) race.events.push({ type: 'item', duck: me, key: 'swap' });
      race.events.push({ type: 'swapStart', a, b });
    } else if (m.k === 'swapDone') {
      const a = this.#resolve(m.a);
      const b = this.#resolve(m.b);
      for (const d of [a, b]) {
        race.face(d, 'derpy', SWAP.face);
        d.spring.trigger(3.5);
        d.visS = undefined; // 瞬移，不做平滑
      }
      race.events.push({ type: 'swapDone', a, b });
    }
  }

  // 抓钩、诱饵标记、换位光束、炸弹引信：画面用的计时器
  #itemTimers(dt) {
    const { race } = this;
    const me = race.player;
    for (let i = race.hooks.length - 1; i >= 0; i--) {
      const h = race.hooks[i];
      h.t += dt;
      if (h.t > ITEMS.hook.time + 0.25) race.hooks.splice(i, 1);
      else hookPull(h.from === me ? this.body : null, h.target === me ? this.body : null, h.t, dt);
    }
    for (let i = race.baits.length - 1; i >= 0; i--) if ((race.baits[i].t -= dt) <= 0) race.baits.splice(i, 1);
    for (let i = race.swaps.length - 1; i >= 0; i--) if ((race.swaps[i].t += dt) >= SWAP.beam) race.swaps.splice(i, 1);
    for (const duck of race.ducks) {
      duck.bomb = Math.max(0, duck.bomb - dt);
      if (!duck.air) continue;
      // 被炸上天翻两圈
      duck.air = Math.max(0, duck.air - dt);
      const u = 1 - duck.air / duck.airDur;
      duck.lift = duck.air ? 16.8 * u * (1 - u) : 0;
      duck.flip = duck.air ? 4 * Math.PI * u * u * (3 - 2 * u) : 0;
    }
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

    // 被换位/抓走等瞬移时，悬挂状态直接作废
    if (this.snapSelf && player.rescue) {
      player.rescue = null;
      this.body.hang = 0;
    }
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
    } else if (!player.rescue) {
      // 悬挂期间以本机为准；刚结束时服务器还没收到结果，横向先不回拉
      body.s += errS * 0.2;
      if (performance.now() > (this.settleUntil ?? 0)) body.l += errL * 0.15;
    }
    body.finished = Boolean(snap.flags & FLAG.finished);
    body.spin = snap.flags & FLAG.spin && !player.rescue ? Math.max(body.spin, 0.3) : 0;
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
    if (this.rules.auto || !this.race.running || this.race.player.rescue || !useTurbo(this.body, this.rules.turboCooldown)) return false;
    this.send({ t: 'turbo' });
    return true;
  }

  shock() {
    if (this.rules.auto || !this.race.running || this.race.player.rescue || !useShock(this.body, this.rules.shockCooldown)) return -1;
    this.send({ t: 'shock' });
    this.race.events.push({ type: 'shock', position: this.race.player.position.clone() });
    return -1; // 命中数由服务器回报
  }

  useItem() {
    const key = this.race.player.item;
    if (this.rules.auto || !key || !this.race.running || this.race.player.rescue) return false;
    this.race.player.item = null;
    this.send({ t: 'item' });
    // 这几样的结果要等服务器选目标
    if (['bomb', 'freeze', 'bait', 'hook', 'swap'].includes(key)) return true;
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
      if (!auto) this.#rescueStep(dt);
    }
    Object.assign(player, {
      s: body.s, l: body.l, vs: racing ? body.vs : 0, vl: body.vl, drift: body.drift, driftCharge: body.driftT,
      boost: body.boost, boostMul: body.boostMul, turbo: body.turbo, nitro: body.nitro,
      swirl: body.spin > 0 ? body.spin * 9 : 0, shield: body.shield, giant: body.giant, frozen: body.frozen, asleep: this.asleep && !auto
    });
    player.kick = Math.max(0, player.kick - dt * 3);
    race.cooldowns.turbo = body.turboCd;
    race.cooldowns.shock = body.shockCd;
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
      duck.frozen = Math.max(0, duck.frozen - dt);
    }
    // 近景鸭群(含自己)互相推开，避免模型叠在一起
    separate(player.rescue ? race.ducks.filter((d) => d !== player) : race.ducks, dt, (s) => halfAt(s, this.distance) - RACE.duckRadius);
    if (player.rescue) player.pushS = player.pushL = 0;
    for (const duck of race.ducks) {
      duck.spring.update(dt);
      duck.size += ((duck.giant > 0 ? ITEMS.giant.scale : 1) - duck.size) * (1 - Math.exp(-7 * dt));
      if (duck.faceT > 0 && (duck.faceT -= dt) <= 0) duck.faceModel = null;
      duck.finishRank = duck.isPlayer && body.finished ? duck.rank : 0;
    }
    this.#hazards(dt, racing);
    this.#soaps(dt);
    this.#itemTimers(dt);
  }

  // 冲出护栏与救回都由本机判定，结果发给服务器套用同一份规则
  #rescueStep(dt) {
    const { race, body } = this;
    const player = race.player;
    const half = halfAt(body.s, this.distance) - RACE.duckRadius;
    if (!player.rescue) {
      const knocked = body.spin > 0 || body.bumped > 0;
      const out = (body.impactDrift && body.impact > RESCUE.driftInto) || (knocked && body.impact > RESCUE.knockInto);
      if (!out || body.finished || body.hangCool > 0 || body.giant > 0 || body.shield > 0) return;
      const side = Math.sign(body.l) || 1;
      body.hangCool = RESCUE.time + RESCUE.cool;
      body.spin = body.slow = 0;
      this.send({ t: 'hang' });
      // 没开体感：当场按落水处理
      if (!race.input.gyro) return this.#endRescue(side, false, half);
      player.rescue = startRescue(side);
      body.hang = RESCUE.time + 1;
      race.events.push({ type: 'rescueStart', duck: player, side });
      return;
    }
    const { side } = player.rescue;
    const result = body.finished ? 'saved' : stepRescue(player.rescue, race.input, dt);
    if (result) this.#endRescue(side, result === 'saved', half);
  }

  #endRescue(side, saved, half) {
    const { race, body } = this;
    const player = race.player;
    race.events.push({ type: saved ? 'rescued' : 'fell', duck: player, position: player.position.clone() });
    player.rescue = null;
    body.hang = 0;
    settleRescue(body, side, saved, half);
    this.settleUntil = performance.now() + 800;
    this.send({ t: 'rescue', ok: saved });
    player.spring.trigger(3);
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
    for (let i = race.hazards.monsters.length - 1; i >= 0; i--) {
      const lair = race.hazards.monsters[i];
      if (lair.temp) {
        // 诱饵招来的临时触手：预警 → 拍出 → 缩回消失
        lair.t += dt;
        if (lair.state === 'warn' && lair.t >= lair.warnTime) {
          lair.state = 'cooldown';
          lair.t = 0;
          race.events.push({ type: 'splash', position: race.track.toWorld(lair.s, lair.l) });
        } else if (lair.state === 'cooldown' && lair.t >= MONSTER.cooldown) race.hazards.monsters.splice(i, 1);
        continue;
      }
      Object.assign(lair, racing ? lairState(lair, t) : { state: 'idle', t: 0 });
      if (racing && lairStrikes(lair, t - dt, t) && Math.abs(lair.s - race.player.s) < 40) {
        race.events.push({ type: 'splash', position: race.track.toWorld(lair.s, lair.l) });
      }
    }
    for (const box of race.boxes) {
      box.respawn = Math.max(0, box.respawn - dt);
      if (box.respawn > 0) continue;
      // 与服务器同一套判定半径
      const duck = race.ducks.find((d) => {
        const reach = boxReach(d.size || 1);
        return Math.abs(d.s - box.s) < reach && Math.abs(d.l - box.l) < reach;
      });
      if (duck) {
        box.respawn = 1.5;
        race.events.push({ type: 'box', duck, position: box.position });
      }
    }
  }
}

// 联机赛场的机关布置(给 Race.resetOnline)
export const onlineLayout = (distance, rules) => ({ boxes: buildBoxes(distance, rules.boxSpacing), lairs: buildLairs(distance) });
