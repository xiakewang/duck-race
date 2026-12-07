// REST 接口与会话。后端不可达时进入离线模式：单机玩法与免费进度照常。
import { state, setEntitlements, mergeProgress, applyReward, onProfileChange, resetProfile, save } from '../profile.js';
import { CODE_ALPHABET } from '../catalog.js';
import { randomNick } from '../names.js';

// 正式包默认连自定义域名；开发时走 vite 代理(本地 wrangler dev)。
// VITE_API_URL 可覆盖，http(s):// 或 ws(s):// 均可；设为空字符串表示与页面同源。
const configured = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? '' : 'wss://ws.duckdrift.fun');
const BASE = configured.replace(/^ws/, 'http').replace(/\/$/, '');

export const net = { online: false, notices: [], country: '' };

// 设备标识(只用于邀请与排位的防刷)：随机生成并单独保存，退出登录不清
export const deviceId = (() => {
  const make = () => `${Date.now().toString(36)}-${[...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
  try {
    let id = localStorage.getItem('duck-device');
    if (!id) localStorage.setItem('duck-device', (id = make()));
    return id;
  } catch {
    return make();
  }
})();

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

// 本机记住的密码(只为「一键复制账号凭证」；服务器只存摘要)
const CREDENTIAL = 'duck-credential';
function remember(password) {
  try {
    if (password) localStorage.setItem(CREDENTIAL, JSON.stringify({ uid: state.ent.uid, password }));
    else localStorage.removeItem(CREDENTIAL);
  } catch {
    // 隐私模式：本次会话内不记
  }
}
export function knownPassword() {
  try {
    const saved = JSON.parse(localStorage.getItem(CREDENTIAL));
    return state.ent.hasPassword && saved?.uid === state.ent.uid ? saved.password : '';
  } catch {
    return '';
  }
}
export const suggestPassword = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('').toLowerCase();

// 首次访问时服务器用它当默认昵称
function nicknameHint() {
  try {
    const saved = localStorage.getItem('duck-name');
    if (saved && saved !== '我') return saved;
  } catch {
    // 读不到就随机
  }
  return randomNick();
}
const session = () => api('session', { device: deviceId, nickname: nicknameHint() });

// 拿到服务器会话：建/续游客档案，同步权益，领取离线期间的大漂流奖励
function adopt(result) {
  setEntitlements(result.ent, result.token);
  if (result.progress) mergeProgress(result.progress);
  for (const reward of result.pending ?? []) net.notices.push(...applyReward(reward));
}

// 首连可能要好几秒：同时发起的调用共用一次，避免重复建账号
let connecting = null;
export function connect() {
  connecting ??= handshake().finally(() => (connecting = null));
  return connecting;
}

async function handshake() {
  try {
    const health = await api('health');
    if (!health.ok) return false;
    net.country = health.country ?? '';
    const result = await session();
    net.online = true; // 先置位：adopt 触发的界面刷新要能看到已联网
    adopt(result);
  } catch {
    net.online = false;
  }
  return net.online;
}

export async function refreshSession() {
  adopt(await session());
}

export async function setPassword(password) {
  setEntitlements((await api('password', { password })).ent);
  remember(password);
  await pushProgress();
}

export async function login(uid, password) {
  // 从另一个正式账号切过来：先把它的进度存好、清掉本机，避免两个账号的收藏串在一起
  const switching = state.ent.hasPassword;
  if (switching) {
    clearTimeout(timer);
    await pushProgress();
  }
  const result = await api('login', { uid, password });
  if (switching) resetProfile();
  adopt(result);
  sent = '';
  remember(password);
}

export async function logout() {
  clearTimeout(timer);
  await pushProgress();
  resetProfile();
  remember('');
  sent = '';
  try {
    localStorage.removeItem('duck-name');
  } catch {
    // 无本地存储
  }
  await refreshSession();
}

// 改显示昵称：本机立即生效，停手后再同步
let nameTimer = 0;
export function rename(nickname) {
  if (!net.online || !nickname.trim()) return;
  state.ent.nickname = nickname.trim();
  save();
  clearTimeout(nameTimer);
  nameTimer = setTimeout(() => api('nickname', { nickname: state.ent.nickname }).catch(() => {}), 800);
}

export async function redeem(code) {
  const result = await api('redeem', { code });
  setEntitlements(result.ent);
  return result.text;
}

export async function pickSkin(skin) {
  setEntitlements((await api('pick', { skin })).ent);
}

// 返回这次绑定到账的奖励文案
export async function bindInvite(code) {
  const result = await api('invite/bind', { code, device: deviceId });
  setEntitlements(result.ent);
  return result.pending.flatMap((reward) => applyReward(reward));
}

// 免费进度定时同步到服务器(换设备用 UID 登录时带回来)
let timer = 0;
let sent = '';
async function pushProgress() {
  if (!net.online || !state.token) return;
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
