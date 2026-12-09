import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import jpeg from 'jpeg-js';
import { openCards } from './cards.mjs';
import { cardServer } from './server.mjs';

test('shop issues one editable order, recipient reads it until the first anniversary', async t => {
  let time = Date.UTC(2026,11,10,9);
  const dataDir = await mkdtemp(join(tmpdir(), 'noel-http-'));
  const cards = await openCards({dataDir, now:() => time});
  const secret = randomBytes(32).toString('base64url');
  const server = cardServer({cards,adminToken:secret});
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await cards.close();
    await rm(dataDir, {recursive:true,force:true});
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const call = (path, method = 'GET', key, data) => fetch(origin + path, {method,
    headers:{...(key && {Authorization:'Bearer ' + key}), ...(data && {'Content-Type':'application/json'})},
    body:data && JSON.stringify(data)});
  assert.equal((await call('/api/orders','POST')).status,401);
  const issue = await call('/api/orders','POST',secret);
  assert.equal(issue.status,201);
  const {editToken,editPath} = await issue.json();
  assert.equal(editPath, '/make#key=' + editToken);
  // A deterministic, high-detail JPEG near the per-photo limit exercises the
  // actual HTTP body at full capacity, including base64 expansion.
  const size = 640;
  const data = Buffer.alloc(size * size * 4);
  let seed = 123456;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    data[i] = i % 4 === 3 ? 255 : seed >>> 24;
  }
  const image = jpeg.encode({width:size,height:size,data},61).data;
  assert.ok(image.length >= 395*1024 && image.length <= 400*1024);
  const greeting = {revision:0,recipient:'B',sender:'A',message:'见字如面',theme:'iris',
    photos:Array(12).fill({data:Buffer.from(image).toString('base64')})};
  const published = await call('/api/editor','PUT',editToken,greeting);
  assert.equal(published.status,200);
  const result = await published.json();
  const api = '/api/cards/' + result.viewToken;
  assert.equal(result.config.photos.length,12);
  const photoUrl = result.config.photos[11].src;
  const read = await call(api);
  assert.equal(read.headers.get('cache-control'),'private, no-store');
  assert.equal((await read.json()).config.message,'见字如面');
  assert.equal((await call(photoUrl)).headers.get('content-type'),'image/jpeg');
  assert.equal((await call('/api/editor','GET',result.viewToken)).status,404);
  time = Date.parse(result.editUntil);
  assert.equal((await call('/api/editor','PUT',editToken,{...greeting,revision:1})).status,403);
  assert.equal((await call(api)).status,200);
  time = Date.parse(result.expiresAt);
  assert.equal((await call(api)).status,410);
  assert.equal((await call(photoUrl)).status,410);
});
