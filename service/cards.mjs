import { createHash, randomBytes } from 'node:crypto';
import jpeg from 'jpeg-js';
import { openStore } from './store.mjs';
import { openCloudbaseRpc } from './cloudbase.mjs';

const themes = new Set(['midnight','rose','sage','cherry','glacier','iris','amber']);
export const maxPhotoBytes = 400 * 1024;
export const maxPhotos = 12;
const day = 86400000;
const token = () => randomBytes(32).toString('base64url');
const digest = text => createHash('sha256').update(text).digest('hex');
const photoId = /^[A-Za-z0-9_-]{22}$/;

function fail(status, message) {
  throw Object.assign(new Error(message), {status});
}
function validToken(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value))
    fail(404, '这个链接无效，请检查是否复制完整。');
  return value;
}
function text(value, max, label) {
  if (typeof value !== 'string' || !value.trim() || [...value.trim()].length > max)
    fail(400, label + '不能为空，最多可填 ' + max + ' 个字。');
  return value.trim();
}
function decodePhoto(encoded) {
  if (typeof encoded !== 'string' || !encoded.length || encoded.length > 4 * Math.ceil(maxPhotoBytes / 3))
    fail(400, '请上传压缩后的 JPEG 照片，每张最多 400 KiB。');
  const content = Buffer.from(encoded, 'base64');
  if (content.length > maxPhotoBytes || content.length < 4 || content.toString('base64') !== encoded ||
      content.readUInt16BE(0) !== 0xffd8 || content.readUInt16BE(content.length-2) !== 0xffd9)
    fail(400, '照片格式无效，请重新选择照片。');
  try {
    jpeg.decode(content, {useTArray:true, tolerantDecoding:false, maxResolutionInMP:4, maxMemoryUsageInMB:80});
  } catch {
    fail(400, '照片无法读取或像素超出限制，请重新选择照片。');
  }
  return content;
}
function submission(input) {
  if (!input || !Number.isSafeInteger(input.revision) || input.revision < 0)
    fail(400, '缺少有效的贺卡版本，请重新打开制作链接。');
  const recipient = text(input.recipient, 40, '收件人');
  const sender = text(input.sender, 40, '署名');
  const message = text(input.message, 1200, '祝福语');
  if (!themes.has(input.theme)) fail(400, '请选择已有的贺卡配色。');
  if (!Array.isArray(input.photos) || input.photos.length < 3 || input.photos.length > maxPhotos)
    fail(400, '请为贺卡选择 3 至 ' + maxPhotos + ' 张照片。');
  const ids = new Set();
  const added = [];
  for (const photo of input.photos) {
    if (!photo || typeof photo !== 'object')
      fail(400, '照片格式无效。');
    let id;
    if (Object.hasOwn(photo, 'id')) {
      id = photo.id;
      if (typeof id !== 'string' || !photoId.test(id) || ids.has(id) || Object.hasOwn(photo, 'data'))
        fail(400, '照片编号无效或重复。');
    } else {
      id = randomBytes(16).toString('base64url');
      added.push({id, content:decodePhoto(photo.data)});
    }
    ids.add(id);
  }
  return {config:{recipient,sender,message,theme:input.theme,photos:[...ids]}, added};
}
function oneYearAfter(timestamp) {
  const end = new Date(timestamp);
  const month = end.getUTCMonth();
  end.setUTCFullYear(end.getUTCFullYear() + 1);
  if (end.getUTCMonth() !== month) end.setUTCDate(0);
  return end.toISOString();
}

function expired(row, time) {
  return row.expires_at !== null && time >= Date.parse(row.expires_at);
}
function assertVisible(row, time) {
  if (!row) fail(404, '未找到这份贺卡。');
  if (row.revoked || expired(row, time)) fail(410, '这份贺卡已撤下或已到期。');
}
function configFor(row) {
  const config = JSON.parse(row.config);
  config.photos = config.photos.map((id, i) => ({
    id, src:'/api/cards/' + row.view_token + '/photos/' + id, alt:'回忆照片 ' + (i+1)
  }));
  return config;
}
function editFor(row, time) {
  const available = !row.revoked && !expired(row, time);
  return {
    revision:row.revision, config:available && row.config ? configFor(row) : null,
    viewToken:available ? row.view_token : null, publishedAt:row.published_at,
    editUntil:row.edit_until, expiresAt:row.expires_at,
    editable:available && (row.edit_until === null || time < Date.parse(row.edit_until)),
    revoked:Boolean(row.revoked)
  };
}

async function cloudCards(connection, now) {
  const rpc = await openCloudbaseRpc(connection);
  const keyFor = editToken => digest(validToken(editToken));
  async function readEdit(key) {
    const row = await rpc('edit', {key});
    if (!row) fail(404, '未找到这张制作单，请核对制作链接。');
    return row;
  }
  return {
    async issue() {
      const editToken = token();
      await rpc('issue', {key:keyFor(editToken)});
      return {editToken};
    },
    async getEdit(editToken) {
      return editFor(await readEdit(keyFor(editToken)), now());
    },
    async publish(editToken, input) {
      const key = keyFor(editToken);
      const {config, added} = submission(input);
      const batch = token();
      // Transfer one compressed photo per request, then publish all changes atomically.
      try {
        for (const {id, content} of added) {
          await rpc('stage', {key, batch, id, content:content.toString('base64')});
        }
        const row = await rpc('publish', {key, batch, revision:input.revision, config, viewToken:token()});
        return editFor(row, now());
      } catch (error) {
        if (added.length) {
          try { await rpc('discard', {key, batch}); }
          catch { /* The periodic database sweep also removes abandoned uploads. */ }
        }
        throw error;
      }
    },
    async getView(viewToken) {
      const row = await rpc('view', {token:validToken(viewToken)});
      assertVisible(row, now());
      return {config:configFor(row), expiresAt:row.expires_at};
    },
    async photo(viewToken, id) {
      validToken(viewToken);
      if (typeof id !== 'string' || !photoId.test(id)) fail(404, '未找到照片。');
      const row = await rpc('photo', {token:viewToken, id});
      assertVisible(row, now());
      if (!row.content) fail(404, '未找到照片。');
      return Buffer.from(row.content, 'base64');
    },
    async revoke(editToken) {
      return editFor(await rpc('revoke', {key:keyFor(editToken)}), now());
    },
    cleanup: () => rpc('cleanup'),
    close: async () => {}
  };
}

export async function openCards({dataDir, databaseUrl, cloudbase, now = Date.now}) {
  if (cloudbase) return cloudCards(cloudbase, now);
  const store = await openStore({dataDir,databaseUrl});
  const clock = () => Number(now());
  async function findEdit(db, key, lock = false) {
    const row = await db.row('SELECT * FROM @cards WHERE edit_hash=?' + (lock ? db.lock : ''), [key]);
    if (!row) fail(404, '未找到这张制作单，请核对制作链接。');
    return row;
  }
  return {
    async issue() {
      const editToken = token();
      await store.transaction(db => db.run('INSERT INTO @cards (edit_hash) VALUES (?)', [digest(editToken)]));
      return {editToken};
    },
    async getEdit(editToken) {
      const key = digest(validToken(editToken));
      const row = await store.read(db => findEdit(db,key));
      return editFor(row,clock());
    },
    async publish(editToken, input) {
      const key = digest(validToken(editToken));
      const {config,added} = submission(input);
      return store.transaction(async db => {
        const row = await findEdit(db,key,true);
        const time = clock();
        assertVisible(row,time);
        if (row.edit_until && time >= Date.parse(row.edit_until))
          fail(403, '发布已满 7 天，修改期已结束。');
        if (row.revision !== input.revision) fail(409, '贺卡已更新，请重新打开制作链接后再修改。');
        const previous = row.config ? JSON.parse(row.config).photos : [];
        const allowed = new Set([...previous, ...added.map(p => p.id)]);
        if (!config.photos.every(id => allowed.has(id))) fail(400, '请重新选择属于这张贺卡的照片。');
        for (const {id,content} of added)
          await db.run('INSERT INTO @photos(card_key,id,content) VALUES (?,?,?)', [key,id,content]);
        for (const id of previous.filter(id => !config.photos.includes(id)))
          await db.run('DELETE FROM @photos WHERE card_key=? AND id=?', [key,id]);
        if (!row.published_at) {
          row.published_at = new Date(time).toISOString();
          row.edit_until = new Date(time + day*7).toISOString();
          row.expires_at = oneYearAfter(time);
          row.view_token = token();
        }
        row.config = JSON.stringify(config);
        row.revision++;
        await db.run(`UPDATE @cards SET view_token=?, revision=?, published_at=?, edit_until=?, expires_at=?, config=?
                      WHERE edit_hash=?`, [row.view_token,row.revision,row.published_at,row.edit_until,row.expires_at,row.config,key]);
        return editFor(row,time);
      });
    },
    async getView(viewToken) {
      validToken(viewToken);
      const row = await store.read(db => db.row('SELECT * FROM @cards WHERE view_token=?', [viewToken]));
      assertVisible(row,clock());
      return {config:configFor(row), expiresAt:row.expires_at};
    },
    async photo(viewToken, id) {
      validToken(viewToken);
      if (typeof id !== 'string' || !photoId.test(id)) fail(404, '未找到照片。');
      const row = await store.read(db => db.row(`SELECT c.revoked,c.expires_at,p.content FROM @cards c
        LEFT JOIN @photos p ON c.edit_hash=p.card_key AND p.id=? WHERE c.view_token=?`, [id,viewToken]));
      assertVisible(row,clock());
      if (!row.content) fail(404, '未找到照片。');
      return Buffer.from(row.content);
    },
    async revoke(editToken) {
      const key = digest(validToken(editToken));
      return store.transaction(async db => {
        const row = await findEdit(db,key,true);
        if (!row.revoked) {
          await db.run('DELETE FROM @photos WHERE card_key=?', [key]);
          await db.run('UPDATE @cards SET revoked=1, config=NULL, revision=revision+1 WHERE edit_hash=?', [key]);
          row.revoked = 1;
          row.config = null;
          row.revision++;
        }
        return editFor(row,clock());
      });
    },
    async cleanup() {
      const cutoff = new Date(clock()).toISOString();
      return store.transaction(async db => {
        await db.run(`DELETE FROM @photos WHERE card_key IN
          (SELECT edit_hash FROM @cards WHERE expires_at<=? AND config IS NOT NULL)`, [cutoff]);
        return db.run('UPDATE @cards SET config=NULL WHERE expires_at<=? AND config IS NOT NULL', [cutoff]);
      });
    },
    close: () => store.close()
  };
}
