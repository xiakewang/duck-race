// 排位积分、排行榜与各类奖励的唯一定义(Worker 结算与前端说明文案共用，改这里两边一起变)
export const RANKED = {
  min: 10,                                        // 有效独立玩家不足这个数：热身友谊局，全员 0 分
  tiers: [[10, 0.2], [30, 0.5], [60, 0.8], [100, 1]], // [人数下限, 规模系数]
  first: 100,
  places: [[0.05, 60], [0.15, 30], [0.3, 10]],    // [名次百分比上限, 基础分]；30% 之后 0 分
  board: 100                                      // 排行榜只统计前 100
};

export const multiplierOf = (n) => RANKED.tiers.reduce((m, [min, value]) => (n >= min ? value : m), 0);

// rank 从 1 起，n 为有效独立玩家数
export function pointsFor(rank, n) {
  const multiplier = multiplierOf(n);
  if (!multiplier) return 0;
  const base = rank === 1 ? RANKED.first : RANKED.places.find(([share]) => rank <= Math.floor(n * share))?.[1] ?? 0;
  return Math.round(base * multiplier);
}

// 每日积分榜次日结算
export const TEMP_HOURS = 24;
export function dailyReward(rank) {
  // 奖励向上兼容：第 1 名同时算进前 10，白银战翼与焕新券照发
  if (rank === 1) return { vouchers: 1, refresh: 3, temp: ['acc:flameCrown', 'trail:crimson', 'acc:silverWings'] };
  if (rank <= 10) return { vouchers: 0, refresh: 3, temp: ['acc:silverWings'] };
  if (rank <= RANKED.board) return { vouchers: 0, refresh: 1, temp: [] };
  return null;
}

// 每日全球大漂流：开赛时在场即得配色(中途离开也算)；名次奖要看到终点——前 10% 加焕新券与配饰，第 1 名加皇冠与焕新券。每档每天一次
export const DRIFT_REWARD = { topShare: 0.1, topRefresh: 1, championRefresh: 3, crown: 'acc:globalCrown' };

// 总积分里程碑(永久解锁)与殿堂徽章
export const MILESTONES = [
  { points: 500, ref: 'trail:stardust' },
  { points: 2000, ref: 'acc:warHelm' },
  { points: 5000, ref: 'skin:goldsaint' }
];
export const HALL = 10;

// 服务器的「一天」按北京时间 0 点切换
export const serverDay = (at = Date.now()) => new Date(at + 8 * 3600e3).toISOString().slice(0, 10);
export const nextServerMidnight = (at = Date.now()) => Date.parse(`${serverDay(at)}T00:00:00+08:00`) + 86400e3;

// 大漂流每天固定开闸的整点(北京时间)
export const DRIFT_HOURS = [11, 21];
export const DRIFT_TIMES = DRIFT_HOURS.map((h) => `${String(h).padStart(2, '0')}:00`);
export function nextOpening(at = Date.now()) {
  const midnight = nextServerMidnight(at) - 86400e3;
  const today = DRIFT_HOURS.map((h) => midnight + h * 3600e3).find((time) => time > at);
  return today ?? midnight + 86400e3 + DRIFT_HOURS[0] * 3600e3;
}

// 每一场大漂流一个房间，房间名里就是开闸时刻(分钟)
export const driftRoom = (opensAt) => `g${Math.round(opensAt / 60000)}`;
export const driftOpensAt = (room) => Number(room.slice(1)) * 60000;

// 任务/成就进度结算：真人匹配翻倍；单机练习设防刷门槛
export const PRACTICE = { distance: 2400, field: 10 };
export const MATCH_BONUS = 2;
