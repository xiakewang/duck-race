// DIY 盲盒工坊的数据层：选项表、当前配置、本地存档(我的专属鸭)、分享码、全服赛奖励
import { SKINS } from './config.js';

export const PROPORTIONS = {
  std: { label: '标准身材', scale: [1, 1, 1] },
  q: { label: 'Q版大头', scale: [1.12, 1.2, 1.12] },
  fat: { label: '扁宽胖墩', scale: [1.3, 0.86, 1.14] }
};

// locked: 需要先在每日全服赛里解锁的奖励(键名见 REWARDS)
export const SLOTS = {
  head: {
    label: '头饰',
    options: {
      none: '无', crown: '小皇冠', straw: '草帽', helmet: '宇航头盔', wizard: '尖顶巫师帽',
      horns: '恶魔双角', halo: '天使光环', ring: '紧箍金环', champion: { label: '全服冠军纯金王冠', locked: 'crown' }
    }
  },
  eyes: {
    label: '眼部',
    options: { none: '无', gold: '复古金丝眼镜', shades: '黑超墨镜', patch: '海盗眼罩', holo: '全息护目镜' }
  },
  back: {
    label: '背饰',
    options: { none: '无', wings: '洁白羽翼', bat: '暗红蝙蝠翼', jets: '双喷射背包', cape: '红色披风', ring: '红白泳圈' }
  },
  trail: {
    label: '拖尾',
    options: {
      none: '无', bubbles: '彩虹泡泡', flame: '烈焰火星', ingot: '金元宝', code: '荧光代码雨', smoke: '暗黑烟雾',
      koi: { label: '锦鲤七彩流光', locked: 'koi' }
    }
  }
};

export const BEAKS = {
  classic: { label: '经典橘' },
  champagne: { label: '香槟金', spec: { color: '#e8d29a', metalness: 0.95, roughness: 0.22 } },
  pearl: { label: '珍珠白', spec: { color: '#f6f2ea', roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.1, sheen: 1, sheenColor: '#ffd6e8' } },
  obsidian: { label: '黑曜石', spec: { color: '#14141a', metalness: 0.7, roughness: 0.12, clearcoat: 1 } }
};

export const FINISH_OPTIONS = {
  jelly: { label: '磨砂果冻', rough: 0.42, metal: 0, clearcoat: 0.7, glow: 0.14 },
  ceramic: { label: '高光陶瓷', rough: 0.1, metal: 0, clearcoat: 1, glow: 0.02 },
  velvet: { label: '哑光丝绒', rough: 0.93, metal: 0, clearcoat: 0, sheen: 1, glow: 0 },
  metal: { label: '金属电镀', rough: 0.2, metal: 0.92, clearcoat: 0.3, glow: 0 }
};

export const PATTERNS = {
  solid: '纯色', cow: '奶牛斑点', checker: '棋盘格', bolt: '闪电', heart: '爱心', rainbow: '渐变彩虹'
};

// 奖励(永久，存 localStorage)：全服赛发放，DIY 工坊解锁
export const REWARDS = {
  crown: { label: '全服冠军纯金王冠', desc: '每日全服赛第 1 名' },
  koi: { label: '锦鲤七彩流光', desc: '每日全服赛前 10 名' },
  badge: { label: '漂流先锋', desc: '每日全服赛完赛' }
};

const KEY = 'duck-diy';
const REWARD_KEY = 'duck-rewards';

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
    return true;
  } catch {
    return false;
  }
};

export const DEFAULT = {
  model: 'normal', prop: 'std', head: 'none', eyes: 'none', back: 'none', trail: 'none',
  color: '#ffd21f', beak: 'classic', finish: 'jelly', pattern: 'solid', photo: null, photoScale: 1
};

// 运行时配置：改动后 version 递增，渲染层据此重绘贴图与挂件
export const DIY = { ...DEFAULT, version: 1 };

export const rewards = read(REWARD_KEY, {});
export const hasReward = (key) => Boolean(rewards[key]);
export function grantReward(key) {
  const fresh = !rewards[key];
  rewards[key] = true;
  write(REWARD_KEY, rewards);
  return fresh;
}

const isUnlocked = (slot, value) => {
  const option = SLOTS[slot].options[value];
  return !option?.locked || hasReward(option.locked);
};

// 清洗外部来的配置(分享码/存档)：只接受已知选项，未解锁奖励退回“无”
export function sanitize(raw) {
  const out = { ...DEFAULT };
  if (!raw || typeof raw !== 'object') return out;
  const pick = (value, table, fallback) => (Object.hasOwn(table, value) ? value : fallback);
  out.model = pick(raw.model, { normal: 1, cry: 1, derpy: 1, smirk: 1 }, 'normal');
  out.prop = pick(raw.prop, PROPORTIONS, 'std');
  for (const slot of Object.keys(SLOTS)) {
    const value = pick(raw[slot], SLOTS[slot].options, 'none');
    out[slot] = isUnlocked(slot, value) ? value : 'none';
  }
  out.color = /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : DEFAULT.color;
  out.beak = pick(raw.beak, BEAKS, 'classic');
  out.finish = pick(raw.finish, FINISH_OPTIONS, 'jelly');
  out.pattern = pick(raw.pattern, PATTERNS, 'solid');
  out.photo = typeof raw.photo === 'string' && raw.photo.startsWith('data:image/') && raw.photo.length < 200000 ? raw.photo : null;
  out.photoScale = Math.min(2, Math.max(0.4, Number(raw.photoScale) || 1));
  return out;
}

const shade = (hex, k) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return '#' + c.map((v) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k).toString(16).padStart(2, '0')).join('');
};

// 把配置同步到 SKINS.diy，让整条渲染管线(材质、鸭嘴、眼皮、色块)读到最新值
export function applyToSkin() {
  const skin = SKINS.diy;
  skin.swatch = DIY.color;
  skin.vinyl = { color: DIY.color };
  skin.lid = { color: shade(DIY.color, -0.18), emissive: '#000000' };
  skin.beakMaterial = BEAKS[DIY.beak].spec ?? undefined;
}

export function touch() {
  DIY.version++;
  applyToSkin();
}

export function setDiy(patch) {
  Object.assign(DIY, patch);
  touch();
}

export function replaceDiy(config) {
  Object.assign(DIY, sanitize(config));
  touch();
}

export function saveDiy() {
  const { version, ...config } = DIY;
  return write(KEY, config);
}

export function loadDiy() {
  const saved = read(KEY, null);
  if (saved) replaceDiy(saved);
  return Boolean(saved);
}

export const proportionOf = () => PROPORTIONS[DIY.prop].scale;

// 分享码：配置的 JSON → base64(含 UTF-8)，前缀 DUCK1
export function shareCode() {
  const { version, ...config } = DIY;
  const json = JSON.stringify(config);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return 'DUCK1:' + btoa(bin);
}

export function parseShareCode(code) {
  const text = String(code).trim();
  if (!text.startsWith('DUCK1:')) throw new Error('分享码格式不对');
  const bin = atob(text.slice(6));
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  return sanitize(JSON.parse(new TextDecoder().decode(bytes)));
}

// 图片压缩：长边缩到 size 像素，输出 JPEG data URL
export function compressImage(image, size, quality = 0.8) {
  const k = Math.min(1, size / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * k));
  canvas.height = Math.max(1, Math.round(image.height * k));
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

export function thumbOf(dataUrl, size = 64) {
  return new Promise((resolve) => {
    if (!dataUrl) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(compressImage(img, size, 0.7));
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

loadDiy();
applyToSkin();
