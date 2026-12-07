// 资产盘点与分配总表(纯数据，客户端与 Worker 共用，不碰 DOM)。
// 资产引用统一写作 "kind:id"：color(基础颜色) / skin(整套皮肤) / acc(配饰) / trail(拖尾)
//
// ───────────────────────── 完整分配清单 ─────────────────────────
// 【付费自选池 · 20 款】单款基准价 ¥0.99 / $0.99，不单卖，只能用卡密换的「限定皮肤自选券」
//   CP(2)：demon 暗夜恶魔、angel 圣光天使
//   限定(18)：galaxy 星河宇宙鸭、magma 熔岩霸王鸭、ghost 幽灵果冻鸭、koi 招财锦鲤鸭、eva 紫绿机甲鸭、
//     blackgold 黑金巴洛克鸭、dunhuang 敦煌飞天鸭、vangogh 星月梵高鸭、mermaid 极光人鱼鸭、ukiyo 浮世绘浪花鸭、
//     astronaut 太空宇航鸭、amber 金箔琥珀鸭、monkey 金箍行者鸭、talisman 古宅贴符鸭、wizard 魔法学徒鸭、
//     matrix 矩阵特工鸭、captain 深海船长鸭、kaiju 核能巨兽鸭
// 【基础颜色 · 11】开局自带：classic strawberry seasalt；其余 gold stealth mint taro peach lava glacier neon
//     来源：日常任务的配色券、全球大漂流参与奖、焕新券
// 【免费整套皮肤 · 12】
//   7日签到(第7天)：inkwash 江南水墨鸭
//   成就：ninja 疾风忍鸭、knight 暗夜骑士鸭、ironduck 红金动力鸭、strawhat 热血草帽鸭、swordsman 市松剑客鸭、
//         mecha 赛博机甲鸭、golden 燃金爆发鸭、berry 草莓奶昔、soda 海盐苏打
//   集色礼盒：disco 迪斯科镜球鸭、stained 彩绘玻璃鸭(礼盒从全部未拥有的免费皮肤里随机)
// 【邀请解锁】twinstar 双子星航鸭(邀请 1 人)、porcelain 青花瓷釉(3 人)；DIY「保存并出战」(2 人或 DIY 卡密)
// 【配饰与拖尾】
//   7日签到(第1~6天)：墨镜、彩虹泡泡拖尾、竹蜻蜓、像素墨镜、烈焰火星拖尾、小皇冠
//   成就：救生圈、天使光环、恶魔角、大金链子、锦鲤七彩流光拖尾
//   日常任务随机池：荷叶帽、发芽小草、头顶咸鱼、大厨高帽、牛仔帽、电竞耳机、潜水护目镜、
//                  金元宝拖尾、荧光代码雨拖尾、暗黑烟雾拖尾
// 【服务器权益 · 不可随机掉落或兑换】全球锦鲤皇冠(大漂流第 1)；
//   每日积分榜 24 小时限时：烈焰王者皇冠 + 赤金流光(第 1)、白银战翼(第 2~10)；
//   总积分永久解锁：星尘航迹(500)、战神头盔(2000)、黄金圣斗鸭(5000)
// 质感(7 种)与造型(4 种)不上锁；DIY 工坊内部件(帽子/眼部/背饰)随工坊开放，其中冠军王冠、锦鲤流光按拥有情况解锁。
// ────────────────────────────────────────────────────────────────
import { SKINS, ACCESSORIES, SKIN_GROUPS } from './config.js';
import { MILESTONES, DRIFT_REWARD } from './net/rank.js';

export const TRAILS = {
  bubbles: { label: '彩虹泡泡', icon: '🫧' },
  flame: { label: '烈焰火星', icon: '🔥' },
  ingot: { label: '金元宝', icon: '🪙' },
  code: { label: '荧光代码雨', icon: '🟩' },
  smoke: { label: '暗黑烟雾', icon: '🌫️' },
  koi: { label: '锦鲤七彩流光', icon: '🌈' },
  stardust: { label: '星尘航迹', icon: '🌌' },
  crimson: { label: '赤金流光', icon: '☄️' }
};

export const ACC_ICONS = {
  cowboyHat: '🤠', crown: '👑', leaf: '🍃', horns: '😈', halo: '😇', sunglasses: '🕶️', pixelShades: '👓', chain: '📿',
  swimRing: '🛟', propeller: '🚁', goggles: '🥽', fish: '🐟', headphones: '🎧', sprout: '🌱', chef: '🧑‍🍳', globalCrown: '🏆',
  flameCrown: '🔥', warHelm: '⛑️', silverWings: '🪽'
};

export const PAID_CP = ['demon', 'angel'];
export const PAID_LIMITED = ['galaxy', 'magma', 'ghost', 'koi', 'eva', 'blackgold', 'dunhuang', 'vangogh', 'mermaid', 'ukiyo', 'astronaut', 'amber', 'monkey', 'talisman', 'wizard', 'matrix', 'captain', 'kaiju'];
export const PAID_SKINS = [...PAID_CP, ...PAID_LIMITED];

// 卡密类型 → 发放内容(价格与购买链接见 src/config/shop.ts)
export const PACKS = {
  pack3: { vouchers: 3 },
  pack6: { vouchers: 6 },
  cp: { unlock: PAID_CP },
  diy: { diy: true }
};

export const BASE_COLORS = SKIN_GROUPS.normal;
export const STARTER_COLORS = ['classic', 'strawberry', 'seasalt'];

// 邀请：达到人数解锁皮肤/功能；受邀人立得焕新券；邀请人从第 2 位起每位再得焕新券(奖励到第 cap 位为止)
export const INVITE = { twinstar: 1, diy: 2, porcelain: 3, gift: 2, bonus: 1, cap: 10 };

// 邀请码字符集：剔除易混淆的 0 O 1 I L
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const TEMP_REFS = ['acc:flameCrown', 'trail:crimson', 'acc:silverWings'];
export const REWARD_SKINS = ['twinstar', 'goldsaint'];
// 由服务器权益决定的外观：永不进随机池、不可兑换
export const SERVER_REFS = [DRIFT_REWARD.crown, ...TEMP_REFS, ...MILESTONES.map((m) => m.ref), 'skin:twinstar', 'skin:porcelain', ...PAID_SKINS.map((id) => `skin:${id}`)];

// 服务器权益判定(客户端 owns 与 Worker 的报名外观校验共用)。返回 null 表示不归服务器管
export function entitled(ref, ent, now = Date.now()) {
  if (ref === 'skin:diy') return Boolean(ent.diy) || ent.invites >= INVITE.diy;
  if (!SERVER_REFS.includes(ref)) return null;
  if (ref === 'skin:porcelain') return ent.invites >= INVITE.porcelain;
  if (ref === 'skin:twinstar') return ent.invites >= INVITE.twinstar;
  if (ref === DRIFT_REWARD.crown) return ent.exclusive.includes(ref);
  if (TEMP_REFS.includes(ref)) return (ent.temp?.[ref] ?? 0) > now;
  const milestone = MILESTONES.find((m) => m.ref === ref);
  if (milestone) return (ent.total ?? 0) >= milestone.points;
  return ent.paid.includes(ref.slice(5));
}

export const CHECKIN = ['acc:sunglasses', 'trail:bubbles', 'acc:propeller', 'acc:pixelShades', 'trail:flame', 'acc:crown', 'skin:inkwash'];

export const DAILY_POOL = ['acc:leaf', 'acc:sprout', 'acc:fish', 'acc:chef', 'acc:cowboyHat', 'acc:headphones', 'acc:goggles', 'trail:ingot', 'trail:code', 'trail:smoke'];

// reward: 'color' = 基础配色解锁券；'accessory' = 日常池随机配饰/拖尾
export const DAILY_TASKS = [
  { id: 'finish', label: '完成 1 局比赛', stat: 'finish', goal: 1, reward: 'accessory' },
  { id: 'drift', label: '触发 10 次漂移加速', stat: 'drift', goal: 10, reward: 'color' },
  { id: 'item', label: '使用 3 次道具', stat: 'item', goal: 3, reward: 'accessory' },
  { id: 'top5', label: '拿一次前 5 名(4 只以上同场)', stat: 'top5', goal: 1, reward: 'color' }
];

// 永久成就：前几项约 5~15 分钟可达(标准赛一局 2 分多钟)
export const ACHIEVEMENTS = [
  { id: 'first', label: '首次完赛', stat: 'finish', goal: 1, reward: 'acc:swimRing' },
  { id: 'drift15', label: '累计漂移加速 15 次', stat: 'drift', goal: 15, reward: 'skin:ninja' },
  { id: 'finish5', label: '累计完赛 5 局', stat: 'finish', goal: 5, reward: 'skin:knight' },
  { id: 'top3', label: '单局获得前 3 名', stat: 'top3', goal: 1, reward: 'skin:ironduck' },
  { id: 'hit', label: '被墨汁/触手命中仍完赛', stat: 'hitFinish', goal: 1, reward: 'skin:swordsman' },
  { id: 'win1', label: '拿下 1 次第一名', stat: 'win', goal: 1, reward: 'acc:halo' },
  { id: 'tentacle3', label: '被深渊触手卷走 3 次', stat: 'tentacle', goal: 3, reward: 'acc:horns' },
  { id: 'drift50', label: '累计漂移加速 50 次', stat: 'drift', goal: 50, reward: 'skin:strawhat' },
  { id: 'item30', label: '累计使用道具 30 次', stat: 'item', goal: 30, reward: 'skin:mecha' },
  { id: 'finish10', label: '累计完赛 10 局', stat: 'finish', goal: 10, reward: 'acc:chain' },
  { id: 'top3x5', label: '累计 5 次前 3 名', stat: 'top3', goal: 5, reward: 'skin:berry' },
  { id: 'finish15', label: '累计完赛 15 局', stat: 'finish', goal: 15, reward: 'skin:golden' },
  { id: 'item60', label: '累计使用道具 60 次', stat: 'item', goal: 60, reward: 'skin:soda' },
  { id: 'drift100', label: '累计漂移加速 100 次', stat: 'drift', goal: 100, reward: 'trail:koi' }
];

export const BOX_SKINS = ['disco', 'stained']; // 标签为「集色礼盒」的两款
export const FREE_SKINS = Object.keys(SKINS).filter((k) => SKINS[k].special && k !== 'diy' && !SERVER_REFS.includes(`skin:${k}`));

export const refOfSkin = (key) => (SKINS[key].special ? `skin:${key}` : `color:${key}`);
export const parseRef = (ref) => {
  const [kind, id] = ref.split(':');
  return { kind, id };
};

export function labelOf(ref) {
  const { kind, id } = parseRef(ref);
  if (kind === 'acc') return ACCESSORIES[id]?.label ?? id;
  if (kind === 'trail') return TRAILS[id]?.label ?? id;
  return SKINS[id]?.label ?? id;
}

// 来源标签(卡片右上角)与一句话获取方式
export function sourceOf(ref) {
  const { kind, id } = parseRef(ref);
  if (ref === DRIFT_REWARD.crown) return { tag: '锦鲤冠军', hint: '每日全球大漂流第 1 名', go: 'global' };
  if (ref === 'acc:flameCrown' || ref === 'trail:crimson') return { tag: '日榜第1', hint: '每日积分榜第 1 名，次日发放，限时 24 小时', go: 'leaderboard' };
  if (ref === 'acc:silverWings') return { tag: '日榜前10', hint: '每日积分榜第 2~10 名，次日发放，限时 24 小时', go: 'leaderboard' };
  const milestone = MILESTONES.find((m) => m.ref === ref);
  if (milestone) return { tag: `总分${milestone.points}`, hint: `真人匹配总积分达到 ${milestone.points} 永久解锁`, go: 'leaderboard' };
  if (ref === 'skin:twinstar') return { tag: '邀请好友专属', hint: `邀请 ${INVITE.twinstar} 位好友填写你的邀请码`, go: 'invite' };
  if (ref === 'skin:diy') return { tag: '邀请解锁', hint: `邀请 ${INVITE.diy} 位好友，或输入 DIY 专属卡密`, go: 'diy' };
  if (ref === 'skin:porcelain') return { tag: '邀请解锁', hint: `累计邀请 ${INVITE.porcelain} 位好友注册`, go: 'invite' };
  if (kind === 'skin' && PAID_SKINS.includes(id)) return { tag: PAID_CP.includes(id) ? 'CP限定' : '自选限定', hint: '用限定皮肤自选券解锁(卡密兑换)', go: 'shop' };
  const day = CHECKIN.indexOf(ref);
  if (day >= 0) return { tag: '7日签到', hint: `连续签到第 ${day + 1} 天`, go: 'checkin' };
  const ach = ACHIEVEMENTS.find((a) => a.reward === ref);
  if (ach) return { tag: '成就免费', hint: ach.label, go: 'achievements' };
  if (kind === 'skin' && BOX_SKINS.includes(id)) return { tag: '集色礼盒', hint: '集齐全部基础颜色后开礼盒随机获得', go: 'checkin' };
  if (kind === 'color') return { tag: '配色券', hint: '日常任务配色券 / 大漂流参与奖', go: 'daily' };
  return { tag: '日常任务', hint: '每日任务随机掉落', go: 'daily' };
}

// 全部可收集资产(图鉴用)
export function allRefs() {
  const skins = Object.keys(SKINS).filter((k) => k !== 'diy');
  return {
    skin: skins.filter((k) => SKINS[k].special).map((k) => `skin:${k}`),
    color: BASE_COLORS.map((k) => `color:${k}`),
    acc: Object.keys(ACCESSORIES).map((k) => `acc:${k}`),
    trail: Object.keys(TRAILS).map((k) => `trail:${k}`)
  };
}

// 可用「潮流焕新券」兑换：免费颜色、配饰/拖尾、免费整套皮肤(服务器权益款除外)
export function exchangeable(ref) {
  const { kind, id } = parseRef(ref);
  if (SERVER_REFS.includes(ref)) return false;
  return kind === 'skin' ? FREE_SKINS.includes(id) : true;
}
