import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from './server.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dataDir = resolve(process.env.NOEL_DATA_DIR || join(root, '.local'));
await mkdir(dataDir, {recursive:true, mode:0o700});
const keyFile = join(dataDir, 'shop-key.txt');
try { await writeFile(keyFile, randomBytes(32).toString('base64url'), {flag:'wx', mode:0o600}); }
catch (error) { if (error.code !== 'EEXIST') throw error; }
const port = Number(process.env.PORT || 4183);
const adminToken = (await readFile(keyFile, 'utf8')).trim();
const localUrl = 'http://127.0.0.1:' + port;
try {
  const {stop} = await start({NOEL_ADMIN_TOKEN:adminToken, NOEL_DATA_DIR:dataDir,
    HOST:'127.0.0.1', PORT:port, PUBLIC_ORIGIN:localUrl});
  console.log('本机店主工作台：' + localUrl + '/seller');
  console.log('本机店主口令文件：' + keyFile);
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
} catch (error) {
  if (error.code === 'EADDRINUSE') console.error('此端口已在使用。若贺卡已启动，请打开 ' + localUrl + '/seller');
  else console.error('启动失败', error.code || error.message);
  process.exitCode = 1;
}
