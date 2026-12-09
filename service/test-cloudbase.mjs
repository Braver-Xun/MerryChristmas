import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import test from 'node:test';
import {cloudbaseConnection, openCloudbaseRpc} from './cloudbase.mjs';

const rpcPath = '/v1/rdb/rest/rpc/noel_card_rpc';
const sqlPath = '/v1/rdb/exec-pgsql';

// Keep the credential out of assertion messages, including failed header checks.
function gateway(t, reply) {
  const envId = 'example-env';
  const apiKey = randomBytes(32).toString('hex');
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (target, options) => {
    const url = new URL(target);
    assert.equal(url.origin, 'https://example-env.api.tcloudbasegateway.com');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    const headers = new Headers(options.headers);
    assert.ok(headers.get('authorization') === 'Bearer ' + apiKey);
    assert.equal(headers.get('content-type'), 'application/json');
    const body = JSON.parse(options.body);
    const call = {path:url.pathname, body};
    calls.push(call);
    return reply(call, calls.length, apiKey);
  });
  return {open:() => openCloudbaseRpc({envId, apiKey}), calls, apiKey};
}

test('an environment ID alone cannot silently select a production data store', () => {
  assert.equal(cloudbaseConnection({TCB_ENV:'example-env'}), null);
  assert.throws(() => cloudbaseConnection({NOEL_CLOUDBASE_ENV_ID:'example-env'}), /API Key/);
  const apiKey = randomBytes(32).toString('hex');
  assert.throws(() => cloudbaseConnection({TCB_ENV:'wrong.example', CLOUDBASE_APIKEY:apiKey}), /环境 ID/);
  assert.deepEqual(cloudbaseConnection({TCB_ENV:'example-env', CLOUDBASE_APIKEY:apiKey}), {envId:'example-env', apiKey});
});

test('normal operations call only the fixed REST function using named JSON arguments', async t => {
  const payload = {key:'test-card',config:{message:"A buyer's winter greeting"}};
  const response = {revision:2,config:payload.config};
  const {open,calls} = gateway(t, ({body}) => Response.json(body.action === 'health' ? true : response));
  const rpc = await open();
  assert.deepEqual(await rpc('publish',payload),response);
  assert.deepEqual(calls,[
    {path:rpcPath,body:{action:'health',payload:{}}},
    {path:rpcPath,body:{action:'publish',payload}}
  ]);
});

test('a missing function triggers one schema installation and a fresh REST health check', async t => {
  const missing = () => Response.json({code:'PGRST202',message:'Function missing from schema cache'}, {status:404});
  const {open,calls} = gateway(t, ({path}, number) => {
    if (number === 1 || number === 3) return missing();
    if (path === sqlPath) return Response.json([]);
    return Response.json(true);
  });
  await open();
  assert.deepEqual(calls.map(call=>call.path),[rpcPath,sqlPath,rpcPath,rpcPath]);
  assert.match(calls[1].body.sql, /CREATE SCHEMA IF NOT EXISTS noel_private/i);
  assert.match(calls[1].body.sql, /public\.noel_card_rpc/i);
  assert.deepEqual(calls[0].body,calls[2].body);
});

test('a denied schema installation points to the SQL editor and suppresses database details', async t => {
  const {open,calls,apiKey} = gateway(t, ({path},n,key) => path === rpcPath
    ? Response.json({code:'PGRST202'},{status:404})
    : Response.json({code:'DATABASE_42501',message:key},{status:403}));
  await assert.rejects(open(), error=>error.status >= 500 && error.message.includes('cloudbase.sql') && !error.message.includes(apiKey));
  assert.deepEqual(calls.map(call=>call.path),[rpcPath,sqlPath]);
});

test('credential, database permission and gateway failures never install or disclose upstream details', async t => {
  for (const [status,code] of [[401,'UNAUTHORIZED'],[403,'42501'],[404,'ROUTE_NOT_FOUND'],[500,'INTERNAL_ERROR']]) {
    await t.test(String(status),async t => {
      const {open,calls,apiKey} = gateway(t, (call,n,key) => Response.json({code,message:key}, {status}));
      await assert.rejects(open(),error=>error.status >= 500 && !error.message.includes(apiKey));
      assert.deepEqual(calls.map(call=>call.path),[rpcPath]);
    });
  }
});

test('an ambiguous gateway failure never replays a submitted mutation', async t => {
  const {open,calls,apiKey} = gateway(t, ({body},n,key) => {
    if (body.action === 'health') return Response.json(true);
    throw new Error('Connection lost after commit: ' + key);
  });
  const rpc = await open();
  await assert.rejects(rpc('issue',{key:'one-order'}), error=>error.status >= 500 && !error.message.includes(apiKey));
  assert.deepEqual(calls.map(call=>call.body.action),['health','issue']);
});

test('card errors preserve their HTTP status and exclude private response details', async t => {
  const {open,apiKey} = gateway(t,({body},n,key)=>Response.json(
    body.action === 'health' ? true : {error:body.payload.testStatus,detail:key}));
  const rpc = await open();
  for (const status of [400,403,404,409,410]) {
    await assert.rejects(rpc('publish',{testStatus:status}),error=>
      error.status === status && !error.message.includes(apiKey));
  }
});
