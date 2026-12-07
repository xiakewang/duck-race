// 一个房间 = 一场比赛。kind: global(大漂流，自动倒计时) / private(好友房，房主发车)。服务器权威模拟，零人机。
import { DurableObject } from 'cloudflare:workers';
import { ITEMS } from '../../src/config.js';
import { NET, createBody, stepBody, useTurbo, buildBoxes, buildLairs, lairStrikes, grab, finishS } from '../../src/net/sim.js';
import { writeNear, writeFar, encodeSnap, flagsOf, sanitizeLook, cleanName, SKIN_KEYS, NEAR_SIZE, FAR_SIZE, FAR } from '../../src/net/protocol.js';

const TICK = 100;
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

  get kind() {
    return this.name.startsWith('p') ? 'private' : 'global';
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
          player = await this.#join(server, message);
        }
      } catch (error) {
        console.error('room message', error);
      }
    });
    const gone = () => player && this.#leave(player, server);
    server.addEventListener('close', gone);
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
    for (const p of this.players.values()) this.#send(p.ws, text);
  }

  #refuse(ws, t, m) {
    this.#send(ws, { t, m });
    ws.close(1000, t);
    return null;
  }

  async #join(ws, hello) {
    const account = await this.hub.player(hello.token);
    if (!account) return this.#refuse(ws, 'err', '会话已失效，请刷新页面');
    if (this.kind === 'private' && !this.config) {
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
    if (this.phase !== 'lobby') return this.#refuse(ws, this.kind === 'global' ? 'moved' : 'err', '比赛已经开始');
    if (this.kind === 'private' && this.players.size >= this.config.max) return this.#refuse(ws, 'err', '房间已满');

    const look = sanitizeLook(hello.look, account.ent);
    const pid = this.nextPid++;
    const player = {
      pid, account: account.pid, ws, name: cleanName(hello.name), look, color: SKIN_KEYS.indexOf(look.skin),
      body: createBody(NET.startS - 2 - Math.random() * 24, (Math.random() - 0.5) * 14),
      input: { steer: 0, drift: false }, lastAction: Date.now(), ready: false, item: null, boxI: 0, known: new Set(),
      finishRank: 0, time: 0
    };
    this.players.set(pid, player);
    if (this.kind === 'global') this.#countdownOnJoin();
    this.#welcome(player);
    this.#lobbyState();
    this.timer ??= setInterval(() => this.#tick(), TICK);
    return player;
  }

  #welcome(p) {
    this.#send(p.ws, {
      t: 'welcome', pid: p.pid, kind: this.kind, phase: this.phase, code: this.kind === 'private' ? this.name.slice(1) : '',
      distance: this.#distance(), startIn: this.phase === 'racing' ? Math.max(0, this.startAt - Date.now()) : 0,
      elapsed: this.phase === 'racing' ? Math.max(0, Date.now() - this.startAt) : 0, x: p.body.s, l: p.body.l
    });
    if (this.phase === 'lobby') this.#lobbyState();
  }

  #distance() {
    return this.kind === 'private' ? this.config.distance : NET.globalDistance;
  }

  // 第 2 人开 15 秒；之后每人 +2 秒(总上限 30 秒)；满 50 人锁定最后 5 秒
  #countdownOnJoin() {
    const { first, extend, max, lockAt, lock } = NET.lobby;
    const now = Date.now();
    const n = this.players.size;
    if (n < 2) return;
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
    if (this.kind === 'global') return this.#broadcast(base);
    const host = this.#host();
    const players = [...this.players.values()].map((p) => ({ pid: p.pid, name: p.name, skin: p.look.skin, ready: p.ready, host: p === host }));
    this.#broadcast({ ...base, max: this.config.max, players });
  }

  #leave(player, ws) {
    // 房间重置后迟到的 close 事件不能删掉新一局里同号的人
    if (this.players.get(player.pid) !== player || player.ws !== ws) return;
    player.ws = null;
    // 比赛中断线：不踢出、不代打，鸭子随水流自由漂流
    if (this.phase !== 'lobby') return;
    this.players.delete(player.pid);
    if (this.kind === 'global' && this.players.size < 2) {
      this.deadline = 0;
      this.locked = false;
    }
    if (!this.players.size) this.#reset();
    else this.#lobbyState();
  }

  #message(p, m) {
    const host = this.kind === 'private' && this.phase === 'lobby' && this.#host() === p;
    if (m.t === 'in') {
      p.input = { steer: Math.max(-1, Math.min(1, Number(m.st) || 0)), drift: Boolean(m.d) };
      p.lastAction = Date.now();
    } else if (m.t === 'a') p.lastAction = Date.now(); // 按住不放的心跳
    else if (m.t === 'turbo') {
      p.lastAction = Date.now();
      if (this.#running()) useTurbo(p.body);
    } else if (m.t === 'item') {
      p.lastAction = Date.now();
      if (this.#running()) this.#useItem(p);
    } else if (m.t === 'ready' && this.phase === 'lobby') {
      p.ready = Boolean(m.v);
      this.#lobbyState();
    } else if (m.t === 'cfg' && host) {
      this.config.distance = clampDistance(m.distance);
      this.config.max = Math.max(this.players.size, clampMax(m.max));
      this.#lobbyState();
    } else if (m.t === 'go' && host) this.#start();
  }

  #running() {
    return this.phase === 'racing' && Date.now() >= this.startAt;
  }

  #useItem(p) {
    const key = p.item;
    if (!key || p.body.finished) return;
    p.item = null;
    if (key === 'nitro') {
      p.body.nitro = ITEMS.nitro.duration;
      p.body.vs += 9;
      return;
    }
    // 墨汁：打前方最近的 3 只；自己领跑则打身后
    const i = this.order.indexOf(p);
    const ok = (q) => q && q !== p && !q.body.finished && Math.abs(q.body.s - p.body.s) < 80;
    let targets = this.order.slice(Math.max(0, i - 8), i).reverse().filter(ok).slice(0, 3);
    if (!targets.length) targets = this.order.slice(i + 1, i + 8).filter(ok).slice(0, 3);
    for (const q of targets) {
      q.body.slow = Math.max(q.body.slow, 0.8);
      this.#send(q.ws, { t: 'ink', by: p.name });
    }
    this.#send(p.ws, { t: 'inkfx', targets: targets.map((q) => q.pid) });
  }

  #start() {
    if (this.phase !== 'lobby' || !this.players.size) return;
    this.phase = 'racing';
    this.distance = this.#distance();
    this.boxes = buildBoxes(this.distance);
    this.lairs = buildLairs(this.distance);
    const now = Date.now();
    this.startAt = now + NET.countdown * 1000;
    this.simTime = 0;
    this.lastTick = this.startAt;
    // 随机排位，最多 30 排(万人时同排重叠，反正没有碰撞)
    const list = [...this.players.values()];
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    list.forEach((p, i) => {
      p.body = createBody(NET.startS - (Math.floor(i / 10) % 30) * 1.8, ((i % 10) - 4.5) * 1.6);
      p.lastAction = this.startAt;
    });
    this.order = list;
    this.#broadcast({ t: 'start', in: NET.countdown * 1000, n: list.length, distance: this.distance });
    if (this.kind === 'global') this.ctx.waitUntil(this.hub.advance(this.name));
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
    const crossed = [];
    for (const p of this.players.values()) {
      const d = p.body;
      stepBody(d, p.input, dt, this.distance, this.#asleep(p, now));
      while (p.boxI < this.boxes.length && this.boxes[p.boxI].s <= d.s) {
        const box = this.boxes[p.boxI++];
        if (!p.item && !d.finished && Math.abs(d.l - box.l) < 1.7) p.item = Math.random() < 0.55 ? 'ink' : 'nitro';
      }
      if (!d.finished && d.s >= finish) crossed.push(p);
    }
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

  #tick() {
    const now = Date.now();
    if (this.phase === 'lobby') {
      if (this.kind === 'global' && this.deadline && now >= this.deadline && this.players.size >= 2) return this.#start();
      if (this.lobbyDirty || now - this.lastTop > 1000) {
        this.lastTop = now;
        this.#sendLobby();
      }
      if (now - this.lastSnap >= 500) {
        this.lastSnap = now;
        this.order = [...this.players.values()];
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
  }

  // AOI：整场记录只编码一次，每人切出自己前后共 60 名对手；远景轻量坐标全员共用一份
  #snapshot(now) {
    const order = this.order;
    const n = order.length;
    const records = new Uint8Array(n * NEAR_SIZE);
    const view = new DataView(records.buffer);
    const flags = order.map((p) => flagsOf(p.body, this.phase === 'racing' && now >= this.startAt && this.#asleep(p, now)));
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
      const lo = Math.max(0, Math.min(i - NET.near / 2, n - window));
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
  }

  async #finish() {
    this.phase = 'over';
    clearInterval(this.timer);
    this.#rank();
    const order = this.order;
    const total = order.length;
    const topCut = Math.max(10, Math.ceil(total * 0.01));
    const qualified = (p) => p.body.finished || (p.body.s - NET.startS) / this.distance >= NET.qualify;
    const results = order.map((p, i) => ({
      p, rank: i + 1, champion: i === 0 && total > 1 && qualified(p), top: i < topCut && total > 1 && qualified(p), finisher: qualified(p)
    }));
    let granted = {};
    if (this.kind === 'global') {
      const champion = results.find((r) => r.champion);
      try {
        granted = await this.hub.award(results.filter((r) => r.finisher).map((r) => ({ pid: r.p.account, champion: r.champion, top: r.top, finisher: true })), champion?.p.name);
      } catch (error) {
        console.error('award failed', error);
      }
    }
    const board = order.slice(0, 10).map((p, i) => ({ rank: i + 1, name: p.name, pid: p.pid }));
    for (const { p, rank } of results) {
      this.#send(p.ws, {
        t: 'result', rank, total, board, time: p.time || this.simTime, finished: p.body.finished, qualified: qualified(p),
        reward: granted[p.account] ?? null
      });
    }
    const sockets = order.map((p) => p.ws).filter(Boolean);
    this.#reset();
    for (const ws of sockets) ws.close(1000, 'finished');
  }
}
