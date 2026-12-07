// 玩家档案(纯逻辑，不碰 DOM)：本地免费进度 + 服务器权益缓存、签到、日常、成就、集色礼盒、焕新券。
// 付费/邀请/大漂流权益以服务器为准(ent 只是缓存)；免费进度存 localStorage，注册后同步到账号。
import {
  STARTER_COLORS, BASE_COLORS, CHECKIN, DAILY_POOL, DAILY_TASKS, ACHIEVEMENTS, FREE_SKINS, INVITE, INVITE_GIFT, PAID_SKINS, EXCLUSIVE,
  parseRef, labelOf, exchangeable
} from './catalog.js';

const KEY = 'duck-profile';

const memory = new Map();
const storage = {
  get(key) {
    try {
      return globalThis.localStorage.getItem(key);
    } catch {
      return memory.get(key) ?? null;
    }
  },
  set(key, value) {
    try {
      globalThis.localStorage.setItem(key, value);
    } catch {
      memory.set(key, value); // 隐私模式：只在本次会话生效
    }
  }
};
const read = (key) => {
  try {
    return JSON.parse(storage.get(key));
  } catch {
    return null;
  }
};

const pad = (n) => String(n).padStart(2, '0');
// 日常与签到按玩家本地时间 0 点刷新
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const yesterdayKey = (d = new Date()) => dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1));

const blankProgress = () => ({
  owned: {},
  colorTickets: 0,
  refreshTickets: 0,
  checkin: { last: '', day: 0 },
  daily: { date: '', stats: {}, claimed: {} },
  stats: {},
  claimed: {},
  colorBox: 0, // 0 未集齐 / 1 待开启 / 2 已开启
  inviteGift: false
});
export const blankEnt = () => ({ vouchers: 0, paid: [], diy: false, exclusive: [], invites: 0, nickname: '', inviteCode: '', registered: false, invitedBy: false });

function createState(saved) {
  const progress = { ...blankProgress(), ...saved?.progress };
  for (const id of STARTER_COLORS) progress.owned[`color:${id}`] = 1;
  return { token: saved?.token ?? '', progress, ent: { ...blankEnt(), ...saved?.ent }, look: saved?.look ?? null };
}

const saved = read(KEY);
export const state = createState(saved);

// 旧版每日赛奖励(duck-rewards)一次性迁移
if (!saved) {
  const legacy = read('duck-rewards');
  if (legacy?.koi) state.progress.owned['trail:koi'] = 1;
  if (legacy?.crown) state.progress.owned['legacy:champion'] = 1;
}

const listeners = new Set();
export const onProfileChange = (fn) => listeners.add(fn);
export function save() {
  storage.set(KEY, JSON.stringify(state));
  for (const fn of listeners) fn();
}

/* ---------------------------------------------------------------- 拥有判定 */

export function owns(ref) {
  const { kind, id } = parseRef(ref);
  const { ent, progress } = state;
  if (ref === 'skin:diy') return canUseDiy();
  if (ref === 'skin:porcelain') return ent.invites >= INVITE.porcelain;
  if (kind === 'skin' && PAID_SKINS.includes(id)) return ent.paid.includes(id);
  if (EXCLUSIVE.includes(ref)) return ent.exclusive.includes(ref);
  return Boolean(progress.owned[ref]);
}

export const canUseDiy = () => state.ent.diy || state.ent.invites >= INVITE.diy;
export const lockedColors = () => BASE_COLORS.filter((id) => !owns(`color:${id}`));
export const colorCount = () => BASE_COLORS.length - lockedColors().length;

/* ---------------------------------------------------------------- 发奖与溢出折算 */

const refresh = (note) => {
  state.progress.refreshTickets++;
  return { overflow: true, text: `${note} → 潮流焕新券 +1` };
};

function unlock(ref) {
  state.progress.owned[ref] = 1;
  if (ref.startsWith('color:') && !state.progress.colorBox && !lockedColors().length) state.progress.colorBox = 1;
  return { ref, text: `解锁【${labelOf(ref)}】` };
}

// 指定物品：已拥有则折算焕新券
const give = (ref) => (owns(ref) ? refresh(`【${labelOf(ref)}】已拥有`) : unlock(ref));

// 随机物品：只在未拥有里抽；抽空了折算焕新券
function giveRandom(refs, emptyNote = '奖池已集齐', rnd = Math.random) {
  const pool = refs.filter((ref) => !owns(ref));
  return pool.length ? unlock(pool[Math.floor(rnd() * pool.length)]) : refresh(emptyNote);
}

function giveColorTicket() {
  // 手里的券已经够解锁全部剩余颜色时，再给就是废券
  if (lockedColors().length <= state.progress.colorTickets) return refresh('基础配色已集齐');
  state.progress.colorTickets++;
  return { text: '基础配色解锁券 +1' };
}

export function useColorTicket(id) {
  const ref = `color:${id}`;
  if (state.progress.colorTickets <= 0 || owns(ref)) return null;
  state.progress.colorTickets--;
  const result = unlock(ref);
  save();
  return result;
}

export function useRefreshTicket(ref) {
  if (state.progress.refreshTickets <= 0 || owns(ref) || !exchangeable(ref)) return null;
  state.progress.refreshTickets--;
  const result = unlock(ref);
  save();
  return result;
}

/* ---------------------------------------------------------------- 签到 */

export function checkinStatus(now = new Date()) {
  const { last, day } = state.progress.checkin;
  const done = last === dayKey(now);
  // 断签从第 1 天重新开始；满 7 天进入下一轮
  const streak = done ? day : last === yesterdayKey(now) ? day % CHECKIN.length : 0;
  return { done, streak, next: done ? day : streak + 1 };
}

export function checkin(now = new Date()) {
  const status = checkinStatus(now);
  if (status.done) return null;
  state.progress.checkin = { last: dayKey(now), day: status.next };
  const result = give(CHECKIN[status.next - 1]);
  save();
  return result;
}

/* ---------------------------------------------------------------- 日常与成就 */

function today(now = new Date()) {
  const { progress } = state;
  const key = dayKey(now);
  if (progress.daily.date !== key) progress.daily = { date: key, stats: {}, claimed: {} };
  return progress.daily;
}

// 比赛过程中累计统计(同时记入当日与终身)
export function track(stat, amount = 1) {
  const daily = today();
  daily.stats[stat] = (daily.stats[stat] ?? 0) + amount;
  state.progress.stats[stat] = (state.progress.stats[stat] ?? 0) + amount;
  save();
}

export function dailyList() {
  const daily = today();
  return DAILY_TASKS.map((task) => {
    const value = Math.min(task.goal, daily.stats[task.stat] ?? 0);
    return { ...task, value, done: value >= task.goal, claimed: Boolean(daily.claimed[task.id]) };
  });
}

export function claimDaily(id) {
  const task = dailyList().find((t) => t.id === id);
  if (!task?.done || task.claimed) return null;
  today().claimed[id] = true;
  const result = task.reward === 'color' ? giveColorTicket() : giveRandom(DAILY_POOL, '日常配饰已集齐');
  save();
  return result;
}

export function achievementList() {
  return ACHIEVEMENTS.map((a) => {
    const value = Math.min(a.goal, state.progress.stats[a.stat] ?? 0);
    return { ...a, value, done: value >= a.goal, claimed: Boolean(state.progress.claimed[a.id]) };
  });
}

export function claimAchievement(id) {
  const a = achievementList().find((x) => x.id === id);
  if (!a?.done || a.claimed) return null;
  state.progress.claimed[id] = true;
  const result = give(a.reward);
  save();
  return result;
}

export function openColorBox(rnd = Math.random) {
  if (state.progress.colorBox !== 1) return null;
  state.progress.colorBox = 2;
  const result = giveRandom(FREE_SKINS.map((id) => `skin:${id}`), '免费皮肤已集齐', rnd);
  save();
  return result;
}

export function claimInviteGift() {
  if (!state.ent.invitedBy || state.progress.inviteGift) return null;
  state.progress.inviteGift = true;
  state.progress.refreshTickets += INVITE_GIFT.refreshTickets;
  const color = [];
  for (let i = 0; i < INVITE_GIFT.colorTickets; i++) color.push(giveColorTicket().text);
  save();
  return { text: `新人礼：${color.join('、')}、潮流焕新券 +${INVITE_GIFT.refreshTickets}` };
}

// 全球大漂流的「本地部分」奖励(券和专属外观由服务器直接记到权益里)
export function applyRaceReward({ top, finisher }, rnd = Math.random) {
  const out = [];
  if (top) out.push(giveRandom(Object.keys(allAccessoryRefs()), '配饰已集齐', rnd));
  if (finisher) {
    const colors = lockedColors().map((id) => `color:${id}`);
    out.push(colors.length ? giveRandom(colors, '', rnd) : giveRandom(DAILY_POOL, '配色与基础配饰已集齐', rnd));
  }
  save();
  return out;
}

// 前 1% 奖励的随机配饰池：全部免费配饰与拖尾
function allAccessoryRefs() {
  const refs = [...DAILY_POOL, ...CHECKIN, ...ACHIEVEMENTS.map((a) => a.reward)].filter((r) => r.startsWith('acc:') || r.startsWith('trail:'));
  return Object.fromEntries(refs.map((r) => [r, 1]));
}

export function hasClaimable(now = new Date()) {
  return !checkinStatus(now).done || dailyList().some((t) => t.done && !t.claimed) || achievementList().some((a) => a.done && !a.claimed) ||
    state.progress.colorBox === 1 || (state.ent.invitedBy && !state.progress.inviteGift);
}

/* ---------------------------------------------------------------- 账号同步 */

// 两端进度取并集/最大值：反复登录不会把券越刷越多
export function mergeProgress(remote) {
  if (!remote || typeof remote !== 'object') return;
  const p = state.progress;
  Object.assign(p.owned, remote.owned);
  for (const key of ['colorTickets', 'refreshTickets', 'colorBox']) p[key] = Math.max(p[key], Number(remote[key]) || 0);
  for (const [k, v] of Object.entries(remote.stats ?? {})) p.stats[k] = Math.max(p.stats[k] ?? 0, v);
  Object.assign(p.claimed, remote.claimed);
  p.inviteGift ||= Boolean(remote.inviteGift);
  if ((remote.checkin?.last ?? '') > p.checkin.last) p.checkin = remote.checkin;
  if (remote.daily?.date === dayKey()) {
    const daily = today();
    for (const [k, v] of Object.entries(remote.daily.stats ?? {})) daily.stats[k] = Math.max(daily.stats[k] ?? 0, v);
    Object.assign(daily.claimed, remote.daily.claimed);
  }
  if (!p.colorBox && !lockedColors().length) p.colorBox = 1;
  save();
}

export function setEntitlements(ent, token) {
  state.ent = { ...blankEnt(), ...ent };
  if (token) state.token = token;
  save();
}

// 退出登录：账号数据已在服务器，本机回到全新游客
export function resetProfile() {
  Object.assign(state, createState(null));
  save();
}
