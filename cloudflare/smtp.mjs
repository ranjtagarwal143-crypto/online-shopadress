// Cloudflare Workers 原生 SMTP 发信（基于 cloudflare:sockets，支持 465 SSL 与 587 STARTTLS）
import { Buffer } from 'node:buffer';

const b64 = s => Buffer.from(String(s || ''), 'utf8').toString('base64');
const mimeWord = s => `=?UTF-8?B?${b64(s)}?=`;
const cleanAddr = s => String(s || '').replace(/[\r\n<>]/g, '').trim();

export async function sendSmtpMail({ host, port = 465, user, pass, fromName = '小店订单提醒', to, subject, text }) {
  const { connect } = await import('cloudflare:sockets');
  const p = Number(port || 465);
  const useImplicitTls = p === 465;
  let socket = connect(
    { hostname: String(host).trim(), port: p },
    { secureTransport: useImplicitTls ? 'on' : 'starttls', allowHalfOpen: false }
  );

  const enc = new TextEncoder();
  const dec = new TextDecoder();
  let reader = socket.readable.getReader();
  let writer = socket.writable.getWriter();
  let buf = '';

  async function readReply() {
    while (true) {
      // SMTP 多行响应以 "250-..." 延续，以 "250 ..."（第 4 个字符为空格）结束
      const lines = buf.split('\r\n');
      for (let i = 0; i < lines.length - 1; i++) {
        const ln = lines[i];
        if (/^\d{3} /.test(ln) || /^\d{3}$/.test(ln)) {
          const consumed = lines.slice(0, i + 1).join('\r\n');
          buf = lines.slice(i + 1).join('\r\n');
          const code = Number(ln.slice(0, 3));
          return { code, text: consumed };
        }
      }
      const { value, done } = await reader.read();
      if (done) throw new Error('SMTP 连接意外断开：' + (buf || '无响应'));
      buf += dec.decode(value, { stream: true });
    }
  }

  async function cmd(line, expectPrefix = [2, 3]) {
    await writer.write(enc.encode(line + '\r\n'));
    const r = await readReply();
    if (!expectPrefix.includes(Math.floor(r.code / 100))) {
      throw new Error(`SMTP 错误 (${r.code}): ${r.text}`);
    }
    return r;
  }

  const run = async () => {
    const greet = await readReply();
    if (Math.floor(greet.code / 100) !== 2) throw new Error('SMTP 握手失败：' + greet.text);
    await cmd('EHLO cloudflare-worker', [2]);

    if (!useImplicitTls) {
      await cmd('STARTTLS', [2]);
      reader.releaseLock();
      writer.releaseLock();
      socket = socket.startTls();
      reader = socket.readable.getReader();
      writer = socket.writable.getWriter();
      buf = '';
      await cmd('EHLO cloudflare-worker', [2]);
    }

    await cmd('AUTH LOGIN', [3]);
    await cmd(b64(user), [3]);
    await cmd(b64(pass), [2]);

    const fromAddr = cleanAddr(user);
    const toAddr = cleanAddr(to);
    await cmd(`MAIL FROM:<${fromAddr}>`, [2]);
    await cmd(`RCPT TO:<${toAddr}>`, [2]);
    await cmd('DATA', [3]);

    const bodyB64 = (b64(String(text || '').replace(/\r?\n/g, '\r\n')).match(/.{1,76}/g) || ['']).join('\r\n');
    const msgId = `<${Date.now()}.${Math.random().toString(36).slice(2, 10)}@${fromAddr.split('@')[1] || 'local'}>`;
    const mime = [
      `From: ${mimeWord(fromName)} <${fromAddr}>`,
      `To: <${toAddr}>`,
      `Subject: ${mimeWord(subject || '')}`,
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: ${msgId}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      bodyB64,
      '.'
    ].join('\r\n');

    await cmd(mime, [2]);
    try { await writer.write(enc.encode('QUIT\r\n')); } catch (e) { /* 忽略关闭时的写入异常 */ }
  };

  let timer;
  try {
    await Promise.race([
      run(),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('SMTP 发信超时（15 秒）')), 15000); })
    ]);
  } finally {
    clearTimeout(timer);
    try { reader.releaseLock(); } catch (e) {}
    try { writer.releaseLock(); } catch (e) {}
    try { await socket.close(); } catch (e) {}
  }
}
