// 一个房间 = 一场比赛。玩法由房间名决定(见 sim.roomMode)：大漂流 / 真人匹配自动倒计时，好友房房主发车。服务器权威模拟，零人机。
import { DurableObject } from 'cloudflare:workers';
import { ITEMS, RACE, SKILLS, SWAP, boxReach } from '../../src/config.js';
import { RANKED, DRIFT_REWARD, pointsFor, multiplierOf, nextOpening, driftOpensAt } from '../../src/net/rank.js';
import { OUT, fallBack } from '../../src/net/boundary.js';
import { NET, createBody, stepBody, useTurbo, buildBoxes, buildLairs, lairStrikes, grab, finishS, roomMode, rulesOf, rollOnlineItem, wander, halfAt, hittable, canSlip, grow, slipOn, zapped, bumpedBy, useShock, blown, freeze, hooked, hookPull, BAIT_WARN } from '../../src/net/sim.js';
import { writeNear, writeFar, encodeSnap, flagsOf, sanitizeLook, cleanName, SKIN_KEYS, NEAR_SIZE, FAR_SIZE, FAR } from '../../src/net/protocol.js';

const TICK = 100;
const SOAP_BUCKET = 4;
// 特效消息里指代一只鸭：不在对方视野里时，客户端按位置画个替身
const ref = (q) => [q.pid, Math.round(q.body.s * 10) / 10, Math.round(q.body.l * 10) / 10, q.i + 1];
const snapEvery = (n) => (n <= 100 ? 100 : n <= 500 ? 200 : n <= 2000 ? 300 : 600);
const farEvery = (n) => (n <= 500 ? 1000 : n <= 2000 ? 2000 : 3000);
export const clampDistance = (d) => Math.min(10000, Math.max(500, Math.round(Number(d) || 3000)));
export const clampMax = (m) => Math.min(100, Math.max(2, Math.round(Number(m) || 20)));

export class RaceRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.name = '';
    this.#reset();
  }

  #reset() {
    clearInterval(this.timer);
    this.timer = null;
    this.players = new Map(); // pid(u16) → player
    this.watchers = new Set(); // 大漂流没报名、开赛后进来看的人
    this.restored = null;
    this.savedStartAt = 0;
    this.nextPid = 1;
    this.phase = 'lobby'; // lobby → racing → over
    this.deadline = 0;
    this.hardDeadline = 0;
    this.locked = false;
    this.config = null;
    this.order = [];
    this.finishCount = 0;
    this.firstFinish = 0;
    this.lastSnap = 0;
    this.lastFar = 0;
    this.lastTop = 0;
  }

  get hub() {
    return this.env.HUB.get(this.env.HUB.idFromName('hub'));
  }

  get mode() {
    return roomMode(this.name);
  }

  get rules() {
    return rulesOf(this.mode);
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    this.name = new URL(request.url).pathname.split('/').pop();
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    let player = null;
    let budget = 60;
    let budgetAt = Date.now();
    let joining = false;
    const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
    server.addEventListener('message', async (event) => {
      const now = Date.now();
      budget = Math.min(60, budget + ((now - budgetAt) / 1000) * 40);
      budgetAt = now;
      if ((budget -= 1) < 0 || typeof event.data !== 'string' || event.data.length > 2000) return;
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      try {
        if (player) this.#message(player, message);
        else if (message.t === 'hello' && !joining) {
          joining = true;
          player = await this.#join(server, message, ip);
        }
      } catch (error) {
        console.error('room message', error);
      }
    });
    const gone = () => player && this.#leave(player, server);
    server.addEventListener('close', () => {
      // 回一个关闭帧，客户端主动离开时握手才能走完
      try {
        server.close(1000);
      } catch {
        // 已经关了
      }
      gone();
    });
    server.addEventListener('error', gone);
    return new Response(null, { status: 101, webSocket: client });
  }

  #send(ws, data) {
    try {
      ws?.send(typeof data === 'string' || data instanceof Uint8Array ? data : JSON.stringify(data));
    } catch {
      // 对端已断开，close 事件会处理
    }
  }

  #broadcast(data) {
    const text = JSON.stringify(data);
    for (const p of [...this.players.values(), ...this.watchers]) this.#send(p.ws, text);
  }

  #refuse(ws, t, m) {
    this.#send(ws, { t, m });
    ws.close(1000, t);
    return null;
  }

  async #join(ws, hello, ip) {
    const account = await this.hub.player(hello.token);
    if (!account) return this.#refuse(ws, 'err', '会话已失效，请刷新页面');
    if (this.mode === 'drift') return this.#joinDrift(ws, account, hello, ip);
    if (this.mode === 'private' && !this.config) {
      const config = await this.hub.roomConfig(this.name.slice(1));
      if (!config) return this.#refuse(ws, 'err', '房间不存在或已过期');
      this.config ??= { ...config };
    }
    const existing = [...this.players.values()].find((p) => p.account === account.pid);
    if (existing) {
      // 断线重连 / 换标签页：接管原来的鸭子
      if (existing.ws && existing.ws !== ws) existing.ws.close(1000, 'replaced');
      existing.ws = ws;
      existing.known = new Set();
      this.#welcome(existing);
      return existing;
    }
    // 断线重连时比赛已经收场：不能当成新人塞回空房间
    if (hello.rejoin) return this.#refuse(ws, 'err', '比赛已经结束');
    if (this.phase !== 'lobby') return this.#refuse(ws, this.mode === 'private' ? 'err' : 'moved', '比赛已经开始');
    if (this.mode === 'private' && this.players.size >= this.config.max) return this.#refuse(ws, 'err', '房间已满');

    const look = sanitizeLook(hello.look, account.ent);
    const player = this.#addPlayer({
      pid: this.nextPid++, account: account.pid, name: cleanName(hello.name), look,
      ip, device: typeof hello.device === 'string' ? hello.device.slice(0, 64) : ''
    }, ws);
    if (this.mode !== 'private') this.#countdownOnJoin();
    this.#welcome(player);
    this.#lobbyState();
    this.timer ??= setInterval(() => this.#tick(), TICK);
    return player;
  }

  #addPlayer(entry, ws) {
    const player = {
      ...entry, ws, color: SKIN_KEYS.indexOf(entry.look.skin),
      body: createBody(NET.startS - 2 - Math.random() * 24, (Math.random() - 0.5) * 14),
      input: { steer: 0, drift: false }, lastAction: Date.now(), ready: false, item: null, boxI: 0, known: new Set(),
      finishRank: 0, time: 0, i: 0, watch: 0, actions: 0, idle: 0, itemAt: 0, turboAt: 0
    };
    this.players.set(player.pid, player);
    return player;
  }

  /* ---------------------------------------------------------------- 大漂流：报名存盘，到点由闹钟开赛 */

  // 房间被回收后从存储里找回名单(以及中断的比赛)
  #restore() {
    this.restored ??= (async () => {
      this.name ||= (await this.ctx.storage.get('name')) ?? '';
      this.savedStartAt = (await this.ctx.storage.get('startAt')) ?? 0;
      for (const entry of (await this.ctx.storage.list({ prefix: 'e:' })).values()) {
        this.#addPlayer(entry, null);
        this.nextPid = Math.max(this.nextPid, entry.pid + 1);
      }
      if (this.players.size) this.deadline = driftOpensAt(this.name);
    })();
    return this.restored;
  }

  // 记下账号和这一刻的装扮；离开房间、关掉网页都不会删
  #enroll(p) {
    const { pid, account, name, look, ip, device } = p;
    // 不用 await：Durable Object 会等写入落盘才把后面的消息发出去
    this.ctx.storage.put({ name: this.name, [`e:${account}`]: { pid, account, name, look, ip, device } });
  }

  async #joinDrift(ws, account, hello, ip) {
    await this.#restore();
    const opensAt = driftOpensAt(this.name);
    // 到点了但闹钟还没响，或比赛中房间重启过：先把比赛拉起来
    if (this.phase === 'lobby' && this.players.size && (this.savedStartAt || Date.now() >= opensAt)) this.#start(this.savedStartAt);
    let player = [...this.players.values()].find((p) => p.account === account.pid);
    const lobby = this.phase === 'lobby';
    // 只收下一场的报名；已经收场或不存在的场次让客户端重新问去哪
    if (this.phase === 'over' || (lobby && opensAt !== nextOpening())) {
      return this.#refuse(ws, hello.rejoin ? 'err' : 'moved', '比赛已经结束');
    }
    if (!player && !lobby) {
      const watcher = { pid: 0, spectator: true, ws, watch: -1, known: new Set(), body: createBody(NET.startS, 0) };
      this.watchers.add(watcher);
      this.#welcome(watcher);
      return watcher;
    }
    if (player) {
      if (player.ws && player.ws !== ws) player.ws.close(1000, 'replaced');
      player.ws = ws;
      player.known = new Set();
    }
    if (lobby) {
      const device = (typeof hello.device === 'string' && hello.device.slice(0, 64)) || `ip:${ip}`;
      // 同一设备每场只算一个名额：换号进来就顶掉原来那个
      for (const other of this.players.values()) {
        if (other === player || other.device !== device) continue;
        other.ws?.close(1000, 'replaced');
        this.players.delete(other.pid);
        this.ctx.storage.delete(`e:${other.account}`);
      }
      // 再次进来就用最新的昵称和装扮
      const look = sanitizeLook(hello.look, account.ent);
      if (player) Object.assign(player, { name: cleanName(hello.name), look, device, color: SKIN_KEYS.indexOf(look.skin) });
      else player = this.#addPlayer({ pid: this.nextPid++, account: account.pid, name: cleanName(hello.name), look, ip, device }, ws);
      this.#enroll(player);
      this.deadline = opensAt;
      this.ctx.storage.setAlarm(opensAt);
      this.#lobbyState();
      this.timer ??= setInterval(() => this.#tick(), TICK);
    }
    this.#welcome(player);
    return player;
  }

  // 开闸闹钟；比赛中每 10 秒再响一次，没有任何连接时房间也不会被回收
  async alarm() {
    await this.#restore();
    if (!this.players.size || this.phase === 'over') return;
    if (this.phase === 'racing') await this.ctx.storage.setAlarm(Date.now() + 10000);
    else if (this.savedStartAt || Date.now() >= driftOpensAt(this.name) - 500) this.#start(this.savedStartAt);
    else await this.ctx.storage.setAlarm(driftOpensAt(this.name));
  }

  #welcome(p) {
    this.#send(p.ws, {
      spectator: Boolean(p.spectator),
      t: 'welcome', pid: p.pid, mode: this.mode, phase: this.phase, code: this.mode === 'private' ? this.name.slice(1) : '',
      distance: this.#distance(), startIn: this.phase === 'racing' ? Math.max(0, this.startAt - Date.now()) : 0,
      elapsed: this.phase === 'racing' ? Math.max(0, Date.now() - this.startAt) : 0, x: p.body.s, l: p.body.l
    });
    if (this.phase === 'lobby') this.#lobbyState();
  }

  #distance() {
    return this.mode === 'private' ? this.config.distance : this.mode === 'drift' ? NET.driftDistance : NET.matchDistance;
  }

  // 自动发车需要的最少人数
  get minPlayers() {
    return this.rules.ranked ? NET.matchMin : 1;
  }

  // 凑够最少人数开倒计时；之后每人加时(有总上限)；人数很多时锁定最后几秒
  #countdownOnJoin() {
    const { first, extend, max, lockAt, lock } = this.rules.ranked ? NET.matchLobby : NET.lobby;
    const now = Date.now();
    const n = this.players.size;
    if (n < this.minPlayers) return;
    if (!this.deadline) {
      this.deadline = now + first * 1000;
      this.hardDeadline = now + max * 1000;
    } else if (!this.locked) {
      this.deadline = Math.min(this.deadline + extend * 1000, this.hardDeadline);
    }
    if (n >= lockAt && !this.locked) {
      this.locked = true;
      this.deadline = Math.min(this.deadline, now + lock * 1000);
    }
  }

  #host() {
    const list = [...this.players.values()];
    return list.find((p) => p.account === this.config?.owner) ?? list[0];
  }

  #lobbyState() {
    this.lobbyDirty = true;
  }

  #sendLobby() {
    this.lobbyDirty = false;
    const base = {
      t: 'lobby', n: this.players.size, left: this.deadline ? Math.max(0, this.deadline - Date.now()) : null,
      distance: this.#distance()
    };
    if (this.mode !== 'private') return this.#broadcast(base);
    const host = this.#host();
    const players = [...this.players.values()].map((p) => ({ pid: p.pid, name: p.name, skin: p.look.skin, ready: p.ready, host: p === host }));
    this.#broadcast({ ...base, max: this.config.max, players });
  }

  #leave(player, ws) {
    if (player.spectator) return this.watchers.delete(player);
    // 房间重置后迟到的 close 事件不能删掉新一局里同号的人
    if (this.players.get(player.pid) !== player || player.ws !== ws) return;
    player.ws = null;
    // 大漂流：离开只是不看了，报名保留
    if (this.mode === 'drift') return;
    // 比赛中断线：不踢出、不代打，鸭子随水流自由漂流
    if (this.phase !== 'lobby') return;
    this.players.delete(player.pid);
    if (this.mode !== 'private' && this.players.size < this.minPlayers) {
      this.deadline = 0;
      this.locked = false;
    }
    if (!this.players.size) this.#reset();
    else this.#lobbyState();
  }

  #message(p, m) {
    const host = this.mode === 'private' && this.phase === 'lobby' && this.#host() === p;
    const { auto } = this.rules;
    if (m.t === 'watch') p.watch = Number.isInteger(m.pid) ? m.pid : 0; // 观战镜头：0 自己，-1 第一名，其余为 pid
    else if (m.t === 'ready' && this.phase === 'lobby') {
      p.ready = Boolean(m.v);
      this.#lobbyState();
    } else if (m.t === 'cfg' && host) {
      this.config.distance = clampDistance(m.distance);
      this.config.max = Math.max(this.players.size, clampMax(m.max));
      this.#lobbyState();
    } else if (m.t === 'go' && host) this.#start();
    else if (auto) return; // 大漂流零操作：不接受任何操控
    else if (m.t === 'in') {
      p.input = { steer: Math.max(-1, Math.min(1, Number(m.st) || 0)), drift: Boolean(m.d) };
      this.#act(p);
    } else if (m.t === 'a') this.#act(p); // 按住不放的心跳
    else if (m.t === 'turbo') {
      this.#act(p);
      if (this.#running()) useTurbo(p.body, this.rules.turboCooldown);
    } else if (m.t === 'item') {
      this.#act(p);
      if (this.#running()) this.#useItem(p);
    } else if (m.t === 'shock') {
      this.#act(p);
      if (this.#running() && useShock(p.body, this.rules.shockCooldown)) this.#shock(p);
    } else if (m.t === 'fell') {
      this.#act(p);
      if (this.#running()) this.#fell(p);
    }
  }

  // 冲出护栏与否由客户端本机物理判定；服务器只核对「确实贴着栏或刚被撞」，然后同样落水复位
  #fell(p) {
    const d = p.body;
    const half = halfAt(d.s, this.distance) - RACE.duckRadius;
    if (d.finished || d.outCool > 0 || d.giant > 0 || d.shield > 0) return;
    if (Math.abs(d.l) < half - 4 && d.spin <= 0 && d.bumped <= 0) return;
    d.outCool = OUT.cool;
    d.drift = d.driftT = d.boost = d.turbo = d.nitro = d.spin = d.slow = 0;
    d.boostMul = 1;
    fallBack(d, Math.sign(d.l) || 1, half);
  }

  #act(p) {
    p.lastAction = Date.now();
    if (this.#running()) p.actions++;
  }

  #running() {
    return this.phase === 'racing' && Date.now() >= this.startAt;
  }

  // 按当前名次取前后各 k 个(含自己)
  #around(p, k) {
    return this.order.slice(Math.max(0, p.i - k), p.i + k + 1);
  }

  #useItem(p) {
    const key = p.item;
    if (!key || p.body.finished) return;
    // 需要目标的道具：没有合适目标就留在手里，稍后再试
    let aim = null;
    if (key === 'bomb' || key === 'bait' || key === 'hook' || key === 'swap') {
      aim = this.#aim(p, key);
      if (!aim) {
        p.itemAt = this.simTime + 1;
        if (!this.rules.auto) this.#send(p.ws, { t: 'noTarget', key });
        return;
      }
    }
    p.item = null;
    const near = this.#around(p, 30);
    const fx = (message) => {
      const text = JSON.stringify(message);
      // 手动场自己已经本地播过特效；自动场要连自己一起通知
      for (const q of near) if (q !== p || this.rules.auto) this.#send(q.ws, text);
    };
    if (key === 'nitro') {
      p.body.nitro = ITEMS.nitro.duration;
      p.body.vs += 9;
    } else if (key === 'shield') {
      p.body.shield = ITEMS.shield.duration;
      p.body.slow = 0;
      fx({ t: 'fx', k: 'shield', pid: p.pid });
    } else if (key === 'shockwave') {
      const { radius, push } = ITEMS.shockwave;
      for (const q of near) {
        const d = q.body;
        const dist = Math.hypot(d.s - p.body.s, d.l - p.body.l);
        if (q === p || !hittable(d) || dist > radius) continue;
        d.vl += (Math.sign(d.l - p.body.l) || (Math.random() < 0.5 ? -1 : 1)) * push * 0.8;
        d.vs *= 0.55;
        d.boost = d.turbo = d.nitro = d.drift = d.driftT = 0;
        d.spin = Math.max(d.spin, 0.8);
      }
      fx({ t: 'fx', k: 'shockwave', pid: p.pid });
    } else if (key === 'ink') {
      // 墨汁：打前方最近的 3 只；自己领跑则打身后
      const ok = (q) => q && q !== p && !q.body.finished && q.body.shield <= 0 && Math.abs(q.body.s - p.body.s) < 80;
      let targets = this.order.slice(Math.max(0, p.i - 8), p.i).reverse().filter(ok).slice(0, 3);
      if (!targets.length) targets = this.order.slice(p.i + 1, p.i + 8).filter(ok).slice(0, 3);
      for (const q of targets) {
        if (q.body.giant <= 0) q.body.slow = Math.max(q.body.slow, 0.8);
        this.#send(q.ws, { t: 'ink', by: p.name });
      }
      this.#send(p.ws, { t: 'inkfx', targets: targets.map((q) => q.pid) });
    } else if (key === 'giant') {
      grow(p.body);
      fx({ t: 'fx', k: 'giant', pid: p.pid });
    } else if (key === 'soap') {
      this.#dropSoap(p);
    } else if (key === 'zap') {
      // 电击：身前最近的 3 只
      const { targets: max, range } = ITEMS.zap;
      const targets = this.order.slice(Math.max(0, p.i - 30), p.i)
        .filter((q) => q !== p && hittable(q.body) && q.body.s > p.body.s && q.body.s - p.body.s < range)
        .sort((a, b) => a.body.s - b.body.s)
        .slice(0, max);
      for (const q of targets) zapped(q.body);
      const text = JSON.stringify({ t: 'fx', k: 'zap', pid: p.pid, targets: targets.map((q) => q.pid) });
      for (const q of new Set([p, ...near, ...targets])) this.#send(q.ws, text);
    } else if (key === 'freeze') {
      const hit = near.filter((q) => q !== p && hittable(q.body) && Math.hypot(q.body.s - p.body.s, q.body.l - p.body.l) <= ITEMS.freeze.radius);
      for (const q of hit) {
        freeze(q.body);
        this.#sync(q);
      }
      this.#tell([p, ...near], { t: 'fx', k: 'freeze', from: ref(p), targets: hit.map(ref) });
    } else if (key === 'bomb') {
      aim.bomb = ITEMS.bomb.fuse;
      aim.bombCool = ITEMS.bomb.cool;
      this.bombs.add(aim);
      this.#tell([p, aim, ...near], { t: 'fx', k: 'bomb', from: ref(p), target: ref(aim), fuse: aim.bomb });
    } else if (key === 'bait') {
      this.baits.push({ target: aim, t: ITEMS.bait.delay });
      this.#tell([p, aim, ...this.#around(aim, 30)], { t: 'fx', k: 'bait', from: ref(p), target: ref(aim) });
    } else if (key === 'hook') {
      p.body.vs += 5;
      hooked(aim.body);
      this.hooks.push({ from: p, target: aim, t: 0 });
      this.#sync(aim);
      this.#tell([p, aim, ...near], { t: 'fx', k: 'hook', from: ref(p), target: ref(aim) });
    } else if (key === 'swap') {
      p.body.guard = aim.body.guard = SWAP.beam + SWAP.protect;
      this.swaps.push({ a: p, b: aim, t: SWAP.beam });
      this.#tell([p, aim, ...near, ...this.#around(aim, 30)], { t: 'fx', k: 'swap', a: ref(p), b: ref(aim) });
    }
  }

  #tell(list, message) {
    const text = JSON.stringify(message);
    for (const q of new Set(list)) this.#send(q.ws, text);
  }

  // 服务器改了某只鸭的状态：把结果同步给本人，让本机预测跟上
  #sync(q, moved = false) {
    const d = q.body;
    const b = { vs: d.vs, vl: d.vl, spin: d.spin, slow: d.slow, frozen: d.frozen, boost: d.boost, turbo: d.turbo, nitro: d.nitro, drift: d.drift, driftT: d.driftT };
    if (moved) Object.assign(b, { s: d.s, l: d.l });
    this.#send(q.ws, { t: 'body', b });
  }

  // 与单机同样的选目标规则，名次用服务器当前排序
  #aim(p, key) {
    const me = p.body;
    const ok = (q) => q !== p && !q.body.finished && q.body.shield <= 0;
    const dist = (q) => Math.hypot(q.body.s - me.s, q.body.l - me.l);
    const closest = (list) => list.sort((a, b) => dist(a) - dist(b))[0] ?? null;
    if (key === 'bait') {
      const first = this.order.find((q) => !q.body.finished);
      if (first && first !== p) return ok(first) ? first : null;
      return closest(this.#around(p, 30).filter((q) => ok(q) && q.body.s < me.s && me.s - q.body.s < 40));
    }
    if (key === 'hook') {
      return closest(this.#around(p, 30).filter((q) => ok(q) && q.body.s - me.s > 1.5 && q.body.s - me.s < ITEMS.hook.range && Math.abs(q.body.l - me.l) < 9));
    }
    if (key === 'bomb') {
      const list = this.#around(p, 30).filter((q) => ok(q) && q.body.giant <= 0 && !q.bomb && dist(q) < ITEMS.bomb.range);
      const ahead = (q) => dist(q) + (q.body.s > me.s ? 0 : 1000);
      return list.sort((a, b) => ahead(a) - ahead(b))[0] ?? null;
    }
    // 换位：落后时抢前排，领先时和附近名次互换
    if (me.guard > 0) return null;
    const usable = (q) => ok(q) && q.body.guard <= 0 && q.body.immune <= 0;
    const rank = p.i + 1;
    const pool = rank > SWAP.protectedRank
      ? this.order.slice(0, Math.min(SWAP.topTargets, p.i)).filter(usable)
      : this.order.slice(Math.max(0, p.i - SWAP.window), p.i + SWAP.window + 1).filter(usable);
    return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
  }

  // 主动技能「震波」
  #shock(p) {
    const { radius, push } = SKILLS.shock;
    const me = p.body;
    const near = this.#around(p, 30);
    const hits = [];
    for (const q of near) {
      const d = q.body;
      const dist = Math.hypot(d.s - me.s, d.l - me.l);
      if (q === p || !hittable(d) || dist > radius) continue;
      blown(d, d.s - me.s, d.l - me.l, push * (1 - 0.5 * (dist / radius)), 0.7);
      this.#sync(q);
      hits.push(q);
    }
    // 手动场自己已经本地播过特效
    this.#tell(this.rules.auto ? near : near.filter((q) => q !== p), { t: 'fx', k: 'shock', from: ref(p), targets: hits.map(ref) });
    if (!this.rules.auto) this.#send(p.ws, { t: 'shocked', n: hits.length });
  }

  // 炸弹引信与传递、抓钩、诱饵触手、换位
  #items(dt) {
    for (const p of [...this.bombs]) {
      const d = p.body;
      p.bombCool -= dt;
      p.bomb -= dt;
      if (d.finished) {
        p.bomb = 0;
        this.bombs.delete(p);
        continue;
      }
      const around = this.#around(p, 12);
      if (p.bomb <= 0) {
        p.bomb = 0;
        this.bombs.delete(p);
        const { radius, push } = ITEMS.bomb;
        const hits = [];
        for (const q of around) {
          const dist = Math.hypot(q.body.s - d.s, q.body.l - d.l);
          if (!hittable(q.body) || dist > radius) continue;
          blown(q.body, q.body.s - d.s, q.body.l - d.l, push * (1 - 0.5 * (dist / radius)), 1.3);
          q.body.slow = Math.max(q.body.slow, 1.8);
          this.#sync(q);
          hits.push(q);
        }
        this.#tell(this.#around(p, 30), { t: 'fx', k: 'blast', from: ref(p), targets: hits.map(ref) });
        continue;
      }
      if (p.bombCool > 0) continue;
      const next = around.find((q) => q !== p && !q.bomb && hittable(q.body) && Math.hypot(q.body.s - d.s, q.body.l - d.l) < RACE.duckRadius * 2.4);
      if (!next) continue;
      next.bomb = p.bomb;
      next.bombCool = ITEMS.bomb.cool;
      p.bomb = 0;
      this.bombs.delete(p);
      this.bombs.add(next);
      this.#tell(this.#around(p, 30), { t: 'fx', k: 'bombPass', from: ref(p), target: ref(next), fuse: next.bomb });
    }
    for (let i = this.hooks.length - 1; i >= 0; i--) {
      const h = this.hooks[i];
      h.t += dt;
      const { from, target } = h;
      if (h.t > ITEMS.hook.time + 0.25 || from.body.finished || target.body.finished) this.hooks.splice(i, 1);
      else hookPull(from.body, target.body, h.t, dt);
    }
    for (let i = this.baits.length - 1; i >= 0; i--) {
      const bait = this.baits[i];
      if ((bait.t -= dt) > 0) continue;
      this.baits.splice(i, 1);
      const d = bait.target.body;
      if (d.finished) continue;
      const strike = { s: d.s + Math.max(d.vs, 6) * BAIT_WARN, l: d.l, t: BAIT_WARN, target: bait.target };
      this.strikes.push(strike);
      this.#tell(this.#around(bait.target, 30), { t: 'fx', k: 'tentacle', s: strike.s, l: strike.l });
    }
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const strike = this.strikes[i];
      if ((strike.t -= dt) > 0) continue;
      this.strikes.splice(i, 1);
      for (const q of this.#around(strike.target, 12)) if (grab(q.body, strike)) this.#send(q.ws, { t: 'grab' });
    }
    for (let i = this.swaps.length - 1; i >= 0; i--) {
      const swap = this.swaps[i];
      if ((swap.t -= dt) > 0) continue;
      this.swaps.splice(i, 1);
      const { a, b } = swap;
      if (a.body.finished || b.body.finished) continue;
      for (const key of ['s', 'l', 'vs', 'vl']) [a.body[key], b.body[key]] = [b.body[key], a.body[key]];
      [a.boxI, b.boxI] = [b.boxI, a.boxI]; // 道具箱进度跟着位置走
      this.#sync(a, true);
      this.#sync(b, true);
      this.#tell([a, b, ...this.#around(a, 20), ...this.#around(b, 20)], { t: 'fx', k: 'swapDone', a: ref(a), b: ref(b) });
    }
  }

  // 能看见这块肥皂的人：小房间发全员，大场只发给它身后会路过的那一批
  #soapAudience(p) {
    return this.order.length <= 100 ? this.order : this.order.slice(Math.max(0, p.i - 5), p.i + NET.near);
  }

  // 肥皂丢在身后 4.5 米，按里程分桶，人再多也只查脚下几块
  #dropSoap(p) {
    const half = halfAt(p.body.s, this.distance) - 0.8;
    const soap = { id: ++this.soapSeq, s: p.body.s - 4.5, l: Math.max(-half, Math.min(half, p.body.l)), at: this.simTime, owner: p.pid };
    const key = Math.floor(soap.s / SOAP_BUCKET);
    if (!this.soaps.has(key)) this.soaps.set(key, []);
    this.soaps.get(key).push(soap);
    const text = JSON.stringify({ t: 'fx', k: 'soap', pid: p.pid, id: soap.id, s: soap.s, l: soap.l });
    for (const q of new Set([p, ...this.#soapAudience(p)])) this.#send(q.ws, text);
  }

  // 鸭身一碰到盒子(前后左右都算)就拾取；一排只给一次，p.boxI 记到下一排
  #pickBox(p) {
    const d = p.body;
    const reach = boxReach(d.giant > 0 ? ITEMS.giant.scale : 1);
    const { boxes } = this;
    while (p.boxI < boxes.length && boxes[p.boxI].s < d.s - reach) p.boxI++;
    for (let i = p.boxI; i < boxes.length && boxes[i].s <= d.s + reach; i++) {
      if (Math.abs(d.l - boxes[i].l) >= reach) continue;
      const row = boxes[i].s;
      while (p.boxI < boxes.length && boxes[p.boxI].s <= row) p.boxI++;
      if (!p.item && !d.finished) {
        p.item = rollOnlineItem();
        p.itemAt = this.simTime + 0.4;
      }
      return;
    }
  }

  // from → 当前里程之间扫过的肥皂(高速时一步能跨过好几米)
  #stepOnSoap(p, from) {
    const d = p.body;
    const reach = 0.55 + RACE.duckRadius;
    for (let key = Math.floor((from - reach) / SOAP_BUCKET); key <= Math.floor((d.s + reach) / SOAP_BUCKET); key++) {
      const list = this.soaps.get(key);
      if (!list) continue;
      for (let i = list.length - 1; i >= 0; i--) {
        const soap = list[i];
        const age = this.simTime - soap.at;
        if (age > ITEMS.soap.life) {
          list.splice(i, 1);
          continue;
        }
        if (age < 0.5 || (soap.owner === p.pid && age < 2) || !canSlip(d)) continue;
        if (soap.s < from - reach || soap.s > d.s + reach || Math.abs(d.l - soap.l) > reach) continue;
        list.splice(i, 1);
        slipOn(d);
        const text = JSON.stringify({ t: 'fx', k: 'soapHit', pid: p.pid, id: soap.id });
        for (const q of new Set([p, ...this.#soapAudience(p)])) this.#send(q.ws, text);
      }
    }
  }

  // 巨无霸撞飞身边的鸭：和大乱斗弹开一样只看名次相邻的几只
  #trample() {
    const reach = RACE.duckRadius * (ITEMS.giant.scale + 1);
    for (const p of this.order) {
      const a = p.body;
      if (a.giant <= 0 || a.finished) continue;
      for (let k = Math.max(0, p.i - 8); k < Math.min(this.order.length, p.i + 9); k++) {
        const q = this.order[k];
        const b = q.body;
        if (q === p || !hittable(b) || b.bumped > 0 || Math.hypot(a.s - b.s, a.l - b.l) > reach) continue;
        const side = Math.sign(b.l - a.l) || (Math.random() < 0.5 ? -1 : 1);
        bumpedBy(b, side);
        this.#send(q.ws, { t: 'bump', side });
      }
    }
  }

  // resumeAt：房间重启前这场的发车时刻
  #start(resumeAt = 0) {
    if (this.phase !== 'lobby' || !this.players.size) return;
    this.phase = 'racing';
    this.distance = this.#distance();
    this.boxes = buildBoxes(this.distance, this.rules.boxSpacing);
    this.lairs = buildLairs(this.distance);
    const now = Date.now();
    this.startAt = resumeAt || now + NET.countdown * 1000;
    this.simTime = 0;
    this.lastTick = this.startAt;
    this.soaps = new Map();
    this.soapSeq = 0;
    this.bombs = new Set();
    this.hooks = [];
    this.baits = [];
    this.strikes = [];
    this.swaps = [];
    // 随机排位，最多 30 排(万人时同排重叠，反正没有碰撞)
    const list = [...this.players.values()];
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    list.forEach((p, i) => {
      p.body = createBody(NET.startS - (Math.floor(i / 10) % 30) * 1.8, ((i % 10) - 4.5) * 1.6);
      p.lastAction = this.startAt;
      p.i = i;
      p.bomb = 0;
      p.turboAt = 1 + Math.random() * 4; // 自动场错开首次冲刺
    });
    this.order = list;
    // 开赛瞬间在场就登记参与奖：之后离开、甚至房间被回收都领得到
    if (this.mode === 'drift') {
      const readyAt = this.startAt + (this.distance / NET.pace) * 1500;
      this.ctx.waitUntil(this.hub.driftEnroll(list.map((p) => p.account), readyAt));
      const until = this.startAt + (this.distance / (NET.pace * 0.6) + NET.grace) * 1000;
      this.ctx.waitUntil(this.hub.driftStarted(this.name, until));
      this.ctx.storage.put('startAt', this.startAt);
      this.ctx.storage.setAlarm(now + 10000);
      this.timer ??= setInterval(() => this.#tick(), TICK);
    }
    this.#broadcast({ t: 'start', in: NET.countdown * 1000, n: list.length, distance: this.distance });
    if (this.mode !== 'private' && this.mode !== 'drift') this.ctx.waitUntil(this.hub.advance(this.name));
    // 补算房间重启期间漏掉的赛程
    const behind = (now - this.startAt) / 1000;
    if (behind > 0) {
      while (this.simTime < behind && this.finishCount < list.length) this.#advance(0.12, now);
      this.lastTick = now;
    }
  }

  #asleep(p, now) {
    return !p.ws || now - p.lastAction > NET.idleAfter * 1000;
  }

  #simulate(now) {
    if (now < this.startAt) return;
    // 人多时 tick 会迟到：分小步补齐，比赛时钟跟着真实时间走
    const elapsed = Math.min(1, (now - this.lastTick) / 1000);
    this.lastTick = now;
    const steps = Math.max(1, Math.ceil(elapsed / 0.12));
    for (let i = 0; i < steps; i++) this.#advance(elapsed / steps, now);
  }

  #advance(dt, now) {
    const t0 = this.simTime;
    this.simTime += dt;
    const finish = finishS(this.distance);
    const rules = this.rules;
    const crossed = [];
    for (const p of this.players.values()) {
      const d = p.body;
      const from = d.s;
      if (rules.auto) {
        stepBody(d, { steer: wander(p.pid, this.simTime), drift: false }, dt, this.distance);
      } else {
        const asleep = this.#asleep(p, now);
        if (asleep && !d.finished) p.idle += dt;
        stepBody(d, p.input, dt, this.distance, asleep);
      }
      this.#pickBox(p);
      if (this.soaps.size) this.#stepOnSoap(p, from);
      // 大漂流：道具到手、冲刺冷却好，立即自动释放
      if (rules.auto && !d.finished) {
        if (p.item && this.simTime >= p.itemAt) this.#useItem(p);
        if (this.simTime >= p.turboAt) {
          useTurbo(d, rules.turboCooldown);
          // 震波只在身边有鸭时放
          if (d.shockCd <= 0 && this.#around(p, 6).some((q) => q !== p && Math.hypot(q.body.s - d.s, q.body.l - d.l) <= SKILLS.shock.radius) && useShock(d, rules.shockCooldown)) this.#shock(p);
        }
      }
      if (!d.finished && d.s >= finish) crossed.push(p);
    }
    if (rules.brawl) this.#bump();
    this.#trample();
    this.#items(dt);
    for (const lair of this.lairs) {
      if (!lairStrikes(lair, t0, this.simTime)) continue;
      for (const p of this.players.values()) if (grab(p.body, lair)) this.#send(p.ws, { t: 'grab' });
    }
    crossed.sort((a, b) => b.body.s - a.body.s);
    for (const p of crossed) {
      p.body.finished = true;
      p.item = null;
      p.finishRank = ++this.finishCount;
      p.time = this.simTime;
      this.firstFinish ||= now;
    }
  }

  // 大乱斗里鸭子互相弹开：只比较名次相邻的几只，人再多也是线性开销
  #bump() {
    const order = this.order;
    for (let i = 0; i < order.length; i++) {
      const a = order[i].body;
      for (let k = i + 1; k < Math.min(order.length, i + 6); k++) {
        const b = order[k].body;
        if (a.finished || b.finished || Math.abs(a.s - b.s) > 1.3 || Math.abs(a.l - b.l) > 1.3) continue;
        const side = Math.sign(a.l - b.l) || 1;
        if (a.shield <= 0) a.vl += side * 1.6;
        if (b.shield <= 0) b.vl -= side * 1.6;
      }
    }
  }

  #tick() {
    const now = Date.now();
    if (this.phase === 'lobby') {
      if (this.mode !== 'private' && this.deadline && now >= this.deadline && this.players.size >= this.minPlayers) return this.#start();
      // 大漂流候场时没人在看就停掉定时器，到点由闹钟开赛
      if (this.mode === 'drift' && ![...this.players.values()].some((p) => p.ws)) {
        clearInterval(this.timer);
        this.timer = null;
        return;
      }
      if (this.lobbyDirty || now - this.lastTop > 1000) {
        this.lastTop = now;
        this.#sendLobby();
      }
      if (now - this.lastSnap >= 500) {
        this.lastSnap = now;
        this.order = [...this.players.values()];
        this.order.forEach((p, i) => (p.i = i));
        this.#snapshot(now);
      }
      return;
    }
    if (this.phase !== 'racing') return;
    this.#simulate(now);
    const done = this.finishCount >= this.players.size ||
      (this.firstFinish && now - this.firstFinish > NET.grace * 1000) ||
      this.simTime > this.distance / (NET.pace * 0.6) + NET.grace;
    if (done) return this.#finish();
    const n = this.players.size;
    if (now - this.lastSnap >= snapEvery(n) - TICK / 2) {
      this.lastSnap = now;
      this.#rank();
      this.#snapshot(now);
    }
    if (now - this.lastTop >= 1000) {
      this.lastTop = now;
      this.#broadcast({ t: 'top', names: this.order.slice(0, 4).map((p) => [p.pid, p.name]) });
    }
  }

  #rank() {
    this.order = [...this.players.values()].sort((a, b) =>
      a.finishRank || b.finishRank ? (a.finishRank || 1e9) - (b.finishRank || 1e9) : b.body.s - a.body.s
    );
    this.order.forEach((p, i) => (p.i = i));
  }

  // AOI：整场记录只编码一次，每人切出自己前后共 60 名对手；远景轻量坐标全员共用一份
  #snapshot(now) {
    const order = this.order;
    const n = order.length;
    const records = new Uint8Array(n * NEAR_SIZE);
    const view = new DataView(records.buffer);
    const flags = order.map((p) => flagsOf(p.body, this.phase === 'racing' && now >= this.startAt && !this.rules.auto && this.#asleep(p, now)));
    order.forEach((p, i) => writeNear(view, i * NEAR_SIZE, p.pid, p.body, flags[i]));

    let far = null;
    if (n > NET.near + 1 && now - this.lastFar >= farEvery(n)) {
      this.lastFar = now;
      const stride = Math.max(1, n / NET.farMax);
      const count = Math.min(n, NET.farMax);
      far = new Uint8Array(4 + count * FAR_SIZE);
      const fv = new DataView(far.buffer);
      fv.setUint8(0, FAR);
      fv.setUint16(2, count);
      for (let k = 0; k < count; k++) {
        const p = order[Math.floor(k * stride)];
        writeFar(fv, k, p.pid, p.body, p.color);
      }
    }

    const time = this.phase === 'racing' ? Math.max(0, Math.round(this.simTime * 1000)) : 0;
    const window = NET.near + 1;
    order.forEach((p, i) => {
      if (!p.ws) return;
      // 观战时 AOI 跟着镜头目标走
      const centre = p.watch === -1 ? 0 : this.players.get(p.watch)?.i ?? i;
      const lo = Math.max(0, Math.min(centre - NET.near / 2, n - window));
      const hi = Math.min(n, lo + window);
      const fresh = [];
      for (let k = lo; k < hi; k++) {
        const q = order[k];
        if (q !== p && !p.known.has(q.pid)) {
          p.known.add(q.pid);
          fresh.push([q.pid, q.name, q.look]);
        }
      }
      if (fresh.length) this.#send(p.ws, { t: 'looks', list: fresh });
      this.#send(p.ws, encodeSnap({ flags: flags[i], item: p.item, time, total: n, rank: i + 1, body: p.body }, records, lo, hi));
      if (far) this.#send(p.ws, far);
    });
    // 观众没有自己的鸭：把镜头目标当作"自己"下发
    for (const w of this.watchers) {
      const i = w.watch === -1 ? 0 : this.players.get(w.watch)?.i ?? 0;
      const lo = Math.max(0, Math.min(i - NET.near / 2, n - window));
      const hi = Math.min(n, lo + window);
      const fresh = order.slice(lo, hi).filter((q) => !w.known.has(q.pid)).map((q) => (w.known.add(q.pid), [q.pid, q.name, q.look]));
      if (fresh.length) this.#send(w.ws, { t: 'looks', list: fresh });
      this.#send(w.ws, encodeSnap({ flags: flags[i], item: null, time, total: n, rank: i + 1, body: order[i].body }, records, lo, hi));
      if (far) this.#send(w.ws, far);
    }
  }

  // 真人匹配计分：剔除挂机，按 IP / 设备去重得到有效独立玩家，再按这批人里的名次算分
  #score() {
    const ips = new Set();
    const devices = new Set();
    const valid = this.order.filter((p) => {
      if (p.actions < 3 || p.idle > this.simTime * 0.5) return false;
      if (ips.has(p.ip) || (p.device && devices.has(p.device))) return false;
      ips.add(p.ip);
      if (p.device) devices.add(p.device);
      return true;
    });
    const n = valid.length;
    // 中途退出(没冲线)的人占名次但不得分
    const points = new Map(valid.map((p, i) => [p, p.body.finished ? pointsFor(i + 1, n) : 0]));
    return { n, points };
  }

  async #finish() {
    this.phase = 'over';
    clearInterval(this.timer);
    this.#rank();
    const order = this.order;
    const total = order.length;
    const mode = this.mode;
    const qualified = (p) => p.body.finished || (p.body.s - NET.startS) / this.distance >= NET.qualify;
    let granted = {};
    let score = null;
    try {
      if (mode === 'drift') {
        const topCut = Math.max(1, Math.ceil(total * DRIFT_REWARD.topShare));
        // 参与奖人人有份；名次奖只看完赛达标，报了名不在线一样发
        const list = order.map((p, i) => {
          const eligible = total > 1 && qualified(p);
          return { p, champion: eligible && i === 0, top: eligible && i < topCut };
        });
        const champion = list.find((r) => r.champion);
        granted = await this.hub.driftAward(
          list.map((r) => ({ pid: r.p.account, champion: r.champion, top: r.top })),
          champion && { name: champion.p.name, skin: champion.p.look.skin },
          { at: driftOpensAt(this.name), total, board: order.slice(0, 10).map((p) => p.name) }
        );
      } else if (this.rules.ranked) {
        score = this.#score();
        await this.hub.rankedAward([...score.points].map(([p, points]) => ({ pid: p.account, points, name: p.name, skin: p.look.skin })));
      }
    } catch (error) {
      console.error('award failed', error);
    }
    const board = order.slice(0, 10).map((p, i) => ({ rank: i + 1, name: p.name, pid: p.pid }));
    order.forEach((p, i) => {
      this.#send(p.ws, {
        t: 'result', rank: i + 1, total, board, time: p.time || this.simTime, finished: p.body.finished, qualified: qualified(p),
        reward: granted[p.account] ?? null,
        score: score && { n: score.n, min: RANKED.min, multiplier: multiplierOf(score.n), points: score.points.get(p) ?? 0 }
      });
    });
    for (const w of this.watchers) this.#send(w.ws, { t: 'result', spectator: true, rank: 0, total, board, time: this.simTime });
    const sockets = [...order, ...this.watchers].map((p) => p.ws).filter(Boolean);
    if (mode === 'drift') {
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
    }
    this.#reset();
    for (const ws of sockets) ws.close(1000, 'finished');
  }
}
