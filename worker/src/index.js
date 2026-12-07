// 路由：/api/* → Hub，/ws/<房间> → RaceRoom
import { RaceRoom, clampDistance, clampMax } from './room.js';
import { Hub } from './hub.js';

export { Hub, RaceRoom };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization'
};
const json = (data, status = 200) => Response.json(data, { status, headers: CORS });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });

    const ws = path.match(/^\/ws\/(g\d{1,9}|p\d{6})$/);
    if (ws) return env.ROOM.get(env.ROOM.idFromName(ws[1])).fetch(request);

    if (!path.startsWith('/api/')) return env.ASSETS ? env.ASSETS.fetch(request) : new Response('DuckDrift API', { status: 404 });

    const hub = env.HUB.get(env.HUB.idFromName('hub'));
    const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
    try {
      if (request.method === 'GET') {
        if (path === '/api/health') return json({ ok: true });
        if (path === '/api/champion') return json({ champion: await hub.champion() });
        if (path === '/api/global') return json({ room: await hub.globalRoom() });
        const room = path.match(/^\/api\/rooms\/(\d{6})$/);
        if (room) {
          const config = await hub.roomConfig(room[1]);
          return config ? json({ room: `p${room[1]}`, distance: config.distance, max: config.max }) : json({ error: '房间不存在或已过期' }, 404);
        }
        return json({ error: 'not found' }, 404);
      }

      const body = await request.json().catch(() => ({}));
      const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
      let result;
      if (path === '/api/session') result = await hub.session(token, ip);
      else if (path === '/api/register') result = await hub.register(token, body.nickname, body.password, body.progress, ip);
      else if (path === '/api/login') result = await hub.login(token, body.nickname, body.password, ip);
      else if (path === '/api/progress') result = await hub.saveProgress(token, body.progress);
      else if (path === '/api/redeem') result = await hub.redeem(token, body.code, ip);
      else if (path === '/api/pick') result = await hub.pick(token, body.skin);
      else if (path === '/api/invite') result = await hub.invite(token, body.code);
      else if (path === '/api/rooms') result = await hub.createRoom(token, { distance: clampDistance(body.distance), max: clampMax(body.max) }, ip);
      else if (path === '/api/admin/codes') {
        if (!env.ADMIN_KEY || token !== env.ADMIN_KEY) return json({ error: 'unauthorized' }, 401);
        result = await hub.createCodes(body.type, body.count);
      } else return json({ error: 'not found' }, 404);
      return json(result, result.error ? 400 : 200);
    } catch (error) {
      console.error(path, error);
      return json({ error: '服务器开小差了' }, 500);
    }
  }
};
