import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import jpeg from 'jpeg-js';
import { openCards } from './cards.mjs';

const image = Buffer.from(jpeg.encode({width:2,height:1,data:Buffer.from([255,20,20,255,80,110,80,255])}).data);
const upload = {data:image.toString('base64')};
const newCard = {revision:0,recipient:'示例收件人',sender:'示例寄件人',message:'测试祝福',theme:'iris',photos:[upload, upload, upload]};
const status = expected => err => err.status === expected;

// Use a dedicated disposable database for the optional server-engine run.
// The expiry sweep uses a future clock and deliberately removes expired records.
const databaseUrl = process.env.NOEL_TEST_DATABASE_URL;
const engines = databaseUrl ? ['sqlite','postgres'] : ['sqlite'];
for (const engine of engines) {
  test(engine + ' / private photos, publishing, exact deadlines, reopen and conflict handling', async t => {
    const dataDir = await mkdtemp(join(tmpdir(), 'noel-cards-'));
    let time = Date.parse('2028-02-29T12:34:56.777Z');
    const options = {dataDir,databaseUrl:engine === 'postgres' ? databaseUrl : undefined,now:() => time};
    let cards = await openCards(options);
    const otherConnection = await openCards(options);
    t.after(async () => {
      await otherConnection.close();
      await cards.close();
      await rm(dataDir,{recursive:true,force:true});
    });

    const {editToken} = await cards.issue();
    assert.match(editToken,/^[\w-]{43}$/);
    const draft = await cards.getEdit(editToken);
    assert.equal(draft.config,null);
    assert.equal(draft.publishedAt,null);
    assert.equal(draft.editable,true);
    assert.equal(draft.viewToken,null);

    for (const count of [0,1,2,13]) {
      await assert.rejects(cards.publish(editToken,{...newCard,photos:Array(count).fill(upload)}),status(400));
    }
    const first = await cards.publish(editToken,newCard);
    assert.equal(first.config.photos.length,3);
    assert.equal(first.editUntil,'2028-03-07T12:34:56.777Z');
    assert.equal(first.expiresAt,'2029-02-28T12:34:56.777Z');
    assert.notEqual(first.viewToken,editToken);
    assert.equal(first.revision,1);
    const view = first.viewToken;
    const photo = first.config.photos[0];
    assert.equal(photo.src,'/api/cards/' + view + '/photos/' + photo.id);
    assert.deepEqual(await cards.photo(view,photo.id), image);
    assert.deepEqual(Object.keys(await cards.getView(view)).sort(),['config','expiresAt']);
    await assert.rejects(cards.getView(editToken),status(404));
    await assert.rejects(cards.getEdit(view),status(404));
    await assert.rejects(cards.revoke(view),status(404));

    // Reopening the service and a second card cannot substitute for the editing key.
    await cards.close();
    cards = await openCards(options);
    assert.deepEqual(await cards.getEdit(editToken),first);
    const secondToken = (await cards.issue()).editToken;
    assert.equal((await cards.getEdit(secondToken)).publishedAt,null);
    await assert.rejects(cards.publish(secondToken,{...newCard,photos:[{id:photo.id},upload,upload]}),status(400));
    const second = await cards.publish(secondToken,newCard);
    await assert.rejects(cards.photo(second.viewToken,photo.id),status(404));
    await assert.rejects(cards.publish(editToken,{...newCard,revision:1,photos:[{id:photo.id},{id:photo.id},upload]}),status(400));
    await assert.rejects(cards.publish(editToken,{...newCard,revision:1,message:'字'.repeat(1201)}),status(400));
    await assert.rejects(cards.publish(editToken,{...newCard,revision:1,photos:[{data:'/9j/2Q=='},upload,upload]}),status(400));
    await assert.rejects(cards.publish(editToken,{...newCard,revision:1,photos:[{data:Buffer.alloc(400*1024+1).toString('base64')},upload,upload]}),status(400));
    assert.equal((await cards.getEdit(editToken)).revision,1);

    const next = {...newCard,revision:1,photos:[{id:photo.id},...newCard.photos]};
    time = Date.parse(first.editUntil) - 1;
    const race = await Promise.allSettled([
      cards.publish(editToken,{...next,sender:'甲'}),
      otherConnection.publish(editToken,{...next,sender:'乙'})
    ]);
    const winner = race.find(result => result.status === 'fulfilled').value;
    assert.equal(race.filter(result => result.status === 'fulfilled').length,1);
    assert.equal(race.find(result => result.status === 'rejected').reason.status,409);
    assert.equal(winner.config.photos[0].id,photo.id);
    assert.equal(winner.viewToken,view);
    assert.equal(winner.editUntil,first.editUntil);
    assert.equal(winner.expiresAt,first.expiresAt);
    assert.deepEqual((await cards.getView(view)).config,winner.config);
    const rest = winner.config.photos.slice(1).map(({id}) => ({id}));
    const withoutFirst = await cards.publish(editToken,{...newCard,revision:2,photos:rest});
    assert.equal(withoutFirst.config.photos.length,3);
    await assert.rejects(cards.photo(view,photo.id),status(404));

    time++;
    assert.equal((await cards.getEdit(editToken)).editable,false);
    await assert.rejects(cards.publish(editToken,{...newCard,revision:3}),status(403));
    await cards.revoke(secondToken);
    await cards.revoke(secondToken);
    const withdrawn = await cards.getEdit(secondToken);
    assert.equal(withdrawn.config,null);
    assert.equal(withdrawn.revoked,true);
    await assert.rejects(cards.getView(second.viewToken),status(410));
    await assert.rejects(cards.photo(second.viewToken,second.config.photos[0].id),status(410));

    time = Date.parse(first.expiresAt) - 1;
    assert.deepEqual(await cards.photo(view,withoutFirst.config.photos[0].id),image);
    time++;
    await assert.rejects(cards.getView(view),status(410));
    await assert.rejects(cards.photo(view,withoutFirst.config.photos[0].id),status(410));
    assert.equal((await cards.getEdit(editToken)).config,null);
    assert.ok(await cards.cleanup() >= 1);
    assert.equal(await cards.cleanup(),0);
    if (engine === 'sqlite') {
      const file = new DatabaseSync(join(dataDir,'cards.sqlite'));
      try {
        assert.equal(file.prepare('SELECT count(*) AS n FROM photos').get().n,0);
        assert.equal(file.prepare('SELECT count(*) AS n FROM cards WHERE config IS NOT NULL').get().n,0);
      } finally { file.close(); }
    }
  });
}

test('published one- and two-photo cards still open, then accept an update to three photos', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'noel-legacy-photos-'));
  const cards = await openCards({dataDir, now:() => Date.UTC(2026,11,10)});
  const db = new DatabaseSync(join(dataDir,'cards.sqlite'));
  t.after(async () => {
    db.close();
    await cards.close();
    await rm(dataDir,{recursive:true,force:true});
  });
  for (const count of [1,2]) {
    const {editToken} = await cards.issue();
    const published = await cards.publish(editToken,newCard);
    const {viewToken} = published;
    // Restore the persisted config shape of a pre-upgrade order.
    const legacy = JSON.parse(db.prepare('SELECT config FROM cards WHERE view_token=?').get(viewToken).config);
    legacy.photos = legacy.photos.slice(0,count);
    db.prepare('UPDATE cards SET config=? WHERE view_token=?').run(JSON.stringify(legacy),viewToken);
    for (const unused of published.config.photos.slice(count)) db.prepare('DELETE FROM photos WHERE id=?').run(unused.id);
    const read = await cards.getView(viewToken);
    assert.equal(read.config.photos.length,count);
    assert.equal((await cards.getEdit(editToken)).config.photos.length,count);
    const retained = read.config.photos.map(({id}) => ({id}));
    for (const {id} of retained) assert.deepEqual(await cards.photo(viewToken,id),image);
    await assert.rejects(cards.publish(editToken,{...newCard,revision:1,photos:retained}),status(400));
    const updated = await cards.publish(editToken,{...newCard,revision:1,photos:[...retained,...Array(3-count).fill(upload)]});
    assert.equal(updated.viewToken,viewToken);
    assert.equal(updated.expiresAt,published.expiresAt);
    assert.deepEqual(updated.config.photos.slice(0,count),read.config.photos);
  }
});
