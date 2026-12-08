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
  plush: { label: '毛绒公仔' },
  mercury: { label: '液态水银' }
};

// 特别皮肤：vinyl/lid 只用于眼皮、眉毛等通用部件的配色
// beakMaterial(可选)：专属鸭嘴 MeshPhysicalMaterial 参数，rim 为边缘余烬/透光色；不填则是默认亮橘嘴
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
  mecha: special('赛博机甲鸭', '#3a4150', 'linear-gradient(135deg,#4a515c 44%,#3fe9ff 50%,#2b303c 56%)', {
    beakMaterial: { color: '#b9c2cf', metalness: 1, roughness: 0.28 }
  }),
  magma: special('熔岩霸王鸭', '#24181a', 'linear-gradient(135deg,#1a0f10 35%,#ff6a00 50%,#ffd000 55%,#1a0f10 70%)', {
    beakMaterial: { color: '#120b0c', metalness: 0.35, roughness: 0.14, clearcoat: 1, rim: '#a81e00' }
  }),
  ghost: special('幽灵果冻鸭', '#4ff5d6', 'radial-gradient(circle,#e8fffb,#4ff5d6,#1aa8ff)'),
  koi: special('招财锦鲤鸭', '#e8342a', 'conic-gradient(#fff 0 35%,#e8342a 0 70%,#ffc42e 0)'),
  // hides：皮肤自带部件占用的配饰部位
  strawhat: special('热血草帽鸭', '#ffc93a', 'repeating-linear-gradient(0deg,#f4c95d 0 30%,#1f4fa8 30% 52%,#f4f4ee 52% 70%,#1f4fa8 70% 100%)', { hides: ['head', 'above'] }),
  ninja: special('疾风忍鸭', '#ff8a1e', 'linear-gradient(135deg,#1c1c24 50%,#b88a2a 50% 72%,#c3121d 72%)', { hides: ['head'] }),
  // DIY 工坊：颜色/涂装/鸭嘴等由 Diy.js 实时改写
  diy: special('我的专属鸭', '#ffd21f', 'conic-gradient(#ff5470,#ffd23f,#4de1a8,#4db8ff,#c77dff,#ff5470)', { hides: ['head', 'above', 'face'] }),
  golden: special('燃金爆发鸭', '#ffc81e', 'radial-gradient(circle,#fffbe0,#ffd21f 45%,#ff8a00)', { hides: ['head', 'above'], lid: { color: '#c98600' } }),
  swordsman: special('市松剑客鸭', '#a8743c', 'repeating-conic-gradient(#1e4d3a 0 25%,#1c1e21 0 50%) 0 0/8px 8px'),
  eva: special('紫绿机甲鸭', '#351a80', 'linear-gradient(135deg,#2b1263 58%,#111116 58% 82%,#8dff3a 82%)', {
    hides: ['above'], beakMaterial: { color: '#4a4e57', metalness: 0.95, roughness: 0.32 }
  }),

  // 高定盲盒隐藏款(见 skins/couture.js)
  blackgold: special('黑金巴洛克鸭', '#17131a', 'linear-gradient(135deg,#0b090d 35%,#e9c36c 50%,#0b090d 65%)', {
    hides: ['head', 'above'], lid: { color: '#c9a050', metalness: 0.9 }, beakMaterial: { color: '#e2c486', metalness: 1, roughness: 0.18, clearcoat: 0.6 }
  }),
  dunhuang: special('敦煌飞天鸭', '#1d6f8e', 'conic-gradient(#1d6f8e 0 40%,#c4392a 0 70%,#dba93f 0)', {
    lid: { color: '#a97c2c' }, beakMaterial: { color: '#c99a3e', metalness: 0.85, roughness: 0.5 }
  }),
  vangogh: special('星月梵高鸭', '#1c3680', 'radial-gradient(circle at 70% 30%,#ffd45a 0 18%,#2f74c2 30%,#101f52 75%)', {
    lid: { color: '#c98f22' }, beakMaterial: { color: '#e8a72c', metalness: 0.55, roughness: 0.38 }
  }),
  mermaid: special('极光人鱼鸭', '#bfaef5', 'linear-gradient(135deg,#f2a8e4,#a9b4fa,#9fe8fb)', {
    hides: ['head'], lid: { color: '#8f74cc' }, beakMaterial: { color: '#f6efea', metalness: 0.2, roughness: 0.16, clearcoat: 1, iridescence: 0.9 }
  }),
  ukiyo: special('浮世绘浪花鸭', '#e8dcc0', 'radial-gradient(circle at 50% 32%,#d8341f 0 24%,#f3ead4 27% 55%,#132c63 58%)', {
    lid: { color: '#8a6a50' }, beakMaterial: { color: '#6e0f12', metalness: 0.1, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04 }
  }),
  inkwash: special('江南水墨鸭', '#e6e0d0', 'linear-gradient(160deg,#f1ecdd 45%,#5a6a6e 65%,#2f5c3a 82%,#bd2a1c 84%)', {
    lid: { color: '#6a6860' }, beakMaterial: { color: '#0e1412', metalness: 0.15, roughness: 0.12, clearcoat: 1 }
  }),
  stained: special('彩绘玻璃鸭', '#2a1a50', 'conic-gradient(#b30d33 0 25%,#1540bd 0 50%,#07844d 0 75%,#e09210 0)', {
    lid: { color: '#3a2a20' }, beakMaterial: { color: '#a86d3a', metalness: 1, roughness: 0.36 }
  }),
  disco: special('迪斯科镜球鸭', '#cfd6e2', 'repeating-conic-gradient(#e8eef8 0 25%,#8c96aa 0 50%) 0 0/6px 6px', {
    lid: { color: '#7a8498', metalness: 1 }, beakMaterial: { color: '#6f7886', metalness: 1, roughness: 0.04, clearcoat: 1 }
  }),
  astronaut: special('太空宇航鸭', '#e6e8ee', 'linear-gradient(180deg,#f4f5f8 45%,#d93a2e 45% 55%,#2358c8 55% 65%,#f4f5f8 65%)', {
    hides: ['head', 'above', 'neck'], lid: { color: '#8a93a4' }, beakMaterial: { color: '#d4a04a', metalness: 0.8, roughness: 0.3 }
  }),
  amber: special('金箔琥珀鸭', '#e88c0a', 'radial-gradient(circle at 35% 30%,#fff0b0,#ffab14 35%,#a85000)', {
    lid: { color: '#b05e00' }, beakMaterial: { color: '#9a4a08', metalness: 0, roughness: 0.04, clearcoat: 1, emissive: '#3a1500', rim: '#d87a10', rimPower: 1.6 }
  }),

  // 影视风格致敬(见 skins/cinema.js)
  monkey: special('金箍行者鸭', '#6a451f', 'linear-gradient(135deg,#3d2614 40%,#ffcc4a 52%,#8a1712 70%)', {
    hides: ['head', 'above', 'neck'], lid: { color: '#8a5a22' }, beakMaterial: { color: '#e9b440', metalness: 1, roughness: 0.24 }
  }),
  talisman: special('古宅贴符鸭', '#8cbcae', 'linear-gradient(180deg,#9fd0c0 38%,#ffd831 38% 56%,#151d45 56%)', {
    hides: ['head', 'above', 'face'], lid: { color: '#4f8070' }, beakMaterial: { color: '#4f6a58', metalness: 0.85, roughness: 0.46 }
  }),
  ironduck: special('红金动力鸭', '#8e0a14', 'radial-gradient(circle,#d8f8ff 0 14%,#d9b66c 24% 44%,#8e0a14 48%)', {
    lid: { color: '#c9a050', metalness: 0.9 }, beakMaterial: { color: '#e0bd7a', metalness: 1, roughness: 0.16, clearcoat: 1 }
  }),
  wizard: special('魔法学徒鸭', '#2a2a32', 'repeating-linear-gradient(45deg,#781626 0 5px,#d59a2c 5px 8px)', {
    hides: ['head', 'above', 'face', 'neck'], lid: { color: '#6a5a50' }, beakMaterial: { color: '#c77a14', metalness: 0.25, roughness: 0.14, clearcoat: 1, rim: '#8a4a00' }
  }),
  knight: special('暗夜骑士鸭', '#23262d', 'linear-gradient(135deg,#23262d 55%,#5c4a2a 55% 68%,#0d0e12 68%)', {
    hides: ['head', 'above'], lid: { color: '#565c68' }, beakMaterial: { color: '#50555e', metalness: 0.95, roughness: 0.38 }
  }),
  matrix: special('矩阵特工鸭', '#0a2414', 'repeating-linear-gradient(90deg,#030705 0 3px,#2cff7a 3px 5px,#030705 5px 7px)', {
    hides: ['face'], lid: { color: '#2a6a44' }, beakMaterial: { color: '#dfe6ee', metalness: 1, roughness: 0.07 }
  }),
  captain: special('深海船长鸭', '#5a341c', 'linear-gradient(180deg,#121015 30%,#b7914a 30% 38%,#4a2a17 38% 70%,#6e1418 70%)', {
    hides: ['head', 'above', 'face'], lid: { color: '#6a4426' }, beakMaterial: { color: '#a07c38', metalness: 0.95, roughness: 0.52 }
  }),
  kaiju: special('核能巨兽鸭', '#2a2e34', 'linear-gradient(135deg,#1e2125 45%,#10c8ff 52%,#1e2125 60%)', {
    hides: ['head', 'above'], lid: { color: '#4a5058' }, beakMaterial: { color: '#101114', metalness: 0.3, roughness: 0.55 }
  }),

  // 固定釉面纹样(材质见 DuckFactory 的 porcelain 分支)
  porcelain: special('青花瓷釉', '#e8eef8', 'radial-gradient(circle at 30% 30%,#ffffff 0 30%,#2456b8 38% 52%,#f4f7ff 60% 74%,#16357a 82%)', {
    lid: { color: '#c3d0ee' }
  }),

  // ---- 情侣 CP：partner 指向搭子皮肤 ----
  demon: special('暗夜恶魔', '#4a1020', 'linear-gradient(135deg,#0b0508 45%,#c79a3b 50%,#a50d24 56%)', {
    couple: 'angel', hides: ['head', 'above'], lid: { color: '#3a0a14' },
    beakMaterial: { color: '#15090c', metalness: 0.92, roughness: 0.3, rim: '#d4280f', rimPower: 2.4 }
  }),
  angel: special('圣光天使', '#f6e6c8', 'linear-gradient(135deg,#ffffff,#ffd96a)', {
    couple: 'demon', hides: ['head', 'above'], beakMaterial: { color: '#e3c995', metalness: 0.95, roughness: 0.22 }
  }),
  berry: special('草莓奶昔', '#ff7fa8', 'linear-gradient(180deg,#ff6d9a,#fff0f4)', { couple: 'soda' }),
  soda: special('海盐苏打', '#4fc8f0', 'linear-gradient(180deg,#2fb8f0,#f0fdff)', { couple: 'berry' })
};

// 奖励专属整套皮肤
Object.assign(SKINS, {
  twinstar: special('双子星航鸭', '#b9cdf2', 'linear-gradient(135deg,#eef4ff 30%,#8fb4ff 55%,#3b5bd6 80%,#cfe0ff)', {
    hides: ['head', 'above'], lid: { color: '#7d93c9' }, beakMaterial: { color: '#dfe7f5', metalness: 0.9, roughness: 0.22, clearcoat: 1 }
  }),
  goldsaint: special('黄金圣斗鸭', '#f5c542', 'linear-gradient(135deg,#fff3b0 20%,#f5c542 45%,#b8801a 70%,#ffe58a)', {
    hides: ['head', 'above', 'neck'], lid: { color: '#e8b830', metalness: 0.9 }, beakMaterial: { color: '#ffe47a', metalness: 0.92, roughness: 0.18, clearcoat: 0.8 }
  })
});

export const SKIN_GROUPS = {
  special: Object.keys(SKINS).filter((k) => SKINS[k].special && !SKINS[k].couple && k !== 'diy'),
  couple: Object.keys(SKINS).filter((k) => SKINS[k].couple),
  normal: Object.keys(SKINS).filter((k) => !SKINS[k].special)
};

// 后排追赶：按与第 1 名的赛道距离给基础速度乘系数
export const RUBBER_BAND = {
  leaderFactors: [0.94, 0.95, 0.96], // 第 1/2/3 名的阻尼：领头集团不会无限跑远
  deadZone: 8,      // 落后这么多米以内不加速
  fullGap: 56,      // 落后达到这么多米时给满加速
  maxFactor: 1.26,  // 追赶上限
  smoothing: 1.5,   // 系数变化的缓动速度(越大越跟手)
  playerReach: 40,  // 玩家落后领跑超过这个距离时，领跑集团额外收速(越长的赛道越需要)
  leaderBrake: 0.07 // 上述收速的最大幅度
};

// 乾坤换位
export const SWAP = {
  protectedRank: 5,   // 使用者排在它之后：从前 topTargets 名里挑一个更靠前的
  topTargets: 15,
  window: 10,         // 使用者已在前列：与前后这么多名次内的鸭互换
  beam: 0.45,         // 闪电光束时长，结束瞬间互换
  face: 1.5,          // 互换后斗鸡眼时长
  protect: 1.5,       // 互换后防连撞
  weight: 0.35,       // 问号箱里的基础权重(其余道具各为 1)
  rankBonus: 1.1      // 最后一名额外增加的权重，按名次线性分配
};

// 深渊触手水怪
export const MONSTER = {
  lairs: [0.4, 0.78],  // 巢穴位置(起点到终点的比例)，由赛程配置覆盖
  maxLairs: 5,         // 视图池大小
  leaderRanks: 3,      // 只抓前几名
  radiusS: 6.5,        // 抓取范围：圆形半径(较旧版放大 20%，河道半宽 9.4，左/中/右多点位)；圈内所有鸭子一起被抓
  radiusL: 6.5,
  warn: 1.2,           // 暗红圆形预警时长
  warnFast: 0.85,      // 领跑者/鸭群扎堆经过时加快的预警时长
  cluster: 3,          // 这么多只鸭扎堆经过就算鸭群
  density: 200,        // 平均每隔多少米一个巢穴(旧版约 450 m)
  rise: 0.25,
  hold: 0.8,           // 卷起滞空时长
  liftHeight: 5.5,
  flight: 1.5,         // 甩飞时长
  flightArc: 5.5,
  throwBack: [50, 80], // 向赛道后方甩飞距离(米)
  mass: 3,             // 一次抓到这么多只就触发高光特写 + 横幅
  cooldown: 3.5,       // 攻击后重新亮起红圈的间隔
  slime: 3,            // 触手缩回后，紫色残留区持续多久(秒)
  slimeSlow: 0.38,     // 残留区内减速比例
  slimeRadius: 0.75    // 残留区半径 = radiusS × 该系数(与水面紫色暗影同大)
};

// 间歇冲天水柱
export const GEYSER = {
  count: [3, 4],
  max: 9,              // 视图池大小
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
  giant: { label: '巨无霸冲撞', icon: '🧪', duration: 4, scale: 2.8, multiplier: 1.4, fling: 1.6 },
  ink: { label: '整蛊墨汁弹', icon: '🦑', rank: 3 },
  shield: { label: '泡泡护盾', icon: '🛡️', duration: 5 },
  soap: { label: '滑溜大肥皂', icon: '🧼', life: 14, spin: 1.5, face: 1.5, slow: 1.5 },
  shockwave: { label: '震荡冲击波', icon: '🌀', radius: 16, push: 16, stun: 1.0 },
  nitro: { label: '超级氮气', icon: '⚡️', duration: 2.8, multiplier: 2.3 },
  zap: { label: '呆萌电击', icon: '🌩️', targets: 3, range: 90, duration: 2 },
  swap: { label: '乾坤换位', icon: '🔄' },
  bomb: { label: '击鼓传花炸弹', icon: '💣', fuse: 5, range: 45, radius: 10, cool: 0.4, push: 9 },
  freeze: { label: '冰块冰壶', icon: '🧊', radius: 13, duration: 2.5 },
  bait: { label: '毒奶诱饵', icon: '🐟', delay: 1 },
  hook: { label: '顺风车抓钩', icon: '🪝', range: 25, pullSelf: 20, pullFoe: 8, time: 0.45 }
};

// 河道突发事件(单局内洗牌轮换，不连刷)与飞跃跳台
export const RIVER_EVENTS = {
  first: 25, gap: [25, 30], noLastMeters: 150,
  flood: { text: '🌊 警告：开闸泄洪，全员贴地飞行！', duration: 8, speed: 1.5 },
  rage: { text: '🐙 警告：河怪暴走，全员保命！', duration: 10, speed: 2 },
  logs: { text: '🪵 警告：前方出现水上旋转滚木阵！', duration: 10, length: 4.6, omega: 0.95 }
};
export const RAMP = { halfS: 2.1, halfL: 1.7, air: 1.15, height: 2.6, leap: 1.35, minSpeed: 6 };

// 漂移三段蓄力：0.35 s 蓝火、0.85 s 橙火、1.4 s 紫火；松开后分别 +15%/0.8 s、+28%/1.3 s、+42%/1.8 s，加成随剩余时间线性衰减；
// grip 同向抓地加成、residual 弯外残留离心力、guide 向弯心的引导力、hitCut 喷射中撞鸭子削掉的加成比例
export const DRIFT = { charge: 0.35, charge2: 0.85, charge3: 1.4, boost: 0.8, boost2: 1.3, boost3: 1.8, multiplier: 1.15, multiplier2: 1.28, multiplier3: 1.42, grip: 1.3, residual: 0.1, guide: 0.25, hitCut: 0.6, lean: 0.72, steer: 7.4, damp: 5.5, maxSlip: 0.46, spray: 2 }; // steer 较旧版(11.5)降 35%；damp 平滑插值；maxSlip 最大侧滑角(弧度≈26°)
// 手感：普通转向在急弯里被削弱，高速时离心力把鸭子甩向弯外
export const HANDLING = { steerSpeed: 8, bendCurve: 0.014, bendSteerLoss: 0.5, centrifugal: 0.55, outerSlow: 0.9, fenceSlow: 0.88, fenceSparkSpeed: 3.5 };
// 移动端体感：5° 死区、倾角 >22° 且速度够时自动漂移、约 32° 打满转向
export const GYRO = { deadzone: 5, driftTilt: 22, fullLock: 32, minSpeed: 12 };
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
  chef: { label: '大厨高帽', slot: 'head' },
  // 以下由服务器权益决定(见 catalog.js 的 SERVER_REFS)
  globalCrown: { label: '全球锦鲤皇冠', slot: 'head' },
  flameCrown: { label: '烈焰王者皇冠', slot: 'head' },
  warHelm: { label: '战神头盔', slot: 'head' },
  silverWings: { label: '白银战翼', slot: 'back' }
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
  accessories: [],
  trail: null,
  batchNames: [],
  nature: false
};

// 人机鸭“盲盒”权重
export const AI_SKIN_WEIGHTS = {
  classic: 0.2, strawberry: 0.1, seasalt: 0.1, gold: 0.05, stealth: 0.05,
  mint: 0.1, taro: 0.1, peach: 0.1, lava: 0.07, glacier: 0.06, neon: 0.07
};
export const AI_FINISH_WEIGHTS = { vinyl: 0.32, jelly: 0.24, matte: 0.14, aurora: 0.08, toon: 0.08, plush: 0.06, mercury: 0.03 };
export const AI_ACCESSORY_CHANCE = {
  cowboyHat: 0.04, crown: 0.04, leaf: 0.05, horns: 0.04, halo: 0.05,
  sunglasses: 0.05, pixelShades: 0.06, chain: 0.1, swimRing: 0.07,
  propeller: 0.05, goggles: 0.04, fish: 0.04, headphones: 0.04, sprout: 0.05, chef: 0.04
};

export const RACE = {
  duckCount: 80,         // 建议 60~100
  halfWidth: 9.4,        // 河道半宽(较旧版 6.5 加宽约 45%)
  startS: 30,            // 起跑线(沿河道的弧长)
  finishS: 2230,         // 终点线(随赛程改写)
  totalLength: 2317,     // 河道总长(终点后留缓冲水域)
  duckRadius: 0.62,       // 物理碰撞半径：不随视觉放大，保证过弯侧滑空间
  visualScale: 1.38,      // 鸭子视觉模型放大倍数(只影响渲染/标签/粒子挂点)
  draft: 0.18,           // 吃水深度(鸭高 1.5 的 12%)
  playerPace: 17.7,        // 基础流速(米/秒)：较旧版整体下调约 30%，标准 3000 m 约 2 分 ~ 2 分 20 秒
  aiPace: [17, 19.5],
  whirlpools: 18,
  rapids: 22,
  patrols: [],           // 横向巡逻大漩涡的位置
  boxSpacing: 90,        // 问号箱每隔多少米一排(双排)
  sprintBanner: 300,     // 剩多少米时提示冲刺
  sprintNarrow: 0.84,    // 冲刺直道的宽度倍率
  density: 1,            // 机关密度倍率(每日赛更密)
  paceScale: 1           // 流速倍率(每日赛用来把总时长压到 95~110 秒)
};

// 赛程：长度(米)。默认标准 2200 m，约 60~75 秒
export const COURSES = {
  standard: { length: 3000 },   // 大厅背景与默认
  custom: { length: 3000 },     // 单机练习 / 纯自然观赛现填
  online: { length: 4800, startS: 80, online: true }
};

// 赛道分段(占全程比例)：起跑宽阔段 → 连续 S 弯漂移段 → 深渊激流段 → 冲刺直道
export const SEGMENTS = [0, 0.2, 0.55, 0.85, 1];
export const COURSE = { key: 'standard', ultra: false };
// 游戏模式：classic「经典竞速」(默认，20 只、水怪减半、定时盲盒技能) / brawl「百鸭大乱斗」(高密度、高频水怪、河面道具箱)
export const GAME = { mode: 'classic' };
export const CLASSIC = {
  duckCount: 20,       // 玩家 + 19 只 AI
  brawlCount: 80,      // 大乱斗默认数量
  monsterSpacing: 2,   // 水怪巢穴间距倍率(2 = 出现频率约减半)
  skillInterval: 7,    // 每隔多少秒为所有鸭子刷新 1 个技能
  giantBonus: 0.55,    // 排名靠后时「巨无霸」权重额外倍率(按名次线性)
  swapBonus: 0.7       // 排名靠后时「位置互换」权重额外倍率
};
export const isClassic = () => GAME.mode === 'classic';
// 单机与观赛的鸭子数量上限
export const DUCK_MAX = 500;

// 按赛程重写 RACE / MONSTER 的长度相关参数
export function setCourse(key, count = RACE.duckCount) {
  const course = COURSES[key] ?? COURSES.standard;
  COURSE.key = Object.hasOwn(COURSES, key) ? key : 'standard';
  COURSE.ultra = Boolean(course.ultra);
  const L = course.length;
  // 起跑格：8 列 × 1.4 m 一排，鸭子多时起跑线要往后挪，给出发区留够长度
  RACE.duckCount = count;
  RACE.startS = course.startS ?? Math.max(30, Math.ceil(count / 8) * 1.4 + 14);
  const at = (k) => RACE.startS + L * k;
  RACE.finishS = RACE.startS + L;
  RACE.totalLength = RACE.finishS + 87;
  // 激流段按间距摊开：每 ~380 m 一个巡逻大漩涡，其余按段落密度
  const patrolCount = Math.max(2, Math.round((L * 0.35) / 330));
  RACE.patrols = Array.from({ length: patrolCount }, (_, i) => at(0.5 + (0.32 * (i + 0.5)) / patrolCount));
  RACE.whirlpools = Math.round(L / 60);
  RACE.rapids = Math.round(L / 52);
  RACE.density = 1;
  RACE.paceScale = 1;
  RACE.boxSpacing = 90;
  if (course.ultra) {
    // 超长赛程：机关按“每 N 米一个”铺满全程(绝对位置)，视图池只渲染镜头附近的几个
    RACE.patrols = [];
    RACE.whirlpools = RACE.rapids = 0;
    MONSTER.lairs = [];
    MONSTER.lairEvery = 410;
    GEYSER.count = [0, 0];
    GEYSER.every = 320;
    RACE.boxSpacing = 120;
    return course;
  }
  MONSTER.lairEvery = 0;
  GEYSER.every = 0;
  // 巢穴铺满起跑段之后到冲刺段之前，平均每 ~200 m 一个(dense 赛程更密)
  const thin = isClassic() ? CLASSIC.monsterSpacing : 1; // 经典竞速：水怪频率约减半
  const lairs = Math.max(3, Math.round((L * 0.78) / (MONSTER.density * thin)));
  MONSTER.lairs = Array.from({ length: lairs }, (_, i) => 0.1 + (0.76 * (i + 0.5)) / lairs);
  GEYSER.count = [Math.max(3, Math.round(L / 480)), Math.min(GEYSER.max, Math.max(4, Math.round(L / 400)))];
  if (course.online) {
    // 联机赛的机关由服务器按距离确定(见 net/sim.js)，本地的随机机关全部关掉
    RACE.patrols = [];
    RACE.whirlpools = RACE.rapids = 0;
    MONSTER.lairs = [];
    GEYSER.count = [0, 0];
  }
  return course;
}
setCourse('standard', isClassic() ? CLASSIC.duckCount : CLASSIC.brawlCount);

// 百鸭大乱斗：技能冷却缩短到这个比例(单机与联机一致)
export const BRAWL_COOLDOWN = 0.45;

export const SKILLS = {
  turbo: { cooldown: 6, duration: 2.2, multiplier: 1.7 },
  shock: { cooldown: 8, radius: 7, push: 11 }
};

export const SPIN = { duration: 0.75, immunity: 2.4, faceTime: 1.5 };

export function applyUrlOverrides() {
  const q = new URLSearchParams(location.search);
  if (Object.hasOwn(MODEL_OPTIONS, q.get('model') ?? '')) PLAYER.model = q.get('model');
  if (Object.hasOwn(FINISHES, q.get('finish') ?? '')) PLAYER.finish = q.get('finish');
  if (Object.hasOwn(SKINS, q.get('skin') ?? '')) PLAYER.skin = q.get('skin');
  if (q.has('acc')) PLAYER.accessories = q.get('acc').split(',').filter((a) => Object.hasOwn(ACCESSORIES, a));
  if (q.get('mode') === 'brawl' || q.get('mode') === 'classic') GAME.mode = q.get('mode');
  if (q.get('sign')) SIGN.text = q.get('sign').slice(0, 24);
}
