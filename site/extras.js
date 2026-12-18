/* 商品展示站 —— 小工具：动态验证码（TOTP / 2FA）+ 教程文档的安全过滤。
   网站（app.js）和商品编辑器都会用到，一般不需要改这个文件。 */
(function (root) {
  'use strict';

  /* ---------- 动态验证码（RFC 6238 TOTP），全部在浏览器里算，密钥不会发到任何服务器 ---------- */
  var B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  function base32Decode(s) {
    s = String(s || '').toUpperCase().replace(/[\s-]/g, '').replace(/=+$/, '');
    if (!s || /[^A-Z2-7]/.test(s)) return null;
    var bits = 0, val = 0, out = [];
    for (var i = 0; i < s.length; i++) {
      val = (val << 5) | B32.indexOf(s[i]); bits += 5;
      if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; }
    }
    return out.length ? new Uint8Array(out) : null;
  }
  // 支持直接粘贴密钥（JBSW Y3DP EHPK 3PXP），也支持 otpauth://totp/...?secret=... 链接
  function parseSecret(input) {
    var raw = String(input || '').trim();
    if (!raw) return { error: '' };
    var cfg = { digits: 6, period: 30, algo: 'SHA-1', issuer: '', account: '' }, secret = raw;
    if (/^otpauth:\/\//i.test(raw)) {
      // otpauth://totp/发行方:账号?secret=XXX&issuer=...&digits=6&period=30&algorithm=SHA1（自己拆，不依赖各浏览器对 URL 的解析差异）
      var rest = raw.replace(/^otpauth:\/\//i, ''), qi = rest.indexOf('?');
      var path = qi >= 0 ? rest.slice(0, qi) : rest, q = {};
      (qi >= 0 ? rest.slice(qi + 1) : '').split('&').forEach(function (kv) {
        var i = kv.indexOf('='); if (i < 0) return;
        try { q[kv.slice(0, i).toLowerCase()] = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' ')); } catch (e) { /* 忽略坏参数 */ }
      });
      var slash = path.indexOf('/'), type = (slash >= 0 ? path.slice(0, slash) : path).toLowerCase();
      if (type !== 'totp') return { error: type === 'hotp' ? '只支持基于时间的验证码（TOTP），这个链接是计数器类型（HOTP）' : '这个 otpauth 链接格式不对' };
      var label = slash >= 0 ? path.slice(slash + 1) : '';
      try { label = decodeURIComponent(label); } catch (e) { /* 用原文 */ }
      var parts = label.split(':');
      secret = q.secret || '';
      cfg.account = (parts.length > 1 ? parts.slice(1).join(':') : label).trim();
      cfg.issuer = (q.issuer || (parts.length > 1 ? parts[0] : '')).trim();
      var d = parseInt(q.digits, 10); if (d >= 6 && d <= 8) cfg.digits = d;
      var p = parseInt(q.period, 10); if (p >= 10 && p <= 300) cfg.period = p;
      var a = String(q.algorithm || '').toUpperCase().replace('-', '');
      if (a === 'SHA256') cfg.algo = 'SHA-256'; else if (a === 'SHA512') cfg.algo = 'SHA-512';
    }
    var key = base32Decode(secret);
    if (!key) return { error: '密钥格式不对：应该是由字母 A-Z 和数字 2-7 组成的一串字符（空格不影响）' };
    if (key.length < 8) return { error: '密钥太短了，请确认复制完整' };
    cfg.key = key;
    return cfg;
  }
  // 返回 Promise<'123456'>；timeMs 不传就用当前时间
  function totp(cfg, timeMs) {
    var subtle = root.crypto && root.crypto.subtle;
    if (!subtle) return Promise.reject(new Error('当前浏览器不支持计算验证码（需要 https 网址）'));
    var counter = Math.floor((timeMs == null ? Date.now() : timeMs) / 1000 / cfg.period);
    var msg = new Uint8Array(8), hi = Math.floor(counter / 4294967296), lo = counter >>> 0;
    for (var i = 3; i >= 0; i--) { msg[i] = hi & 255; hi = Math.floor(hi / 256); msg[i + 4] = lo & 255; lo = lo >>> 8; }
    return subtle.importKey('raw', cfg.key, { name: 'HMAC', hash: cfg.algo }, false, ['sign'])
      .then(function (k) { return subtle.sign('HMAC', k, msg); })
      .then(function (sig) {
        var h = new Uint8Array(sig), off = h[h.length - 1] & 15;
        var bin = ((h[off] & 127) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
        var code = String(bin % Math.pow(10, cfg.digits));
        while (code.length < cfg.digits) code = '0' + code;
        return code;
      });
  }

  /* ---------- 教程文档：只保留安全的排版标签，去掉脚本、事件、样式等 ---------- */
  var KEEP = {}, DROP = {};
  ('p br hr h1 h2 h3 h4 h5 h6 strong b em i u s del ins mark sub sup small code pre kbd blockquote ' +
   'ul ol li dl dt dd a img table thead tbody tfoot tr th td caption colgroup col span div figure figcaption details summary')
    .split(' ').forEach(function (t) { KEEP[t] = 1; });
  ('script style iframe frame frameset object embed applet form input button textarea select option ' +
   'noscript template svg math link meta base audio video source track canvas title head')
    .split(' ').forEach(function (t) { DROP[t] = 1; });
  var ATTRS = {
    a: { href: 1, title: 1 }, img: { src: 1, alt: 1, title: 1, width: 1, height: 1 },
    th: { colspan: 1, rowspan: 1, align: 1 }, td: { colspan: 1, rowspan: 1, align: 1 },
    ol: { start: 1, type: 1 }, li: { value: 1 }, col: { span: 1 }, colgroup: { span: 1 }, details: { open: 1 }
  };
  // 允许的排版样式（文字颜色、背景高亮、字号、粗细、斜体、下划线 / 删除线、对齐），其余样式一律去掉
  var STYLE_TAGS = {};
  'span mark p div h1 h2 h3 h4 h5 h6 li strong b em i u s del a td th blockquote'.split(' ').forEach(function (t) { STYLE_TAGS[t] = 1; });
  function isColor(v) {
    return /^#[0-9a-f]{3,8}$/i.test(v) || /^rgba?\(\s*[\d.]+%?\s*,\s*[\d.]+%?\s*,\s*[\d.]+%?\s*(,\s*[\d.]+%?\s*)?\)$/i.test(v) || /^[a-z]{3,20}$/i.test(v);
  }
  function inRange(v, unit, lo, hi) { var n = parseFloat(v); return v.slice(-unit.length) === unit && n >= lo && n <= hi; }
  var CSS_OK = {
    'color': isColor, 'background-color': isColor,
    'font-size': function (v) {
      return /^(xx-small|x-small|small|medium|large|x-large|xx-large|xxx-large|smaller|larger)$/.test(v) ||
        (/^\d+(\.\d+)?px$/.test(v) && inRange(v, 'px', 9, 64)) || (/^\d+(\.\d+)?(em|rem)$/.test(v) && (inRange(v, 'rem', .6, 4) || inRange(v, 'em', .6, 4)));
    },
    'font-weight': function (v) { return /^(normal|bold|bolder|lighter|[1-9]00)$/.test(v); },
    'font-style': function (v) { return /^(normal|italic)$/.test(v); },
    'text-decoration': function (v) { return /^(none|underline|line-through)( (underline|line-through))*$/.test(v); },
    'text-decoration-line': function (v) { return /^(none|underline|line-through)( (underline|line-through))*$/.test(v); },
    'text-align': function (v) { return /^(left|right|center|justify|start|end)$/.test(v); }
  };
  function cleanStyle(el) {
    var out = [], st = el.style;
    for (var i = 0; i < st.length; i++) {
      var k = st[i], v = String(st.getPropertyValue(k) || '').trim().toLowerCase();
      if (CSS_OK[k] && v && v.length < 60 && CSS_OK[k](v)) out.push(k + ': ' + v);
    }
    return out.join('; ');
  }
  function safeUrl(u, isSrc) {
    var s = String(u || '').replace(/[\u0000- \u007f]/g, '').toLowerCase();
    if (/^https?:/.test(s)) return true;
    if (isSrc) return /^data:image\/(png|jpe?g|gif|webp);/.test(s) || !/^[a-z][a-z0-9+.-]*:/.test(s);
    if (/^(mailto|tel):/.test(s)) return true;
    return !/^[a-z][a-z0-9+.-]*:/.test(s);       // 相对地址、#锚点
  }
  function clean(node) {
    Array.prototype.slice.call(node.childNodes).forEach(function (n) {
      if (n.nodeType === 3) return;                                   // 文字
      if (n.nodeType !== 1) { node.removeChild(n); return; }          // 注释等
      var tag = n.nodeName.toLowerCase();
      if (DROP[tag]) { node.removeChild(n); return; }
      clean(n);
      if (!KEEP[tag]) { while (n.firstChild) node.insertBefore(n.firstChild, n); node.removeChild(n); return; }   // 不认识的标签：去壳留字
      Array.prototype.slice.call(n.attributes).forEach(function (a) {
        var name = a.name.toLowerCase();
        if (name === 'style') {
          var css = STYLE_TAGS[tag] ? cleanStyle(n) : '';
          if (css) n.setAttribute('style', css); else n.removeAttribute('style');
          return;
        }
        var ok = !!(ATTRS[tag] && ATTRS[tag][name]) || (name === 'class' && (tag === 'code' || tag === 'pre') && /^language-[\w-]+$/.test(a.value));
        if (ok && (name === 'href' || name === 'src')) ok = safeUrl(a.value, name === 'src');
        if (!ok) n.removeAttribute(a.name);
      });
      if (tag === 'a' && /^https?:/i.test(n.getAttribute('href') || '')) { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener noreferrer'); }
      if (tag === 'img') n.setAttribute('loading', 'lazy');
    });
  }
  // 颜色的亮度（0 = 黑，1 = 白）和透明度；认不出来返回 null
  function colorInfo(v) {
    v = String(v || '').trim().toLowerCase();
    var r, g, b, a = 1, m;
    if ((m = v.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)(%?)\s*)?\)$/))) {
      r = +m[1]; g = +m[2]; b = +m[3]; if (m[4] != null) a = m[5] ? m[4] / 100 : +m[4];
    } else if ((m = v.match(/^#([0-9a-f]{3,8})$/))) {
      var h = m[1].length < 6 ? m[1].replace(/./g, '$&$&') : m[1];
      r = parseInt(h.slice(0, 2), 16); g = parseInt(h.slice(2, 4), 16); b = parseInt(h.slice(4, 6), 16); if (h.length === 8) a = parseInt(h.slice(6, 8), 16) / 255;
    } else if (v === 'black') { r = g = b = 0; } else if (v === 'white') { r = g = b = 255; } else if (v === 'transparent') { r = g = b = 0; a = 0; } else return null;
    var f = function (c) { c /= 255; return c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); };
    return { l: .2126 * f(r) + .7152 * f(g) + .0722 * f(b), a: a };
  }
  // 兼容从别的网站复制来的颜色：深色 / 透明的底纹去掉（只留浅色高亮），纯白、纯黑的字恢复默认颜色——这样浅色、深色模式下都看得清
  function fixColors(root) {
    Array.prototype.forEach.call(root.querySelectorAll('[style]'), function (el) {
      var bg = colorInfo(el.style.getPropertyValue('background-color')), c = colorInfo(el.style.getPropertyValue('color'));
      if (el.style.getPropertyValue('background-color') && (!bg || bg.a < .35 || bg.l < .45)) el.style.removeProperty('background-color');
      if (c && (c.l > .8 || c.l < .03)) el.style.removeProperty('color');
      if (!el.style.length) el.removeAttribute('style');
    });
  }
  // opts.paste（粘贴进编辑器）：只保留加粗、斜体、下划线、标题、列表、链接，去掉原网站的颜色、底纹、字号、对齐
  // opts.rich（商品详情的富文本）：① 有背景高亮的文字加 class="hl"，深色模式下也用深色字，看得清；② 文字里的网址变成可点的链接
  function sanitizeHtml(html, opts) {
    var d = new DOMParser().parseFromString('<!DOCTYPE html><html><body>' + String(html || '') + '</body></html>', 'text/html');
    clean(d.body);
    if (opts && opts.paste) {
      Array.prototype.forEach.call(d.body.querySelectorAll('[style]'), function (el) {
        ['color', 'background-color', 'font-size', 'text-align'].forEach(function (k) { el.style.removeProperty(k); });
        if (!el.style.length) el.removeAttribute('style');
      });
    }
    fixColors(d.body);
    if (opts && opts.rich) {
      Array.prototype.forEach.call(d.body.querySelectorAll('[style]'), function (el) {
        var bg = el.style.getPropertyValue('background-color');
        if (bg && !/^(transparent|inherit|initial|rgba\([^)]*,\s*0\))$/i.test(bg.trim())) el.setAttribute('class', 'hl');
      });
      var walker = d.createTreeWalker(d.body, 4 /* 文字节点 */), texts = [], t;
      while ((t = walker.nextNode())) if (/https?:\/\//i.test(t.nodeValue) && !(t.parentNode.closest && t.parentNode.closest('a,code,pre'))) texts.push(t);
      texts.forEach(function (node) {
        var frag = d.createDocumentFragment(), parts = node.nodeValue.split(/(https?:\/\/[^\s<>"'，。；）)]+)/i);
        parts.forEach(function (s, i) {
          if (!s) return;
          if (i % 2) { var a = d.createElement('a'); a.href = s; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = s; frag.appendChild(a); }
          else frag.appendChild(d.createTextNode(s));
        });
        node.parentNode.replaceChild(frag, node);
      });
    }
    return d.body.innerHTML;
  }

  root.ShopExtras = { base32Decode: base32Decode, parseSecret: parseSecret, totp: totp, sanitizeHtml: sanitizeHtml };
})(typeof window !== 'undefined' ? window : globalThis);
