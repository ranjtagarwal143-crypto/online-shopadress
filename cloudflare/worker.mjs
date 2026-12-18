// Cloudflare Worker 入口：静态资源由 Workers Static Assets 直接边缘分发，所有 /api/* 请求进入本脚本并读写 D1 数据库
import { createApi, parseShop } from '../netlify/lib/core.mjs';
import { sendSmtpMail } from './smtp.mjs';

const INIT_SQL = 'CREATE TABLE IF NOT EXISTS shop_kv (k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID';

function createD1Store(db) {
  let initialized = false;
  async function ensureTable() {
    if (initialized) return;
    await db.prepare(INIT_SQL).run();
    initialized = true;
  }
  return {
    async get(key) {
      await ensureTable();
      const row = await db.prepare('SELECT v FROM shop_kv WHERE k = ?1').bind(String(key)).first();
      return row ? JSON.parse(row.v) : null;
    },
    async set(key, value) {
      await ensureTable();
      await db.prepare('INSERT INTO shop_kv (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = excluded.v')
        .bind(String(key), JSON.stringify(value))
        .run();
    },
    async del(key) {
      await ensureTable();
      await db.prepare('DELETE FROM shop_kv WHERE k = ?1').bind(String(key)).run();
    },
    async list(prefix) {
      await ensureTable();
      const p = String(prefix || '');
      const stmt = p
        ? db.prepare('SELECT k FROM shop_kv WHERE k >= ?1 AND k < ?2')
            .bind(p, p.slice(0, -1) + String.fromCharCode(p.charCodeAt(p.length - 1) + 1))
        : db.prepare('SELECT k FROM shop_kv');
      const { results } = await stmt.all();
      return (results || []).map(r => r.k);
    }
  };
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const pathname = url.pathname.replace(/\/+$/, '');

    // 非 /api/* 请求交给静态资源绑定处理
    if (!pathname.startsWith('/api/')) {
      if (env.ASSETS) return env.ASSETS.fetch(req);
      return new Response('Not found', { status: 404 });
    }

    if (!env.DB) {
      console.error(JSON.stringify({ message: 'missing D1 binding DB', path: pathname }));
      return Response.json({ ok: false, error: '数据库绑定（DB）未配置' }, { status: 500 });
    }

    // 公开统计接口走 Cloudflare 边缘缓存 20 秒，大幅节省 D1 读取次数
    const isPublicStats = req.method === 'GET' && (pathname === '/api/info' || pathname === '/api/stats');
    const cache = typeof caches !== 'undefined' && caches.default ? caches.default : null;
    const cacheKey = isPublicStats ? new Request(url.origin + '/api/info', { method: 'GET' }) : null;
    if (isPublicStats && cache) {
      const hit = await cache.match(cacheKey);
      if (hit) return hit;
    }

    const store = createD1Store(env.DB);
    let shopMemo = null;
    const loadShop = async () => {
      if (shopMemo) return shopMemo;
      const assetReq = new Request(new URL('/data.js', url.origin), { method: 'GET' });
      const res = env.ASSETS ? await env.ASSETS.fetch(assetReq) : await fetch(assetReq);
      if (!res.ok) throw new Error('读取 data.js 失败：' + res.status);
      shopMemo = parseShop(await res.text());
      return shopMemo;
    };

    const sendMail = async msg => {
      let shopName = '小店';
      try { shopName = (await loadShop()).name || shopName; } catch (e) { /* 使用默认店名 */ }
      await sendSmtpMail({
        host: env.SMTP_HOST,
        port: Number(env.SMTP_PORT || 465),
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
        fromName: shopName + ' 订单提醒',
        to: msg.to,
        subject: msg.subject,
        text: msg.text
      });
    };

    const api = createApi({
      store,
      env,
      loadShop,
      sendMail,
      siteUrl: env.SITE_URL || url.origin
    });

    const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || '0.0.0.0';
    try {
      const res = await api(req, ip);
      if (isPublicStats && res.ok && cache) {
        const cached = new Response(res.body, res);
        cached.headers.set('cache-control', 'public, max-age=15, s-maxage=25');
        ctx.waitUntil(cache.put(cacheKey, cached.clone()));
        return cached;
      }
      return res;
    } catch (e) {
      console.error(JSON.stringify({
        message: 'worker api unhandled error',
        path: pathname,
        error: e instanceof Error ? e.message : String(e)
      }));
      return Response.json({ ok: false, error: '服务器出错了，请稍后再试' }, { status: 500 });
    }
  }
};
