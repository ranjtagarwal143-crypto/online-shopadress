// 订单系统核心逻辑（与运行平台无关：存储、发邮件、读取商品数据都由外部传入，方便本地测试）
import { randomInt, createHash, timingSafeEqual } from 'node:crypto';

export const STATUS = { unpaid: '未付款', pending: '待确认收款', paid: '已收款', done: '已完成', cancelled: '已取消' };
export const AS_STATUS = { pending: '待店主处理', replied: '店主已回复', closed: '售后已完成' };
export const METHODS = { alipay: '支付宝', wechat: '微信支付' };
const PAID_STATES = ['paid', 'done'];     // 店主确认过收款的状态（计入「N人付款」）
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)+$/;
const NO_LEN = 12;                       // 订单号位数（固定）

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});
const fail = (error, status = 400) => json({ ok: false, error }, status);
const hash = s => createHash('sha256').update(String(s)).digest('hex').slice(0, 32);
const normEmail = e => String(e || '').trim().toLowerCase();
export const isPrice = v => /^\d+(\.\d{1,2})?$/.test(String(v == null ? '' : v).trim());
// 能在线购买：在售/预售 + 价格是纯数字
export const canBuy = p => !!p && p.title && ['在售', '预售'].includes(p.status || '在售') && isPrice(p.price) && p.buyable !== false;
const INVITE_RE = /^[A-Za-z0-9_-]{4,24}$/;
export const needInviteCode = p => !!(p && p.inviteCode);

// 固定金额收款码：同一个金额（19.9 和 19.90 算同一个）共用一张
export const amountKey = v => isPrice(v) ? Number(String(v).trim()).toFixed(2) : '';
export function findAmountQr(pay, amount) {
  const k = amountKey(amount);
  return (k && (Array.isArray(pay && pay.amountQrs) ? pay.amountQrs : []).find(e => e && amountKey(e.amount) === k)) || null;
}
// 某个金额能用哪些支付方式：有这个金额的固定码，或者有通用收款码
export function methodsFor(pay, amount) {
  if (!pay || !pay.enabled) return [];
  const e = findAmountQr(pay, amount);
  return Object.keys(METHODS).filter(m => (e && e[m + 'Qr']) || pay[m + 'Qr']);
}
// 店铺是否开启了在线下单（至少有一张收款码，通用的或固定金额的）
export function payOn(pay) {
  if (!pay || !pay.enabled) return false;
  return Object.keys(METHODS).some(m => pay[m + 'Qr'] || (Array.isArray(pay.amountQrs) && pay.amountQrs.some(e => e && e[m + 'Qr'])));
}

// 规格（颜色 / 版本 / 尺码…）：商品里 options = [{ name: '尺码', values: [{ name: '42', img, soldOut }] }]
// 顾客传来按组顺序选的值 chosen = ['白黑', 'BS版本', '42']；只有一个可选值的组自动选上
// 同名的组合并成一组（比如分三次加了三个「款式颜色」，合起来是一组三选一），重复的选项去掉
export function specGroups(p) {
  const out = [], byName = {};
  (Array.isArray(p && p.options) ? p.options : []).forEach(g => {
    const name = String((g && g.name) || '').trim();
    const vals = (g && Array.isArray(g.values) ? g.values : []).filter(v => v && String(v.name || '').trim());
    if (!name || !vals.length) return;
    if (!byName[name]) { byName[name] = { name, values: [] }; out.push(byName[name]); }
    vals.forEach(v => { if (!byName[name].values.some(x => String(x.name).trim() === String(v.name).trim())) byName[name].values.push(v); });
  });
  return out;
}
// 单价 × 件数（按分计算，避免小数误差），结果还是「19.9」「520」这样的写法
export function mulPrice(price, qty) {
  const cents = Math.round(parseFloat(price) * 100) * qty;
  return cents % 100 ? (cents / 100).toFixed(2).replace(/0$/, '') : String(cents / 100);
}
const MAX_LINES = 20, MAX_QTY = 50;
export function pickSpec(p, chosen) {
  const spec = [];
  let img = '';
  const groups = specGroups(p);
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i], vals = g.values.filter(v => v && String(v.name || '').trim());
    const want = String((Array.isArray(chosen) ? chosen[i] : '') ?? '').trim();
    const v = vals.length === 1 ? vals[0] : vals.find(x => String(x.name).trim() === want);
    if (!v) return { error: `请选择「${g.name}」` };
    if (v.soldOut) return { error: `「${v.name}」已经卖完了，请换一个` };
    spec.push({ k: String(g.name).trim(), v: String(v.name).trim() });
    if (v.img) img = String(v.img);
  }
  return { spec, img };
}
// 收货信息：姓名、大陆手机号、省市区、详细地址
const PHONE_RE = /^1[3-9]\d{9}$/;
export function checkShip(s) {
  s = s || {};
  const name = String(s.name || '').trim(), phone = String(s.phone || '').replace(/[\s-]/g, ''), addr = String(s.addr || '').trim();
  const region = (Array.isArray(s.region) ? s.region : []).map(x => String(x || '').trim()).filter(Boolean);
  if (!name || Array.from(name).length > 20) return { error: '请填写收货人姓名' };
  if (!PHONE_RE.test(phone)) return { error: '请填写正确的 11 位手机号' };
  if (region.length < 2 || region.length > 3 || region.some(x => x.length > 20)) return { error: '请选择所在地区（省 / 市 / 区）' };
  if (Array.from(addr).length < 4 || Array.from(addr).length > 120) return { error: '请填写详细地址（街道、小区、门牌号等）' };
  return { ship: { name, phone, region, addr } };
}
// 凭邮箱查订单的人不一定是本人：姓名、手机号、支付宝账号打码，详细地址不返回
const maskName = n => { const a = Array.from(String(n || '')); return a.length ? a[0] + '*'.repeat(Math.max(1, a.length - 1)) : ''; };
const maskPhone = p => (p = String(p || '')) ? p.slice(0, 3) + '****' + p.slice(-4) : '';
const maskAlipay = s => {
  s = String(s || '').trim();
  if (!s) return '';
  // 若带空格备注姓名，如「13812345678 张三」，分段脱敏
  const parts = s.split(/\s+/);
  const acct = parts[0];
  let mAcct = acct;
  if (/^1\d{10}$/.test(acct)) mAcct = acct.slice(0, 3) + '****' + acct.slice(-4);
  else if (acct.includes('@')) {
    const [u, d] = acct.split('@');
    mAcct = (u.length <= 2 ? (u[0] || '*') + '***' : u.slice(0, 2) + '***') + '@' + d;
  } else {
    const arr = Array.from(acct);
    mAcct = arr.length <= 3 ? arr[0] + '***' : arr.slice(0, 2).join('') + '***' + arr.slice(-2).join('');
  }
  if (parts.length > 1) return mAcct + ' ' + maskName(parts.slice(1).join(''));
  return mAcct;
};
const MAX_AS_IMGS = 3, MAX_AS_IMG_LEN = 280000; // 单张压缩图 base64 上限约 200KB
function cleanImages(arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const x of arr.slice(0, MAX_AS_IMGS)) {
    const s = String(x || '').trim();
    if (/^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/i.test(s) && s.length <= MAX_AS_IMG_LEN) out.push(s);
  }
  return out;
}
export const specText = o => {
  const it = o && o.item; if (!it) return '';
  if (Array.isArray(it.lines) && it.lines.length) return it.lines.map(l => l.spec.map(x => x.v).join(' / ') + ' × ' + l.qty).join('；');
  return Array.isArray(it.spec) ? it.spec.map(x => `${x.k}：${x.v}`).join(' / ') : '';
};

// 读取 data.js（编辑器保存的是 JSON，优先按 JSON 解析）
export function parseShop(text) {
  const m = String(text).match(/window\.SHOP\s*=\s*([\s\S]*?);?\s*$/);
  if (m) { try { return JSON.parse(m[1]); } catch (e) { /* 手改过的文件，走下面的兜底 */ } }
  const w = {}; new Function('window', text)(w); return w.SHOP || {};
}

// 随机订单号：固定 12 位、首位不为 0；生成后查重，保证不重复
function genNo() {
  let s = String(randomInt(1, 10));
  while (s.length < NO_LEN) s += randomInt(0, 10);
  return s;
}

const cnTime = iso => new Date(iso).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });

export function createApi({ store, env = {}, loadShop, sendMail = async () => {}, siteUrl = '', now = () => new Date() }) {
  // ---- 简单限流（防止有人批量试邮箱、刷订单）----
  async function hits(bucket, ip, windowSec) {
    const w = Math.floor(now().getTime() / 1000 / windowSec);
    const key = `rl/${bucket}/${hash(ip)}/${w}`;
    const rec = await store.get(key);
    return { key, n: (rec && rec.n) || 0 };
  }
  async function limit(bucket, ip, max, windowSec) {
    const { key, n } = await hits(bucket, ip, windowSec);
    if (n >= max) return false;
    await store.set(key, { n: n + 1, t: now().getTime() });
    return true;
  }

  const publicView = (o, as) => ({
    no: o.no, createdAt: o.createdAt, paidClickedAt: o.paidClickedAt || null,
    status: o.status, statusText: STATUS[o.status] || o.status,
    method: o.method, methodText: METHODS[o.method] || o.method,
    item: o.item, total: o.total, currency: o.currency, email: o.email,
    ship: o.ship ? { name: maskName(o.ship.name), phone: maskPhone(o.ship.phone), region: o.ship.region } : null,
    aftersaleStatus: as ? as.status : null,
    aftersaleStatusText: as ? (AS_STATUS[as.status] || as.status) : null
  });

  const publicAftersaleView = as => ({
    no: as.no,
    status: as.status,
    statusText: AS_STATUS[as.status] || as.status,
    alipayMasked: maskAlipay(as.alipay),
    alipayNameMasked: as.alipayName ? maskName(as.alipayName) : '',
    createdAt: as.createdAt,
    updatedAt: as.updatedAt,
    closedAt: as.closedAt || null,
    order: as.orderSnapshot ? {
      title: as.orderSnapshot.item && as.orderSnapshot.item.title || '',
      inviteCode: as.orderSnapshot.item && as.orderSnapshot.item.inviteCode || '',
      total: as.orderSnapshot.total,
      currency: as.orderSnapshot.currency || '¥'
    } : null,
    messages: (Array.isArray(as.messages) ? as.messages : []).map(m => ({
      by: m.by, text: m.text || '', images: Array.isArray(m.images) ? m.images : [], t: m.t
    }))
  });

  async function shopInfo() {
    const shop = (await loadShop()) || {};
    return { shop, pay: shop.pay || {} };
  }

  // ---- 顾客：下单（生成订单号，状态=未付款）----
  async function create(body, ip) {
    if (!(await limit('create', ip, 20, 3600))) return fail('下单太频繁了，请稍后再试', 429);
    const email = normEmail(body.email);
    if (email.length > 120 || !EMAIL_RE.test(email)) return fail('请填写正确的邮箱地址');
    const { shop, pay } = await shopInfo();
    if (!payOn(pay)) return fail('店铺暂未开启在线下单，请联系店主');
    if (!METHODS[body.method]) return fail('请选择支付方式');
    const p = (shop.products || []).find(x => String(x.id) === String(body.productId));
    if (!canBuy(p)) return fail('这个商品现在不能在线购买，请联系店主');
    const price = String(p.price).trim();   // 价格以服务器上的 data.js 为准，不信任前端传来的价格
    let sp = { spec: [], img: '' }, lines = null, qty = 1;
    if (Array.isArray(body.lines) && body.lines.length) {
      // 多选（只限实物商品）：每行一种规格 + 数量，同样的规格合并
      if (!p.shipping) return fail('这个商品不支持多选');
      if (body.lines.length > MAX_LINES) return fail(`一次最多选 ${MAX_LINES} 种`);
      lines = []; qty = 0;
      for (const ln of body.lines) {
        const r = pickSpec(p, ln && ln.spec); if (r.error) return fail(r.error);
        const q = Math.floor(Number(ln && ln.qty));
        if (!(q >= 1 && q <= 20)) return fail('数量不对（每种 1–20 件）');
        const key = r.spec.map(x => x.v).join('/'), same = lines.find(x => x.key === key);
        if (same) same.qty += q; else lines.push({ key, spec: r.spec, img: r.img, qty: q });
        qty += q;
      }
      if (qty > MAX_QTY) return fail(`一次最多买 ${MAX_QTY} 件`);
    } else {
      sp = pickSpec(p, body.spec);
      if (sp.error) return fail(sp.error);
    }
    const total = lines ? mulPrice(price, qty) : price;
    const methods = methodsFor(pay, total);
    if (!methods.length) return fail(lines ? `合计 ${shop.currency || '¥'}${total} 没有能用的收款码，请分开下单或联系店主` : '这个商品现在不能在线购买，请联系店主');
    if (!methods.includes(body.method)) return fail(`这个商品暂不支持${METHODS[body.method]}，请换一种支付方式`);
    let ship = null;
    if (p.shipping) { const r = checkShip(body.ship); if (r.error) return fail(r.error); ship = r.ship; }
    let inviteCode = '';
    if (needInviteCode(p)) {
      inviteCode = String(body.inviteCode || '').trim();
      if (!inviteCode) return fail('请填写邀请码');
      if (!INVITE_RE.test(inviteCode)) return fail('邀请码格式不正确：请只填字母和数字，不要带空格或其他文字');
    }

    let no = null;
    for (let i = 0; i < 10 && !no; i++) { const c = genNo(); if (!(await store.get('order/' + c))) no = c; }
    if (!no) return fail('系统繁忙，请重试', 503);

    const o = {
      no, createdAt: now().toISOString(), status: 'unpaid', method: body.method, email,
      item: {
        id: String(p.id), title: String(p.title), price, category: p.category || '', spec: sp.spec, qty,
        img: (lines ? lines[0].img : sp.img) || (Array.isArray(p.images) && p.images[0]) || '',
        ...(inviteCode ? { inviteCode } : {}),
        ...(lines ? { lines: lines.map(({ spec, img, qty }) => ({ spec, img, qty })) } : {})
      },
      total, currency: shop.currency || '¥', ipHash: hash(ip), note: '', log: [], ship
    };
    await store.set('order/' + no, o);
    await store.set(`email/${hash(email)}/${no}`, { no });
    return json({ ok: true, order: publicView(o) });
  }

  // ---- 顾客：点「我已完成付款」→ 待确认收款，并给店主发邮件 ----
  async function markPaid(body, ip) {
    if (!(await limit('paid', ip, 30, 3600))) return fail('操作太频繁了，请稍后再试', 429);
    const no = String(body.no || '').replace(/\D/g, '');
    const o = no && await store.get('order/' + no);
    if (!o || o.email !== normEmail(body.email)) return fail('找不到这个订单', 404);
    if (o.status === 'unpaid') {
      o.status = 'pending';
      o.paidClickedAt = now().toISOString();
      o.log.push({ t: o.paidClickedAt, by: 'customer', to: 'pending' });
      await store.set('order/' + no, o);
      try { await notifyOwner(o); } catch (e) { console.error('[订单提醒邮件发送失败]', e && e.message); }
    }
    return json({ ok: true, order: publicView(o) });
  }

  // ---- 顾客：用邮箱查订单 ----
  async function lookup(body, ip) {
    if (!(await limit('lookup', ip, 15, 600))) return fail('查询太频繁了，请 10 分钟后再试', 429);
    const email = normEmail(body.email);
    if (!EMAIL_RE.test(email)) return fail('请填写正确的邮箱地址');
    const keys = await store.list(`email/${hash(email)}/`);
    const orders = (await Promise.all(keys.map(k => store.get('order/' + k.split('/').pop()))))
      .filter(o => o && o.email === email)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 50);
    const asList = await Promise.all(orders.map(o => store.get('aftersale/' + o.no)));
    return json({ ok: true, orders: orders.map((o, i) => publicView(o, asList[i])) });
  }

  // ---- 顾客：售后系统（每个订单只有一次发起售后的机会） ----
  async function verifyOrderOwner(body) {
    const no = String(body.no || '').replace(/\D/g, '');
    const email = normEmail(body.email);
    if (no.length !== NO_LEN) return { error: '请填写正确的 12 位订单号' };
    if (!EMAIL_RE.test(email)) return { error: '请填写正确的下单邮箱' };
    const o = await store.get('order/' + no);
    if (!o || o.email !== email) return { error: '订单号或下单邮箱不正确，请核对后重试', status: 404 };
    return { no, email, order: o };
  }

  async function aftersaleCreate(body, ip) {
    if (!(await limit('as_create', ip, 15, 3600))) return fail('提交太频繁了，请稍后再试', 429);
    const v = await verifyOrderOwner(body);
    if (v.error) return fail(v.error, v.status || 400);
    const { no, email, order: o } = v;
    const existing = await store.get('aftersale/' + no);
    if (existing) {
      return json({
        ok: false, exists: true,
        error: '该订单已发起过售后（每一个订单只有一次发起售后的机会），已为你打开该售后单进度',
        aftersale: publicAftersaleView(existing)
      }, 409);
    }
    if (o.status === 'unpaid') return fail('该订单尚未提交付款，无法发起售后');
    if (o.status === 'cancelled') return fail('该订单已取消，如有疑问请点击顶部「联系我」联系店主');
    const alipay = String(body.alipay || '').trim();
    const alipayName = String(body.alipayName || '').trim();
    if (Array.from(alipay).length < 3 || Array.from(alipay).length > 100) return fail('请填写可供转账的支付宝账户（手机号或邮箱）');
    if (Array.from(alipayName).length < 2 || Array.from(alipayName).length > 40) return fail('请填写支付宝的实名姓名以供转账核对');
    const text = String(body.message || '').trim();
    const images = cleanImages(body.images);
    if (!text) return fail('请填写售后留言，描述你遇到的问题');
    if (Array.from(text).length > 1000) return fail('留言内容请控制在 1000 字以内');
    const nowIso = now().toISOString();
    const as = {
      no, email, alipay, alipayName, status: 'pending',
      createdAt: nowIso, updatedAt: nowIso, closedAt: null,
      orderSnapshot: {
        item: o.item, total: o.total, currency: o.currency || '¥',
        method: o.method, orderStatus: o.status, orderCreatedAt: o.createdAt
      },
      messages: [{ by: 'customer', text, ...(images.length ? { images } : {}), t: nowIso }]
    };
    await store.set('aftersale/' + no, as);
    try { await notifyOwnerAftersale(as, true); } catch (e) { console.error('[售后提醒邮件发送失败]', e && e.message); }
    return json({ ok: true, aftersale: publicAftersaleView(as) });
  }

  async function aftersaleDetail(body, ip) {
    if (!(await limit('as_lookup', ip, 30, 600))) return fail('查询太频繁了，请稍后再试', 429);
    const v = await verifyOrderOwner(body);
    if (v.error) return fail(v.error, v.status || 400);
    const as = await store.get('aftersale/' + v.no);
    if (!as) return fail('该订单尚未发起过售后单', 404);
    return json({ ok: true, aftersale: publicAftersaleView(as) });
  }

  async function aftersaleReply(body, ip) {
    if (!(await limit('as_reply', ip, 25, 3600))) return fail('发送太频繁了，请稍后再试', 429);
    const v = await verifyOrderOwner(body);
    if (v.error) return fail(v.error, v.status || 400);
    const as = await store.get('aftersale/' + v.no);
    if (!as) return fail('找不到该订单的售后记录', 404);
    if (as.status === 'closed') return fail('该售后单已完成并由店主关闭对话，无法继续留言');
    if ((Array.isArray(as.messages) ? as.messages.length : 0) >= 40) return fail('该售后单留言条数已达上限，如需进一步沟通请点顶部「联系我」');
    const text = String(body.message || '').trim();
    const images = cleanImages(body.images);
    if (!text && !images.length) return fail('请输入留言内容');
    if (Array.from(text).length > 1000) return fail('单条留言请控制在 1000 字以内');
    const nowIso = now().toISOString();
    as.messages = Array.isArray(as.messages) ? as.messages : [];
    as.messages.push({ by: 'customer', text, ...(images.length ? { images } : {}), t: nowIso });
    as.status = 'pending';
    as.updatedAt = nowIso;
    await store.set('aftersale/' + v.no, as);
    try { await notifyOwnerAftersale(as, false); } catch (e) { console.error('[售后追问提醒邮件发送失败]', e && e.message); }
    return json({ ok: true, aftersale: publicAftersaleView(as) });
  }

  // ---- 店主后台 ----
  async function admin(req, ip, fn) {
    const pw = String(env.ADMIN_PASSWORD || '');
    if (pw.length < 6) return fail('后台还没设置密码：请先双击「设置后台密码与邮箱.bat」配置 ADMIN_PASSWORD（至少 6 位）', 503);
    const { n } = await hits('adminfail', ip, 600);
    if (n >= 10) return fail('密码错误次数太多，请 10 分钟后再试', 429);
    const got = req.headers.get('x-admin-key') || '';
    if (!timingSafeEqual(Buffer.from(hash(pw)), Buffer.from(hash(got)))) {
      await limit('adminfail', ip, 1e9, 600);
      return fail('密码不对', 401);
    }
    return fn();
  }
  // ---- 已付款单数（网站顶部显示「N人付款」，按确认收款的订单笔数计，不按邮箱去重）----
  // 只算店主在后台确认过的订单（已收款 / 已完成）。
  // 每个这样的订单记一条 buyer/<邮箱哈希>/<订单号>，统计时只列这些 key，不用读全部订单。
  const buyerKey = o => `buyer/${hash(o.email)}/${o.no}`;
  // 销量：每个确认收款的订单记一条 sold/<商品id>/<订单号>/<件数>，统计时只列 key 加起来，不用读订单
  const soldPrefix = o => `sold/${encodeURIComponent(o.item && o.item.id || '')}/${o.no}/`;
  const soldKey = o => soldPrefix(o) + Math.max(1, parseInt(o.item && o.item.qty, 10) || 1);
  async function syncBuyer(o) {
    const paid = PAID_STATES.includes(o.status);
    if (paid) await store.set(buyerKey(o), { t: now().getTime() });
    else await store.del(buyerKey(o));
    for (const k of await store.list(soldPrefix(o))) if (!paid || k !== soldKey(o)) await store.del(k);
    if (paid) await store.set(soldKey(o), { t: now().getTime() });
  }
  async function stats() {
    const paidOrders = (await store.list('buyer/')).length;
    const sales = {};
    for (const k of await store.list('sold/')) {
      const [, pid, , qty] = k.split('/');
      const id = decodeURIComponent(pid || '');
      if (id) sales[id] = (sales[id] || 0) + (parseInt(qty, 10) || 1);
    }
    return new Response(JSON.stringify({ ok: true, paidPeople: paidOrders, sales }), {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'public, max-age=15',                                       // 浏览器缓存 15 秒
        'netlify-cdn-cache-control': 'public, s-maxage=30, stale-while-revalidate=60' // Netlify 边缘缓存 30 秒，省调用次数
      }
    });
  }

  async function adminList() {
    const [orderKeys, asKeys] = await Promise.all([store.list('order/'), store.list('aftersale/')]);
    const orders = (await Promise.all(orderKeys.map(k => store.get(k)))).filter(Boolean)
      .sort((a, b) => (b.paidClickedAt || b.createdAt).localeCompare(a.paidClickedAt || a.createdAt));
    const byNo = {};
    orders.forEach(o => { byNo[o.no] = o; });
    const aftersales = (await Promise.all(asKeys.map(k => store.get(k)))).filter(Boolean).map(as => {
      const o = byNo[as.no];
      if (o) as.orderSnapshot = { item: o.item, total: o.total, currency: o.currency || '¥', method: o.method, orderStatus: o.status, orderCreatedAt: o.createdAt };
      return as;
    }).sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
    await cleanupLimits();   // 顺手清理过期的限流记录
    await reconcileBuyers(orders);
    return json({ ok: true, now: now().toISOString(), mail: mailReady(), orders, aftersales });
  }

  async function adminAftersale(body) {
    const no = String(body.no || '').replace(/\D/g, '');
    const as = no && await store.get('aftersale/' + no);
    if (!as) return fail('找不到这个售后单', 404);
    const nowIso = now().toISOString();
    const reply = body.reply != null ? String(body.reply).trim() : '';
    const images = cleanImages(body.images);
    if (Array.from(reply).length > 2000) return fail('回复内容请控制在 2000 字以内');
    if (reply || images.length) {
      as.messages = Array.isArray(as.messages) ? as.messages : [];
      as.messages.push({ by: 'admin', text: reply, ...(images.length ? { images } : {}), t: nowIso });
      as.status = 'replied';
      as.updatedAt = nowIso;
    }
    if (body.action === 'close' || body.close === true) {
      as.status = 'closed';
      as.closedAt = nowIso;
      as.updatedAt = nowIso;
    } else if (body.action === 'reopen') {
      const last = Array.isArray(as.messages) && as.messages[as.messages.length - 1];
      as.status = last && last.by === 'admin' ? 'replied' : 'pending';
      as.closedAt = null;
      as.updatedAt = nowIso;
    } else if (!reply && !images.length) {
      return fail('请输入回复内容');
    }
    await store.set('aftersale/' + no, as);
    return json({ ok: true, aftersale: as });
  }
  // 后台刷新时顺便核对一遍付款人数记录（万一某次更新中途失败，这里会补齐）
  async function reconcileBuyers(orders) {
    try {
      const paid = orders.filter(o => PAID_STATES.includes(o.status));
      for (const [prefix, want] of [['buyer/', new Set(paid.map(buyerKey))], ['sold/', new Set(paid.map(soldKey))]]) {
        const have = new Set(await store.list(prefix));
        for (const k of want) if (!have.has(k)) await store.set(k, { t: now().getTime() });
        for (const k of have) if (!want.has(k)) await store.del(k);
      }
    } catch (e) { /* 核对失败不影响后台 */ }
  }
  async function adminUpdate(body) {
    const no = String(body.no || '').replace(/\D/g, '');
    const o = no && await store.get('order/' + no);
    if (!o) return fail('找不到这个订单', 404);
    if (body.status != null) {
      if (!STATUS[body.status]) return fail('状态不对');
      if (body.status !== o.status) {
        o.log.push({ t: now().toISOString(), by: 'admin', from: o.status, to: body.status });
        o.status = body.status;
      }
    }
    if (body.note != null) o.note = String(body.note).slice(0, 500);
    await store.set('order/' + no, o);
    await syncBuyer(o);
    return json({ ok: true, order: o });
  }
  // 删除订单：只能删「已取消」的；{ no } 删一单，{ all: 'cancelled' } 删掉全部已取消
  async function adminDelete(body) {
    const one = String(body.no || '').replace(/\D/g, '');
    const nos = body.all === 'cancelled' ? (await store.list('order/')).map(k => k.split('/').pop()) : [one];
    let n = 0;
    for (const no of nos) {
      const o = no && await store.get('order/' + no);
      if (!o) { if (body.all !== 'cancelled') return fail('找不到这个订单', 404); continue; }
      if (o.status !== 'cancelled') { if (body.all !== 'cancelled') return fail('只能删除「已取消」的订单'); continue; }
      await store.del('order/' + no);
      await store.del(`email/${hash(o.email)}/${no}`);
      await store.del(buyerKey(o));
      for (const k of await store.list(soldPrefix(o))) await store.del(k);
      n++;
    }
    return json({ ok: true, deleted: n });
  }
  async function adminTestMail() {
    if (!mailReady()) return fail('还没配置发信邮箱：请双击项目目录下的「设置后台密码与邮箱.bat」填好 SMTP_HOST / SMTP_USER / SMTP_PASS');
    try {
      await sendMail({ to: notifyTo(), subject: '【测试】订单提醒邮件配置成功', text: '收到这封邮件，说明新订单提醒已经配置好了。\n\n订单后台：' + adminUrl() });
      return json({ ok: true, to: notifyTo() });
    } catch (e) { return fail('发送失败：' + (e && e.message || e)); }
  }
  async function cleanupLimits() {
    try {
      const cutoff = now().getTime() - 2 * 3600 * 1000;
      for (const k of await store.list('rl/')) {
        const r = await store.get(k);
        if (!r || !r.t || r.t < cutoff) await store.del(k);
      }
    } catch (e) { /* 清理失败不影响主流程 */ }
  }

  // ---- 新订单邮件提醒 ----
  const mailReady = () => !!(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
  const notifyTo = () => env.NOTIFY_EMAIL || env.SMTP_USER;
  const adminUrl = () => (siteUrl || '').replace(/\/$/, '') + '/admin.html';
  async function notifyOwner(o) {
    if (!mailReady()) return;
    const money = o.currency + o.total;
    await sendMail({
      to: notifyTo(),
      subject: `【新订单·待确认收款】${money} ${o.item.title}（${o.no}）`,
      text: [
        '有顾客点了「我已完成付款」，请核对是否到账：', '',
        `订单号：${o.no}`,
        `商品：${o.item.title}`,
        ...(o.item && o.item.inviteCode ? [`邀请码：${o.item.inviteCode}`] : []),
        ...(specText(o) ? [`规格：${specText(o)}`] : []),
        `金额：${money}`,
        ...(o.ship ? [`收货人：${o.ship.name}  ${o.ship.phone}`, `收货地址：${o.ship.region.join(' ')} ${o.ship.addr}`] : []),
        `支付方式：${METHODS[o.method] || o.method}`,
        `顾客邮箱：${o.email}`,
        `下单时间：${cnTime(o.createdAt)}`,
        `点「已付款」时间：${cnTime(o.paidClickedAt)}`, '',
        '核对到账后，到订单后台点「确认收款」：', adminUrl()
      ].join('\n')
    });
  }

  async function notifyOwnerAftersale(as, isNew) {
    if (!mailReady()) return;
    const snap = as.orderSnapshot || {};
    const title = (snap.item && snap.item.title) || '未知商品';
    const inviteCode = (snap.item && snap.item.inviteCode) || '';
    const money = (snap.currency || '¥') + (snap.total || '');
    const last = Array.isArray(as.messages) && as.messages[as.messages.length - 1];
    await sendMail({
      to: notifyTo(),
      subject: `【${isNew ? '新售后申请' : '售后新留言'}】${title}（订单 ${as.no}）`,
      text: [
        isNew ? '有顾客提交了新的售后单，请前往后台处理：' : '顾客在售后单中补充了新留言：', '',
        `订单号：${as.no}`,
        `商品：${title}（${money}）`,
        ...(inviteCode ? [`邀请码：${inviteCode}`] : []),
        `顾客邮箱：${as.email}`,
        `收款支付宝：${as.alipay}${as.alipayName ? `（实名：${as.alipayName}）` : ''}`,
        `最新留言：${(last && last.text) || '（图片留言）'}`,
        `时间：${cnTime(as.updatedAt || as.createdAt)}`, '',
        '打开订单后台回复或关闭售后：', adminUrl()
      ].join('\n')
    });
  }

  // ---- 路由 ----
  return async function handle(req, ip = '0.0.0.0') {
    const path = new URL(req.url).pathname.replace(/\/+$/, '');
    if (req.method === 'GET' && (path === '/api/info' || path === '/api/stats')) {
      try { return await stats(); } catch (e) { console.error('[统计出错]', e); return fail('统计暂时不可用', 500); }
    }
    if (req.method !== 'POST') return fail('Not found', 404);
    let body = {};
    try { body = await req.json(); } catch (e) { /* 空请求体 */ }
    try {
      switch (path) {
        case '/api/order': return await create(body, ip);
        case '/api/order/paid': return await markPaid(body, ip);
        case '/api/orders/lookup': return await lookup(body, ip);
        case '/api/aftersale/create': return await aftersaleCreate(body, ip);
        case '/api/aftersale/detail': return await aftersaleDetail(body, ip);
        case '/api/aftersale/reply': return await aftersaleReply(body, ip);
        case '/api/admin/orders': return await admin(req, ip, adminList);
        case '/api/admin/update': return await admin(req, ip, () => adminUpdate(body));
        case '/api/admin/delete': return await admin(req, ip, () => adminDelete(body));
        case '/api/admin/aftersale': return await admin(req, ip, () => adminAftersale(body));
        case '/api/admin/test-mail': return await admin(req, ip, adminTestMail);
        default: return fail('Not found', 404);
      }
    } catch (e) {
      console.error('[订单接口出错]', e);
      return fail('服务器出错了，请稍后再试', 500);
    }
  };
}
