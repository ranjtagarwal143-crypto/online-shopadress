/* 商品展示站 —— 页面逻辑。店铺内容都在 data.js 里，一般不需要改这个文件。 */
(function () {
  'use strict';

  var S = window.SHOP || {};
  var CUR = S.currency || '¥';
  var ALL = '全部', HOT = '推荐';
  var doc = document, root = doc.documentElement;

  /* ---------- 工具 ---------- */
  function $(s, el) { return (el || doc).querySelector(s); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function isImgPath(s) { return /\.(png|jpe?g|gif|webp|svg|avif)(\?.*)?$/i.test(s || '') || /^(https?:|data:image)/i.test(s || ''); }
  function linkify(html) { return html.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>'); }
  function hue(s) { var h = 0; s = String(s); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h % 360; }
  function priceText(v) { v = String(v == null ? '' : v).trim(); return /^\d/.test(v) ? CUR + v : v; }
  function priceHtml(v) {
    v = String(v == null ? '' : v).trim();
    if (!v) return '';
    return '<span class="price">' + (/^\d/.test(v) ? '<small>' + esc(CUR) + '</small>' + esc(v) : esc(v)) + '</span>';
  }
  function hexRgb(h) {
    h = String(h || '').replace('#', '');
    if (h.length === 3) h = h.replace(/./g, '$&$&');
    var n = parseInt(h, 16);
    return h.length === 6 && !isNaN(n) ? [n >> 16 & 255, n >> 8 & 255, n & 255] : null;
  }

  /* ---------- 数据整理 ---------- */
  var items = (S.products || []).filter(function (p) {
    return p && p.title && p.status !== '下架';
  }).map(function (p, i) {
    var q = {};
    for (var k in p) q[k] = p[k];
    q.id = String(p.id || 'p' + (i + 1));
    q.title = String(p.title || '').trim();
    q.images = (Array.isArray(p.images) ? p.images : (p.image ? [p.image] : [])).filter(Boolean);
    q.tags = (Array.isArray(p.tags) ? p.tags : String(p.tags || '').split(/[,，、\s]+/)).filter(Boolean);
    q.blocks = Array.isArray(p.blocks) ? p.blocks : (p.detail ? [{ type: 'text', text: p.detail }] : []);
    // 规格（颜色 / 版本 / 尺码…）：和服务器同样的整理规则（core.mjs 的 specGroups）
    // 同名的组合并成一组（比如分三次加了三个「款式颜色」，合起来是一组三选一）
    q.options = [];
    (Array.isArray(p.options) ? p.options : []).forEach(function (g) {
      var name = String((g && g.name) || '').trim();
      var vals = (g && Array.isArray(g.values) ? g.values : []).filter(function (v) { return v && String(v.name || '').trim(); });
      if (!name || !vals.length) return;
      var hit = q.options.filter(function (x) { return x.name === name; })[0];
      if (!hit) { hit = { name: name, values: [] }; q.options.push(hit); }
      vals.forEach(function (v) { if (!hit.values.some(function (x) { return String(x.name).trim() === String(v.name).trim(); })) hit.values.push(v); });
    });
    q.shipping = !!p.shipping;
    q.inviteCode = !!p.inviteCode;
    q._i = i;
    return q;
  });
  // 商品按字母 / 拼音 A-Z 自动排序（不区分大小写，英文在前、中文按拼音在后，数字按数值大小如 3 < 6 < 12、20 < 100；售罄排最后）
  var zhCol = typeof Intl !== 'undefined' && Intl.Collator ? new Intl.Collator(['zh-CN-u-co-pinyin', 'zh-CN'], { sensitivity: 'base' }) : null;
  function sortNorm(s) {
    return String(s || '').trim().replace(/\s+/g, ' ').replace(/([^\x00-\x7f])\s+|\s+([^\x00-\x7f])|([A-Za-z\u4e00-\u9fff])\s+(\d)|(\d)\s+([A-Za-z\u4e00-\u9fff])/g, '$1$2$3$4$5$6');
  }
  function cmpTextChunk(a, b) {
    if (a === b) return 0;
    var n = Math.min(a.length, b.length);
    for (var i = 0; i < n; i++) {
      var ca = a.charAt(i), cb = b.charAt(i);
      if (ca === cb) continue;
      var la = ca.toLowerCase(), lb = cb.toLowerCase();
      if (la === lb) continue;
      var aa = ca.charCodeAt(0) < 128, ab = cb.charCodeAt(0) < 128;
      if (aa !== ab) return aa ? -1 : 1;
      if (aa) return la < lb ? -1 : 1;
      return zhCol ? zhCol.compare(ca, cb) : ca.localeCompare(cb, 'zh-CN');
    }
    return a.length - b.length;
  }
  function cmpTitle(a, b) {
    var ta = sortNorm(a).match(/\d+|\D+/g) || [''], tb = sortNorm(b).match(/\d+|\D+/g) || [''];
    var n = Math.min(ta.length, tb.length);
    for (var i = 0; i < n; i++) {
      var xa = ta[i], xb = tb[i], da = /^\d/.test(xa), db = /^\d/.test(xb);
      if (da && db) { var d = parseInt(xa, 10) - parseInt(xb, 10); if (d) return d; }
      else if (da !== db) return da ? -1 : 1;
      else { var c = cmpTextChunk(xa, xb); if (c) return c; }
    }
    return ta.length - tb.length;
  }
  items.sort(function (a, b) { return ((a.status === '售罄') - (b.status === '售罄')) || cmpTitle(a.title, b.title) || (a._i - b._i); });
  var byId = {};
  items.forEach(function (p) { byId[p.id] = p; });
  // 公告：文字段落和图片按顺序排列（兼容旧格式 notice + noticeImages）
  var noticeBlocks = (Array.isArray(S.noticeBlocks) ? S.noticeBlocks
    : [{ type: 'text', text: S.notice }].concat((Array.isArray(S.noticeImages) ? S.noticeImages : []).map(function (s) { return { type: 'image', src: s }; }))
  ).filter(function (b) { return b && (b.type === 'image' ? b.src : String(b.text || '').trim()); });
  var hasNotice = noticeBlocks.length > 0;

  // 在线下单：店主在编辑器「在线下单」里开启并上传了收款码才显示
  var PAY = S.pay || {};
  var METHOD = { alipay: { name: '支付宝', app: '支付宝', icon: '支' }, wechat: { name: '微信支付', app: '微信', icon: '微' } };
  var AMOUNT_QRS = Array.isArray(PAY.amountQrs) ? PAY.amountQrs.filter(Boolean) : [];
  function isPrice(v) { return /^\d+(\.\d{1,2})?$/.test(String(v == null ? '' : v).trim()); }
  function amountKey(v) { return isPrice(v) ? Number(String(v).trim()).toFixed(2) : ''; }
  // 固定金额收款码：店主在编辑器里按金额上传（同一金额的商品共用一张）
  function amountQr(amount) {
    var k = amountKey(amount);
    return (k && AMOUNT_QRS.filter(function (e) { return amountKey(e.amount) === k; })[0]) || null;
  }
  // 某个金额能用哪些支付方式：有这个金额的固定码，或者有通用收款码
  function methodsFor(amount) {
    if (!PAY.enabled) return [];
    var e = amountQr(amount);
    return ['alipay', 'wechat'].filter(function (m) { return (e && e[m + 'Qr']) || PAY[m + 'Qr']; });
  }
  var payOn = !!PAY.enabled && ['alipay', 'wechat'].some(function (m) {
    return PAY[m + 'Qr'] || AMOUNT_QRS.some(function (e) { return e[m + 'Qr']; });
  });
  // 能在线购买：在售/预售 + 价格是纯数字（“面议”“39起”这类只能联系购买）+ 这个金额有能用的收款码
  function canBuy(p) {
    return payOn && !!p && (!p.status || p.status === '在售' || p.status === '预售') &&
      isPrice(p.price) && p.buyable !== false && methodsFor(p.price).length > 0 &&
      p.options.every(function (g) { return g.values.some(function (v) { return !v.soldOut; }); });   // 某一组全部卖完 = 买不了
  }

  /* ---------- 规格选择（颜色 / 版本 / 尺码…）：详情页和下单弹窗共用同一份选择 ---------- */
  var picks = {};                 // 商品 id → 每组选中的值名字
  function pickOf(p) {
    if (!picks[p.id]) picks[p.id] = p.options.map(function (g) { return g.values.length === 1 && !g.values[0].soldOut ? g.values[0].name : ''; });
    return picks[p.id];
  }
  function chosenVal(p, gi) { var n = pickOf(p)[gi]; return n ? p.options[gi].values.filter(function (v) { return v.name === n; })[0] : null; }
  function specText(p) { return p.options.map(function (g, gi) { return pickOf(p)[gi]; }).filter(Boolean).join(' / '); }
  function specMissing(p) { var a = pickOf(p); return p.options.filter(function (g, gi) { return !a[gi]; }).map(function (g) { return g.name; }); }
  function specImg(p) {   // 选中的颜色有图就用它，没有就用商品封面
    for (var gi = p.options.length - 1; gi >= 0; gi--) { var v = chosenVal(p, gi); if (v && v.img) return v.img; }
    return p.images[0] || '';
  }
  function specHtml(p) {
    if (!p.options.length) return '';
    var a = pickOf(p);
    return p.options.map(function (g, gi) {
      var withImg = g.values.some(function (v) { return v.img; });
      return '<div class="sku-g"><div class="sku-name">' + esc(g.name) + (g.values.length > 1 && !a[gi] ? '<small>请选择</small>' : '') + '</div>' +
        '<div class="sku-list' + (withImg ? ' imgs' : '') + '">' + g.values.map(function (v) {
          var on = a[gi] === v.name, sold = !!v.soldOut;
          return '<button type="button" class="sku' + (on ? ' on' : '') + (sold ? ' sold' : '') + '" data-sku="' + gi + '" data-v="' + esc(v.name) + '"' + (sold ? ' aria-disabled="true"' : '') + '>' +
            (withImg ? '<span class="sku-img">' + (v.img ? '<img src="' + esc(v.img) + '" alt="" loading="lazy"><i class="sku-zoom" data-zoom="' + esc(v.img) + '" title="看大图"></i>' : '') + '</span>' : '') +
            '<span class="sku-tx">' + esc(v.name) + '</span>' + (sold ? '<em>已售罄</em>' : '') + '</button>';
        }).join('') + '</div></div>';
    }).join('');
  }
  // 点了某个规格：选中 / 再点一次取消（只有一个选项的组不能取消）
  function toggleSku(p, el) {
    var gi = +el.getAttribute('data-sku'), name = el.getAttribute('data-v'), g = p.options[gi];
    if (!g || el.classList.contains('sold')) { if (el.classList.contains('sold')) toast('这个已经卖完了，换一个吧'); return false; }
    var a = pickOf(p);
    a[gi] = a[gi] === name && g.values.length > 1 ? '' : name;
    return true;
  }
  var invites = {};   // 商品 id → 顾客填写的邀请码（详情页与下单弹窗共用）
  function inviteOf(p) { return (p && invites[p.id]) || ''; }
  function checkInvite(v) {
    v = String(v || '').trim();
    if (!v) return '请粘贴你的邀请码';
    if (!/^[A-Za-z0-9_-]{4,24}$/.test(v)) return '邀请码格式不正确：请只填字母和数字，不要带空格、链接或其他文字';
    return '';
  }
  // 支付宝收款码里的链接：手机浏览器里点它能直接打开支付宝付款（只认 alipay.com 的链接）
  function aliLink(u) {
    try { var x = new URL(String(u || '').trim()); return /^https?:$/.test(x.protocol) && /(^|\.)alipay\.com$/.test(x.hostname) ? x.href : ''; }
    catch (e) { return ''; }
  }
  var UA = navigator.userAgent || '';
  var IS_MOBILE = /Android|iPhone|iPad|iPod|HarmonyOS|Mobile/i.test(UA), IN_WECHAT = /MicroMessenger/i.test(UA);
  function emailOk(e) { return /^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)+$/.test(e) && e.length <= 120; }

  // 分类顺序：编辑器里「分类」页的顺序（没商品的分类也显示），再补上商品里出现但列表里没有的；未分类的归到最后的「其他」
  var cats = [];
  (Array.isArray(S.categories) ? S.categories : []).forEach(function (c) { c = String(c || '').trim(); if (c && cats.indexOf(c) < 0) cats.push(c); });
  items.forEach(function (p) { if (p.category && cats.indexOf(p.category) < 0) cats.push(p.category); });
  if (items.some(function (p) { return !p.category; }) && cats.indexOf('其他') < 0) cats.push('其他');
  var hasHot = items.some(function (p) { return p.hot; });
  var catList = [ALL].concat(hasHot ? [HOT] : [], cats);
  function inCat(p, c) { return c === ALL || (c === HOT ? !!p.hot : (p.category || '其他') === c); }

  /* ---------- 主题色 ---------- */
  var rgb = hexRgb(S.theme) || [22, 119, 255];
  function mixRgb(k, to) { return rgb.map(function (v) { return Math.round(v * k + to * (1 - k)); }); }
  var deep = mixRgb(0.3, 0);                                             // 深色主题顶栏：主题色压暗成深蓝
  root.style.setProperty('--accent', 'rgb(' + rgb + ')');
  root.style.setProperty('--accent-rgb', rgb.join(','));
  root.style.setProperty('--accent2', 'rgb(' + mixRgb(0.7, 0) + ')');
  root.style.setProperty('--accent-soft', 'rgba(' + rgb + ',.13)');
  root.style.setProperty('--accent-light', 'rgb(' + mixRgb(0.7, 255) + ')');  // 深色背景上的文字用浅一点的蓝
  root.style.setProperty('--accent-deep', 'rgb(' + deep + ')');
  root.style.setProperty('--accent-deep2', 'rgb(' + mixRgb(0.1, 0) + ')');

  /* ---------- 浅色 / 深色：默认浅色，右上角按钮切换并记住 ---------- */
  function savedMode() { try { var m = localStorage.getItem('shopTheme'); return m === 'dark' || m === 'light' ? m : null; } catch (e) { return null; } }
  function applyMode(m) {
    var switching = root.getAttribute('data-theme') && root.getAttribute('data-theme') !== m;
    if (switching) root.classList.add('theme-switching');
    root.setAttribute('data-theme', m);
    var meta = $('meta[name="theme-color"]');                         // 手机浏览器地址栏颜色（与页面画布一致）
    if (!meta) { meta = doc.createElement('meta'); meta.name = 'theme-color'; doc.head.appendChild(meta); }
    meta.content = m === 'dark' ? '#0e1015' : '#ffffff';
    var b = $('#themeBtn');
    if (b) { var t = m === 'dark' ? '切换到浅色' : '切换到深色'; b.title = t; b.setAttribute('aria-label', t); }
    if (switching) {
      requestAnimationFrame(function () {
        requestAnimationFrame(function () { root.classList.remove('theme-switching'); });
      });
    }
  }
  applyMode(savedMode() || 'light');
  var deskMq = window.matchMedia ? window.matchMedia('(min-width: 960px)') : null;
  // Netlify 免费版会在右下角显示「Powered by Netlify」小标，给底部按钮留出位置
  if (/netlify\.app$/i.test(location.hostname) || S.bottomBadge) root.classList.add('badge-space');
  doc.title = S.name || '商品展示';
  (function () {
    var l = doc.createElement('link'); l.rel = 'icon';
    l.href = isImgPath(S.logo) ? S.logo : 'data:image/svg+xml,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="88">' + esc(S.logo || '🛍️') + '</text></svg>');
    doc.head.appendChild(l);
  })();

  /* ---------- 页面骨架（极简网格工作台：左侧树形侧栏 + 右侧纯白主画布） ---------- */
  var savedCollapsed = false;
  try { savedCollapsed = localStorage.getItem('shopSideCollapsed') === '1'; } catch (e) {}
  var state = { cat: ALL, q: '', sideOpen: false, sideCollapsed: savedCollapsed, catsOpen: true, srvOpen: true, sort: 'default', dmCat: '' };

  // 通用极简线性 SVG 图标（1.75px 精细描边，统一克制视觉语言）
  var UI = {
    chat: '<svg class="ui-ic sm" viewBox="0 0 24 24"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>',
    megaphone: '<svg class="ui-ic sm" viewBox="0 0 24 24"><path d="M3 11v2a1 1 0 0 0 1 1h2l4 4v-12l-4 4H4a1 1 0 0 0-1 1z"/><path d="M14.5 8.5a5 5 0 0 1 0 7"/><path d="M17.5 6a8.5 8.5 0 0 1 0 12"/></svg>',
    close: '<svg class="ui-ic sm" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>',
    search: '<svg class="search-ic ui-ic" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
    chevLeft: '<svg class="ui-ic" viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
    chevRight: '<svg class="cta-arr ui-ic" viewBox="0 0 24 24"><path d="M9.5 6l6 6-6 6"/></svg>',
    chevDown: '<svg class="ui-ic xs" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
    arrowRight: '<svg class="cta-arr ui-ic xs" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    collapse: '<svg class="ui-ic sm" viewBox="0 0 24 24"><path d="M11 17l-5-5 5-5M18 17l-5-5 5-5"/></svg>',
    expand: '<svg class="ui-ic sm" viewBox="0 0 24 24"><path d="M13 17l5-5-5-5M6 17l5-5-5-5"/></svg>',
    up: '<svg class="ui-ic lg" viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
    sort: '<svg class="ui-ic sm" viewBox="0 0 24 24"><path d="M7 4v16M7 4l-3 3M7 4l3 3M17 20V4M17 20l-3-3M17 20l3-3"/></svg>',
    share: '<svg class="ui-ic sm" viewBox="0 0 24 24"><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/><path d="M16 6l-4-4-4 4M12 2v13"/></svg>',
    shield: '<svg class="ui-ic sm" viewBox="0 0 24 24"><path d="M12 3l7 2.8v5.6c0 4.3-2.9 7.9-7 9.6-4.1-1.7-7-5.3-7-9.6V5.8z"/><path d="M8.8 12l2.2 2.2 4.2-4.4"/></svg>',
    lock: '<svg class="ui-ic sm" viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
    mail: '<svg class="ui-ic sm" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>',
    edit: '<svg class="ui-ic sm" viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
    check: '<svg class="ui-ic sm" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></svg>',
    box: '<svg class="ui-ic lg" viewBox="0 0 24 24"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/></svg>',
    sidebar: '<svg class="ui-ic" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/></svg>',
    store: '<svg class="ui-ic sm" viewBox="0 0 24 24"><path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9"/><path d="M9 20v-6h6v6"/></svg>',
    grid: '<svg class="ui-ic sm" viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/></svg>',
    tag: '<svg class="ui-ic xs" viewBox="0 0 24 24"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><circle cx="7" cy="7" r="1.2" fill="currentColor" stroke="none"/></svg>',
    bolt: '<svg class="ui-ic xs" viewBox="0 0 24 24"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg>',
    layers: '<svg class="ui-ic sm" viewBox="0 0 24 24"><path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/><path d="M3 17.5l9 5 9-5"/></svg>',
    spark: '<svg class="ui-ic sm" viewBox="0 0 24 24"><path d="M12 3l2.2 6.2L20.5 11l-6.3 1.8L12 19l-2.2-6.2L3.5 11l6.3-1.8L12 3z"/></svg>'
  };

  // 导航栏：购物 / 查订单（开了在线下单才有）/ 售后 / 帮助文档（上传了文档才有）/ 动态验证码（编辑器里可以关）
  var DOCS = (Array.isArray(S.docs) ? S.docs : []).filter(function (d) { return d && d.id && d.file && d.title; });
  var ICON = {
    shop: '<svg viewBox="0 0 24 24"><path d="M5.2 7.5h13.6l-1 11.4a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8z"/><path d="M9 7.5V7a3 3 0 0 1 6 0v.5"/><path d="M9.2 11.5a2.8 2.8 0 0 0 5.6 0"/></svg>',
    orders: '<svg viewBox="0 0 24 24"><rect x="5" y="4.5" width="14" height="16.5" rx="2.2"/><path d="M9 3h6v3H9z"/><path d="M8.8 11h.01M11.5 11h4M8.8 15h.01M11.5 15h4"/></svg>',
    aftersale: '<svg viewBox="0 0 24 24"><path d="M4 13v-1a8 8 0 0 1 16 0v1"/><rect x="3" y="12.5" width="3.5" height="6" rx="1.5"/><rect x="17.5" y="12.5" width="3.5" height="6" rx="1.5"/><path d="M19 18.5v.8a2.5 2.5 0 0 1-2.5 2.5H13.5"/><circle cx="12.5" cy="21.8" r="1"/></svg>',
    docs: '<svg viewBox="0 0 24 24"><path d="M12 6.8C10.4 5.4 8 4.8 3.5 4.8v13.4c4.5 0 6.9.6 8.5 2 1.6-1.4 4-2 8.5-2V4.8c-4.5 0-6.9.6-8.5 2z"/><path d="M12 6.8v13.4"/></svg>',
    '2fa': '<svg viewBox="0 0 24 24"><path d="M12 3l7 2.8v5.6c0 4.3-2.9 7.9-7 9.6-4.1-1.7-7-5.3-7-9.6V5.8z"/><path d="M8.8 12l2.2 2.2 4.2-4.4"/></svg>'
  };
  var TABS = [{ k: 'shop', t: '购物', h: '#/' }]
    .concat(payOn ? [{ k: 'orders', t: '查订单', h: '#/orders' }] : [])
    .concat(S.showAftersale !== false ? [{ k: 'aftersale', t: '售后', h: '#/aftersale' }] : [])
    .concat(DOCS.length ? [{ k: 'docs', t: '帮助文档', h: '#/docs' }] : [])
    .concat(S.showTotp !== false ? [{ k: '2fa', t: '动态验证码', h: '#/2fa' }] : []);
  if (TABS.length < 2) root.classList.add('no-tabs');

  var logoImgHtml = isImgPath(S.logo) ? '<img src="' + esc(S.logo) + '" alt="" data-kind="logo" decoding="async">' : esc(S.logo || '🛍️');

  function tabsHtml(activeKey) {
    if (TABS.length < 2) return '';
    return '<nav class="tabs" aria-label="功能切换">' + TABS.map(function (t) {
      return '<button class="tab' + (t.k === activeKey ? ' on' : '') + '" type="button" data-view="' + t.k + '" data-h="' + t.h + '">' + ICON[t.k] + '<span>' + t.t + '</span></button>';
    }).join('') + '</nav>';
  }

  $('#app').innerHTML =
    '<div class="shell" id="shell">' +
      '<div class="side-mask" id="sideMask"></div>' +
      '<aside class="side" id="side" aria-label="商品分类与导航"></aside>' +
      '<div class="workspace" id="workspace">' +
        '<header class="top"><div class="top-bar">' +
          '<div class="top-l">' +
            '<button class="unfold" id="unfold" type="button" aria-expanded="false" aria-label="打开分类菜单"></button>' +
            '<button class="side-expand" id="sideExpand" type="button" aria-label="展开侧栏" title="展开侧栏">' + UI.expand + '</button>' +
            '<button class="brand-mini" id="brandHome" type="button" aria-label="返回首页">' +
              '<span class="logo sm">' + logoImgHtml + '</span>' +
              '<span class="brand-mini-name">' + esc(S.name || '我的小店') + '</span>' +
            '</button>' +
            '<nav class="crumb" id="crumb" aria-label="当前位置"></nav>' +
          '</div>' +
          '<div class="top-actions">' +
            (hasNotice ? '<button class="top-btn notice-btn" id="noticeBtn" type="button">' + UI.megaphone + '<span>公告</span><i class="dot-ind" aria-hidden="true"></i></button>' : '') +
            '<button class="contact-btn" id="contactBtn" type="button">' + UI.chat + '<span>联系<span class="lg">客服</span></span></button>' +
            '<button class="top-btn theme-btn" id="themeBtn" type="button">' +
              '<svg class="i-moon" viewBox="0 0 24 24" fill="currentColor"><path d="M20.4 14.5A8.5 8.5 0 0 1 9.5 3.6a.7.7 0 0 0-.9-.8 9.6 9.6 0 1 0 12.6 12.6.7.7 0 0 0-.8-.9z"/></svg>' +
              '<svg class="i-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.2" fill="currentColor"/><path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6"/></svg>' +
            '</button>' +
          '</div>' +
        '</div></header>' +
        '<section class="view" id="view" hidden></section>' +
        '<main class="main" id="main">' +
          '<div class="list-area">' +
            '<div class="page-head" id="pageHead">' +
              '<h1 class="page-title" id="pageTitle"></h1>' +
              '<p class="page-sub" id="pageSub"></p>' +
            '</div>' +
            '<section class="overview-card" id="overviewCard" hidden></section>' +
            '<div class="list-tools" id="listTools">' +
              '<div class="ctrl-left">' +
                '<span class="ctrl-label">商店服务</span>' +
                '<span class="ctrl-sep" aria-hidden="true"></span>' +
                '<div class="tabs-host" id="tabs">' + tabsHtml('shop') + '</div>' +
              '</div>' +
              '<div class="ctrl-right">' +
                '<label class="search" id="searchWrap">' + UI.search +
                  '<input id="q" type="search" placeholder="搜索商品或关键词…" autocomplete="off" enterkeyhint="search">' +
                  '<kbd class="search-kbd" aria-hidden="true">/</kbd>' +
                  '<button class="search-clear" id="qClear" type="button" aria-label="清空搜索">' + UI.close + '</button></label>' +
                '<div class="sort-bar" id="sortBar" role="group" aria-label="排序方式">' +
                  '<button class="sort-btn on" type="button" data-sort="default">综合</button>' +
                  '<button class="sort-btn" type="button" data-sort="price-asc">价格 ↑</button>' +
                  '<button class="sort-btn" type="button" data-sort="price-desc">价格 ↓</button>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="list-head" id="listHead">' +
              '<div class="list-head-l"><h2 id="listTitle"></h2><span class="count" id="listCount"></span></div>' +
              '<div class="list-head-r">' +
                '<button class="sort-mob" id="sortMob" type="button">' + UI.sort + '<span id="sortMobTx">排序</span></button>' +
                '<button class="cat-reset" id="catReset" type="button" hidden>查看全部</button>' +
              '</div>' +
            '</div>' +
            '<div class="list" id="list"></div>' +
            '<div class="empty" id="empty" hidden></div>' +
            '<footer class="foot">' + esc(S.footer || '') + (S.footer && S.updated ? '<br>' : '') + (S.updated ? '更新于 ' + esc(S.updated) : '') + '</footer>' +
          '</div>' +
        '</main>' +
      '</div>' +
    '</div>' +
    '<button class="to-top" id="toTop" type="button" aria-label="回到顶部" title="回到顶部">' + UI.up + '</button>' +
    '<div class="dlg-mask" id="dlgMask"><div class="dlg" id="dlg" role="dialog" aria-modal="true"></div></div>' +
    '<div class="cfm-mask" id="cfmMask"><div class="cfm-dlg" id="cfmDlg" role="alertdialog" aria-modal="true"></div></div>' +
    '<div class="viewer" id="viewer"><button class="viewer-x" type="button" aria-label="关闭预览">' + UI.close + '</button><img alt=""></div>' +
    '<div class="toast" id="toast"></div>';

  /* ---------- 桌面端侧栏折叠状态 ---------- */
  function syncDesktopSide() {
    root.classList.toggle('side-collapsed', !!state.sideCollapsed);
  }
  syncDesktopSide();

  /* ---------- 顶栏图标面包屑（参考极简工作台顶部路径栏） ---------- */
  function renderCrumb() {
    var el = $('#crumb'); if (!el) return;
    var rootPart = '<button type="button" class="crumb-btn" data-crumb="home">' + UI.store + '<span>' + esc(S.name || '商店') + '</span></button>';
    var sep = '<span class="crumb-sep" aria-hidden="true">›</span>';
    if (view === 'shop') {
      var curLabel = state.q.trim() ? '搜索' : (state.cat === ALL ? '全部商品' : state.cat);
      el.innerHTML = rootPart + sep + '<span class="crumb-cur">' + UI.grid + '<span>' + esc(curLabel) + '</span></span>';
    } else if (view === 'product') {
      var p = byId[viewId];
      var pc = (p && p.category) || '其他';
      el.innerHTML = rootPart + sep +
        '<button type="button" class="crumb-btn" data-crumb-cat="' + esc(pc) + '"><span>' + esc(pc) + '</span></button>' + sep +
        '<span class="crumb-cur"><span>' + esc(p ? p.title : '商品详情') + '</span></span>';
    } else {
      var tab = TABS.filter(function (t) { return t.k === view; })[0];
      el.innerHTML = rootPart + sep + '<span class="crumb-cur">' + (ICON[view] || '') + '<span>' + esc(tab ? tab.t : '') + '</span></span>';
    }
  }

  /* ---------- 左侧分类与服务导航（树形连接线 + 无边框右对齐计数 + 彩色微徽章） ---------- */
  var CAT_ICONS = S.catIcons && typeof S.catIcons === 'object' ? S.catIcons : {};
  var SVG_ALL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/></svg>';
  var SVG_HOT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.2 6.2L20.5 11l-6.3 1.8L12 19l-2.2-6.2L3.5 11l6.3-1.8L12 3z"/></svg>';
  var SVG_CHEV = '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 6l6 6-6 6"/></svg>';
  var CAT_TONES = ['tone-ink', 'tone-blue', 'tone-orange', 'tone-green', 'tone-indigo'];
  function catTone(c) {
    var idx = cats.indexOf(c);
    return CAT_TONES[(idx >= 0 ? idx : hue(c)) % CAT_TONES.length];
  }
  function catIcon(c) {
    var v = String(CAT_ICONS[c] || '').trim();
    if (v && isImgPath(v)) return '<img src="' + esc(v) + '" alt="" decoding="async">';
    if (v) return '<span class="ce">' + esc(v) + '</span>';
    if (c === ALL) return SVG_ALL;
    if (c === HOT) return SVG_HOT;
    return '<span class="cl ' + catTone(c) + '">' + esc(Array.from(c)[0] || '·') + '</span>';
  }
  function renderSide() {
    var side = $('#side'), keepY = side.scrollTop;
    var isShop = view === 'shop';
    var srvItems = [];
    if (payOn) srvItems.push({ k: 'orders', t: '查订单', h: '#/orders', tone: 'sq-blue', ic: ICON.orders });
    if (S.showAftersale !== false) srvItems.push({ k: 'aftersale', t: '订单售后', h: '#/aftersale', tone: 'sq-green', ic: ICON.aftersale });
    if (DOCS.length) srvItems.push({ k: 'docs', t: '帮助文档', h: '#/docs', tone: 'sq-orange', ic: ICON.docs });
    if (S.showTotp !== false) srvItems.push({ k: '2fa', t: '动态验证码', h: '#/2fa', tone: 'sq-ink', ic: ICON['2fa'] });
    if (hasNotice) srvItems.push({ act: 'notice', t: '店铺公告', tone: 'sq-amber', ic: UI.megaphone, dot: true });
    srvItems.push({ act: 'contact', t: '联系客服', tone: 'sq-emerald', ic: UI.chat });

    side.innerHTML =
      '<div class="side-top">' +
        '<button type="button" class="side-brand" id="sideBrandHome" aria-label="返回首页">' +
          '<span class="logo sm">' + logoImgHtml + '</span>' +
          '<span class="side-brand-name">' + esc(S.name || '我的小店') + '</span>' +
        '</button>' +
        '<button class="side-collapse" id="sideCollapse" type="button" aria-label="收起侧栏" title="收起侧栏">' + UI.collapse + '</button>' +
        '<button class="side-fold" id="fold" type="button" aria-label="关闭分类菜单" title="关闭分类菜单">' + UI.close + '</button>' +
      '</div>' +
      '<div class="side-scroll">' +
        '<div class="side-primary">' +
          '<button class="nav-row' + (isShop && state.cat === ALL ? ' on' : '') + '" type="button" data-cat="' + esc(ALL) + '">' +
            '<span class="nav-ic">' + SVG_ALL + '</span>' +
            '<span class="nav-tx">全部商品</span>' +
            '<span class="nav-cnt">' + items.length + '</span>' +
          '</button>' +
          (hasHot ? '<button class="nav-row' + (isShop && state.cat === HOT ? ' on' : '') + '" type="button" data-cat="' + esc(HOT) + '">' +
            '<span class="nav-ic">' + SVG_HOT + '</span>' +
            '<span class="nav-tx">精选推荐</span>' +
            '<span class="nav-cnt">' + items.filter(function (p) { return p.hot; }).length + '</span>' +
          '</button>' : '') +
        '</div>' +
        (cats.length ? '<div class="side-group' + (state.catsOpen ? '' : ' is-closed') + '">' +
          '<button type="button" class="side-grp-hd" data-side-toggle="cats" aria-expanded="' + (state.catsOpen ? 'true' : 'false') + '">' +
            '<span>商品分类</span>' + UI.chevDown +
          '</button>' +
          '<div class="side-tree">' +
            cats.map(function (c) {
              var cnt = items.filter(function (p) { return inCat(p, c); }).length;
              var active = isShop && state.cat === c;
              return '<button class="cat' + (active ? ' on' : '') + (cnt === 0 && !active ? ' is-empty' : '') + '" type="button" data-cat="' + esc(c) + '">' +
                '<span class="ci">' + catIcon(c) + '</span>' +
                '<span class="cn">' + esc(c) + '</span>' +
                '<span class="cc">' + cnt + '</span>' +
              '</button>';
            }).join('') +
          '</div>' +
        '</div>' : '') +
        '<div class="side-group' + (state.srvOpen ? '' : ' is-closed') + '">' +
          '<button type="button" class="side-grp-hd" data-side-toggle="srv" aria-expanded="' + (state.srvOpen ? 'true' : 'false') + '">' +
            '<span>商店服务</span>' + UI.chevDown +
          '</button>' +
          '<div class="side-srv-list">' +
            srvItems.map(function (it) {
              var active = it.k && view === it.k;
              var attrs = it.k ? 'data-view="' + it.k + '" data-h="' + it.h + '"' : 'data-side-act="' + it.act + '"';
              return '<button type="button" class="srv-row' + (active ? ' on' : '') + '" ' + attrs + '>' +
                '<span class="sq-ic ' + it.tone + '">' + it.ic + '</span>' +
                '<span class="nav-tx">' + esc(it.t) + '</span>' +
                (it.dot ? '<i class="srv-dot" aria-hidden="true"></i>' : '') +
              '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
      '</div>';
    side.scrollTop = keepY;
    var uf = $('#unfold');
    if (uf) {
      var filtered = isShop && state.cat !== ALL;
      uf.classList.toggle('is-filtered', filtered);
      uf.innerHTML = UI.sidebar + (filtered ? '<span class="uf-tx">' + esc(state.cat) + '</span>' : '');
      uf.title = '打开分类菜单（当前：' + (filtered ? state.cat : '全部分类') + '）';
    }
    var cr = $('#catReset');
    if (cr) cr.hidden = state.cat === ALL && !state.q.trim();
  }

  /* ---------- 目录总览卡片（带交互式品类点阵分布图，真实目录数据零水分） ---------- */
  function renderOverview() {
    var box = $('#overviewCard'); if (!box) return;
    var raw = state.q.trim();
    var show = state.cat === ALL && !raw && items.length > 0;
    box.hidden = !show;
    if (!show) return;

    var inStockCount = items.filter(function (p) { return p.status !== '售罄'; }).length;
    var activeCats = cats.map(function (c) {
      return { cat: c, count: items.filter(function (p) { return (p.category || '其他') === c; }).length };
    }).filter(function (g) { return g.count > 0; });
    var maxCnt = activeCats.reduce(function (m, g) { return Math.max(m, g.count); }, 1);
    var defaultFocus = activeCats.slice().sort(function (a, b) { return b.count - a.count; })[0];
    var focusCat = (state.dmCat && activeCats.some(function (g) { return g.cat === state.dmCat; }))
      ? state.dmCat
      : (defaultFocus ? defaultFocus.cat : '');
    var focusObj = activeCats.filter(function (g) { return g.cat === focusCat; })[0] || defaultFocus;

    var colsPerGroup = activeCats.length ? Math.max(6, Math.min(12, Math.floor(54 / activeCats.length))) : 0;
    var dotGroupsHtml = activeCats.map(function (g) {
      var isHi = g.cat === focusCat;
      var peak = Math.max(2, Math.min(5, Math.round(1.6 + (g.count / maxCnt) * 3.4)));
      var mid = (colsPerGroup - 1) / 2;
      var cols = '';
      for (var i = 0; i < colsPerGroup; i++) {
        var normDist = mid > 0 ? Math.abs(i - mid) / mid : 0;
        var wave = Math.cos(normDist * Math.PI * 0.5) * (peak - 1) + 1;
        var jitter = ((i * 3 + g.count) % 3 === 0 ? 0.4 : ((i + g.count) % 2 ? -0.25 : 0.15));
        var h = Math.max(1, Math.min(5, Math.round(wave + jitter)));
        var dots = '';
        for (var d = 0; d < 5; d++) {
          var on = (5 - d) <= h;
          dots += '<i class="dm-dot' + (on ? ' on' : '') + '"></i>';
        }
        cols += '<span class="dm-col">' + dots + '</span>';
      }
      return '<button type="button" class="dm-grp' + (isHi ? ' is-hi' : '') + '" data-dm-cat="' + esc(g.cat) + '" data-dm-cnt="' + g.count + '" title="点击查看「' + esc(g.cat) + '」（' + g.count + ' 款）">' + cols + '</button>';
    }).join('');

    box.innerHTML =
      '<div class="ov-top">' +
        '<div class="ov-kicker"><span class="ov-ic">' + UI.layers + '</span><span>商品目录总览</span></div>' +
        '<span class="ov-badge">' + (payOn ? '支持自助下单' : '实时目录') + '</span>' +
      '</div>' +
      '<div class="ov-body">' +
        '<div class="ov-num-row">' +
          '<div class="ov-num">' + inStockCount + '<small>款在售</small></div>' +
          '<div class="ov-cap">共 ' + activeCats.length + ' 个品类' + (S.updated ? ' · 更新于 ' + esc(S.updated) : '') + '</div>' +
        '</div>' +
        (focusObj ? '<div class="ov-legend" id="ovLegend"><i class="ov-dot"></i><span>' + esc(focusObj.cat) + '</span><b>' + focusObj.count + ' 款</b><span class="ov-hint">点击点阵快速筛选</span></div>' : '') +
      '</div>' +
      (activeCats.length > 1 ? '<div class="dm-chart" id="dmChart" role="group" aria-label="按品类分布">' + dotGroupsHtml + '</div>' : '');
  }

  /* ---------- 右侧商品列表（双层嵌套托盘 + 极简高质感白卡） ---------- */
  function ph(p, big) {
    var h = hue(p.id + p.title);
    return '<div class="ph' + (big ? ' big' : '') + '" style="background:linear-gradient(135deg,hsl(' + h + ',48%,92%),hsl(' + ((h + 35) % 360) + ',42%,84%))"><span>' + esc(p.emoji || '🛍️') + '</span></div>';
  }
  function numPrice(v) {
    var m = String(v == null ? '' : v).trim().match(/^\d+(?:\.\d+)?/);
    return m ? parseFloat(m[0]) : null;
  }
  function sortItems(list) {
    if (state.sort === 'default') return list;
    var dir = state.sort === 'price-asc' ? 1 : -1;
    return list.slice().sort(function (a, b) {
      var sa = a.status === '售罄' ? 1 : 0, sb = b.status === '售罄' ? 1 : 0;
      if (sa !== sb) return sa - sb;
      var pa = numPrice(a.price), pb = numPrice(b.price);
      if (pa == null && pb == null) return cmpTitle(a.title, b.title);
      if (pa == null) return 1;
      if (pb == null) return -1;
      return (pa - pb) * dir || cmpTitle(a.title, b.title);
    });
  }
  function syncSortUi() {
    [].forEach.call(doc.querySelectorAll('[data-sort]'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-sort') === state.sort);
    });
    var sm = $('#sortMob'), st = $('#sortMobTx');
    if (sm && st) {
      st.textContent = state.sort === 'price-asc' ? '价格 ↑' : state.sort === 'price-desc' ? '价格 ↓' : '排序';
      sm.classList.toggle('active', state.sort !== 'default');
    }
  }
  // 从商品数据提取温和、易读的一句话卡片副标题（避免把免责/警告条款硬截成卖点）
  function cardSubtitle(p) {
    if (p.summary) return p.summary;
    if (p.tags.length) return p.tags.slice(0, 3).join(' · ');
    for (var i = 0; i < p.blocks.length; i++) {
      var b = p.blocks[i];
      if (!b || b.type !== 'text' || !b.text) continue;
      var lines = String(b.text).split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
      if (!lines.length) continue;
      var first = lines[0];
      if (/^[❌⚠️📦🚀🛡💡1-9•·\-]/.test(first) || /禁止|仅在|购买后|请先|售后|慎拍/.test(first)) continue;
      if (first.length <= 34) return first;
    }
    return '';
  }
  function itemHtml(p, idx, grouped) {
    var sold = p.status === '售罄';
    var statusBadge = '';
    if (sold) statusBadge = '<span class="card-pill sold">售罄</span>';
    else if (p.status === '预售') statusBadge = '<span class="card-pill pre">预售</span>';
    else if (p.hot) statusBadge = '<span class="card-pill hot">精选</span>';
    else statusBadge = '<span class="card-pill ok">现货</span>';

    var eyebrow = (p.tags && p.tags[0]) ? p.tags[0] : (p.category || '商品');
    var sub = cardSubtitle(p);
    var metaText = sold ? '暂时缺货' : (p.options.length ? '多规格可选' : (canBuy(p) ? '自助下单' : '查看详情'));
    var ctaText = sold ? '已售罄' : (canBuy(p) ? '去下单' : '看详情');
    return '<article class="item' + (sold ? ' sold' : '') + '" data-id="' + esc(p.id) + '" role="button" tabindex="0">' +
      '<div class="card-top">' +
        '<span class="card-eyebrow">' + UI.tag + '<span>' + esc(eyebrow) + '</span></span>' +
        statusBadge +
      '</div>' +
      '<div class="card-main">' +
        '<div class="thumb">' + (p.images[0] ? '<img src="' + esc(p.images[0]) + '" alt="" decoding="async"' + (idx < 12 ? '' : ' loading="lazy"') + ' data-pid="' + esc(p.id) + '">' : ph(p)) + '</div>' +
        '<div class="card-mid">' +
          '<h3 class="title">' + esc(p.title) + '</h3>' +
          (sub ? '<p class="card-desc">' + esc(sub) + '</p>' : '') +
        '</div>' +
      '</div>' +
      '<div class="price-wrap">' +
        (p.price ? priceHtml(p.price) : '<span class="price-ask">点击询价</span>') +
        (p.originalPrice ? '<span class="orig">' + esc(priceText(p.originalPrice)) + '</span>' : '') +
      '</div>' +
      '<div class="card-foot">' +
        '<span class="card-meta">' + UI.bolt + '<span>' + esc(metaText) + '</span></span>' +
        '<span class="card-cta' + (sold ? ' is-sold' : '') + '"><span>' + ctaText + '</span>' + (sold ? '' : UI.arrowRight) + '</span>' +
      '</div>' +
    '</article>';
  }
  // 搜索范围与容错：支持空格多关键词 + 轻量字符子序列模糊匹配（标题、简介、分类、标签、详情文字）
  function fuzzyTokenMatch(hay, token) {
    if (hay.indexOf(token) >= 0) return true;
    if (token.length < 2 || token.length > 16) return false;
    var pos = 0;
    for (var i = 0; i < token.length; i++) {
      var found = hay.indexOf(token.charAt(i), pos);
      if (found < 0) return false;
      pos = found + 1;
    }
    return true;
  }
  function matches(p, k) {
    if (!k) return true;
    if (!p._hay) {
      p._hay = [p.title, p.summary, p.category, p.tags.join(' ')].concat(p.blocks.map(function (b) { return b.text || b.caption || ''; })).join(' ').toLowerCase();
    }
    var tokens = k.split(/\s+/).filter(Boolean);
    for (var i = 0; i < tokens.length; i++) {
      if (!fuzzyTokenMatch(p._hay, tokens[i])) return false;
    }
    return true;
  }
  // 右侧列表 = 当前分类（没选就是全部） ∩ 搜索词 → 当前排序；全部且默认排序时按品类双层嵌套托盘展陈
  function renderList() {
    var raw = state.q.trim(), k = raw.toLowerCase(), all = state.cat === ALL;
    var sw = $('#searchWrap'); if (sw) sw.classList.toggle('has-val', !!raw);
    var list = sortItems(items.filter(function (p) { return inCat(p, state.cat) && matches(p, k); }));

    var pt = $('#pageTitle'), ps = $('#pageSub');
    if (pt) pt.textContent = raw ? '搜索 “' + raw + '”' : (all ? (S.name || '商品总览') : state.cat);
    if (ps) {
      if (raw) ps.textContent = (all ? '全部商品' : state.cat) + '中共找到 ' + list.length + ' 款匹配商品';
      else if (all) ps.textContent = (S.tagline ? S.tagline + ' · ' : '') + '按分类整理，点击卡片查看详情或下单';
      else ps.textContent = '当前分类共 ' + list.length + ' 款商品，支持搜索与价格排序';
    }

    renderOverview();
    renderCrumb();

    $('#listTitle').textContent = raw ? '搜索结果' : (all ? '全部品类' : state.cat);
    $('#listCount').textContent = list.length + ' 件';
    var cr = $('#catReset'); if (cr) cr.hidden = all && !raw;
    var listEl = $('#list');
    var shouldGroup = all && !raw && state.sort === 'default';
    var groups = [];
    if (shouldGroup) {
      cats.forEach(function (c) {
        var gp = list.filter(function (p) { return (p.category || '其他') === c; });
        if (gp.length) groups.push({ cat: c, items: gp });
      });
    }
    if (shouldGroup && groups.length > 1) {
      var idxAcc = 0;
      listEl.className = 'list is-grouped';
      listEl.innerHTML = groups.map(function (g) {
        var cards = g.items.map(function (p) { return itemHtml(p, idxAcc++, true); }).join('');
        return '<section class="cat-sec" data-sec-cat="' + esc(g.cat) + '">' +
          '<div class="sec-head">' +
            '<div class="sec-title-wrap">' +
              '<span class="sec-ic">' + catIcon(g.cat) + '</span>' +
              '<h3 class="sec-title">' + esc(g.cat) + '</h3>' +
              '<span class="sec-count">' + g.items.length + '</span>' +
            '</div>' +
            '<button type="button" class="sec-more" data-jump-cat="' + esc(g.cat) + '"><span>只看此类</span>' + UI.chevRight + '</button>' +
          '</div>' +
          '<div class="card-grid">' + cards + '</div>' +
        '</section>';
      }).join('');
    } else {
      listEl.className = 'list is-flat';
      listEl.innerHTML = list.length
        ? '<section class="cat-sec is-flat-tray"><div class="card-grid">' + list.map(function (p, i) { return itemHtml(p, i, false); }).join('') + '</div></section>'
        : '';
    }
    $('#q').placeholder = all ? '搜索商品或关键词…' : '在「' + state.cat + '」中搜索';
    syncSortUi();
    var empty = $('#empty');
    empty.hidden = list.length > 0;
    if (list.length) return;
    var iconBox = '<div class="empty-ic">' + UI.box + '</div>';
    if (!items.length) empty.innerHTML = iconBox + '<p>店主还没有上架商品</p>';
    else if (raw && !all) {
      var n = items.filter(function (p) { return matches(p, k); }).length;
      empty.innerHTML = iconBox + '<p>「' + esc(state.cat) + '」里没有找到“' + esc(raw) + '”</p>' +
        (n ? '<button class="mini" id="searchAll" style="margin-top:12px">在全部商品中搜索（' + n + ' 件）</button>' : '<p class="muted" style="font-size:13px;margin-top:4px">换个更简短的关键词试试</p>');
    } else if (raw) {
      empty.innerHTML = iconBox + '<p>没有找到“' + esc(raw) + '”</p><p class="muted" style="font-size:13px;margin-top:4px">试试减少关键词或按左侧分类浏览</p>' +
        '<button class="mini ghost" id="clearSearchBtn" style="margin-top:14px">清空搜索</button>';
    } else {
      empty.innerHTML = iconBox + '<p>这个分类下暂时没有商品</p>' +
        '<button class="mini ghost" id="resetCatEmpty" style="margin-top:14px">查看全部商品</button>';
    }
  }

  function setSideOpen(open) {
    state.sideOpen = !!(open && !(deskMq && deskMq.matches));
    $('#shell').classList.toggle('side-open', state.sideOpen);
    $('#unfold').setAttribute('aria-expanded', state.sideOpen ? 'true' : 'false');
    lockScroll();
    if (state.sideOpen) {
      var on = $('#side .cat.on, #side .nav-row.on');
      if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
    }
  }
  function setSideCollapsed(collapsed) {
    state.sideCollapsed = !!collapsed;
    try { localStorage.setItem('shopSideCollapsed', state.sideCollapsed ? '1' : '0'); } catch (e) {}
    syncDesktopSide();
  }
  if (deskMq) {
    var onDeskChange = function (e) { if (e.matches && state.sideOpen) setSideOpen(false); };
    if (deskMq.addEventListener) deskMq.addEventListener('change', onDeskChange);
    else if (deskMq.addListener) deskMq.addListener(onDeskChange);
  }
  // 移动端左侧分类抽屉支持向左轻滑快速关闭（纯 passive 监听，零滚动阻塞）
  (function () {
    var sx = 0, sy = 0;
    $('#side').addEventListener('touchstart', function (e) {
      if (!state.sideOpen || !e.touches || !e.touches.length) return;
      sx = e.touches[0].clientX; sy = e.touches[0].clientY;
    }, { passive: true });
    $('#side').addEventListener('touchend', function (e) {
      if (!state.sideOpen || !e.changedTouches || !e.changedTouches.length) return;
      var dx = e.changedTouches[0].clientX - sx;
      var dy = Math.abs(e.changedTouches[0].clientY - sy);
      if (dx < -56 && Math.abs(dx) > dy * 1.4) setSideOpen(false);
    }, { passive: true });
  })();

  function goShopHome() {
    if (view !== 'shop') {
      state.cat = ALL; state.q = ''; state.sort = 'default';
      if ($('#q')) $('#q').value = '';
      renderSide(); renderList();
      go(location.pathname + location.search);
      return;
    }
    if (state.cat !== ALL || state.q.trim() || state.sort !== 'default') {
      state.cat = ALL; state.q = ''; state.sort = 'default';
      $('#q').value = '';
      renderSide(); renderList();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  $('#brandHome').addEventListener('click', goShopHome);
  $('#sideExpand').addEventListener('click', function () { setSideCollapsed(false); });
  $('#crumb').addEventListener('click', function (e) {
    if (e.target.closest('[data-crumb="home"]')) return goShopHome();
    var cc = e.target.closest('[data-crumb-cat]');
    if (cc) {
      var c = cc.getAttribute('data-crumb-cat');
      if (catList.indexOf(c) >= 0) { state.cat = c; renderSide(); renderList(); }
      go(location.pathname + location.search);
    }
  });
  $('#overviewCard').addEventListener('mouseover', function (e) {
    var g = e.target.closest('[data-dm-cat]'); if (!g) return;
    var c = g.getAttribute('data-dm-cat'), cnt = g.getAttribute('data-dm-cnt');
    if (state.dmCat === c) return;
    state.dmCat = c;
    [].forEach.call(doc.querySelectorAll('#dmChart .dm-grp'), function (el) { el.classList.toggle('is-hi', el === g); });
    var lg = $('#ovLegend');
    if (lg) lg.innerHTML = '<i class="ov-dot"></i><span>' + esc(c) + '</span><b>' + esc(cnt) + ' 款</b><span class="ov-hint">点击点阵快速筛选</span>';
  });
  $('#overviewCard').addEventListener('click', function (e) {
    var g = e.target.closest('[data-dm-cat]'); if (!g) return;
    state.cat = g.getAttribute('data-dm-cat');
    renderSide(); renderList();
    window.scrollTo({ top: 0, behavior: 'auto' });
  });
  $('#side').addEventListener('click', function (e) {
    if (e.target.closest('#fold')) return setSideOpen(false);
    if (e.target.closest('#sideCollapse')) return setSideCollapsed(true);
    if (e.target.closest('#sideBrandHome')) { setSideOpen(false); return goShopHome(); }
    var tg = e.target.closest('[data-side-toggle]');
    if (tg) {
      var which = tg.getAttribute('data-side-toggle');
      if (which === 'cats') state.catsOpen = !state.catsOpen;
      else if (which === 'srv') state.srvOpen = !state.srvOpen;
      renderSide();
      return;
    }
    var tv = e.target.closest('[data-view]');
    if (tv) {
      setSideOpen(false);
      var k = tv.getAttribute('data-view'), h = tv.getAttribute('data-h');
      if (k === view && !(k === 'docs' && docId)) { window.scrollTo(0, 0); return; }
      go(h === '#/' ? location.pathname + location.search : h);
      return;
    }
    var act = e.target.closest('[data-side-act]');
    if (act) {
      var ak = act.getAttribute('data-side-act');
      setSideOpen(false);
      if (ak === 'contact') go('#/contact');
      else if (ak === 'notice' && hasNotice) showDialog('notice');
      return;
    }
    var b = e.target.closest('[data-cat]'); if (!b) return;
    state.cat = b.getAttribute('data-cat');
    setSideOpen(false);
    if (view !== 'shop') {
      renderSide(); renderList();
      go(location.pathname + location.search);
    } else {
      renderSide(); renderList();
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  });
  $('#sideMask').addEventListener('click', function () { setSideOpen(false); });
  $('#unfold').addEventListener('click', function () { setSideOpen(!state.sideOpen); });
  $('#catReset').addEventListener('click', function () {
    state.cat = ALL; state.q = ''; $('#q').value = '';
    renderSide(); renderList();
    window.scrollTo({ top: 0, behavior: 'auto' });
  });
  $('#sortBar').addEventListener('click', function (e) {
    var b = e.target.closest('[data-sort]'); if (!b) return;
    var s = b.getAttribute('data-sort');
    if (state.sort === s) return;
    state.sort = s;
    renderList();
  });
  $('#sortMob').addEventListener('click', function () {
    var order = ['default', 'price-asc', 'price-desc'];
    state.sort = order[(order.indexOf(state.sort) + 1) % order.length];
    renderList();
  });
  $('#q').addEventListener('input', function (e) { state.q = e.target.value; renderList(); });
  $('#q').addEventListener('keydown', function (e) { if (e.key === 'Enter') e.target.blur(); });  // 手机上按“搜索”收起键盘
  $('#qClear').addEventListener('click', function () { state.q = ''; $('#q').value = ''; renderList(); $('#q').focus(); });
  $('#empty').addEventListener('click', function (e) {
    if (e.target.closest('#searchAll')) { state.cat = ALL; renderSide(); renderList(); }
    else if (e.target.closest('#clearSearchBtn')) { state.q = ''; $('#q').value = ''; renderList(); $('#q').focus(); }
    else if (e.target.closest('#resetCatEmpty')) { state.cat = ALL; renderSide(); renderList(); }
  });
  $('#list').addEventListener('click', function (e) {
    var jc = e.target.closest('[data-jump-cat]');
    if (jc) {
      state.cat = jc.getAttribute('data-jump-cat');
      renderSide(); renderList();
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    var b = e.target.closest('[data-buy]');
    if (b) { e.stopPropagation(); return startCheckout(byId[b.getAttribute('data-buy')]); }
    var it = e.target.closest('.item'); if (it) go('#/p/' + encodeURIComponent(it.getAttribute('data-id')));
  });
  $('#list').addEventListener('keydown', function (e) {
    var it = e.target.closest('.item'); if (it && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); it.click(); }
  });
  // 滚动状态（顶部细阴影 & 回到顶部按钮；仅在状态真正变化时写 DOM）
  var scrollRaf = 0, lastScrolled = null, lastShowTop = null;
  function syncScrollUi() {
    scrollRaf = 0;
    var y = window.scrollY || window.pageYOffset || 0;
    var sc = y > 8;
    if (sc !== lastScrolled) { lastScrolled = sc; root.classList.toggle('is-scrolled', sc); }
    var st = y > 360;
    if (st !== lastShowTop) {
      lastShowTop = st;
      var tt = $('#toTop'); if (tt) tt.classList.toggle('show', st);
    }
  }
  window.addEventListener('scroll', function () {
    if (!scrollRaf) scrollRaf = requestAnimationFrame(syncScrollUi);
  }, { passive: true });
  syncScrollUi();
  $('#toTop').addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });

  $('#contactBtn').addEventListener('click', function () { go('#/contact'); });
  applyMode(root.getAttribute('data-theme'));          // 顶栏建好后补上按钮的提示文字
  $('#themeBtn').addEventListener('click', function () {
    var m = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('shopTheme', m); } catch (e) {}
    applyMode(m);
  });

  /* ---------- 顶部「N人付款」与商品「销量」已停用（不再请求 /api/info，后台仍保留统计记录） ---------- */
  if ($('#noticeBtn')) $('#noticeBtn').addEventListener('click', function () { showDialog('notice'); });
  doc.addEventListener('click', function (e) {
    var t = e.target.closest('.tabs [data-view]'); if (!t) return;
    var k = t.getAttribute('data-view'), h = t.getAttribute('data-h');
    if (k === view && !(k === 'docs' && docId)) { window.scrollTo(0, 0); return; }
    go(h === '#/' ? location.pathname + location.search : h);
  });

  /* ---------- 商品详情 ---------- */
  function biliParam(u) {
    u = String(u || '');
    if (!/bilibili\.com|^BV/i.test(u)) return '';
    var m = u.match(/(BV[0-9A-Za-z]{10})/); if (m) return 'bvid=' + m[1];
    m = u.match(/\bav(\d+)/i); if (m) return 'aid=' + m[1];
    return '';
  }
  function videoHtml(b) {
    var bp = biliParam(b.src);
    if (bp) {
      return '<div class="b-frame"><iframe src="https://player.bilibili.com/player.html?' + bp + '&autoplay=0&high_quality=1&danmaku=0" allowfullscreen loading="lazy" referrerpolicy="no-referrer"></iframe></div>';
    }
    var src = b.src;
    if (!b.poster && src.indexOf('#') < 0) src += '#t=0.1'; // 让手机上显示第一帧
    return '<video src="' + esc(src) + '"' + (b.poster ? ' poster="' + esc(b.poster) + '"' : '') +
      ' controls playsinline webkit-playsinline x5-playsinline preload="metadata"></video>';
  }
  function blockHtml(b) {
    if (!b) return '';
    var cap = b.caption ? '<figcaption>' + esc(b.caption) + '</figcaption>' : '';
    if (b.type === 'image' && b.src) return '<figure class="b-media"><img src="' + esc(b.src) + '" alt="" loading="lazy" data-zoom="' + esc(b.src) + '" data-kind="block">' + cap + '</figure>';
    if (b.type === 'video' && b.src) return '<figure class="b-media">' + videoHtml(b) + cap + '</figure>';
    if (b.type === 'text' && b.html && window.ShopExtras) return '<div class="b-rich">' + window.ShopExtras.sanitizeHtml(b.html, { rich: true }) + '</div>';
    if (b.type === 'text' && b.text) return '<div class="b-text">' + linkify(esc(b.text)) + '</div>';
    return '';
  }
  /* ---------- 多选（只限实物商品）：选好一种规格点「加入清单」，可以加多种，每种可改数量 ---------- */
  var multis = {};
  function multiOf(p) { return multis[p.id] || (multis[p.id] = { on: false, lines: [] }); }
  function mulPrice(price, qty) { var c = Math.round(parseFloat(price) * 100) * qty; return c % 100 ? (c / 100).toFixed(2).replace(/0$/, '') : String(c / 100); }
  // 多选合并付款的金额不固定，需要有通用收款码
  function canMulti(p) { return p.shipping && p.options.length > 0 && canBuy(p) && !!(PAY.enabled && (PAY.alipayQr || PAY.wechatQr)); }
  function multiQty(p) { return multiOf(p).lines.reduce(function (n, l) { return n + l.qty; }, 0); }
  function multiHtml(p) {
    var mm = multiOf(p), miss = specMissing(p), n = multiQty(p);
    return '<div class="ml">' +
      '<button class="btn ml-add" data-act="mlAdd"' + (miss.length ? ' disabled' : '') + '>＋ 加入清单' + (miss.length ? '（先选' + esc(miss.join('、')) + '）' : '：' + esc(specText(p))) + '</button>' +
      (mm.lines.length
        ? '<div class="ml-list"><div class="ml-h">已选 <b>' + n + '</b> 件 · 合计 <b class="ml-sum">' + esc(priceText(mulPrice(p.price, n))) + '</b></div>' +
          mm.lines.map(function (l, i) {
            return '<div class="ml-i"><span class="ml-t">' + esc(l.spec.join(' / ')) + '</span>' +
              '<span class="ml-q"><button data-act="mlDec" data-i="' + i + '" aria-label="减少">−</button><b>' + l.qty + '</b><button data-act="mlInc" data-i="' + i + '" aria-label="增加">＋</button></span>' +
              '<button class="ml-x" data-act="mlDel" data-i="' + i + '" aria-label="删除">×</button></div>';
          }).join('') + '</div>'
        : '<p class="ml-empty">选好规格后点「加入清单」；换个颜色 / 尺码再点一次，就能一起买多种</p>') +
    '</div>';
  }
  function specBlock(p) {
    var miss = specMissing(p), mm = multiOf(p), cm = canMulti(p);
    return '<div class="sku-top"><p class="sku-sel">' + (miss.length ? '请选择 ' + esc(miss.join('、')) : '已选：' + esc(specText(p))) + '</p>' +
        (cm ? '<button class="sku-multi' + (mm.on ? ' on' : '') + '" data-act="multi">' + (mm.on ? '✓ 多选中' : '多选') + '</button>' : '') + '</div>' +
      specHtml(p) + (cm && mm.on ? multiHtml(p) : '');
  }
  // 商品图：选了带图的颜色时，第一张换成这个颜色的图
  function galleryHtml(p) {
    var imgs = p.images.slice(), first = specImg(p);
    if (first && imgs.indexOf(first) < 0) imgs.unshift(first);
    else if (first && imgs[0] !== first) { imgs.splice(imgs.indexOf(first), 1); imgs.unshift(first); }
    if (!imgs.length) return '<div class="gallery-wrap"><div class="gallery">' + ph(p, true) + '</div></div>';
    return '<div class="gallery-wrap"><div class="gallery" id="gal">' +
        imgs.map(function (src) { return '<img src="' + esc(src) + '" alt="" data-zoom="' + esc(src) + '" data-pid="' + esc(p.id) + '">'; }).join('') + '</div>' +
        (imgs.length > 1 ? '<span class="g-count" id="gcount">1 / ' + imgs.length + '</span>' : '') + '</div>' +
      (imgs.length > 1 ? '<div class="pp-thumbs">' + imgs.map(function (src, i) {
        return '<button class="' + (i ? '' : 'on') + '" data-gi="' + i + '" aria-label="第 ' + (i + 1) + ' 张"><img src="' + esc(src) + '" alt="" loading="lazy"></button>';
      }).join('') + '</div>' : '');
  }
  function bindGallery() {
    var gal = $('#gal'); if (!gal) return;
    var n = gal.children.length;
    gal.addEventListener('scroll', function () {
      var i = Math.round(gal.scrollLeft / gal.clientWidth);
      if ($('#gcount')) $('#gcount').textContent = (i + 1) + ' / ' + n;
      [].forEach.call(doc.querySelectorAll('.pp-thumbs button'), function (b, j) { b.classList.toggle('on', j === i); });
    });
  }
  // 独立的商品页：移动端紧凑左图标+右标题价格+固定底栏；桌面端左侧详情阅读区 + 右侧常驻黏性购买卡
  function productPageHtml(p) {
    var sold = p.status === '售罄';
    var statusCls = (sold || p.status === '下架') ? ' gray' : (p.status === '预售' ? ' pre' : '');
    var body = p.blocks.map(blockHtml).join('');
    return '<div class="pp">' +
      '<div class="pp-nav"><button class="pp-back" type="button" data-act="back">' + UI.chevLeft + '<span>返回</span></button>' +
        '<span class="pp-crumb"><button type="button" data-act="cat">' + esc(p.category || '其他') + '</button><i>›</i>' + esc(p.title) + '</span></div>' +
      '<div class="pp-grid">' +
        '<aside class="pp-main">' +
          '<div class="pp-gal" id="ppGal">' + galleryHtml(p) + '</div>' +
          '<div class="pp-info">' +
            '<div class="d-head">' +
              '<h1 class="pp-title">' + esc(p.title) + '</h1>' +
              (p.summary ? '<p class="summary">' + esc(p.summary) + '</p>' : '') +
              (p.tags.length ? '<div class="tags">' + p.tags.map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('') + '</div>' : '') +
            '</div>' +
            '<div class="d-price">' + priceHtml(p.price) + (p.originalPrice ? '<span class="orig">' + esc(priceText(p.originalPrice)) + '</span>' : '') +
              (p.status ? '<span class="status' + statusCls + '">' + esc(p.status) + '</span>' : '') + '</div>' +
            (p.options.length ? '<div class="d-spec" id="dSpec">' + specBlock(p) + '</div>' : '') +
            (p.inviteCode ? '<div class="d-spec d-invite">' +
              '<label class="co-label" style="margin:0 0 6px" for="ppInvite">邀请码 <small>必填 · 请从对应页面复制粘贴</small></label>' +
              '<input class="co-input inv-input" id="ppInvite" type="text" maxlength="24" autocomplete="off" spellcheck="false" placeholder="粘贴你的邀请码" value="' + esc(inviteOf(p)) + '">' +
            '</div>' : '') +
            '<div class="pp-actions">' +
              '<button class="btn" type="button" data-act="share">' + UI.share + '<span>分享</span></button>' +
              (canBuy(p)
                ? '<button class="btn primary" type="button" data-act="buy" id="buyBtn">' + buyLabel(p) + '</button>'
                : '<button class="btn primary" type="button" data-act="contact">' + (sold ? '已售罄 · 咨询补货' : '联系购买') + '</button>') +
            '</div>' +
          '</div>' +
        '</aside>' +
        '<article class="pp-detail"><div class="d-sec">商品详情</div>' +
          '<div class="blocks">' + (body || '<p class="muted">暂无详细介绍，可联系店主咨询。</p>') + '</div></article>' +
      '</div>' +
    '</div>';
  }

  /* ---------- 弹窗：公告 / 联系方式 ---------- */
  var dlgKind = null;
  function noticeHtml() {
    var hasImg = false;
    return '<div class="dlg-scroll"><h2>' + esc(S.noticeTitle || '📢 店铺公告') + '</h2>' +
      noticeBlocks.map(function (b) {
        if (b.type === 'image') {
          hasImg = true;
          return '<figure class="notice-fig"><img class="notice-img" src="' + esc(b.src) + '" alt="" data-zoom="' + esc(b.src) + '">' +
            (b.caption ? '<figcaption>' + esc(b.caption) + '</figcaption>' : '') + '</figure>';
        }
        return '<div class="notice-text">' + linkify(esc(String(b.text).replace(/^\n+|\s+$/g, ''))) + '</div>';
      }).join('') +
      (hasImg ? '<p class="qr-tip">图片可点击放大 · 二维码可长按识别</p>' : '') + '</div>' +
      '<div class="dlg-foot"><button class="btn primary" data-act="close">我知道了</button></div>';
  }
  function contactHtml(p) {
    // 编辑器里设成「隐藏」的联系方式不显示
    var cs = (S.contacts || []).filter(function (c) { return c && !c.hidden && (c.value || c.qr || c.link); });
    var msg = p ? '你好，我想购买【' + p.title + '】' + (specText(p) ? '（' + specText(p) + '）' : '') + (p.inviteCode && inviteOf(p) ? '（邀请码：' + inviteOf(p) + '）' : '') + (p.price ? '（' + priceText(p.price) + '）' : '') : '';
    return '<div class="dlg-scroll">' +
      '<h2>' + (p ? '联系购买' : '联系店主') + '</h2>' +
      '<p class="muted" style="font-size:13.5px">' + esc(S.contactTip || '复制下方联系方式添加好友，发送想要的商品即可') + '</p>' +
      (p ? '<div class="ask"><div style="flex:1;min-width:0"><div class="ask-l">咨询话术（复制后直接粘贴发送）</div><div class="ask-t">' + esc(msg) + '</div></div>' +
        '<button class="mini" data-copy="' + esc(msg) + '" data-tip="已复制，加好友后直接粘贴">复制</button></div>' : '') +
      '<ul class="contacts">' + (cs.map(function (c) {
        return '<li><div class="c-row"><span class="c-label">' + esc(c.label || '联系') + '</span><span class="c-val">' + esc(c.value || '') + '</span>' +
          (c.value ? '<button class="mini" data-copy="' + esc(c.value) + '" data-tip="已复制' + esc(c.label || '') + '：' + esc(c.value) + '">复制</button>' : '') +
          (c.link ? '<a class="mini ghost" href="' + esc(c.link) + '" target="_blank" rel="noopener">打开</a>' : '') + '</div>' +
          (c.note ? '<p class="c-note">' + esc(c.note) + '</p>' : '') +
          (c.qr ? '<img class="qr" src="' + esc(c.qr) + '" alt="' + esc(c.label) + '二维码" data-zoom="' + esc(c.qr) + '" data-kind="qr"><p class="qr-tip">长按识别二维码，或截图后扫码</p>' : '') +
          '</li>';
      }).join('') || '<li class="muted">店主还没有填写联系方式</li>') + '</ul></div>' +
      '<div class="dlg-foot"><button class="btn" data-act="close">关闭</button></div>';
  }
  /* ---------- 在线下单：确认订单 → 扫码付款 → 订单凭证；订单查询 ---------- */
  var co = { p: null, method: null, order: null, found: [] };
  function savedEmail() { try { return localStorage.getItem('shopEmail') || ''; } catch (e) { return ''; } }
  function fmtTime(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('zh-CN', { hour12: false }); }
  function pmIcon(m) { return '<span class="pm-ic ' + m + '">' + METHOD[m].icon + '</span>'; }
  function api(path, body) {
    if (location.protocol === 'file:') return Promise.resolve({ ok: false, error: '在线下单要发布到网站后才能用，本地双击打开的页面不支持' });
    return fetch('/api/' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) {
        return r.json().catch(function () {
          return { ok: false, error: r.status === 404 ? '订单功能还没部署好，请联系店主' : '服务器返回异常（' + r.status + '），请稍后再试' };
        });
      })
      .catch(function () { return { ok: false, error: '网络不太好，请稍后重试' }; });
  }
  function busy(btn, on, text) {
    if (!btn) return;
    if (on) { btn._t = btn.textContent; btn.textContent = text; btn.disabled = true; }
    else { btn.textContent = btn._t || btn.textContent; btn.disabled = false; }
  }

  function buyLabel(p) { var mm = multiOf(p); return mm.on && canMulti(p) ? '立即购买（' + multiQty(p) + ' 件）' : '立即购买'; }
  function startCheckout(p) {
    if (!canBuy(p)) return;
    var mm = multiOf(p);
    co.p = p;
    co.lines = null; co.total = String(p.price).trim();
    if (mm.on && canMulti(p)) {
      if (!mm.lines.length) { toast('先选好规格，点「加入清单」'); return; }
      co.lines = mm.lines.map(function (l) { return { spec: l.spec.slice(), qty: l.qty }; });
      co.total = mulPrice(p.price, multiQty(p));
    }
    co.methods = methodsFor(co.total);
    if (!co.methods.length) { toast('这个金额暂时不能在线付款，请联系店主'); return; }
    if (co.methods.length === 1) co.method = co.methods[0];
    else if (co.methods.indexOf(co.method) < 0) co.method = null;
    showDialog('checkout');
  }
  function savedShip() { try { var s = JSON.parse(localStorage.getItem('shopShip') || 'null'); return s && typeof s === 'object' ? s : {}; } catch (e) { return {}; } }
  function regionText(r) { var out = []; (r || []).forEach(function (x) { if (x && out[out.length - 1] !== x) out.push(x); }); return out.join(' '); }   // 「北京市 北京市 海淀区」→「北京市 海淀区」
  function coHeadHtml(p) {
    var img = specImg(p), miss = specMissing(p);
    if (co.lines) {
      var n = co.lines.reduce(function (a, l) { return a + l.qty; }, 0);
      return '<div class="co-th">' + (img ? '<img src="' + esc(img) + '" alt="" data-zoom="' + esc(img) + '">' : ph(p)) + '</div>' +
        '<div class="co-info"><div class="co-title">' + esc(p.title) + '</div>' + priceHtml(co.total) +
        '<div class="co-sel">共 ' + n + ' 件 · 单价 ' + esc(priceText(p.price)) + '</div></div>';
    }
    return '<div class="co-th">' + (img ? '<img src="' + esc(img) + '" alt="" data-zoom="' + esc(img) + '">' : ph(p)) + '</div>' +
      '<div class="co-info"><div class="co-title">' + esc(p.title) + '</div>' + priceHtml(p.price) +
      (p.options.length ? '<div class="co-sel' + (miss.length ? ' miss' : '') + '">' + (miss.length ? '请选择 ' + esc(miss.join('、')) : '已选：' + esc(specText(p))) + '</div>' : '') + '</div>';
  }
  function checkoutHtml() {
    var p = co.p, s = co.ship || (co.ship = savedShip());
    return '<div class="dlg-scroll">' +
      '<h2>确认订单</h2>' +
      '<div class="co-item" id="coHead">' + coHeadHtml(p) + '</div>' +
      (co.lines
        ? '<div class="co-lines">' + co.lines.map(function (l) { return '<div><span>' + esc(l.spec.join(' / ')) + '</span><b>× ' + l.qty + '</b></div>'; }).join('') + '</div>'
        : p.options.length ? '<div class="co-spec" id="coSpec">' + specHtml(p) + '</div>' : '') +
      (p.shipping ?
        '<div class="co-label">收货信息 <small>只用于发货，只有店主能看到</small></div>' +
        '<div class="ship">' +
          '<label class="ship-row"><span>收货人</span><input id="shName" maxlength="20" autocomplete="name" placeholder="收货人姓名" value="' + esc(s.name || '') + '"></label>' +
          '<label class="ship-row"><span>手机号</span><input id="shPhone" type="tel" inputmode="numeric" maxlength="13" autocomplete="tel" placeholder="收货人手机号" value="' + esc(s.phone || '') + '"></label>' +
          '<button type="button" class="ship-row ship-rg" data-act="region"><span>所在地区</span><b id="shRegion"' + (s.region && s.region.length ? '' : ' class="ph"') + '>' + esc(regionText(s.region) || '选择省 / 市 / 区') + '</b><i>›</i></button>' +
          '<label class="ship-row tall"><span>详细地址</span><textarea id="shAddr" rows="2" maxlength="120" autocomplete="street-address" placeholder="街道、小区、楼栋、门牌号等">' + esc(s.addr || '') + '</textarea></label>' +
        '</div>' : '') +
      (p.inviteCode ?
        '<label class="co-label" for="coInvite">邀请码 <small>必填 · 请复制粘贴邀请码，填错无法退换</small></label>' +
        '<input class="co-input inv-input" id="coInvite" type="text" maxlength="24" autocomplete="off" spellcheck="false" placeholder="粘贴你的邀请码" value="' + esc(inviteOf(p)) + '">' : '') +
      '<div class="co-label">选择支付方式</div>' +
      '<div class="pm-list">' + co.methods.map(function (m) {
        return '<button class="pm' + (co.method === m ? ' on' : '') + '" data-pm="' + m + '">' + pmIcon(m) + '<span>' + METHOD[m].name + '</span><i class="pm-dot"></i></button>';
      }).join('') + '</div>' +
      '<label class="co-label" for="coEmail">联系邮箱 <small>必填 · 用来接收订单信息、查询订单</small></label>' +
      '<input class="co-input" id="coEmail" type="email" inputmode="email" autocomplete="email" maxlength="120" placeholder="例如 example@qq.com" value="' + esc(savedEmail()) + '">' +
      '<p class="co-err" id="coErr"></p>' +
    '</div>' +
    '<div class="dlg-foot"><button class="btn" data-act="close">取消</button><button class="btn primary" data-act="submitOrder">去付款 ' + esc(priceText(co.total || p.price)) + '</button></div>';
  }
  function readShip() {
    return { name: $('#shName').value.trim(), phone: $('#shPhone').value.replace(/[\s-]/g, ''), region: (co.ship && co.ship.region) || [], addr: $('#shAddr').value.trim() };
  }
  function submitOrder(btn) {
    var p = co.p, email = $('#coEmail').value.trim(), err = $('#coErr'), ship = null, inviteCode = '';
    var miss = co.lines ? [] : specMissing(p);
    if (miss.length) { err.textContent = '请选择' + miss.join('、'); $('#coSpec').scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
    if (p.shipping) {
      ship = co.ship = readShip();
      var bad = !ship.name ? ['请填写收货人姓名', '#shName'] : !/^1[3-9]\d{9}$/.test(ship.phone) ? ['请填写正确的 11 位手机号', '#shPhone'] :
        ship.region.length < 2 ? ['请选择所在地区', ''] : Array.from(ship.addr).length < 4 ? ['请填写详细地址（街道、小区、门牌号等）', '#shAddr'] : null;
      if (bad) { err.textContent = bad[0]; if (bad[1]) $(bad[1]).focus(); else openRegion(); return; }
    }
    if (p.inviteCode) {
      inviteCode = $('#coInvite') ? $('#coInvite').value.trim() : inviteOf(p);
      invites[p.id] = inviteCode;
      if ($('#ppInvite')) $('#ppInvite').value = inviteCode;
      var invErr = checkInvite(inviteCode);
      if (invErr) { err.textContent = invErr; if ($('#coInvite')) $('#coInvite').focus(); return; }
    }
    if (!co.method) { err.textContent = '请选择支付宝或微信支付'; return; }
    if (!emailOk(email)) { err.textContent = '请填写正确的邮箱地址，例如 example@qq.com'; $('#coEmail').focus(); return; }
    err.textContent = '';
    openConfirm({
      title: p.inviteCode ? '核对邀请码与联系邮箱' : '核对联系邮箱',
      prompt: p.inviteCode ? '请确认以下邀请码与联系邮箱填写无误：' : '请确认以下邮箱填写正确：',
      valueHtml: p.inviteCode
        ? '<div style="font-size:12.5px;color:var(--muted);text-align:center;margin-bottom:2px">邀请码</div>' +
          '<div class="cfm-val">' + esc(inviteCode) + '</div>' +
          '<div class="cfm-kv"><span>联系邮箱</span><b>' + esc(email) + '</b></div>'
        : '<div class="cfm-val">' + esc(email) + '</div>',
      tip: p.inviteCode
        ? '邀请码填错或已达上限将无法充值且不退款；订单凭证、查单与售后均以此邮箱为准。'
        : '订单凭证、发货及后续查单、售后均以此邮箱为准，请确认无拼写错误。',
      cancelText: '返回修改',
      okText: '确认正确，去付款',
      onCancel: function () { if ($('#coEmail')) $('#coEmail').focus(); },
      onOk: function () {
        try { localStorage.setItem('shopEmail', email); if (ship) localStorage.setItem('shopShip', JSON.stringify(ship)); } catch (e) {}
        busy(btn, true, '正在下单…');
        var spec = p.options.map(function (g, gi) { return pickOf(p)[gi] || ''; });
        var body = { productId: p.id, method: co.method, email: email, spec: spec, ship: ship };
        if (p.inviteCode) body.inviteCode = inviteCode;
        if (co.lines) { delete body.spec; body.lines = co.lines; }
        api('order', body).then(function (r) {
          busy(btn, false);
          if (!r.ok) { err.textContent = r.error; return; }
          co.order = r.order;
          co.sentShip = ship; co.sentNo = r.order.no;   // 刚填的完整地址只在这台设备上显示一次（服务器返回的是打码的）
          if (co.lines) { multiOf(p).lines = []; if ($('#dSpec') && view === 'product') { $('#dSpec').innerHTML = specBlock(p); if ($('#buyBtn')) $('#buyBtn').textContent = buyLabel(p); } }
          showDialog('pay');
        });
      }
    });
  }

  /* ---------- 选择省 / 市 / 区（数据在 region.js，用到时才加载） ---------- */
  var rg = null;
  function loadRegions(cb) {
    if (window.CN_REGIONS) return cb(window.CN_REGIONS);
    var s = doc.createElement('script'); s.src = 'region.js';
    s.onload = function () { cb(window.CN_REGIONS || null); }; s.onerror = function () { cb(null); };
    doc.body.appendChild(s);
  }
  function rgItems(level) {
    var R = rg.R, p = rg.path;
    return level === 0 ? R.map(function (x) { return x[0]; }) : level === 1 ? R[p[0]][1].map(function (x) { return x[0]; }) : R[p[0]][1][p[1]][1];
  }
  function openRegion() {
    loadRegions(function (R) {
      if (!R) { toast('地区数据加载失败，请检查网络后重试'); return; }
      var cur = (co.ship && co.ship.region) || [], path = [];
      rg = { R: R, path: path, level: 0 };
      for (var l = 0; l < 3 && cur[l]; l++) { var i = rgItems(l).indexOf(cur[l]); if (i < 0) break; path.push(i); }
      rg.level = Math.min(path.length, 2);
      renderRegion();
    });
  }
  function renderRegion() {
    var box = $('#rgBox');
    if (!box) { box = doc.createElement('div'); box.id = 'rgBox'; box.className = 'rg'; $('#dlg').appendChild(box); }
    var names = rg.path.map(function (idx, l) { return rgItems(l)[idx]; });
    var tabs = names.map(function (n, l) { return '<button class="rg-tab' + (l === rg.level ? ' on' : '') + '" data-rgt="' + l + '">' + esc(n) + '</button>'; }).join('') +
      (rg.level >= names.length ? '<button class="rg-tab on">请选择</button>' : '');
    box.innerHTML = '<div class="rg-h"><div class="rg-tabs">' + tabs + '</div><button class="rg-x" data-rgx aria-label="关闭">×</button></div>' +
      '<div class="rg-list" id="rgList">' + rgItems(rg.level).map(function (n, i) {
        return '<button class="rg-i' + (rg.path[rg.level] === i ? ' on' : '') + '" data-rgi="' + i + '">' + esc(n) + '<i>›</i></button>';
      }).join('') + '</div>';
    var on = box.querySelector('.rg-i.on'); if (on) on.scrollIntoView({ block: 'center' }); else $('#rgList').scrollTop = 0;
  }
  function pickRegion(i) {
    rg.path = rg.path.slice(0, rg.level).concat(i);
    if (rg.level < 2 && rgItems(rg.level + 1).length) { rg.level++; renderRegion(); return; }
    var names = rg.path.map(function (idx, l) { return rgItems(l)[idx]; });
    co.ship = co.ship || {}; co.ship.region = names;
    var b = $('#shRegion'); if (b) { b.textContent = regionText(names); b.classList.remove('ph'); }
    closeRegion();
    if ($('#shAddr') && !$('#shAddr').value.trim()) $('#shAddr').focus();
  }
  function closeRegion() { var box = $('#rgBox'); if (box) box.parentNode.removeChild(box); rg = null; }
  function payHtml() {
    var o = co.order, m = METHOD[o.method], e = amountQr(o.total);
    // 有这个金额的固定码就用它（顾客不用自己输金额），没有就用通用收款码
    var fixed = !!(e && e[o.method + 'Qr']);
    var qr = fixed ? e[o.method + 'Qr'] : PAY[o.method + 'Qr'];
    var link = o.method === 'alipay' ? aliLink(fixed ? e.alipayLink : PAY.alipayLink) : '';
    var canOpen = link && IS_MOBILE && !IN_WECHAT;
    var amt = esc(o.currency) + esc(o.total);
    return '<div class="dlg-scroll pay">' +
      '<div class="pay-head">' + pmIcon(o.method) + '请使用' + m.app + '扫码支付</div>' +
      '<div class="pay-amt"><small>' + esc(o.currency) + '</small>' + esc(o.total) + '</div>' +
      '<p class="pay-sub">' + esc(o.item.title) + '</p>' +
      (fixed ? '<p class="pay-mode ok">✓ 二维码已设好金额，扫码后核对金额直接付款</p>'
             : '<p class="pay-mode">扫码后请输入金额 <b>' + amt + '</b></p>') +
      '<img class="pay-qr" src="' + esc(qr) + '" alt="收款码" data-zoom="' + esc(qr) + '">' +
      (canOpen ? '<a class="btn primary pay-open" href="' + esc(link) + '">' + pmIcon('alipay') + '打开支付宝付款</a>' : '') +
      (link && IN_WECHAT ? '<p class="pay-note">微信里打不开支付宝：请截图保存上面的二维码，到支付宝「扫一扫」→「相册」里选这张截图；或点右上角「…」选「在浏览器打开」本页</p>' : '') +
      '<p class="pay-how">' + (canOpen
        ? '<b>手机上：</b>点上面的按钮直接跳到支付宝付款；打不开的话，截图保存二维码 → 支付宝「扫一扫」→ 右上角「相册」选这张截图'
        : '<b>手机上：</b>截图保存上面的二维码 → 打开' + m.app + '「扫一扫」→ 点右上角「相册」选这张截图<br><b>电脑上：</b>直接用手机' + m.app + '扫屏幕上的码') + '</p>' +
      '<div class="ask"><div style="flex:1;min-width:0"><div class="ask-l">付款时如果能填「备注」，请填上订单号，方便店主核对</div><div class="ask-t">订单号 ' + esc(o.no) + '</div></div>' +
        '<button class="mini" data-copy="' + esc(o.no) + '" data-tip="订单号已复制">复制</button></div>' +
      (PAY.tip ? '<p class="pay-tip">' + linkify(esc(PAY.tip)) + '</p>' : '') +
      '<p class="pay-warn">' + (fixed ? '' : '请按上面的金额付款，') + '付完后一定要回到这里点「我已完成付款」</p>' +
    '</div>' +
    '<div class="dlg-foot"><button class="btn" data-act="close">稍后再付</button><button class="btn primary" data-act="paid">我已完成付款</button></div>';
  }
  function markPaid(btn) {
    if (!window.confirm('确认已经付款成功了吗？\n店主核对到账后会处理你的订单。')) return;
    busy(btn, true, '正在提交…');
    api('order/paid', { no: co.order.no, email: co.order.email }).then(function (r) {
      busy(btn, false);
      if (!r.ok) { toast(r.error); return; }
      co.order = r.order;
      showDialog('receipt');
    });
  }
  function receiptHtml() {
    var o = co.order;
    function row(k, v) { return '<div><dt>' + k + '</dt><dd>' + esc(v) + '</dd></div>'; }
    return '<div class="dlg-scroll">' +
      '<div class="rc-ok"><span class="rc-ic">✓</span><div><b>订单已提交</b><p>等待店主核对收款</p></div></div>' +
      '<div class="rc-no"><div style="flex:1;min-width:0"><div class="ask-l">订单编号</div><div class="rc-num">' + esc(o.no) + '</div></div>' +
        '<button class="mini" data-copy="' + esc(o.no) + '" data-tip="订单号已复制">复制</button></div>' +
      '<dl class="rc-list">' +
        row('购买商品', o.item.title) + (orderSpec(o) ? row('规格', orderSpec(o)) : '') + (o.item && o.item.inviteCode ? row('邀请码', o.item.inviteCode) : '') + row('金额', o.currency + o.total) + row('支付方式', o.methodText) +
        (shipOf(o) ? row('收货信息', shipOf(o)) : '') +
        row('联系邮箱', o.email) + row('下单时间', fmtTime(o.createdAt)) + row('订单状态', o.statusText) +
      '</dl>' +
      '<p class="rc-tip">请截图保存本页。' + esc(PAY.afterTip || '店主确认收款后会尽快联系你发货。') +
        (payOn ? '<br>之后可以点顶部「查订单」，输入邮箱查看订单状态。' : '') + '</p>' +
    '</div>' +
    '<div class="dlg-foot"><button class="btn primary" data-act="close">好的</button></div>';
  }
  /* ---------- 导航栏的页面：查订单 / 售后 / 帮助文档 / 动态验证码 ---------- */
  var asState = { mode: 'create', no: '', email: '', alipay: '', alipayName: '', msg: '', imgs: [], lkNo: '', lkEmail: '', replyMsg: '', replyImgs: [], ticket: null };
  function syncAsForm() {
    if ($('#asNo')) asState.no = $('#asNo').value;
    if ($('#asEmail')) asState.email = $('#asEmail').value;
    if ($('#asAlipay')) asState.alipay = $('#asAlipay').value;
    if ($('#asAlipayName')) asState.alipayName = $('#asAlipayName').value;
    if ($('#asMsg')) asState.msg = $('#asMsg').value;
    if ($('#asLkNo')) asState.lkNo = $('#asLkNo').value;
    if ($('#asLkEmail')) asState.lkEmail = $('#asLkEmail').value;
    if ($('#asReplyMsg')) asState.replyMsg = $('#asReplyMsg').value;
  }
  function asThumbsHtml(arr, delAct) {
    if (!arr.length) return '';
    return '<div class="as-thumbs">' + arr.map(function (src, i) {
      return '<div class="as-th"><img src="' + esc(src) + '" alt="" data-zoom="' + esc(src) + '"><button type="button" data-act="' + delAct + '" data-i="' + i + '" aria-label="移除">×</button></div>';
    }).join('') + '</div>';
  }
  function aftersaleViewHtml() {
    var m = asState.mode, t = asState.ticket;
    if (m === 'detail' && !t) m = asState.mode = 'lookup';
    var tabsHtml = '<div class="as-tabs">' +
      '<button type="button" class="as-tab' + (m === 'create' ? ' on' : '') + '" data-act="asMode" data-mode="create">' + UI.edit + '<span>上传售后单</span></button>' +
      '<button type="button" class="as-tab' + (m !== 'create' ? ' on' : '') + '" data-act="asMode" data-mode="' + (t ? 'detail' : 'lookup') + '">' + UI.chat + '<span>' + (t ? '当前售后对话' : '查询进度 / 看回复') + '</span></button>' +
    '</div>';
    var bodyHtml = '';
    if (m === 'create') {
      bodyHtml =
        '<label class="co-label" style="margin-top:4px" for="asNo">订单号 <small>必填 · 12 位数字（忘记可去「查订单」复制）</small></label>' +
        '<input class="co-input" id="asNo" type="text" inputmode="numeric" maxlength="20" placeholder="请输入 12 位订单号" value="' + esc(asState.no) + '">' +
        '<label class="co-label" for="asEmail">下单邮箱 <small>必填 · 需与购买该订单时填写的邮箱一致</small></label>' +
        '<input class="co-input" id="asEmail" type="email" inputmode="email" autocomplete="email" maxlength="120" placeholder="例如 example@qq.com" value="' + esc(asState.email || savedEmail()) + '">' +
        '<label class="co-label" for="asAlipay">可供转账的支付宝账户 <small>必填 · 支付宝绑定的手机号或邮箱</small></label>' +
        '<input class="co-input" id="asAlipay" type="text" maxlength="100" placeholder="例如：13800138000 或 example@qq.com" value="' + esc(asState.alipay) + '">' +
        '<label class="co-label" for="asAlipayName">支付宝实名姓名 <small>必填 · 用于店主转账时核对收款人实名信息</small></label>' +
        '<input class="co-input" id="asAlipayName" type="text" maxlength="40" placeholder="请输入该支付宝账户认证的真实姓名" value="' + esc(asState.alipayName) + '">' +
        '<label class="co-label" for="asMsg">售后留言 <small>必填 · 请详细描述遇到的问题</small></label>' +
        '<textarea class="co-input as-ta" id="asMsg" rows="4" maxlength="1000" placeholder="请详细描述你遇到的问题，提交后由店主在后台回复处理…">' + esc(asState.msg) + '</textarea>' +
        '<div class="as-up-row">' +
          (asState.imgs.length < 3
            ? '<label class="as-up-btn">📷 附问题截图（选填 ' + asState.imgs.length + '/3）<input type="file" id="asFile" accept="image/*" multiple hidden></label>'
            : '<span class="muted" style="font-size:12.5px">已添加 3 张截图</span>') +
        '</div>' +
        asThumbsHtml(asState.imgs, 'asDelImg') +
        '<p class="as-once-line">* 每一个订单只有一次发起售后的机会，请确认信息无误后再提交</p>' +
        '<p class="co-err" id="asErr"></p>' +
        '<button class="btn primary as-sub" data-act="asSubmit">提交售后单</button>';
    } else if (m === 'lookup') {
      bodyHtml =
        '<label class="co-label" style="margin-top:4px" for="asLkNo">订单号 <small>必填 · 12 位数字</small></label>' +
        '<input class="co-input" id="asLkNo" type="text" inputmode="numeric" maxlength="20" placeholder="请输入已发起售后的 12 位订单号" value="' + esc(asState.lkNo) + '">' +
        '<label class="co-label" for="asLkEmail">下单邮箱 <small>必填 · 下单时填写的邮箱</small></label>' +
        '<input class="co-input" id="asLkEmail" type="email" inputmode="email" autocomplete="email" maxlength="120" placeholder="example@qq.com" value="' + esc(asState.lkEmail || savedEmail()) + '">' +
        '<p class="co-err" id="asErr"></p>' +
        '<button class="btn primary as-sub" data-act="asLookup">查询售后进度与店主回复</button>';
    } else {
      var stCls = t.status === 'closed' ? 'ost-done' : t.status === 'replied' ? 'ost-paid' : 'ost-pending';
      bodyHtml =
        '<div class="as-d-top">' +
          '<button type="button" class="as-switch-lk" data-act="asMode" data-mode="lookup">‹ 查其他售后单</button>' +
          '<button type="button" class="mini ghost" data-act="asRefresh">刷新回复</button>' +
        '</div>' +
        '<div class="as-meta-box">' +
          '<div class="as-meta-hd"><span class="oc-no">订单 ' + esc(t.no) + '</span><span class="ost ' + stCls + '">' + esc(t.statusText) + '</span></div>' +
          (t.order && t.order.title ? '<div class="oc-meta">商品：' + esc(t.order.title) + '（' + esc((t.order.currency || '¥') + t.order.total) + '）</div>' : '') +
          (t.order && t.order.inviteCode ? '<div class="oc-meta">邀请码：' + esc(t.order.inviteCode) + '</div>' : '') +
          '<div class="oc-meta">收款支付宝：' + esc(t.alipayMasked) + (t.alipayNameMasked ? '（实名：' + esc(t.alipayNameMasked) + '）' : '') + '</div>' +
          '<div class="oc-meta">发起时间：' + fmtTime(t.createdAt) + '</div>' +
        '</div>' +
        '<div class="as-thread">' + (t.messages || []).map(function (msg) {
          var isAdm = msg.by === 'admin';
          return '<div class="as-msg ' + (isAdm ? 'adm' : 'me') + '">' +
            '<div class="as-m-hd"><b>' + (isAdm ? '👨‍💼 店主回复' : '🙋 我的留言') + '</b><span>' + fmtTime(msg.t) + '</span></div>' +
            (msg.text ? '<div class="as-m-tx">' + linkify(esc(msg.text)) + '</div>' : '') +
            (msg.images && msg.images.length ? '<div class="as-m-imgs">' + msg.images.map(function (src) {
              return '<img src="' + esc(src) + '" alt="截图" data-zoom="' + esc(src) + '">';
            }).join('') + '</div>' : '') +
          '</div>';
        }).join('') + '</div>' +
        (t.status === 'closed'
          ? '<div class="as-closed">✓ 店主已处理完毕并关闭本次售后对话' + (t.closedAt ? '（' + fmtTime(t.closedAt) + '）' : '') + '。<br><small>* 每一个订单只有一次发起售后的机会，该订单无法再次发起售后。</small></div>'
          : '<div class="as-reply">' +
              '<textarea class="co-input as-ta" id="asReplyMsg" rows="3" maxlength="1000" placeholder="补充说明或回复店主留言…">' + esc(asState.replyMsg) + '</textarea>' +
              '<div class="as-up-row">' +
                (asState.replyImgs.length < 3
                  ? '<label class="as-up-btn">📷 附图（' + asState.replyImgs.length + '/3）<input type="file" id="asReplyFile" accept="image/*" multiple hidden></label>'
                  : '<span class="muted" style="font-size:12.5px">已选 3 张图</span>') +
                '<button class="btn primary as-send" data-act="asReply">发送留言</button>' +
              '</div>' +
              asThumbsHtml(asState.replyImgs, 'asDelReplyImg') +
              '<p class="co-err" id="asErr"></p>' +
            '</div>');
    }
    return '<div class="vwrap narrow">' +
      '<h2 class="v-title">' + ICON.aftersale + '订单售后</h2>' +
      '<p class="v-sub">上传售后单申请处理，或查看店主的后台回复留言</p>' +
      '<div class="as-rule">⚠️ 售后须知：<b>* 每一个订单只有一次发起售后的机会 *</b><br>请准确填写订单号、下单邮箱、可供转账的支付宝账户与对应实名姓名，并清楚留言说明问题；处理完成后店主将关闭对话完成售后。</div>' +
      tabsHtml +
      '<div class="v-card">' + bodyHtml + '</div>' +
    '</div>';
  }
  function renderAftersale() { if (view === 'aftersale') $('#view').innerHTML = aftersaleViewHtml(); }
  function compressAsImg(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//i.test(file.type)) return reject(new Error('请选择图片文件'));
      var fr = new FileReader();
      fr.onerror = function () { reject(new Error('读取图片失败')); };
      fr.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('图片格式不支持')); };
        img.onload = function () {
          function encode(maxSide, q) {
            var w = img.width, h = img.height;
            if (w > maxSide || h > maxSide) {
              if (w >= h) { h = Math.round(h * maxSide / w); w = maxSide; }
              else { w = Math.round(w * maxSide / h); h = maxSide; }
            }
            var cv = doc.createElement('canvas'); cv.width = Math.max(1, w); cv.height = Math.max(1, h);
            var ctx = cv.getContext('2d');
            ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height);
            ctx.drawImage(img, 0, 0, cv.width, cv.height);
            return cv.toDataURL('image/jpeg', q);
          }
          var out = encode(1100, 0.78);
          if (out.length > 260000) out = encode(800, 0.65);
          if (out.length > 275000) out = encode(600, 0.55);
          if (out.length > 280000) return reject(new Error('图片过大，请裁剪后重试'));
          resolve(out);
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }
  function pickAsFiles(files, targetArr) {
    var list = Array.prototype.slice.call(files || [], 0, 3 - targetArr.length);
    if (!list.length) return;
    syncAsForm();
    Promise.all(list.map(compressAsImg)).then(function (urls) {
      urls.forEach(function (u) { if (targetArr.length < 3) targetArr.push(u); });
      renderAftersale();
    }).catch(function (err) { toast((err && err.message) || '图片处理失败'); renderAftersale(); });
  }
  function submitAftersale(btn) {
    syncAsForm();
    var no = asState.no.replace(/\D/g, ''), email = asState.email.trim(), alipay = asState.alipay.trim(), alipayName = asState.alipayName.trim(), msg = asState.msg.trim();
    var err = $('#asErr');
    if (no.length !== 12) { err.textContent = '请填写正确的 12 位数字订单号'; $('#asNo').focus(); return; }
    if (!emailOk(email)) { err.textContent = '请填写正确的下单邮箱'; $('#asEmail').focus(); return; }
    if (Array.from(alipay).length < 3) { err.textContent = '请填写可供转账的支付宝账户'; $('#asAlipay').focus(); return; }
    if (Array.from(alipayName).length < 2) { err.textContent = '请填写支付宝的实名姓名以供核对'; $('#asAlipayName').focus(); return; }
    if (!msg) { err.textContent = '请填写售后留言，描述你遇到的问题'; $('#asMsg').focus(); return; }
    err.textContent = '';
    openConfirm({
      title: '核对支付宝收款信息',
      prompt: '请确认以下支付宝账户和姓名是否一致：',
      valueHtml:
        '<div class="cfm-val">' + esc(alipayName) + ' &amp; ' + esc(alipay) + '</div>' +
        '<div class="cfm-kv"><span>支付宝实名</span><b>' + esc(alipayName) + '</b></div>' +
        '<div class="cfm-kv"><span>支付宝账户</span><b>' + esc(alipay) + '</b></div>',
      tip: '* 每一个订单只有一次发起售后的机会，若账户与实名不一致将导致无法转账。',
      warnTip: true,
      cancelText: '返回修改',
      okText: '确认一致，提交',
      onCancel: function () { if ($('#asAlipay')) $('#asAlipay').focus(); },
      onOk: function () {
        try { localStorage.setItem('shopEmail', email); } catch (e) {}
        busy(btn, true, '正在提交…');
        api('aftersale/create', { no: no, email: email, alipay: alipay, alipayName: alipayName, message: msg, images: asState.imgs }).then(function (r) {
          busy(btn, false);
          if (!r.ok) {
            if (r.exists && r.aftersale) {
              asState.ticket = r.aftersale; asState.lkNo = no; asState.lkEmail = email; asState.mode = 'detail';
              renderAftersale();
              toast('该订单已发起过售后，已为你打开售后进度');
              return;
            }
            if ($('#asErr')) $('#asErr').textContent = r.error || '提交失败'; else toast(r.error || '提交失败');
            return;
          }
          asState.ticket = r.aftersale;
          asState.lkNo = no; asState.lkEmail = email;
          asState.no = ''; asState.alipay = ''; asState.alipayName = ''; asState.msg = ''; asState.imgs = [];
          asState.mode = 'detail';
          renderAftersale();
          toast('售后单已提交，请等待店主回复');
        });
      }
    });
  }
  function lookupAftersale(btn, silent) {
    syncAsForm();
    var no = (asState.lkNo || (asState.ticket && asState.ticket.no) || '').replace(/\D/g, '');
    var email = (asState.lkEmail || savedEmail()).trim();
    var err = $('#asErr');
    if (no.length !== 12) { if (err) err.textContent = '请填写正确的 12 位数字订单号'; if ($('#asLkNo')) $('#asLkNo').focus(); return; }
    if (!emailOk(email)) { if (err) err.textContent = '请填写正确的下单邮箱'; if ($('#asLkEmail')) $('#asLkEmail').focus(); return; }
    if (err) err.textContent = '';
    try { localStorage.setItem('shopEmail', email); } catch (e) {}
    if (btn) busy(btn, true, '查询中…');
    api('aftersale/detail', { no: no, email: email }).then(function (r) {
      if (btn) busy(btn, false);
      if (!r.ok) { if (err) err.textContent = r.error; else toast(r.error); return; }
      asState.ticket = r.aftersale; asState.lkNo = no; asState.lkEmail = email; asState.mode = 'detail';
      renderAftersale();
      if (silent) toast('已刷新最新回复');
    });
  }
  function replyAftersale(btn) {
    syncAsForm();
    var t = asState.ticket; if (!t) return;
    var msg = asState.replyMsg.trim(), err = $('#asErr');
    if (!msg && !asState.replyImgs.length) { if (err) err.textContent = '请输入留言内容或添加截图'; if ($('#asReplyMsg')) $('#asReplyMsg').focus(); return; }
    if (err) err.textContent = '';
    busy(btn, true, '发送中…');
    api('aftersale/reply', { no: t.no, email: asState.lkEmail || savedEmail(), message: msg, images: asState.replyImgs }).then(function (r) {
      busy(btn, false);
      if (!r.ok) { if (err) err.textContent = r.error; else toast(r.error); return; }
      asState.ticket = r.aftersale; asState.replyMsg = ''; asState.replyImgs = [];
      renderAftersale();
      toast('留言已发送');
    });
  }
  function ordersViewHtml() {
    return '<div class="vwrap narrow">' +
      '<h2 class="v-title">' + ICON.orders + '查订单</h2>' +
      '<p class="v-sub">输入下单时填写的邮箱，查看你的订单和处理进度</p>' +
      '<div class="v-card">' +
        '<div class="lk-row" style="margin-top:0"><input class="co-input" id="lkEmail" type="email" inputmode="email" autocomplete="email" maxlength="120" placeholder="example@qq.com" value="' + esc(savedEmail()) + '">' +
          '<button class="btn primary lk-btn" data-act="lookup">查询</button></div>' +
        '<div id="lkResult"></div>' +
      '</div>' +
      '<p class="v-tip">找不到订单？请确认邮箱和下单时填的一样；有问题可以点顶部「联系我」。</p>' +
    '</div>';
  }

  function docMeta(d) { return (d.type === 'md' ? 'Markdown 文档' : 'Word 文档') + (d.updated ? ' · 更新于 ' + esc(d.updated) : ''); }
  function docsViewHtml() {
    var d = docId ? DOCS.filter(function (x) { return x.id === docId; })[0] : (DOCS.length === 1 ? DOCS[0] : null);
    if (d) {
      return '<div class="vwrap">' +
        (DOCS.length > 1 ? '<div class="doc-top"><button class="doc-back" data-act="docsHome">‹ 全部文档</button></div>' : '') +
        '<div class="v-card"><h1 class="doc-h">' + esc(d.title) + '</h1><p class="doc-meta">' + docMeta(d) + '</p>' +
          '<div class="doc-body" id="docBody"><p class="doc-loading">正在加载文档…</p></div></div>' +
      '</div>';
    }
    if (docId) return '<div class="vwrap narrow"><p class="v-empty">这篇文档不存在或已被删除。<br><br><button class="mini" data-act="docsHome">查看全部文档</button></p></div>';
    return '<div class="vwrap narrow">' +
      '<h2 class="v-title">' + ICON.docs + '帮助文档</h2>' +
      '<p class="v-sub">购买后怎么使用、常见问题，都在这里</p>' +
      DOCS.map(function (x) {
        return '<button class="doc-item" data-doc="' + esc(x.id) + '"><span class="doc-ic' + (x.type === 'md' ? ' md' : '') + '">' + (x.type === 'md' ? 'MD' : 'W') + '</span>' +
          '<span class="doc-tx"><b>' + esc(x.title) + '</b><small>' + docMeta(x) + '</small></span>' + SVG_CHEV + '</button>';
      }).join('') +
    '</div>';
  }
  // 文档正文存在 docs/<id>.js 里（用 <script> 加载：本地双击打开和发布到网上都能用），显示前再过滤一遍
  function loadDoc() {
    var box = $('#docBody'); if (!box) return;
    var d = DOCS.filter(function (x) { return x.id === (docId || (DOCS.length === 1 ? DOCS[0].id : '')); })[0]; if (!d) return;
    var show = function () {
      var rec = window.SHOP_DOC && window.SHOP_DOC[d.id];
      if (!rec || !window.ShopExtras) { box.innerHTML = '<p class="doc-loading">文档加载失败，请刷新页面重试</p>'; return; }
      box.innerHTML = window.ShopExtras.sanitizeHtml(rec.html);
      // 文档开头的大标题和页面标题一样时去掉一个，免得重复
      var first = box.firstElementChild;
      if (first && /^H[1-3]$/.test(first.tagName) && first.textContent.trim() === String(d.title).trim()) box.removeChild(first);
    };
    if (window.SHOP_DOC && window.SHOP_DOC[d.id]) return show();
    var s = doc.createElement('script');
    s.src = d.file + '?v=' + encodeURIComponent(d.rev || d.updated || '');
    s.onload = show; s.onerror = show;
    doc.body.appendChild(s);
  }

  // 动态验证码：密钥只存在这个页面的内存里，不上传、不保存，关掉页面就没了
  var otp = { input: '', cfg: null, step: -1, timer: null };
  function totpViewHtml() {
    return '<div class="vwrap narrow">' +
      '<h2 class="v-title">' + ICON['2fa'] + '动态验证码</h2>' +
      '<p class="v-sub">粘贴账号的 2FA 密钥，自动生成登录用的验证码（每 30 秒更新一次），不用离开本站</p>' +
      '<div class="v-card">' +
        '<textarea class="co-input otp-input" id="otpKey" rows="2" placeholder="粘贴 2FA 密钥，例如：JBSW Y3DP EHPK 3PXP&#10;也可以粘贴 otpauth:// 开头的链接" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">' + esc(otp.input) + '</textarea>' +
        '<p class="co-err" id="otpErr"></p>' +
        '<div class="otp-card" id="otpCard" hidden>' +
          '<div class="otp-label" id="otpLabel"></div>' +
          '<div class="otp-code" id="otpCode" data-act="otpCopy" title="点击复制">------</div>' +
          '<div class="otp-bar" id="otpBarBox"><i id="otpBar"></i></div>' +
          '<div class="otp-meta"><span id="otpLeft"></span><span id="otpNext"></span></div>' +
          '<button class="btn primary otp-copy" data-act="otpCopy">复制验证码</button>' +
        '</div>' +
      '</div>' +
      '<p class="v-tip">' + UI.lock + '<span>验证码直接在你的手机 / 电脑上计算，密钥<b>不会上传到服务器，也不会被保存</b>，关掉页面就清空。<br>' +
        '验证码过期了？等进度条走完会自动换新的；如果一直提示错误，请检查手机 / 电脑的时间是否准确。</span></p>' +
    '</div>';
  }
  function fmtCode(c) { var h = Math.ceil(c.length / 2); return c.slice(0, h) + ' ' + c.slice(h); }
  function otpSet(v) {
    otp.input = v;
    var r = window.ShopExtras ? window.ShopExtras.parseSecret(v) : { error: '验证码组件没加载，请刷新页面' };
    otp.cfg = r.key ? r : null; otp.step = -1;
    var err = $('#otpErr'); if (err) err.textContent = r.error || '';
    var card = $('#otpCard'); if (card) card.hidden = !otp.cfg;
    if (otp.cfg && $('#otpLabel')) $('#otpLabel').textContent = [otp.cfg.issuer, otp.cfg.account].filter(Boolean).join(' · ');
    otpTick();
  }
  function otpTick() {
    var c = otp.cfg; if (!c || view !== '2fa') return;
    var now = Date.now(), step = Math.floor(now / 1000 / c.period), left = c.period - Math.floor(now / 1000) % c.period;
    var soon = left <= 5;
    $('#otpBar').style.width = (left / c.period * 100) + '%';
    $('#otpBarBox').classList.toggle('soon', soon);
    $('#otpCode').classList.toggle('soon', soon);
    $('#otpLeft').textContent = left + ' 秒后更新';
    if (step === otp.step) return;
    otp.step = step;
    window.ShopExtras.totp(c, now).then(function (code) {
      if (otp.cfg !== c || otp.step !== step) return;
      otp.code = code; $('#otpCode').textContent = fmtCode(code);
      return window.ShopExtras.totp(c, now + c.period * 1000);
    }).then(function (next) { if (next && otp.cfg === c && otp.step === step) $('#otpNext').textContent = '下一个 ' + fmtCode(next); })
      .catch(function (e) { $('#otpErr').textContent = e.message || '计算失败'; $('#otpCard').hidden = true; });
  }

  var view = 'shop', viewId = null, docId = null, shopY = 0;
  function showView(v, id) {
    var changed = v !== view || (id || null) !== viewId;
    if (v !== 'shop' && state.sideOpen) setSideOpen(false);
    if (view === 'shop' && v !== 'shop') shopY = window.scrollY;
    view = v; viewId = id || null; docId = v === 'docs' ? viewId : null;
    $('#main').hidden = v !== 'shop';
    var ve = $('#view');
    ve.hidden = v === 'shop';
    ve.classList.toggle('pp-view', v === 'product');
    doc.body.classList.toggle('in-product', v === 'product');
    [].forEach.call(doc.querySelectorAll('.tabs .tab'), function (t) { t.classList.toggle('on', t.getAttribute('data-view') === (v === 'product' ? 'shop' : v)); });
    renderSide();
    renderCrumb();
    clearInterval(otp.timer); otp.timer = null;
    if (v === 'shop') { if (changed) { ve.innerHTML = ''; window.scrollTo(0, shopY); syncScrollUi(); } return; }   // 清空商品页，顺便停掉在播的视频
    if (changed || !ve.innerHTML) {
      var viewTabsBar = v !== 'product' && TABS.length >= 2
        ? '<div class="view-tabs-wrap"><span class="ctrl-label">商店服务</span><span class="ctrl-sep" aria-hidden="true"></span>' + tabsHtml(v) + '</div>'
        : '';
      var body = v === 'product' ? productPageHtml(byId[viewId]) : v === 'orders' ? ordersViewHtml() : v === 'aftersale' ? aftersaleViewHtml() : v === 'docs' ? docsViewHtml() : totpViewHtml();
      ve.innerHTML = viewTabsBar + body;
      ve.classList.remove('view-enter');
      requestAnimationFrame(function () { ve.classList.add('view-enter'); });
      window.scrollTo(0, 0);
      syncScrollUi();
      if (v === 'product') bindGallery();
    }
    if (v === 'docs') loadDoc();
    if (v === '2fa') { otpSet(otp.input); otp.timer = setInterval(otpTick, 1000); }
  }
  $('#view').addEventListener('click', function (e) {
    if (view === 'product') {
      var p = byId[viewId]; if (!p) return;
      var z = e.target.closest('[data-zoom]'); if (z) return zoom(z.getAttribute('data-zoom'));
      var sk = e.target.closest('[data-sku]');
      if (sk) {
        var before = specImg(p);
        if (toggleSku(p, sk)) { $('#dSpec').innerHTML = specBlock(p); if (specImg(p) !== before) { $('#ppGal').innerHTML = galleryHtml(p); bindGallery(); } }
        return;
      }
      var th = e.target.closest('[data-gi]'); if (th) { var gal = $('#gal'); if (gal) gal.scrollTo({ left: +th.getAttribute('data-gi') * gal.clientWidth, behavior: 'smooth' }); return; }
      var pa = e.target.closest('[data-act]'); if (!pa) return;
      var pact = pa.getAttribute('data-act');
      var mm = multiOf(p), li = +pa.getAttribute('data-i');
      if (/^(multi|mlAdd|mlInc|mlDec|mlDel)$/.test(pact)) {
        if (pact === 'multi') mm.on = !mm.on;
        else if (pact === 'mlAdd') {
          if (specMissing(p).length) return;
          var sp = pickOf(p).slice(), key = sp.join('/'), hit = mm.lines.filter(function (l) { return l.spec.join('/') === key; })[0];
          if (hit) hit.qty = Math.min(20, hit.qty + 1); else mm.lines.push({ spec: sp, qty: 1 });
          toast('已加入：' + sp.join(' / '));
        }
        else if (pact === 'mlInc') mm.lines[li].qty = Math.min(20, mm.lines[li].qty + 1);
        else if (pact === 'mlDec') { if (mm.lines[li].qty > 1) mm.lines[li].qty--; else mm.lines.splice(li, 1); }
        else if (pact === 'mlDel') mm.lines.splice(li, 1);
        $('#dSpec').innerHTML = specBlock(p);
        if ($('#buyBtn')) $('#buyBtn').textContent = buyLabel(p);
        return;
      }
      if (pact === 'back') back(location.pathname + location.search);
      else if (pact === 'buy') startCheckout(p);
      else if (pact === 'contact') go('#/contact/' + encodeURIComponent(p.id));
      else if (pact === 'share') copy('【' + p.title + '】' + (p.price ? priceText(p.price) : '') + '\n' + location.href.split('#')[0] + '#/p/' + encodeURIComponent(p.id), '链接已复制，发给好友即可');
      else if (pact === 'cat') { var c = p.category || '其他'; if (catList.indexOf(c) >= 0) { state.cat = c; renderSide(); renderList(); } go(location.pathname + location.search); }
      return;
    }
    var zView = e.target.closest('[data-zoom]'); if (zView) return zoom(zView.getAttribute('data-zoom'));
    var dItem = e.target.closest('[data-doc]'); if (dItem) return go('#/docs/' + encodeURIComponent(dItem.getAttribute('data-doc')));
    var img = e.target.closest('.doc-body img'); if (img) return zoom(img.src);
    var a = e.target.closest('[data-act],[data-copy]'); if (!a) return;
    if (a.hasAttribute('data-copy')) return copy(a.getAttribute('data-copy'), a.getAttribute('data-tip') || '已复制', a);
    var act = a.getAttribute('data-act');
    if (act === 'lookup') doLookup(a);
    else if (act === 'resume') resumePay(a.getAttribute('data-no'));
    else if (act === 'asGoNew') {
      asState.no = a.getAttribute('data-no') || '';
      asState.email = ($('#lkEmail') && $('#lkEmail').value.trim()) || savedEmail();
      asState.mode = 'create';
      go('#/aftersale');
    }
    else if (act === 'asGoView') {
      asState.lkNo = a.getAttribute('data-no') || '';
      asState.lkEmail = ($('#lkEmail') && $('#lkEmail').value.trim()) || savedEmail();
      asState.mode = 'lookup';
      go('#/aftersale');
      lookupAftersale(null, false);
    }
    else if (act === 'asMode') { syncAsForm(); asState.mode = a.getAttribute('data-mode'); renderAftersale(); }
    else if (act === 'asSubmit') submitAftersale(a);
    else if (act === 'asLookup') lookupAftersale(a, false);
    else if (act === 'asRefresh') lookupAftersale(a, true);
    else if (act === 'asReply') replyAftersale(a);
    else if (act === 'asDelImg') { syncAsForm(); asState.imgs.splice(+a.getAttribute('data-i'), 1); renderAftersale(); }
    else if (act === 'asDelReplyImg') { syncAsForm(); asState.replyImgs.splice(+a.getAttribute('data-i'), 1); renderAftersale(); }
    else if (act === 'docsHome') go('#/docs');
    else if (act === 'otpCopy' && otp.code) copy(otp.code, '验证码已复制');
  });
  $('#view').addEventListener('change', function (e) {
    if (e.target.id === 'asFile') pickAsFiles(e.target.files, asState.imgs);
    else if (e.target.id === 'asReplyFile') pickAsFiles(e.target.files, asState.replyImgs);
  });
  $('#view').addEventListener('input', function (e) {
    if (e.target.id === 'otpKey') otpSet(e.target.value);
    else if (e.target.id === 'ppInvite' && view === 'product' && viewId) invites[viewId] = e.target.value.trim();
  });
  $('#view').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.id === 'lkEmail') { e.preventDefault(); doLookup($('[data-act=lookup]')); }
    else if (e.key === 'Enter' && (e.target.id === 'asLkNo' || e.target.id === 'asLkEmail')) { e.preventDefault(); lookupAftersale($('[data-act=asLookup]'), false); }
  });
  function orderSpec(o) {
    var it = o.item || {};
    if (Array.isArray(it.lines) && it.lines.length) return it.lines.map(function (l) { return l.spec.map(function (x) { return x.v; }).join(' / ') + ' × ' + l.qty; }).join('\n');
    return Array.isArray(it.spec) ? it.spec.map(function (x) { return x.v; }).join(' / ') : '';
  }
  // 收货信息：刚下的单显示自己填的完整地址；查单时服务器只给打码的姓名、手机号和省市区
  function shipOf(o) {
    var s = co.sentShip && co.sentNo === o.no ? co.sentShip : o.ship;
    return s ? s.name + '  ' + s.phone + '\n' + regionText(s.region) + (s.addr ? ' ' + s.addr : '（详细地址已隐藏）') : '';
  }
  function orderCard(o) {
    var canAs = S.showAftersale !== false && (o.status === 'pending' || o.status === 'paid' || o.status === 'done');
    return '<div class="oc">' +
      '<div class="oc-top"><span class="oc-no">' + esc(o.no) + '</span><span class="ost ost-' + esc(o.status) + '">' + esc(o.statusText) + '</span></div>' +
      '<div class="oc-title">' + esc(o.item.title) + '</div>' +
      (orderSpec(o) ? '<div class="oc-meta">' + esc(orderSpec(o)) + '</div>' : '') +
      (o.item && o.item.inviteCode ? '<div class="oc-meta">邀请码：' + esc(o.item.inviteCode) + '</div>' : '') +
      (o.ship ? '<div class="oc-meta">收货：' + esc(o.ship.name + ' ' + o.ship.phone + ' · ' + regionText(o.ship.region)) + '</div>' : '') +
      '<div class="oc-meta">' + esc(o.currency + o.total) + ' · ' + esc(o.methodText) + ' · ' + fmtTime(o.createdAt) + '</div>' +
      '<div class="oc-act">' +
        (o.status === 'unpaid' ? '<button class="mini" data-act="resume" data-no="' + esc(o.no) + '">继续付款</button>' : '') +
        '<button class="mini ghost" data-copy="' + esc(o.no) + '" data-tip="订单号已复制">复制订单号</button>' +
        (o.aftersaleStatus
          ? '<button class="mini ghost" data-act="asGoView" data-no="' + esc(o.no) + '">查看售后（' + esc(o.aftersaleStatusText || '已提交') + '）</button>'
          : (canAs ? '<button class="mini ghost" data-act="asGoNew" data-no="' + esc(o.no) + '">申请售后</button>' : '')) +
      '</div></div>';
  }
  function doLookup(btn) {
    var email = $('#lkEmail').value.trim(), box = $('#lkResult');
    if (!emailOk(email)) { box.innerHTML = '<p class="co-err">请填写正确的邮箱地址</p>'; return; }
    try { localStorage.setItem('shopEmail', email); } catch (e) {}
    busy(btn, true, '查询中');
    api('orders/lookup', { email: email }).then(function (r) {
      busy(btn, false);
      if (!r.ok) { box.innerHTML = '<p class="co-err">' + esc(r.error) + '</p>'; return; }
      co.found = r.orders;
      box.innerHTML = r.orders.length
        ? '<p class="lk-count">找到 ' + r.orders.length + ' 个订单</p>' + r.orders.map(orderCard).join('')
        : '<p class="lk-empty">这个邮箱下没有找到订单，请确认邮箱是否填写正确。</p>';
    });
  }
  function resumePay(no) {
    var o = co.found.filter(function (x) { return x.no === no; })[0];
    if (!o) return;
    if (methodsFor(o.total).indexOf(o.method) < 0) return toast('店主暂时关闭了这个支付方式，请联系店主');
    co.order = o;
    showDialog('pay');
  }

  /* ---------- 弹窗的开关 ---------- */
  var dlgPid = null;
  function showDialog(kind, p) {
    var mask = $('#dlgMask');
    $('#dlg').innerHTML = kind === 'notice' ? noticeHtml() : kind === 'contact' ? contactHtml(p) :
      kind === 'checkout' ? checkoutHtml() : kind === 'pay' ? payHtml() : receiptHtml();
    mask.className = 'dlg-mask show' + (kind === 'notice' ? '' : ' sheet');
    dlgKind = kind; dlgPid = p ? p.id : null;
    lockScroll();
  }
  function hideDialog() {
    rg = null;
    $('#dlgMask').classList.remove('show');
    dlgKind = null; dlgPid = null;
    lockScroll();
  }
  function closeDialog() {
    if (dlgKind === 'contact') back(dlgPid ? '#/p/' + encodeURIComponent(dlgPid) : '');
    else hideDialog();
  }
  $('#dlgMask').addEventListener('click', function (e) {
    // 付款页点空白处不关闭，免得误触
    if (e.target.id === 'dlgMask') { if (dlgKind !== 'pay') closeDialog(); return; }
    var pm = e.target.closest('[data-pm]');
    if (pm) {
      co.method = pm.getAttribute('data-pm');
      [].forEach.call(doc.querySelectorAll('.pm'), function (b) { b.classList.toggle('on', b === pm); });
      $('#coErr').textContent = '';
      return;
    }
    // 省市区选择
    if (e.target.closest('[data-rgx]')) return closeRegion();
    var rt = e.target.closest('[data-rgt]'); if (rt && rg) { rg.level = +rt.getAttribute('data-rgt'); renderRegion(); return; }
    var ri = e.target.closest('[data-rgi]'); if (ri && rg) return pickRegion(+ri.getAttribute('data-rgi'));
    // 规格（点放大镜是看大图，不算选择）
    var sk = !e.target.closest('[data-zoom]') && e.target.closest('[data-sku]');
    if (sk && co.p) {
      if (toggleSku(co.p, sk)) { $('#coSpec').innerHTML = specHtml(co.p); $('#coHead').innerHTML = coHeadHtml(co.p); $('#coErr').textContent = ''; }
      return;
    }
    var a = e.target.closest('[data-act],[data-copy],[data-zoom]'); if (!a) return;
    if (a.hasAttribute('data-copy')) return copy(a.getAttribute('data-copy'), a.getAttribute('data-tip') || '已复制', a);
    if (a.hasAttribute('data-zoom')) return zoom(a.getAttribute('data-zoom'));
    var act = a.getAttribute('data-act');
    if (act === 'close') closeDialog();
    else if (act === 'submitOrder') submitOrder(a);
    else if (act === 'region') openRegion();
    else if (act === 'paid') markPaid(a);
    else if (act === 'lookup') doLookup(a);
    else if (act === 'resume') resumePay(a.getAttribute('data-no'));
  });
  $('#dlgMask').addEventListener('input', function (e) {
    if (e.target.id === 'coInvite' && co.p) {
      invites[co.p.id] = e.target.value.trim();
      if ($('#ppInvite')) $('#ppInvite').value = invites[co.p.id];
      if ($('#coErr')) $('#coErr').textContent = '';
    }
  });
  $('#dlgMask').addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    if (e.target.id === 'coInvite') { e.preventDefault(); if ($('#coEmail') && !$('#coEmail').value.trim()) $('#coEmail').focus(); else submitOrder($('[data-act=submitOrder]')); }
    else if (e.target.id === 'coEmail') { e.preventDefault(); submitOrder($('[data-act=submitOrder]')); }
    else if (e.target.id === 'lkEmail') { e.preventDefault(); doLookup($('[data-act=lookup]')); }
  });

  /* ---------- 路由（支持手机返回键、分享单个商品链接） ---------- */
  function go(hash) { history.pushState({ app: 1 }, '', hash); route(); }
  function back(fallback) {
    if (history.state && history.state.app) history.back();
    else { history.replaceState(null, '', fallback || (location.pathname + location.search)); route(); }
  }
  function dec(s) { try { return decodeURIComponent(s); } catch (e) { return s; } }
  function route() {
    var h = location.hash, m, pid = null, contact = false;
    if ((m = h.match(/^#\/p\/([^/]+)$/))) pid = dec(m[1]);
    else if ((m = h.match(/^#\/contact(?:\/([^/]+))?$/))) { contact = true; pid = m[1] ? dec(m[1]) : null; }
    // 商品页 / 导航栏的页面；「联系我」弹窗盖在当前页面上，不切换页面
    if (pid && byId[pid] && (!contact || view !== 'product' || viewId !== pid)) showView('product', pid);
    else if ((m = h.match(/^#\/docs(?:\/([^/]+))?\/?$/)) && DOCS.length) showView('docs', m[1] ? dec(m[1]) : null);
    else if (/^#\/orders\/?$/.test(h) && payOn) showView('orders');
    else if (/^#\/aftersale\/?$/.test(h) && S.showAftersale !== false) showView('aftersale');
    else if (/^#\/2fa\/?$/.test(h) && S.showTotp !== false) showView('2fa');
    else if (!contact) showView('shop');
    var p = pid && byId[pid];
    if (contact) { if (dlgKind !== 'contact' || dlgPid !== (p ? p.id : null)) showDialog('contact', p); }
    else if (dlgKind === 'contact') hideDialog();
  }
  window.addEventListener('popstate', route);
  window.addEventListener('hashchange', route);

  /* ---------- 看大图、复制、提示 ---------- */
  function zoom(src) { var v = $('#viewer'); $('img', v).src = src; v.classList.add('show'); }
  $('#viewer').addEventListener('click', function () { this.classList.remove('show'); });

  /* ---------- 二次核对弹窗（下单邮箱核对 / 售后支付宝账户与实名核对） ---------- */
  var cfmCb = null;
  function openConfirm(opts) {
    cfmCb = opts;
    $('#cfmDlg').innerHTML =
      '<div class="cfm-hd">' + esc(opts.title || '请确认信息') + '</div>' +
      '<p class="cfm-p">' + esc(opts.prompt || '') + '</p>' +
      '<div class="cfm-box">' + (opts.valueHtml || '') + '</div>' +
      (opts.tip ? '<p class="cfm-tip' + (opts.warnTip ? ' warn' : '') + '">' + esc(opts.tip) + '</p>' : '') +
      '<div class="cfm-foot">' +
        '<button type="button" class="btn" data-cfm="cancel">' + esc(opts.cancelText || '返回修改') + '</button>' +
        '<button type="button" class="btn primary" data-cfm="ok">' + esc(opts.okText || '确认无误') + '</button>' +
      '</div>';
    $('#cfmMask').classList.add('show');
    lockScroll();
    var okBtn = $('#cfmDlg [data-cfm="ok"]');
    if (okBtn) okBtn.focus();
  }
  function closeConfirm(confirmed) {
    var cb = cfmCb;
    cfmCb = null;
    $('#cfmMask').classList.remove('show');
    lockScroll();
    if (!cb) return;
    if (confirmed) { if (cb.onOk) cb.onOk(); }
    else if (cb.onCancel) cb.onCancel();
  }
  $('#cfmMask').addEventListener('click', function (e) {
    if (e.target.id === 'cfmMask') return closeConfirm(false);
    var b = e.target.closest('[data-cfm]');
    if (b) closeConfirm(b.getAttribute('data-cfm') === 'ok');
  });

  function lockScroll() {
    root.classList.toggle('lock', !!(dlgKind || cfmCb || state.sideOpen));
  }

  var toastTimer;
  function toast(t) {
    var el = $('#toast'); el.textContent = t; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }
  function copy(text, tip, btn) {
    function flashBtn() {
      if (!btn || !btn.classList || !btn.classList.contains('mini')) return;
      if (!btn._origHtml) btn._origHtml = btn.innerHTML;
      btn.classList.add('copied');
      btn.innerHTML = UI.check + '<span>已复制</span>';
      clearTimeout(btn._cpTimer);
      btn._cpTimer = setTimeout(function () {
        btn.classList.remove('copied');
        if (btn._origHtml) btn.innerHTML = btn._origHtml;
      }, 1400);
    }
    function fallback() {
      var ta = doc.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      doc.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
      var ok = false; try { ok = doc.execCommand('copy'); } catch (e) {}
      doc.body.removeChild(ta); return ok;
    }
    var done = function (ok) { toast(ok ? tip : '复制失败，请长按文字手动复制'); if (ok) flashBtn(); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallback()); });
    else done(fallback());
  }

  doc.addEventListener('keydown', function (e) {
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && view === 'shop' && !dlgKind && !cfmCb && !state.sideOpen) {
      var tag = (e.target && e.target.tagName) || '';
      if (!/INPUT|TEXTAREA|SELECT/.test(tag) && !(e.target && e.target.isContentEditable)) {
        e.preventDefault();
        $('#q').focus();
        return;
      }
    }
    if (e.key !== 'Escape') return;
    if ($('#viewer').classList.contains('show')) $('#viewer').classList.remove('show');
    else if (cfmCb) closeConfirm(false);
    else if (dlgKind) closeDialog();
    else if (state.sideOpen) setSideOpen(false);
    else if (view === 'product') back(location.pathname + location.search);
  });

  // 图片加载失败时换成占位图，不留破图标
  doc.addEventListener('error', function (e) {
    var t = e.target;
    if (!t || t.tagName !== 'IMG' || t.closest('#viewer')) return;
    var pid = t.getAttribute('data-pid'), kind = t.getAttribute('data-kind');
    if (pid && byId[pid]) { var d = doc.createElement('div'); d.innerHTML = ph(byId[pid], !t.closest('.thumb')); t.parentNode.replaceChild(d.firstChild, t); }
    else if (kind === 'block') t.outerHTML = '<div class="b-broken">图片加载失败</div>';
    else if (kind === 'logo') t.parentNode.textContent = '🛍️';
    else t.style.display = 'none';
  }, true);

  /* ---------- 启动 ---------- */
  renderSide();
  renderList();
  route();
  if (hasNotice && S.noticePopup !== false && !dlgKind) showDialog('notice');
})();
