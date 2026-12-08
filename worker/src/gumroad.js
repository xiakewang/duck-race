// Gumroad 激活码校验。只在 Worker 里调用：浏览器直连的结果可以被伪造，权益也记在服务器上。
const VERIFY_URL = 'https://api.gumroad.com/v2/licenses/verify';

// 依次尝试的商品。type 对应 src/catalog.js 的 PACKS；maxUses 是同一激活码最多兑换几次
export const GUMROAD_PRODUCTS = [
  { id: 'eWv93LNgnaql5Opc45ISRw==', type: 'pack3', maxUses: 1 },
  { id: '5ZQJmlWxrhLHy-t2i1PVeQ==', type: 'pack6', maxUses: 1 },
  { id: 'WF8svaBCr6vY8Ja4gC0YOw==', type: 'cp', maxUses: 2 } // 情侣两人各兑一次
];

// Gumroad 激活码是 4 段 8 位十六进制；认出来就还原成标准写法，否则返回空(按站内卡密处理)
export function licenseKey(input) {
  const raw = String(input ?? '').toUpperCase().replace(/[\s-]/g, '');
  return /^[0-9A-F]{32}$/.test(raw) ? raw.match(/.{8}/g).join('-') : '';
}

// 返回 { product, uses, revoked } / { invalid } (三个商品都不认) / { unavailable } (Gumroad 暂时不可用)
// 激活码不属于某商品时 Gumroad 回 404 且不计次数，所以依次尝试是安全的
export async function verifyLicense(key) {
  for (const product of GUMROAD_PRODUCTS) {
    let response;
    let data;
    try {
      response = await fetch(VERIFY_URL, {
        method: 'POST',
        body: new URLSearchParams({ product_id: product.id, license_key: key, increment_uses_count: 'true' }),
        signal: AbortSignal.timeout(8000)
      });
      data = await response.json();
    } catch (error) {
      console.error('gumroad', error);
      return { unavailable: true };
    }
    if (response.ok && data.success) {
      const order = data.purchase ?? {};
      const revoked = Boolean(order.refunded || order.chargebacked || (order.disputed && !order.dispute_won));
      return { product, uses: Number(data.uses), revoked };
    }
    if (response.status !== 404) {
      console.error('gumroad', response.status, data?.message);
      return { unavailable: true };
    }
  }
  return { invalid: true };
}
