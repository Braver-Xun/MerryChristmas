import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { cloudbaseConnection, openCloudbaseRpc } from './cloudbase.mjs';

test('an environment ID alone cannot silently select a production data store', () => {
  assert.equal(cloudbaseConnection({TCB_ENV:'example-env'}), null);
  assert.throws(() => cloudbaseConnection({NOEL_CLOUDBASE_ENV_ID:'example-env'}), /API Key/);
  const apiKey = randomBytes(32).toString('hex');
  assert.throws(() => cloudbaseConnection({TCB_ENV:'wrong.example', CLOUDBASE_APIKEY:apiKey}), /环境 ID/);
  assert.deepEqual(cloudbaseConnection({TCB_ENV:'example-env', CLOUDBASE_APIKEY:apiKey}), {envId:'example-env', apiKey});
});

test('first startup provisions the schema and authenticates only to the selected CloudBase gateway', async t => {
  const apiKey = randomBytes(32).toString('hex');
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (target, options) => {
    assert.equal(target, 'https://example-env.api.tcloudbasegateway.com/v1/rdb/exec-pgsql');
    assert.equal(options.headers.Authorization, 'Bearer ' + apiKey);
    assert.equal(options.redirect, 'error');
    const query = JSON.parse(options.body);
    requests.push(query);
    if (query.sql.includes('to_regprocedure')) return Response.json([{ready:false}]);
    if (query.parameters.length === 0) return Response.json([]);
    return Response.json([{result:query.parameters[0] === 'health' ? true : {error:409}}]);
  });
  const rpc = await openCloudbaseRpc({envId:'example-env', apiKey});
  assert.equal(requests.length, 3);
  assert.match(requests[1].sql, /CREATE SCHEMA IF NOT EXISTS noel_private/i);
  const payload = {key:'test', config:{message:"A buyer's winter greeting"}};
  await assert.rejects(rpc('publish', payload), error => error.status === 409);
  assert.deepEqual(requests[3].parameters, ['publish', JSON.stringify(payload)]);
  assert.ok(!requests[3].sql.includes(payload.config.message));
});

test('a rejected CloudBase credential produces a useful startup error without echoing the response', async t => {
  const apiKey = randomBytes(32).toString('hex');
  t.mock.method(globalThis, 'fetch', async () => new Response(apiKey, {status:401}));
  await assert.rejects(openCloudbaseRpc({envId:'example-env', apiKey}), error =>
    error.status === 503 && error.message.includes('API Key') && !error.message.includes(apiKey));
});
