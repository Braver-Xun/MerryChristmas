import http from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openCards, maxPhotos, maxPhotoBytes } from './cards.mjs';
import { cloudbaseConnection } from './cloudbase.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const types = {
  '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.js':'text/javascript; charset=utf-8', '.svg':'image/svg+xml',
  '.webp':'image/webp', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.png':'image/png',
  '.txt':'text/plain; charset=utf-8'
};
// Base64 adds four characters per three bytes, plus the names and letter.
const maxBody = maxPhotos * 4 * Math.ceil(maxPhotoBytes / 3) + 24 * 1024;
const fail = (status, message) => Object.assign(new Error(message), {status});

function bearer(req) {
  const match = /^Bearer ([^\s]{1,256})$/i.exec(req.headers.authorization || '');
  if (!match) throw fail(401, '需要有效的制作链接或店主口令。');
  return match[1];
}

async function payload(req) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw fail(415, '请使用制作页提交贺卡。');
  }
  if (Number(req.headers['content-length']) > maxBody) throw fail(413, '照片总大小超过限制。');
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBody) throw fail(413, '照片总大小超过限制。');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw fail(400, '未能读取贺卡内容，请重新发布。'); }
}

function json(res, status, value) {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(value));
}

function fileFor(path) {
  if (path === '/') return join(root, 'dist', 'index.html');
  if (path === '/make') return join(root, 'studio', 'editor.html');
  if (path === '/seller') return join(root, 'studio', 'seller.html');
  if (path === '/video-codec-license.txt') return join(root, 'dist', 'video-codec-license.txt');
  if (/^\/studio\/(?:editor|seller)\.(?:js|css)$/.test(path)) return join(root, path.slice(1));
  if (/^\/[a-z][a-z0-9-]*\.(?:css|js|html)$/.test(path) ||
      /^\/assets\/(?:[\w-]+\/)*[\w-]+\.(?:svg|webp|jpe?g|png)$/.test(path)) {
    return join(root, 'dist', path.slice(1));
  }
}

export function cardServer({cards, adminToken, publicOrigin}) {
  const hash = value => createHash('sha256').update(value).digest();
  const adminHash = hash(adminToken);
  const origin = publicOrigin ? new URL(publicOrigin).origin : null;
  return http.createServer({requestTimeout:45000, headersTimeout:15000}, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Content-Security-Policy', "frame-ancestors 'self'; object-src 'none'; base-uri 'none'");
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    try {
      const path = new URL(req.url, 'http://local.invalid').pathname;
      const method = req.method;
      if (!['GET','HEAD'].includes(method) && req.headers.origin) {
        let allowed = false;
        try {
          const source = new URL(req.headers.origin);
          allowed = origin ? source.origin === origin : source.host === req.headers.host;
        } catch { /* Invalid origin. */ }
        if (!allowed) throw fail(403, '请从本店的制作页操作。');
      }
      if (path === '/api/orders' && method === 'POST') {
        if (!timingSafeEqual(adminHash, hash(bearer(req)))) throw fail(401, '店主口令不正确。');
        const {editToken} = await cards.issue();
        return json(res, 201, {editToken, editPath:'/make#key=' + editToken});
      }
      if (path === '/api/editor') {
        const key = bearer(req);
        if (method === 'GET') return json(res, 200, await cards.getEdit(key));
        if (method === 'PUT') {
          const current = await cards.getEdit(key);
          if (!current.editable) throw fail(403, '这张贺卡已停止编辑。');
          return json(res, 200, await cards.publish(key, await payload(req)));
        }
        if (method === 'DELETE') {
          await cards.revoke(key);
          return json(res, 200, {revoked:true});
        }
      }
      const view = /^\/api\/cards\/([\w-]{1,128})(?:\/photos\/([\w-]{1,128}))?$/.exec(path);
      if (view && method === 'GET') {
        if (!view[2]) return json(res, 200, await cards.getView(view[1]));
        const image = await cards.photo(view[1], view[2]);
        res.writeHead(200, {'Content-Type':'image/jpeg','Content-Length':image.length});
        return res.end(image);
      }
      if (path === '/health' && method === 'GET') return json(res, 200, {ok:true});
      if (path.startsWith('/api/')) throw fail(404, '此接口不存在。');
      if (!['GET','HEAD'].includes(method)) throw fail(405, '不支持此操作。');
      const file = fileFor(path);
      if (!file) throw fail(404, '找不到这个页面。');
      const bytes = await readFile(file);
      res.writeHead(200, {'Content-Type':types[extname(file)],'Content-Length':bytes.length});
      res.end(method === 'HEAD' ? undefined : bytes);
    } catch (error) {
      const status = error.code === 'ENOENT' ? 404 :
        (Number.isInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 500);
      if (status >= 500) console.error('Card request failed', error.code || error.name);
      json(res, status, {error:status >= 500 ? '暂时无法处理，请稍后重试。' : error.code === 'ENOENT' ? '找不到这个页面。' : error.message});
    }
  });
}

export async function start(env = process.env) {
  const adminToken = env.NOEL_ADMIN_TOKEN;
  if (!adminToken || adminToken.length < 24 || adminToken.length > 256 || /\s/.test(adminToken)) {
    throw new Error('请设置 24 到 256 个非空白字符的 NOEL_ADMIN_TOKEN。');
  }
  const cloudbase = env.DATABASE_URL || env.NOEL_DATA_DIR ? null : cloudbaseConnection(env);
  if (env.NODE_ENV === 'production' && !env.DATABASE_URL && !env.NOEL_DATA_DIR && !cloudbase) {
    throw new Error('请在云托管环境变量中开启「API Key 设置」，选择本环境的服务端 API Key，并填写 NOEL_CLOUDBASE_ENV_ID。也可使用 DATABASE_URL 或挂载持久磁盘后的 NOEL_DATA_DIR。');
  }
  const cards = await openCards({dataDir:env.NOEL_DATA_DIR || join(root, '.local'), databaseUrl:env.DATABASE_URL, cloudbase});
  const server = cardServer({cards, adminToken, publicOrigin:env.PUBLIC_ORIGIN});
  try {
    await cards.cleanup();
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(Number(env.PORT || 4183), env.HOST || '127.0.0.1', resolve);
    });
  } catch (error) { await cards.close(); throw error; }
  // Read access checks the exact deadline. This sweep also removes expired content nobody revisits.
  const sweep = setInterval(() => cards.cleanup().catch(() => console.error('Card cleanup failed')), 3600000);
  sweep.unref();
  async function stop() {
    clearInterval(sweep);
    await new Promise(resolve => server.close(resolve));
    await cards.close();
  }
  return {server, stop};
}

if (import.meta.main) {
  start().then(({server, stop}) => {
    console.log('Noël Post is listening on port', server.address().port);
    process.once('SIGTERM', stop); process.once('SIGINT', stop);
  }).catch(error => { console.error('启动失败', error.code || error.message); process.exitCode = 1; });
}
