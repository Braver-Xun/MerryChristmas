import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const schemaFile = new URL('./cloudbase.sql', import.meta.url);
const rpcPath = '/v1/rdb/rest/rpc/noel_card_rpc';
const installPath = '/v1/rdb/exec-pgsql';

function validateConnection(envId, apiKey) {
  if (typeof envId !== 'string' || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(envId)) {
    throw new Error('请将 NOEL_CLOUDBASE_ENV_ID 设为控制台显示的环境 ID，只填写 ID。');
  }
  if (typeof apiKey !== 'string' || !/^[!-~]+$/.test(apiKey)) {
    throw new Error('请在云托管服务的环境变量中设置 CLOUDBASE_APIKEY，使用此环境的服务端 API Key。');
  }
  return {envId, apiKey};
}

export function cloudbaseConnection(env = process.env) {
  const apiKey = env.CLOUDBASE_APIKEY ?? env.CLOUDBASE_API_KEY;
  // A platform-injected environment ID alone does not select the HTTPS store.
  if (env.NOEL_CLOUDBASE_ENV_ID === undefined && apiKey === undefined) return null;
  const envId = env.NOEL_CLOUDBASE_ENV_ID ?? env.CLOUDBASE_ENV_ID ?? env.TCB_ENV_ID ?? env.TCB_ENV;
  return validateConnection(envId, apiKey);
}

const serviceError = (message, status = 503) => Object.assign(new Error(message), {status});
const missingRpc = Symbol('missingRpc');
const installHint = '请在此环境的 PostgreSQL SQL 编辑器执行 service/cloudbase.sql 后重新部署。';
const cardErrors = new Map([
  [400, '贺卡内容或照片无效，请重新打开制作链接后提交。'],
  [403, '发布已满 7 天，修改期已结束。'],
  [404, '未找到这份贺卡或照片，请核对链接。'],
  [409, '贺卡已更新，请重新打开制作链接后再修改。'],
  [410, '这份贺卡已撤下或已到期。']
]);

export async function openCloudbaseRpc(config) {
  const {envId, apiKey} = validateConnection(config?.envId, config?.apiKey);
  const origin = 'https://' + envId + '.api.tcloudbasegateway.com';

  async function request(path, data) {
    const signal = AbortSignal.timeout(30000);
    let response;
    try {
      response = await fetch(origin + path, {
        method: 'POST',
        headers: {Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json'},
        body: JSON.stringify(data),
        redirect: 'error',
        signal
      });
    } catch {
      if (signal.aborted) throw serviceError('连接 CloudBase 数据库超时，请稍后重试。', 504);
      throw serviceError('无法连接 CloudBase 数据库，请核对环境 ID 并检查服务网络。');
    }
    if (!response.ok) {
      // Only a missing function on this specific RPC route warrants installing SQL.
      // A generic 404 may refer to the environment or gateway itself.
      if (path === rpcPath && [400, 404].includes(response.status)) {
        const problem = await response.json().catch(() => null);
        const message = typeof problem?.message === 'string' ? problem.message : '';
        if (problem?.code === 'PGRST202' || (
          /\bnoel_card_rpc\b/i.test(message) &&
          /could not find (?:the )?function|function .{0,180}(?:does not exist|not found)|函数.{0,100}不存在|未找到.{0,100}函数/i.test(message)
        )) {
          const error = serviceError('CloudBase 未找到贺卡数据库函数。' + installHint);
          error[missingRpc] = true;
          throw error;
        }
      } else {
        await response.body?.cancel().catch(() => {});
      }
      if (path === installPath) {
        if ([401, 403].includes(response.status)) {
          throw serviceError('当前服务端 API Key 无权自动安装贺卡数据库函数。' + installHint);
        }
        throw serviceError('CloudBase 自动安装贺卡数据库函数失败（HTTP ' + response.status + '）。' + installHint);
      }
      if ([401, 403].includes(response.status)) {
        throw serviceError('CloudBase 拒绝访问数据库，请核对该环境的服务端 API Key 和访问权限。');
      }
      throw serviceError('CloudBase 贺卡 RPC 请求失败（HTTP ' + response.status + '），请检查环境状态和网关权限。');
    }
    try {
      return await response.json();
    } catch {
      if (signal.aborted) throw serviceError('读取 CloudBase 数据库响应超时，请稍后重试。', 504);
      throw serviceError('未能读取 CloudBase 数据库的响应。');
    }
  }

  async function operate(action, payload = {}) {
    const result = await request(rpcPath, {action, payload});
    if (result && typeof result === 'object' && Object.hasOwn(result, 'error')) {
      const message = cardErrors.get(result.error);
      if (!message) throw serviceError('CloudBase 未能完成贺卡操作。');
      throw serviceError(message, result.error);
    }
    return result;
  }

  async function checkHealth() {
    if (await operate('health') !== true) throw serviceError('CloudBase 贺卡数据库健康检查未通过。');
  }
  try {
    await checkHealth();
    return operate;
  } catch (error) {
    if (!error[missingRpc]) throw error;
  }
  let sql;
  try {
    sql = await readFile(schemaFile, 'utf8');
  } catch {
    throw serviceError('未能读取建表脚本，请确认部署代码中包含 service/cloudbase.sql。');
  }
  const rows = await request(installPath, {sql, parameters: []});
  if (!Array.isArray(rows)) throw serviceError('CloudBase 未确认建表结果。' + installHint);
  // The installer notifies PostgREST at commit. The cache reload is asynchronous.
  for (const wait of [0, 250, 750, 1500, 2500]) {
    if (wait) await delay(wait);
    try {
      await checkHealth();
      return operate;
    } catch (error) {
      if (!error[missingRpc]) throw error;
    }
  }
  throw serviceError('CloudBase 已执行安装，RPC 缓存仍未发现贺卡函数。请稍后重新部署，若仍失败，' + installHint);
}
