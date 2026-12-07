// REST 接口与会话。后端不可达时进入离线模式：单机玩法与免费进度照常。
import { state, setEntitlements, mergeProgress, applyRaceReward, onProfileChange, resetProfile } from '../profile.js';

// 正式包默认连自定义域名；开发时走 vite 代理(本地 wrangler dev)。
// VITE_API_URL 可覆盖，http(s):// 或 ws(s):// 均可；设为空字符串表示与页面同源。
const configured = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? '' : 'wss://ws.duckdrift.fun');
const BASE = configured.replace(/^ws/, 'http').replace(/\/$/, '');

export const net = { online: false, notices: [] };

export const wsUrl = (room) => `${(BASE || location.origin).replace(/^http/, 'ws')}/ws/${room}`;

export async function api(path, body) {
  let response;
  let data;
  try {
    response = await fetch(`${BASE}/api/${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    data = await response.json();
  } catch {
    throw new Error('连不上联机服务器');
  }
  if (!response.ok) throw new Error(data.error || '请求失败');
  return data;
}

// 拿到服务器会话：建/续游客档案，同步权益，领取离线期间的大漂流奖励
function adopt(result) {
  setEntitlements(result.ent, result.token);
  if (result.progress) mergeProgress(result.progress);
  for (const reward of result.pending ?? []) net.notices.push(...applyRaceReward(reward).map((r) => r.text));
}

export async function connect() {
  try {
    const health = await api('health');
    if (!health.ok) return false;
    adopt(await api('session', {}));
    net.online = true;
  } catch {
    net.online = false;
  }
  return net.online;
}

export async function refreshSession() {
  adopt(await api('session', {}));
}

export async function register(nickname, password) {
  adopt(await api('register', { nickname, password, progress: state.progress }));
}

export async function login(nickname, password) {
  adopt(await api('login', { nickname, password }));
}

export async function logout() {
  clearTimeout(timer);
  await pushProgress();
  resetProfile();
  await refreshSession();
}

export async function redeem(code) {
  const result = await api('redeem', { code });
  setEntitlements(result.ent);
  return result.text;
}

export async function pickSkin(skin) {
  setEntitlements((await api('pick', { skin })).ent);
}

export async function useInviteCode(code) {
  setEntitlements((await api('invite', { code })).ent);
}

// 注册账号的免费进度定时同步到服务器
let timer = 0;
let sent = '';
async function pushProgress() {
  if (!net.online || !state.ent.registered) return;
  const text = JSON.stringify(state.progress);
  if (text === sent) return;
  try {
    await api('progress', { progress: state.progress });
    sent = text;
  } catch {
    // 下次改动再试
  }
}
onProfileChange(() => {
  clearTimeout(timer);
  timer = setTimeout(pushProgress, 4000);
});
