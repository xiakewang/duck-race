// 每日全球大漂流：UTC 开闸时间、本地时区展示、报名池(Supabase REST 适配 + 本地降级)、奖励发放
import { DAILY, PLAYER, SKINS, SKIN_GROUPS } from './config.js';
import { DIY, thumbOf, grantReward, sanitize } from './Diy.js';

const pad = (n) => String(n).padStart(2, '0');
export const utcDateKey = (ms) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

const slotMs = (dateKey, time) => {
  const [y, m, d] = dateKey.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return Date.UTC(y, m - 1, d, h, min);
};

// 当前状态：今天的开闸时刻是否已过；倒计时严格按 UTC 时间戳算，与本地时区无关
export function dailyStatus(now = Date.now()) {
  const today = utcDateKey(now);
  const slots = DAILY.times.map((t, i) => ({ index: i, at: slotMs(today, t) }));
  const started = slots.filter((s) => s.at <= now).at(-1);
  const next = slots.find((s) => s.at > now) ?? { index: 0, at: slotMs(utcDateKey(now + 86400000), DAILY.times[0]) };
  // 多场制时种子带场次编号；单场仅用日期
  const raceKey = (key, i) => (DAILY.times.length > 1 ? `${key}#${i}` : key);
  return {
    open: Boolean(started),
    raceKey: raceKey(today, (started ?? slots[0]).index),
    nextKey: raceKey(utcDateKey(next.at), next.index),
    nextAt: next.at,
    countdown: Math.max(0, next.at - now)
  };
}

// 把 13:00 UTC 换成设备所在时区的本地时间
export function localTimes(now = Date.now()) {
  const today = utcDateKey(now);
  return DAILY.times.map((t) =>
    new Date(slotMs(today, t)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
  );
}

export const tzName = () => Intl.DateTimeFormat().resolvedOptions().timeZone ?? '本地';

export function formatCountdown(ms) {
  const total = Math.ceil(ms / 1000);
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
}

/* ---------------------------------------------------------------- 报名池 */

const POOL_KEY = 'duck-daily-pool';
const ME_KEY = 'duck-daily-me';
const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 存不了就只在本局生效
  }
};

const env = import.meta.env ?? {};
const cloud = env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY
  ? { url: String(env.VITE_SUPABASE_URL).replace(/\/$/, ''), key: env.VITE_SUPABASE_ANON_KEY, table: env.VITE_SUPABASE_TABLE || 'daily_entries' }
  : null;
export const cloudEnabled = Boolean(cloud);

const headers = () => ({ apikey: cloud.key, Authorization: `Bearer ${cloud.key}`, 'Content-Type': 'application/json' });

// 取色最近的普通皮肤(他人的 DIY 报名在本机只能还原成近似配色)
function nearestSkin(color) {
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [r, g, b] = rgb(color);
  let best = 'classic';
  let bestD = Infinity;
  for (const key of SKIN_GROUPS.normal) {
    const swatch = SKINS[key].swatch;
    if (!/^#[0-9a-f]{6}$/i.test(swatch)) continue;
    const [r2, g2, b2] = rgb(swatch);
    const d = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2;
    if (d < bestD) [best, bestD] = [key, d];
  }
  return best;
}

// 当前玩家的报名条目：选中的皮肤，或 DIY 专属鸭(含上传图则压成 64×64 缩略图)
export async function buildEntry() {
  const entry = { id: 'me', name: PLAYER.name || '我', skin: PLAYER.skin, model: PLAYER.model, finish: PLAYER.finish, accessories: [...PLAYER.accessories] };
  if (PLAYER.skin === 'diy') {
    const { version, ...config } = DIY;
    entry.diy = { ...config, photo: await thumbOf(config.photo, 64) };
    entry.model = config.model;
    entry.accessories = [];
  }
  return entry;
}

export const myEntry = (raceKey) => {
  const saved = read(ME_KEY, null);
  return saved?.raceKey === raceKey ? saved.entry : null;
};

// 报名。云端失败/未配置 → 自动降级到本地池
export async function register(raceKey) {
  const entry = await buildEntry();
  write(ME_KEY, { raceKey, entry });
  const pool = read(POOL_KEY, {});
  pool[raceKey] = [...(pool[raceKey] ?? []).filter((e) => e.id !== 'me'), entry];
  for (const key of Object.keys(pool)) if (key !== raceKey) delete pool[key]; // 只留当天
  write(POOL_KEY, pool);
  let synced = false;
  if (cloud) {
    try {
      const res = await fetch(`${cloud.url}/rest/v1/${cloud.table}`, {
        method: 'POST',
        headers: { ...headers(), Prefer: 'return=minimal' },
        body: JSON.stringify({ date_key: raceKey, name: entry.name, payload: entry })
      });
      synced = res.ok;
    } catch {
      synced = false;
    }
  }
  return { entry, synced };
}

// 开赛用的选手外观列表：自己在最前，云端报名者随后(无云端则只有本地的自己)
export async function loadEntries(raceKey) {
  const list = [];
  const mine = myEntry(raceKey);
  if (mine) list.push(normalize(mine, true));
  if (cloud) {
    try {
      const res = await fetch(`${cloud.url}/rest/v1/${cloud.table}?date_key=eq.${encodeURIComponent(raceKey)}&select=id,payload&order=id.asc&limit=79`, { headers: headers() });
      if (res.ok) for (const row of await res.json()) if (row.payload && row.payload.id !== 'me') list.push(normalize({ ...row.payload, id: `c${row.id}` }, false));
    } catch {
      // 网络不通：平滑降级为本地模拟池(80 只 AI)
    }
  }
  return list;
}

function normalize(entry, own) {
  const out = { id: entry.id, name: String(entry.name ?? '鸭').slice(0, 8), skin: entry.skin, model: entry.model, finish: entry.finish, accessories: entry.accessories ?? [] };
  if (!Object.hasOwn(SKINS, out.skin)) out.skin = 'classic';
  // 自己的 DIY 用本机配置渲染；别人的 DIY 取最接近的配色
  if (out.skin === 'diy' && !own) out.skin = nearestSkin(sanitize(entry.diy).color);
  return out;
}

/* ---------------------------------------------------------------- 奖励 */

// 根据名次发放永久奖励，返回本次新解锁的列表
export function awardFor(rank) {
  const got = [];
  if (rank === 1 && grantReward('crown')) got.push('crown');
  if (rank <= 10 && grantReward('koi')) got.push('koi');
  if (grantReward('badge')) got.push('badge');
  return got;
}
