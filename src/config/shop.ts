// 卡密购买渠道：中国大陆走「面包多」，其他地区走「Gumroad」，两边入口互不展示。
//
// ★ 上架后只需要改这个文件：把下面带 REPLACE 的占位链接换成商品直达链接即可。
//   链接里还带 REPLACE 时，购买按钮点击只提示「即将上架」，不会把玩家带到坏链接。
//   面包多还没上架的商品，大陆玩家也先走 Gumroad。
// ★ Gumroad 的 Product ID 与兑换次数在 worker/src/gumroad.js
// ★ id 与后端发卡类型一一对应：POST /api/admin/codes 的 type = pack3 / pack6 / cp / diy
export type Region = 'cn' | 'intl';

export interface Product {
  id: 'cp' | 'pack3' | 'pack6' | 'diy';
  title: string;
  desc: string;
  cny: string;
  usd: string;
  mianbaoduo: string; // 面包多商品页(国内)
  gumroad: string;    // Gumroad 商品页(海外)
  gumroadDesc?: string; // 只对 Gumroad 激活码成立的说明
  featured?: boolean;
  optional?: boolean;
}

export const PRODUCTS: Product[] = [
  {
    id: 'pack6', title: '豪华买 5 送 1 包', desc: '得 6 张限定皮肤自选券', cny: '¥4.99', usd: '$4.99', featured: true,
    mianbaoduo: 'https://mbd.pub/o/bread/REPLACE_PACK6',
    gumroad: 'https://yuxuan04.gumroad.com/l/yygsv'
  },
  {
    id: 'pack3', title: '基础 3 款自选包', desc: '得 3 张限定皮肤自选券', cny: '¥2.99', usd: '$2.99',
    mianbaoduo: 'https://mbd.pub/o/bread/REPLACE_PACK3',
    gumroad: 'https://yuxuan04.gumroad.com/l/ijeeu'
  },
  {
    id: 'cp', title: '情侣 CP 双人包', desc: '直接解锁 暗夜恶魔 + 圣光天使', cny: '¥1.99', usd: '$2.99',
    gumroadDesc: '直接解锁 暗夜恶魔 + 圣光天使 · 一个激活码两人各兑一次',
    mianbaoduo: 'https://mbd.pub/o/bread/REPLACE_CP',
    gumroad: 'https://yuxuan04.gumroad.com/l/kvhhch'
  },
  {
    id: 'diy', title: 'DIY 工坊解锁卡密', desc: '解锁 DIY「保存并出战」', cny: '¥1.99', usd: '$1.99', optional: true,
    mianbaoduo: 'https://mbd.pub/o/bread/REPLACE_DIY',
    gumroad: 'https://REPLACE.gumroad.com/l/duck-diy'
  }
];

const MAINLAND_ZONES = ['Asia/Shanghai', 'Asia/Chongqing', 'Asia/Harbin', 'Asia/Urumqi', 'PRC'];

// country 是 Worker 返回的 CF-IPCountry(连不上服务器时为空)
export function regionOf(country: string, timeZone: string, language: string): Region {
  if (country === 'CN') return 'cn';
  const mainlandZone = MAINLAND_ZONES.includes(timeZone);
  const mainlandLanguage = /^zh(-hans)?(-cn)?$/i.test(language);
  // IP 明确在别的地区时，时区和语言都指向大陆(多半挂着代理)才给人民币价
  if (country && country !== 'XX') return mainlandZone && mainlandLanguage ? 'cn' : 'intl';
  return mainlandZone || (!timeZone && mainlandLanguage) ? 'cn' : 'intl';
}

export const detectRegion = (country: string): Region =>
  regionOf(country, Intl.DateTimeFormat().resolvedOptions().timeZone ?? '', navigator.language ?? '');

export const isPlaceholder = (url: string): boolean => url.includes('REPLACE');
