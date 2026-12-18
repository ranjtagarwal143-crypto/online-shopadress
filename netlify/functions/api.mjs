// Netlify 云函数：所有 /api/* 请求都走这里（下单、标记已付款、查订单、订单后台）
// 订单存在 Netlify 自带的 Blobs 存储里；新订单提醒用你自己邮箱的 SMTP 发信。
// 需要在 Netlify「Project configuration → Environment variables」里设置：
//   ADMIN_PASSWORD  订单后台密码（必填，至少 6 位）
//   SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS  发信邮箱（选填，填了才会发提醒邮件）
//   NOTIFY_EMAIL    接收提醒的邮箱（选填，不填就发给 SMTP_USER 自己）
import { getStore } from '@netlify/blobs';
import { createApi, parseShop } from '../lib/core.mjs';

let shopCache = { t: 0, data: null };

export default async (req, context) => {
  const blobs = getStore({ name: 'orders', consistency: 'strong' });
  const store = {
    get: key => blobs.get(key, { type: 'json' }),
    set: (key, value) => blobs.setJSON(key, value),
    del: key => blobs.delete(key),
    list: async prefix => (await blobs.list({ prefix })).blobs.map(b => b.key)
  };

  const origin = new URL(req.url).origin;
  // 商品和价格以网站上的 data.js 为准（缓存 1 分钟）
  const loadShop = async () => {
    if (shopCache.data && Date.now() - shopCache.t < 60000) return shopCache.data;
    const res = await fetch(origin + '/data.js', { headers: { 'cache-control': 'no-cache' } });
    if (!res.ok) throw new Error('读取 data.js 失败：' + res.status);
    shopCache = { t: Date.now(), data: parseShop(await res.text()) };
    return shopCache.data;
  };

  const env = process.env;
  const sendMail = async msg => {
    const { default: nodemailer } = await import('nodemailer');
    const port = Number(env.SMTP_PORT || 465);
    const transport = nodemailer.createTransport({
      host: env.SMTP_HOST, port, secure: port === 465,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS }
    });
    let shopName = '小店';
    try { shopName = (await loadShop()).name || shopName; } catch (e) { /* 用默认名字 */ }
    await transport.sendMail({ from: { name: shopName + ' 订单提醒', address: env.SMTP_USER }, ...msg });
  };

  const api = createApi({ store, env, loadShop, sendMail, siteUrl: env.URL || origin });
  return api(req, context.ip || '0.0.0.0');
};

export const config = { path: '/api/*' };
