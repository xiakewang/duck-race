// 可切换的随机源：平时用 Math.random；每日全服赛用日期种子的 Mulberry32，保证全球玩家看到同一场比赛
let source = Math.random;

export const random = () => source();

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 字符串 → 32 位种子(FNV-1a)
export function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function seedRandom(text) {
  source = mulberry32(hashSeed(text));
}

export function unseedRandom() {
  source = Math.random;
}
