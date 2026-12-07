// 联机二进制协议与外观校验(客户端与 Worker 共用)
import { SKINS, ACCESSORIES, MODEL_OPTIONS, FINISHES } from '../config.js';
import { TRAILS, PAID_SKINS, EXCLUSIVE, INVITE } from '../catalog.js';

export const SNAP = 1;
export const FAR = 2;
export const ITEM_CODES = [null, 'ink', 'nitro'];
export const FLAG = { left: 1, right: 2, asleep: 4, boost: 8, spin: 16, finished: 32, nitro: 64, turbo: 128 };
export const SKIN_KEYS = Object.keys(SKINS);

const S = 6; // 里程精度 1/6 米，u16 可覆盖 10.9 km
export const NEAR_SIZE = 8;
export const FAR_SIZE = 6;
const HEAD = 30;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const flagsOf = (d, asleep) =>
  (d.drift < 0 ? FLAG.left : 0) | (d.drift > 0 ? FLAG.right : 0) | (asleep ? FLAG.asleep : 0) | (d.boost > 0 ? FLAG.boost : 0) |
  (d.spin > 0 ? FLAG.spin : 0) | (d.finished ? FLAG.finished : 0) | (d.nitro > 0 ? FLAG.nitro : 0) | (d.turbo > 0 ? FLAG.turbo : 0);

export function writeNear(view, offset, pid, d, flags) {
  view.setUint16(offset, pid);
  view.setUint16(offset + 2, clamp(Math.round(d.s * S), 0, 65535));
  view.setInt16(offset + 4, Math.round(d.l * 100));
  view.setUint8(offset + 6, clamp(Math.round(d.vs * 4), 0, 255));
  view.setUint8(offset + 7, flags);
}

// records：按里程排好序的整场 near 记录；每人只切自己前后那一段
export function encodeSnap({ flags, item, time, total, rank, body }, records, lo, hi) {
  const out = new Uint8Array(HEAD + (hi - lo) * NEAR_SIZE);
  const view = new DataView(out.buffer);
  view.setUint8(0, SNAP);
  view.setUint8(1, flags);
  view.setUint8(2, Math.max(0, ITEM_CODES.indexOf(item)));
  view.setUint8(3, 0);
  view.setUint32(4, time);
  view.setUint32(8, total);
  view.setUint32(12, rank);
  view.setFloat32(16, body.s);
  view.setFloat32(20, body.l);
  view.setFloat32(24, body.vs);
  view.setUint16(28, hi - lo);
  out.set(records.subarray(lo * NEAR_SIZE, hi * NEAR_SIZE), HEAD);
  return out;
}

export function writeFar(view, index, pid, d, color) {
  const o = 4 + index * FAR_SIZE;
  view.setUint16(o, pid);
  view.setUint16(o + 2, clamp(Math.round(d.s * S), 0, 65535));
  view.setInt8(o + 4, clamp(Math.round(d.l * 10), -127, 127));
  view.setUint8(o + 5, color);
}

export function decode(buffer) {
  const view = new DataView(buffer);
  const type = view.getUint8(0);
  if (type === FAR) {
    const count = view.getUint16(2);
    const ducks = [];
    for (let i = 0, o = 4; i < count; i++, o += FAR_SIZE) {
      ducks.push({ pid: view.getUint16(o), s: view.getUint16(o + 2) / S, l: view.getInt8(o + 4) / 10, color: view.getUint8(o + 5) });
    }
    return { type, ducks };
  }
  const count = view.getUint16(28);
  const near = [];
  for (let i = 0, o = HEAD; i < count; i++, o += NEAR_SIZE) {
    near.push({ pid: view.getUint16(o), s: view.getUint16(o + 2) / S, l: view.getInt16(o + 4) / 100, vs: view.getUint8(o + 6) / 4, flags: view.getUint8(o + 7) });
  }
  return {
    type, flags: view.getUint8(1), item: ITEM_CODES[view.getUint8(2)] ?? null, time: view.getUint32(4), total: view.getUint32(8),
    rank: view.getUint32(12), s: view.getFloat32(16), l: view.getFloat32(20), vs: view.getFloat32(24), near
  };
}

export const cleanName = (name) => String(name ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 8) || '无名鸭';

// 按服务器权益清洗报名外观：没买/没解锁的付费款与专属外观一律换掉(免费款不校验)
export function sanitizeLook(look, ent) {
  const has = (table, key) => typeof key === 'string' && Object.hasOwn(table, key);
  const canDiy = ent.diy || ent.invites >= INVITE.diy;
  let skin = has(SKINS, look?.skin) ? look.skin : 'classic';
  if (PAID_SKINS.includes(skin) && !ent.paid.includes(skin)) skin = 'classic';
  if (skin === 'porcelain' && ent.invites < INVITE.porcelain) skin = 'classic';
  if (skin === 'diy' && !canDiy) skin = 'classic';
  const allowed = (ref) => !EXCLUSIVE.includes(ref) || ent.exclusive.includes(ref);
  const accessories = (Array.isArray(look?.accessories) ? look.accessories : [])
    .filter((a) => has(ACCESSORIES, a) && allowed(`acc:${a}`))
    .slice(0, 5);
  const out = {
    skin,
    model: has(MODEL_OPTIONS, look?.model) ? look.model : 'normal',
    finish: has(FINISHES, look?.finish) ? look.finish : 'jelly',
    accessories,
    trail: has(TRAILS, look?.trail) && allowed(`trail:${look.trail}`) ? look.trail : null
  };
  // DIY 只同步主色(不转发上传的照片)，别人看到的是最接近的基础配色
  if (skin === 'diy' && /^#[0-9a-f]{6}$/i.test(look.color)) out.color = look.color;
  return out;
}
