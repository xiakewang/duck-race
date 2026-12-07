// 全局单例：账号与游客档案、邀请、卡密、自选券、大漂流奖励、房间码
import { DurableObject } from 'cloudflare:workers';
import { PACKS, PAID_SKINS, INVITE } from '../../src/catalog.js';
import { cleanName } from '../../src/net/protocol.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 去掉易混的 0 O 1 I
const random = (n, alphabet = ALPHABET) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => alphabet[b % alphabet.length]).join('');
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
const utcDay = () => new Date().toISOString().slice(0, 10);
const fail = (error) => ({ error });

async function hashPassword(password, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100000 }, key, 256);
  return hex(bits);
}

export const entOf = (p) => ({
  vouchers: p.vouchers, paid: p.paid, diy: p.diy, exclusive: p.exclusive, invites: p.invites, nickname: p.nickname,
  inviteCode: p.inviteCode, registered: Boolean(p.hash), invitedBy: Boolean(p.invitedBy)
});

export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.store = ctx.storage;
    this.hits = new Map(); // 简易限流(内存即可)
  }

  #limited(key, max, windowMs) {
    const now = Date.now();
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < windowMs);
    list.push(now);
    this.hits.set(key, list);
    if (this.hits.size > 5000) this.hits.clear();
    return list.length > max;
  }

  async #byToken(token) {
    if (typeof token !== 'string' || !token) return null;
    const pid = await this.store.get(`t:${token}`);
    return pid ? ((await this.store.get(`p:${pid}`)) ?? null) : null;
  }

  #put(p) {
    return this.store.put(`p:${p.pid}`, p);
  }

  async #issue(pid) {
    const token = random(40);
    await this.store.put(`t:${token}`, pid);
    return token;
  }

  // 打开游戏时调用：没有有效 token 就建一个游客档案；顺带领走离线时的大漂流奖励
  async session(token, ip) {
    let p = await this.#byToken(token);
    if (!p) {
      if (this.#limited(`guest:${ip}`, 300, 3600e3)) return fail('请求过于频繁');
      p = { pid: random(16), nickname: '', hash: '', salt: '', inviteCode: '', invites: 0, invitedBy: '', vouchers: 0, paid: [], diy: false, exclusive: [], progress: null, pending: [], daily: {} };
      await this.#put(p);
      token = await this.#issue(p.pid);
    }
    const pending = p.pending;
    if (pending.length) {
      p.pending = [];
      await this.#put(p);
    }
    return { token, ent: entOf(p), progress: p.progress, pending };
  }

  async register(token, nickname, password, progress, ip) {
    const p = await this.#byToken(token);
    if (!p) return fail('会话已失效，请刷新页面');
    if (p.hash) return fail('当前已是注册账号');
    if (this.#limited(`reg:${ip}`, 10, 86400e3)) return fail('今天注册次数过多');
    const name = String(nickname ?? '').trim();
    if (name.length < 2 || name.length > 8) return fail('昵称需 2~8 个字');
    if (typeof password !== 'string' || password.length < 4 || password.length > 64) return fail('密码至少 4 位');
    const key = `n:${name.toLowerCase()}`;
    const salt = random(16);
    const hash = await hashPassword(password, salt);
    // 哈希是异步的，占名检查放在它之后，避免并发注册同一昵称
    if (await this.store.get(key)) return fail('昵称已被占用');
    let inviteCode = random(6);
    while (await this.store.get(`i:${inviteCode}`)) inviteCode = random(6);
    Object.assign(p, { nickname: name, salt, hash, inviteCode, progress: this.#clip(progress) ?? p.progress });
    await this.store.put(key, p.pid);
    await this.store.put(`i:${inviteCode}`, p.pid);
    await this.#put(p);
    return { token, ent: entOf(p) };
  }

  // 登录：当前游客身上的券和权益并入账号，不丢东西
  async login(token, nickname, password, ip) {
    const name = String(nickname ?? '').trim().toLowerCase();
    if (this.#limited(`login:${ip}`, 20, 600e3) || this.#limited(`login:${name}`, 10, 600e3)) return fail('尝试次数过多，请稍后再试');
    const pid = await this.store.get(`n:${name}`);
    const account = pid && (await this.store.get(`p:${pid}`));
    if (!account || (await hashPassword(String(password ?? ''), account.salt)) !== account.hash) return fail('昵称或密码不对');
    const guest = await this.#byToken(token);
    if (guest && !guest.hash && guest.pid !== account.pid) {
      account.vouchers += guest.vouchers;
      account.paid = [...new Set([...account.paid, ...guest.paid])];
      account.exclusive = [...new Set([...account.exclusive, ...guest.exclusive])];
      account.diy ||= guest.diy;
      account.pending.push(...guest.pending);
      await this.store.delete([`p:${guest.pid}`, `t:${token}`]);
    }
    const pending = account.pending;
    account.pending = [];
    await this.#put(account);
    return { token: await this.#issue(account.pid), ent: entOf(account), progress: account.progress, pending };
  }

  #clip(progress) {
    return progress && typeof progress === 'object' && JSON.stringify(progress).length < 30000 ? progress : null;
  }

  async saveProgress(token, progress) {
    const p = await this.#byToken(token);
    if (!p?.hash) return fail('未登录');
    p.progress = this.#clip(progress) ?? p.progress;
    await this.#put(p);
    return { ok: true };
  }

  async redeem(token, input, ip) {
    const p = await this.#byToken(token);
    if (!p) return fail('会话已失效，请刷新页面');
    if (this.#limited(`redeem:${ip}`, 20, 600e3)) return fail('尝试次数过多，请稍后再试');
    const code = String(input ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const record = code && (await this.store.get(`c:${code}`));
    if (!record) return fail('卡密无效');
    if (record.usedBy) return fail('卡密已被使用');
    const pack = PACKS[record.type];
    let text = '';
    if (pack.vouchers) {
      p.vouchers += pack.vouchers;
      text = `限定皮肤自选券 +${pack.vouchers}`;
    } else if (pack.unlock) {
      const fresh = pack.unlock.filter((s) => !p.paid.includes(s));
      p.paid.push(...fresh);
      const refund = pack.unlock.length - fresh.length; // 已拥有的那款折成自选券
      p.vouchers += refund;
      text = `情侣 CP 已解锁${refund ? ` · 重复部分折算自选券 +${refund}` : ''}`;
    } else {
      if (p.diy) return fail('DIY 出战权已解锁，卡密未被消耗');
      p.diy = true;
      text = 'DIY「保存并出战」已解锁';
    }
    record.usedBy = p.pid;
    record.usedAt = Date.now();
    await this.store.put(`c:${code}`, record);
    await this.#put(p);
    return { ent: entOf(p), text };
  }

  async pick(token, skin) {
    const p = await this.#byToken(token);
    if (!p) return fail('会话已失效，请刷新页面');
    if (!PAID_SKINS.includes(skin)) return fail('这款不在自选池');
    if (p.paid.includes(skin)) return fail('已经拥有这款');
    if (p.vouchers < 1) return fail('自选券不足');
    p.vouchers -= 1;
    p.paid.push(skin);
    await this.#put(p);
    return { ent: entOf(p) };
  }

  // 填写邀请码：必须是注册账号(才算「邀请好友注册」)，每人只能填一次
  async invite(token, input) {
    const p = await this.#byToken(token);
    if (!p?.hash) return fail('注册账号后才能填写邀请码');
    if (p.invitedBy) return fail('已经填写过邀请码');
    const code = String(input ?? '').trim().toUpperCase();
    const hostPid = await this.store.get(`i:${code}`);
    const host = hostPid && (await this.store.get(`p:${hostPid}`));
    if (!host) return fail('邀请码不存在');
    if (host.pid === p.pid) return fail('不能填自己的邀请码');
    if (host.invitedBy === p.pid) return fail('不能互相邀请');
    p.invitedBy = host.pid;
    host.invites += 1;
    await this.#put(p);
    await this.#put(host);
    return { ent: entOf(p), unlocks: INVITE };
  }

  async player(token) {
    const p = await this.#byToken(token);
    return p ? { pid: p.pid, ent: entOf(p) } : null;
  }

  // 大漂流结算(整场一次调用)。券/专属外观直接记权益；冠军与前 1% 每人每天各一次；本地类奖励排进 pending
  async award(list, championName) {
    const day = utcDay();
    const granted = {};
    for (let i = 0; i < list.length; i += 100) {
      const batch = list.slice(i, i + 100);
      const found = await this.store.get(batch.map((e) => `p:${e.pid}`));
      const writes = {};
      for (const entry of batch) {
        const p = found.get(`p:${entry.pid}`);
        if (!p) continue;
        const got = { champion: false, top: false, finisher: entry.finisher };
        if (entry.champion && p.daily.champion !== day) {
          p.daily.champion = day;
          p.vouchers += 1;
          for (const ref of ['acc:globalCrown', 'trail:gilded']) if (!p.exclusive.includes(ref)) p.exclusive.push(ref);
          got.champion = true;
        }
        if (entry.top && p.daily.top !== day) {
          p.daily.top = day;
          if (!p.exclusive.includes('trail:surfer')) p.exclusive.push('trail:surfer');
          got.top = true;
        }
        if (got.top || got.finisher) p.pending = [...p.pending, { top: got.top, finisher: got.finisher }].slice(-20);
        granted[entry.pid] = got;
        writes[`p:${p.pid}`] = p;
      }
      await this.store.put(writes);
    }
    if (championName) await this.store.put('champion', { name: cleanName(championName), date: day });
    return granted;
  }

  async champion() {
    return (await this.store.get('champion')) ?? null;
  }

  async globalRoom() {
    return `g${(await this.store.get('seq')) ?? 1}`;
  }

  // 一场开赛后，后来的人去下一间
  async advance(name) {
    const seq = (await this.store.get('seq')) ?? 1;
    if (name === `g${seq}`) await this.store.put('seq', seq + 1);
  }

  async createRoom(token, config, ip) {
    const p = await this.#byToken(token);
    if (!p) return fail('会话已失效，请刷新页面');
    if (this.#limited(`room:${ip}`, 30, 600e3)) return fail('开房太频繁，请稍后再试');
    let code;
    let old;
    do {
      code = random(6, '0123456789');
      old = await this.store.get(`room:${code}`);
    } while (old && Date.now() - old.at < 86400e3);
    await this.store.put(`room:${code}`, { distance: config.distance, max: config.max, owner: p.pid, at: Date.now() });
    return { code };
  }

  async roomConfig(code) {
    const room = await this.store.get(`room:${code}`);
    return room && Date.now() - room.at < 86400e3 ? room : null;
  }

  async createCodes(type, count) {
    if (!PACKS[type]) return fail(`type 必须是 ${Object.keys(PACKS).join(' / ')}`);
    const codes = [];
    for (let i = 0; i < Math.min(100, Math.max(1, count | 0)); i++) {
      const code = random(12);
      await this.store.put(`c:${code}`, { type, createdAt: Date.now(), usedBy: '' });
      codes.push(`${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}`);
    }
    return { type, codes };
  }
}
