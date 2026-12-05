// ===== 全局可配置项 =====

// 起点龙门架招牌。imageUrl 填图片地址(如 '/sign.png'，文件放 public/)即可整张替换文字
export const SIGN = {
  text: 'DUCK RACE',
  imageUrl: null,
  background: '#ff5d73',
  color: '#ffffff'
};

// 身体质感(玩家可选，人机鸭随机混搭)
export const FINISHES = {
  jelly: { label: '磨砂果冻' },
  vinyl: { label: '搪胶电镀' },
  aurora: { label: '镭射极光' },
  matte: { label: '奶油哑光' },
  toon: { label: '二次元漫画' },
  porcelain: { label: '青花瓷釉' },
  plush: { label: '毛绒公仔' },
  mercury: { label: '液态水银' }
};

// 特别皮肤：vinyl/lid 只用于眼皮、眉毛等通用部件的配色
function special(label, hex, swatch, extra = {}) {
  return { label, swatch, special: true, vinyl: { color: hex }, lid: { color: hex }, jelly: null, ...extra };
}

// 按一个主色推导整套参数(眼皮、搪胶、果冻)
function tint(label, hex) {
  const mix = (k, to = 255) =>
    '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k) + to * k).toString(16).padStart(2, '0')).join('');
  return {
    label,
    swatch: hex,
    vinyl: { color: hex, emissive: mix(0.88, 0) },
    lid: { color: mix(0.22, 0) },
    jelly: { color: mix(0.28), attenuationColor: hex, glow: mix(0.18, 0), rim: mix(0.5, 0) }
  };
}

// 颜色/皮肤字典。lid 是歪嘴鸭眼皮与眉毛的颜色(比身体深一点)；vinyl 是“搪胶电镀”质感的参数；jelly 是“磨砂果冻”的配色(为 null 的皮肤两种质感下外观相同)
export const SKINS = {
  classic: {
    label: '经典黄',
    swatch: '#ffd21f',
    vinyl: { color: '#ffc800', emissive: '#3a2400' },
    lid: { color: '#f09a00', emissive: '#3a1c00' },
    jelly: { color: '#ffe21a', attenuationColor: '#ffd000', glow: '#ffbc00', rim: '#8c7a28' }
  },
  strawberry: {
    label: '草莓粉',
    swatch: '#ff4d79',
    vinyl: { color: '#ff4f80', emissive: '#3d0515' },
    lid: { color: '#e03a68', emissive: '#30040f' },
    jelly: { color: '#ff9ab8', attenuationColor: '#ff5c88', glow: '#d83a68', rim: '#8a4a62' }
  },
  seasalt: {
    label: '海盐蓝',
    swatch: '#4fc3f7',
    vinyl: { color: '#29b6f6', emissive: '#04283d' },
    lid: { color: '#1488c8', emissive: '#021c2c' },
    jelly: { color: '#8ad8ff', attenuationColor: '#35b4f5', glow: '#14618c', rim: '#4a7f99' }
  },
  gold: {
    label: '电镀金',
    swatch: 'linear-gradient(135deg,#fff3b0,#e0a100,#fff0a0)',
    metal: true,
    vinyl: { color: '#ffc44d', metalness: 1.0, emissive: '#2a1800' },
    lid: { color: '#c98a24', metalness: 1.0 },
    jelly: { color: '#ffc861', attenuationColor: '#d98e12', glow: '#c28408', rim: '#9a7a30' }
  },
  stealth: {
    label: '哑光黑纹',
    swatch: 'repeating-linear-gradient(45deg,#23232b 0 6px,#6d6d7c 6px 10px)',
    vinyl: { color: '#2a2a33', roughness: 0.82, metalness: 0.05, emissive: '#000000' },
    lid: { color: '#767688', roughness: 0.7, clearcoat: 0 },
    jelly: null,
    stripes: '#767688'
  },
  mint: tint('薄荷苏打', '#4fdcb0'),
  taro: tint('香芋奶紫', '#b294ec'),
  peach: tint('蜜桃橘', '#ffa066'),
  lava: tint('熔岩红', '#ff3a1f'),
  glacier: tint('冰川白', '#e6f4ff'),
  neon: tint('赛博霓虹粉', '#ff22b4'),

  // ---- 特别限定：整套接管材质 / 专属部件 / 尾流粒子(见 SpecialSkins.js) ----
  galaxy: special('星河宇宙鸭', '#4b2fa8', 'linear-gradient(135deg,#1b1250,#7b4dff,#35c8ff)'),
  mecha: special('赛博机甲鸭', '#3a4150', 'linear-gradient(135deg,#2b303c 40%,#19e6ff 50%,#ff2fd0 60%,#2b303c 70%)'),
  magma: special('熔岩霸王鸭', '#24181a', 'linear-gradient(135deg,#1a0f10 35%,#ff6a00 50%,#ffd000 55%,#1a0f10 70%)'),
  ghost: special('幽灵果冻鸭', '#4ff5d6', 'radial-gradient(circle,#e8fffb,#4ff5d6,#1aa8ff)'),
  koi: special('招财锦鲤鸭', '#e8342a', 'conic-gradient(#fff 0 35%,#e8342a 0 70%,#ffc42e 0)'),
  // hides：皮肤自带部件占用的配饰部位
  strawhat: special('热血草帽鸭', '#ffc93a', 'linear-gradient(180deg,#f4c95d 40%,#e5342b 42% 62%,#fff 64%)', { hides: ['head', 'above'] }),
  ninja: special('疾风忍鸭', '#ff8a1e', 'linear-gradient(135deg,#ff8a1e 55%,#1c1c24 55%)', { hides: ['head'] }),
  golden: special('燃金爆发鸭', '#ffc81e', 'radial-gradient(circle,#fffbe0,#ffd21f 45%,#ff8a00)', { hides: ['head', 'above'] }),
  swordsman: special('市松剑客鸭', '#1f9d63', 'repeating-conic-gradient(#1f9d63 0 25%,#14161c 0 50%) 0 0/8px 8px'),
  eva: special('紫绿机甲鸭', '#6a2bc2', 'linear-gradient(135deg,#5a1fb0 55%,#7dff3a 55% 75%,#ff8a1e 75%)', { hides: ['above'] }),

  // ---- 情侣 CP：partner 指向搭子皮肤 ----
  demon: special('暗夜恶魔', '#4a1020', 'linear-gradient(135deg,#17070d,#c0102c)', { couple: 'angel', hides: ['head', 'above'] }),
  angel: special('圣光天使', '#fff3d6', 'linear-gradient(135deg,#ffffff,#ffd96a)', { couple: 'demon', hides: ['head', 'above'] }),
  berry: special('草莓奶昔', '#ff7fa8', 'linear-gradient(180deg,#ff6d9a,#fff0f4)', { couple: 'soda' }),
  soda: special('海盐苏打', '#4fc8f0', 'linear-gradient(180deg,#2fb8f0,#f0fdff)', { couple: 'berry' })
};

export const SKIN_GROUPS = {
  special: Object.keys(SKINS).filter((k) => SKINS[k].special && !SKINS[k].couple),
  couple: Object.keys(SKINS).filter((k) => SKINS[k].couple),
  normal: Object.keys(SKINS).filter((k) => !SKINS[k].special)
};

// 后排追赶：按与第 1 名的赛道距离给基础速度乘系数
export const RUBBER_BAND = {
  leaderFactors: [0.96, 0.97, 0.98], // 第 1/2/3 名的轻微阻尼
  deadZone: 5,      // 落后这么多米以内不加速
  fullGap: 40,      // 落后达到这么多米时给满加速
  maxFactor: 1.16,  // 追赶上限
  smoothing: 1.5    // 系数变化的缓动速度(越大越跟手)
};

// 乾坤换位
export const SWAP = {
  protectedRank: 5,   // 使用者排在它之后：从前 topTargets 名里挑一个更靠前的
  topTargets: 15,
  window: 10,         // 使用者已在前列：与前后这么多名次内的鸭互换
  beam: 0.45,         // 闪电光束时长，结束瞬间互换
  face: 1.5,          // 互换后斗鸡眼时长
  protect: 1.5,       // 互换后防连撞
  cooldown: 6,        // 全场两次换位的最短间隔
  weight: 0.35,       // 问号箱里的基础权重(其余道具各为 1)
  rankBonus: 1.1      // 最后一名额外增加的权重，按名次线性分配
};

// 深渊触手水怪
export const MONSTER = {
  lairs: [0.4, 0.78],  // 巢穴位置(起点到终点的比例)
  leaderRanks: 3,      // 只抓前几名
  radiusS: 7,          // 抓取范围：沿河半长
  radiusL: 3.2,        // 抓取范围：横向半宽(河道半宽 6.5，贴边可躲开)
  warn: 1.0,           // 破水前警示时长
  rise: 0.25,
  hold: 0.7,
  liftHeight: 5.5,
  flight: 1.1,         // 甩飞时长
  flightArc: 4.5,
  throwBack: [20, 30], // 向后甩飞距离(米)
  cooldown: 8
};

// 间歇冲天水柱
export const GEYSER = {
  count: [3, 4],
  range: [0.22, 0.74], // 分布在赛道中段
  period: [4, 6.5],
  active: 1.4,         // 每个周期里喷发时长
  radius: 1.5,
  height: 3.4,
  airTime: 1.0,
  again: 3             // 同一只鸭再次被顶起的间隔
};

// 问号箱道具
export const ITEMS = {
  giant: { label: '巨无霸', icon: '🦖', duration: 4, scale: 2.2, multiplier: 1.15 },
  soap: { label: '大肥皂', icon: '🧼', life: 14, spin: 1.4, face: 1.5 },
  nitro: { label: '超级氮气', icon: '⚡️', duration: 2.8, multiplier: 1.9 },
  zap: { label: '呆萌电击', icon: '🌩️', targets: 3, range: 45, duration: 2 },
  swap: { label: '乾坤换位', icon: '🔄' }
};

export const DRIFT = { charge: 0.6, boost: 1.2, multiplier: 1.45, lean: 0.52 };
export const COUPLE = { range: 6, multiplier: 1.05, name: '我的CP' };

// slot 相同的配饰互斥
export const ACCESSORIES = {
  cowboyHat: { label: '牛仔帽', slot: 'head' },
  crown: { label: '小皇冠', slot: 'head' },
  leaf: { label: '荷叶帽', slot: 'head' },
  horns: { label: '恶魔角', slot: 'head' },
  halo: { label: '天使光环', slot: 'above' },
  sunglasses: { label: '墨镜', slot: 'face' },
  pixelShades: { label: '像素墨镜', slot: 'face' },
  chain: { label: '大金链子', slot: 'neck' },
  swimRing: { label: '救生圈', slot: 'waist' },
  // anim：spin 绕竖轴高速旋转，sway 随风摆动(几何以自身支点为原点)
  propeller: { label: '竹蜻蜓', slot: 'head', anim: 'spin' },
  goggles: { label: '潜水护目镜', slot: 'face' },
  fish: { label: '头顶咸鱼', slot: 'head' },
  headphones: { label: '电竞耳机', slot: 'head' },
  sprout: { label: '发芽小草', slot: 'head', anim: 'sway' },
  chef: { label: '大厨高帽', slot: 'head' }
};

// 造型/表情(键名与 DuckModels.MODELS 一致)
export const MODEL_OPTIONS = {
  normal: { label: '标准鸭' },
  cry: { label: '哭哭鸭' },
  derpy: { label: '斗鸡眼' },
  smirk: { label: '歪嘴鸭' }
};

// 玩家默认外观，也可用 URL 参数覆盖：?model=cry&skin=lava&finish=aurora&acc=crown,chain&sign=HELLO
export const PLAYER = {
  name: '我',
  model: 'normal',
  skin: 'classic',
  finish: 'jelly',
  accessories: []
};

// 人机鸭“盲盒”权重
export const AI_SKIN_WEIGHTS = {
  classic: 0.2, strawberry: 0.1, seasalt: 0.1, gold: 0.05, stealth: 0.05,
  mint: 0.1, taro: 0.1, peach: 0.1, lava: 0.07, glacier: 0.06, neon: 0.07
};
export const AI_FINISH_WEIGHTS = { vinyl: 0.32, jelly: 0.24, matte: 0.14, aurora: 0.08, toon: 0.08, porcelain: 0.05, plush: 0.06, mercury: 0.03 };
export const AI_ACCESSORY_CHANCE = {
  cowboyHat: 0.04, crown: 0.04, leaf: 0.05, horns: 0.04, halo: 0.05,
  sunglasses: 0.05, pixelShades: 0.06, chain: 0.1, swimRing: 0.07,
  propeller: 0.05, goggles: 0.04, fish: 0.04, headphones: 0.04, sprout: 0.05, chef: 0.04
};

export const RACE = {
  duckCount: 80,         // 建议 60~100
  halfWidth: 6.5,        // 河道半宽
  startS: 30,            // 起跑线(沿河道的弧长)
  finishS: 1278,         // 终点线
  totalLength: 1365,     // 河道总长(终点后留缓冲水域)
  duckRadius: 0.62,
  draft: 0.18,           // 吃水深度(鸭高 1.5 的 12%)
  playerPace: 14.4,      // 基础流速(米/秒)
  aiPace: [13.4, 16.4],
  whirlpools: 18,
  rapids: 22,
  patrols: [262, 575, 872, 1118], // 横向巡逻大漩涡的位置(放在直道上)
  boxSpacing: 118        // 问号箱每隔多少米一排
};

export const SKILLS = {
  turbo: { cooldown: 6, duration: 2.2, multiplier: 1.7 },
  shock: { cooldown: 8, radius: 4.6, push: 8 }
};

export const SPIN = { duration: 0.75, immunity: 2.4, faceTime: 1.5 };

export function applyUrlOverrides() {
  const q = new URLSearchParams(location.search);
  if (Object.hasOwn(MODEL_OPTIONS, q.get('model') ?? '')) PLAYER.model = q.get('model');
  if (Object.hasOwn(FINISHES, q.get('finish') ?? '')) PLAYER.finish = q.get('finish');
  if (Object.hasOwn(SKINS, q.get('skin') ?? '')) PLAYER.skin = q.get('skin');
  if (q.has('acc')) PLAYER.accessories = q.get('acc').split(',').filter((a) => Object.hasOwn(ACCESSORIES, a));
  if (q.get('sign')) SIGN.text = q.get('sign').slice(0, 24);
}
