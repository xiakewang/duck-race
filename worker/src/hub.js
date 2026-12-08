// 全局单例：账号与游客档案、邀请、卡密、自选券、积分排行榜、大漂流奖励、房间码
import { DurableObject } from 'cloudflare:workers';
import { PACKS, PAID_SKINS, INVITE, CODE_ALPHABET, TEMP_REFS } from '../../src/catalog.js';
import { RANKED, HALL, DRIFT_REWARD, TEMP_HOURS, dailyReward, serverDay, nextServerMidnight, nextOpening, driftRoom } from '../../src/net/rank.js';
import { cleanName } from '../../src/net/protocol.js';
import { GUMROAD_PRODUCTS, licenseKey, verifyLicense } from './gumroad.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 卡密与会话令牌
const random = (n, alphabet = ALPHABET) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => alphabet[b % alphabet.length]).join('');
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
const fail = (error) => ({ error });

async function hashPassword(password, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100000 }, key, 256);
  return hex(bits);
}

const blank = (pid) => ({
  pid, uid: '', nickname: '', hash: '', salt: '', inviteCode: '', invites: 0, invitedBy: '', vouchers: 0, paid: [], diy: false,
  exclusive: [], temp: {}, total: 0, day: { date: '', points: 0 }, progress: null, pending: [], daily: {}
});

export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.store = ctx.storage;
    this.hits = new Map(); // 简易限流(内存即可)
    this.settledDay = '';
    this.verifying = new Set(); // 正在向 Gumroad 验证的激活码
  }

  #limited(key, max, windowMs) {
    const now = Date.now();
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < windowMs);
    list.push(now);
    this.hits.set(key, list);
    if (this.hits.size > 5000) this.hits.clear();
    return list.length > max;
  }

  async #load(pid) {
    const p = pid && (await this.store.get(`p:${pid}`));
    return p ? { ...blank(pid), ...p } : null; // 老档案补齐新字段
  }

  async #byToken(token) {
    if (typeof token !== 'string' || !token) return null;
    return this.#load(await this.store.get(`t:${token}`));
  }

  #put(p) {
    return this.store.put(`p:${p.pid}`, p);
  }

  async #issue(pid) {
    const token = random(40);
    await this.store.put(`t:${token}`, pid);
    return token;
  }

  async #ensureCode(p) {
    if (p.inviteCode) return;
    do p.inviteCode = random(6, CODE_ALPHABET);
    while (await this.store.get(`i:${p.inviteCode}`));
    await this.store.put(`i:${p.inviteCode}`, p.pid);
  }

  // 全局唯一的 6 位数字 UID：玩家看到和登录用的账号号码，一经分配不变(pid 是内部存储键，二者一一对应)
  async #ensureUid(p, nickname) {
    if (!p.uid) {
      do p.uid = `${1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 9)}${random(5, '0123456789')}`;
      while (await this.store.get(`u:${p.uid}`));
      await this.store.put(`u:${p.uid}`, p.pid);
    }
    // 昵称只用于显示，允许重名
    if (!p.nickname) p.nickname = String(nickname ?? '').trim() ? cleanName(nickname) : `鸭友${p.uid.slice(-4)}`;
  }

  async #ent(p) {
    const now = Date.now();
    const board = (await this.store.get('board:total')) ?? [];
    return {
      vouchers: p.vouchers, paid: p.paid, diy: p.diy, exclusive: p.exclusive, invites: p.invites, uid: p.uid, nickname: p.nickname,
      inviteCode: p.inviteCode, hasPassword: Boolean(p.hash), invitedBy: Boolean(p.invitedBy), total: p.total,
      temp: Object.fromEntries(Object.entries(p.temp).filter(([ref, until]) => TEMP_REFS.includes(ref) && until > now)),
      hall: board.slice(0, HALL).some((row) => row.pid === p.pid)
    };
  }

  // 打开游戏时调用：没有有效 token 就建一个游客档案；顺带领走离线时排队的奖励
  async session(token, ip, nickname) {
    await this.#settle();
    let p = await this.#byToken(token);
    if (!p) {
      if (this.#limited(`guest:${ip}`, 300, 3600e3)) return fail('请求过于频繁');
      p = blank(random(16));
      token = await this.#issue(p.pid);
    }
    await this.#ensureUid(p, nickname);
    await this.#ensureCode(p);
    this.#claimOwed(p);
    const pending = p.pending;
    p.pending = [];
    await this.#put(p);
    return { token, ent: await this.#ent(p), progress: p.progress, pending };
  }

  async rename(token, nickname) {
    const p = await this.#byToken(token);
    if (!p) return fail('会话已失效，请刷新页面');
    if (this.#limited(`name:${p.pid}`, 40, 600e3)) return fail('尝试次数过多，请稍后再试');
    if (!String(nickname ?? '').trim()) return fail('昵称不能为空');
    p.nickname = cleanName(nickname);
    await this.#put(p);
    // 榜上的显示名跟着改
    for (const key of ['board:total', `board:day:${serverDay()}`]) {
      const board = (await this.store.get(key)) ?? [];
      const row = board.find((r) => r.pid === p.pid);
      if (!row) continue;
      row.name = p.nickname;
      await this.store.put(key, board);
    }
    return { ent: await this.#ent(p) };
  }

  async setPassword(token, password) {
    const p = await this.#byToken(token);
    if (!p) return fail('会话已失效，请刷新页面');
    if (this.#limited(`pass:${p.pid}`, 20, 600e3)) return fail('尝试次数过多，请稍后再试');
    if (typeof password !== 'string' || password.length < 4 || password.length > 64) return fail('密码至少 4 位');
    p.salt = random(16);
    p.hash = await hashPassword(password, p.salt);
    await this.#put(p);
    return { ent: await this.#ent(p) };
  }

  // UID + 密码登录。当前设备上还没设密码的临时账号，其券、权益、积分和邀请关系并入登录的账号
  async login(token, uid, password, ip) {
    const id = String(uid ?? '').trim();
    // UID 只有 6 位，按网络和账号两头限次，防止撞库
    if (this.#limited(`login:${ip}`, 20, 600e3) || this.#limited(`login:${id}`, 10, 600e3) || this.#limited(`login-day:${id}`, 60, 86400e3)) {
      return fail('尝试次数过多，请稍后再试');
    }
    const account = /^\d{6}$/.test(id) ? await this.#load(await this.store.get(`u:${id}`)) : null;
    if (!account?.hash || (await hashPassword(String(password ?? ''), account.salt)) !== account.hash) return fail('UID 或密码不对');
    const guest = await this.#byToken(token);
    if (guest && !guest.hash && guest.pid !== account.pid) await this.#absorb(account, guest, token);
    this.#claimOwed(account);
    const pending = account.pending;
    account.pending = [];
    await this.#put(account);
    return { token: await this.#issue(account.pid), ent: await this.#ent(account), progress: account.progress, pending };
  }

  async #absorb(account, guest, token) {
    const today = serverDay();
    account.vouchers += guest.vouchers;
    account.paid = [...new Set([...account.paid, ...guest.paid])];
    account.exclusive = [...new Set([...account.exclusive, ...guest.exclusive])];
    account.diy ||= guest.diy;
    account.pending.push(...guest.pending);
    for (const [ref, until] of Object.entries(guest.temp)) account.temp[ref] = Math.max(account.temp[ref] ?? 0, until);
    account.invites += guest.invites;
    account.invitedBy ||= guest.invitedBy === account.pid ? '' : guest.invitedBy;
    if (guest.inviteCode) await this.store.put(`i:${guest.inviteCode}`, account.pid); // 游客时发出去的码继续有效
    account.total += guest.total;
    const points = (p) => (p.day.date === today ? p.day.points : 0);
    account.day = { date: today, points: points(account) + points(guest) };
    for (const [key, value] of [['board:total', account.total], [`board:day:${today}`, account.day.points]]) {
      const board = ((await this.store.get(key)) ?? []).filter((row) => row.pid !== guest.pid);
      await this.store.put(key, board);
      const old = board.find((row) => row.pid === account.pid);
      if (value > 0) await this.#rank(key, account, value, old?.name ?? account.nickname, old?.skin ?? 'classic');
    }
    await this.store.delete([`p:${guest.pid}`, `t:${token}`, `u:${guest.uid}`]);
  }

  #clip(progress) {
    return progress && typeof progress === 'object' && JSON.stringify(progress).length < 30000 ? progress : null;
  }

  async saveProgress(token, progress) {
    const p = await this.#byToken(token);
    if (!p) return fail('未登录');
    p.progress = this.#clip(progress) ?? p.progress;
    await this.#put(p);
    return { ok: true };
  }

  async redeem(token, input, ip) {
    const p = await this.#byToken(token);
    if (!p) return fail('会话已失效，请刷新页面');
    if (this.#limited(`redeem:${ip}`, 20, 600e3)) return fail('尝试次数过多，请稍后再试');
    const key = licenseKey(input);
    if (key) return this.#redeemLicense(token, p, key);
    const code = String(input ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const record = code && (await this.store.get(`c:${code}`));
    if (!record) return fail('卡密无效');
    if (record.usedBy) return fail('卡密已被使用');
    const pack = PACKS[record.type];
    if (pack.diy && p.diy) return fail('DIY 出战权已解锁，卡密未被消耗');
    const text = this.#grant(p, pack);
    record.usedBy = p.pid;
    record.usedAt = Date.now();
    await this.store.put(`c:${code}`, record);
    await this.#put(p);
    return { ent: await this.#ent(p), text };
  }

  // 把卡包内容记到档案上，返回提示文案
  #grant(p, pack) {
    if (pack.vouchers) {
      p.vouchers += pack.vouchers;
      return `限定皮肤自选券 +${pack.vouchers}`;
    }
    if (pack.unlock) {
      const fresh = pack.unlock.filter((s) => !p.paid.includes(s));
      p.paid.push(...fresh);
      const refund = pack.unlock.length - fresh.length; // 已拥有的那款折成自选券
      p.vouchers += refund;
      return refund ? `情侣 CP 已解锁 · 重复部分折算自选券 +${refund}` : '情侣 CP 已解锁';
    }
    p.diy = true;
    return 'DIY「保存并出战」已解锁';
  }

  // Gumroad 激活码。g:<码> 记录已经兑给了谁：能在本地拦下的就不去请求，免得白白消耗次数
  async #redeemLicense(token, player, key) {
    const record = await this.store.get(`g:${key}`);
    if (record) {
      if (record.usedBy.includes(player.pid)) return fail('你已经兑换过这个激活码');
      if (record.usedBy.length >= GUMROAD_PRODUCTS.find((g) => g.type === record.type).maxUses) return fail('卡密已被使用');
      if (PACKS[record.type].unlock?.every((s) => player.paid.includes(s))) return fail('你已拥有这套皮肤，激活码未被消耗');
    }
    // 外部请求期间 Durable Object 会处理别的消息，同一个码要自己加锁
    if (this.verifying.has(key)) return fail('正在验证中，请稍候');
    this.verifying.add(key);
    try {
      const result = await verifyLicense(key);
      if (result.unavailable) return fail('暂时连不上 Gumroad，请稍后再试');
      if (result.invalid) return fail('卡密无效');
      if (result.revoked) return fail('订单已退款或有争议，激活码已失效');
      const { type, maxUses } = result.product;
      if (!(result.uses <= maxUses)) return fail('卡密已被使用');
      const p = await this.#byToken(token); // 等待期间档案可能变过，重新读取
      if (!p) return fail('会话已失效，请刷新页面');
      const text = this.#grant(p, PACKS[type]);
      const usedBy = [...((await this.store.get(`g:${key}`))?.usedBy ?? []), p.pid];
      await this.store.put({ [`g:${key}`]: { type, usedBy, usedAt: Date.now() }, [`p:${p.pid}`]: p });
      return { ent: await this.#ent(p), text };
    } finally {
      this.verifying.delete(key);
    }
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
    return { ent: await this.#ent(p) };
  }

  // 填写好友邀请码：只禁止填自己的，每个账号终身一次(允许两人互填；同一网络/设备不拦)
  async bindInvite(token, input, ip) {
    const p = await this.#byToken(token);
    if (!p) return fail('会话已失效，请刷新页面');
    if (p.invitedBy) return fail('已经填写过邀请码');
    if (this.#limited(`bind:${ip}`, 60, 600e3)) return fail('尝试次数过多，请稍后再试'); // 只防穷举邀请码
    const code = String(input ?? '').trim().toUpperCase();
    const host = await this.#load(await this.store.get(`i:${code}`));
    if (!host) return fail('邀请码不存在');
    if (host.pid === p.pid) return fail('不能填自己的邀请码');

    p.invitedBy = host.pid;
    const pending = [...p.pending, { kind: 'invitee', refresh: INVITE.gift }];
    p.pending = [];
    host.invites += 1;
    if (host.invites === INVITE.twinstar) host.pending.push({ kind: 'inviter', skin: true });
    else if (host.invites <= INVITE.cap) host.pending.push({ kind: 'inviter', refresh: INVITE.bonus });
    await this.#put(p);
    await this.#put(host);
    return { ent: await this.#ent(p), pending };
  }

  async player(token) {
    const p = await this.#byToken(token);
    return p ? { pid: p.pid, ent: await this.#ent(p) } : null;
  }

  /* ---------------------------------------------------------------- 积分榜 */

  // 只保留前 100：积分只增不减，每次有人加分时并入再截断即可
  async #rank(key, p, points, name, skin) {
    const board = ((await this.store.get(key)) ?? []).filter((row) => row.pid !== p.pid);
    board.push({ pid: p.pid, name: p.nickname || cleanName(name), skin, points, at: Date.now() });
    board.sort((a, b) => b.points - a.points || a.at - b.at);
    await this.store.put(key, board.slice(0, RANKED.board));
  }

  // 真人匹配结算(整场一次调用)：list = [{ pid, points, name, skin }]
  async rankedAward(list) {
    await this.#settle();
    const today = serverDay();
    for (const entry of list) {
      if (!(entry.points > 0)) continue;
      const p = await this.#load(entry.pid);
      if (!p) continue;
      p.total += entry.points;
      p.day = { date: today, points: (p.day.date === today ? p.day.points : 0) + entry.points };
      await this.#put(p);
      await this.#rank('board:total', p, p.total, entry.name, entry.skin);
      await this.#rank(`board:day:${today}`, p, p.day.points, entry.name, entry.skin);
    }
    await this.ctx.storage.setAlarm(nextServerMidnight() + 5000);
  }

  // 日榜次日结算。按需触发 + 0 点闹钟；p.settled 记录已发到哪天，中断重跑不会重复发
  #settle() {
    const today = serverDay();
    if (this.settledDay === today) return null;
    this.settling ??= (async () => {
      const boards = await this.store.list({ prefix: 'board:day:' });
      for (const [key, board] of boards) {
        const date = key.slice('board:day:'.length);
        if (date >= today) continue;
        for (const [i, row] of board.entries()) {
          const p = await this.#load(row.pid);
          const reward = dailyReward(i + 1);
          if (!p || !reward || (p.settled ?? '') >= date) continue;
          p.settled = date;
          p.vouchers += reward.vouchers;
          for (const ref of reward.temp) p.temp[ref] = Date.now() + TEMP_HOURS * 3600e3;
          p.pending = [...p.pending, { kind: 'daily', rank: i + 1, vouchers: reward.vouchers, refresh: reward.refresh, temp: reward.temp }].slice(-30);
          await this.#put(p);
        }
        await this.store.delete(key);
      }
      this.settledDay = today;
    })().finally(() => (this.settling = null));
    return this.settling;
  }

  async alarm() {
    await this.#settle();
  }

  async leaderboard(token) {
    await this.#settle();
    const p = await this.#byToken(token);
    const today = serverDay();
    const total = (await this.store.get('board:total')) ?? [];
    const hall = new Set(total.slice(0, HALL).map((row) => row.pid));
    const view = (board) => board.map((row) => ({ name: row.name, skin: row.skin, points: row.points, me: row.pid === p?.pid, hall: hall.has(row.pid) }));
    return {
      date: today,
      day: view((await this.store.get(`board:day:${today}`)) ?? []),
      total: view(total),
      mine: p ? { day: p.day.date === today ? p.day.points : 0, total: p.total } : null
    };
  }

  /* ---------------------------------------------------------------- 大漂流 */

  // 开赛时在场的人先记一笔待领参与奖；正常结算会直接发，房间没能结算时到点后由本人下次访问领取
  async driftEnroll(pids, readyAt) {
    const day = serverDay();
    for (const pid of pids) {
      const p = await this.#load(pid);
      if (!p || p.daily.drift === day) continue;
      p.owed = { day, at: readyAt };
      await this.#put(p);
    }
  }

  #claimOwed(p) {
    if (!p.owed || Date.now() < p.owed.at) return;
    if (p.daily.drift !== p.owed.day) {
      p.daily.drift = p.owed.day;
      p.pending = [...p.pending, { kind: 'drift', finisher: true, top: false, champion: false }].slice(-30);
    }
    p.owed = null;
  }

  // 开赛登记：这段时间点进大漂流的人去看这一场
  async driftStarted(room, until) {
    await this.store.put('drift:live', { room, until });
  }

  // 上一场赛果与本人名次
  async driftStatus(token) {
    const p = await this.#byToken(token);
    const last = (await this.store.get('drift:last')) ?? null;
    return { last, mine: last && p?.lastDrift?.at === last.at ? p.lastDrift : null };
  }

  // list = [{ pid, top, champion }](按名次排列的全部参赛者)；三档奖励每人每天各一次
  async driftAward(list, champion, summary) {
    const day = serverDay();
    const granted = {};
    for (const [i, entry] of list.entries()) {
      const p = await this.#load(entry.pid);
      if (!p) continue;
      const got = {
        finisher: p.daily.drift !== day,
        top: entry.top && p.daily.top !== day,
        champion: entry.champion && p.daily.champion !== day
      };
      granted[entry.pid] = got;
      p.owed = null;
      p.lastDrift = { at: summary.at, rank: i + 1 };
      if (!got.finisher && !got.top && !got.champion) {
        await this.#put(p);
        continue;
      }
      if (got.finisher) p.daily.drift = day;
      if (got.top) p.daily.top = day;
      if (got.champion) {
        p.daily.champion = day;
        if (!p.exclusive.includes(DRIFT_REWARD.crown)) p.exclusive.push(DRIFT_REWARD.crown);
      }
      // 随机类奖励与焕新券在客户端档案里发放，文案也只从这一处生成
      p.pending = [...p.pending, { kind: 'drift', ...got }].slice(-30);
      await this.#put(p);
    }
    if (champion) await this.store.put('champion', { name: cleanName(champion.name), skin: champion.skin, date: day });
    await this.store.put('drift:last', summary);
    await this.store.delete('drift:live');
    return granted;
  }

  async champion() {
    const champion = await this.store.get('champion');
    return champion?.date === serverDay() ? champion : null;
  }

  /* ---------------------------------------------------------------- 房间 */

  async openRoom(pool) {
    if (pool === 'g') {
      const live = await this.store.get('drift:live');
      return live && Date.now() < live.until ? live.room : driftRoom(nextOpening());
    }
    return `${pool}${(await this.store.get(`seq:${pool}`)) ?? 1}`;
  }

  // 一场开赛后，后来的人去下一间
  async advance(name) {
    const pool = name.replace(/\d+$/, '');
    const seq = (await this.store.get(`seq:${pool}`)) ?? 1;
    if (name === `${pool}${seq}`) await this.store.put(`seq:${pool}`, seq + 1);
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
