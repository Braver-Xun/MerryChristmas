import { readFile } from 'node:fs/promises';

const lookupSql = "SELECT to_regprocedure('noel_private.card_operation(text,jsonb)') IS NOT NULL AS ready";
const operationSql = 'SELECT noel_private.card_operation($1::text,$2::jsonb) AS result';
const schemaFile = new URL('./cloudbase.sql', import.meta.url);
const pgBooleans = new Map([[true, true], ['t', true], ['true', true], [false, false], ['f', false], ['false', false]]);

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
const cardErrors = new Map([
  [400, '贺卡内容或照片无效，请重新打开制作链接后提交。'],
  [403, '发布已满 7 天，修改期已结束。'],
  [404, '未找到这份贺卡或照片，请核对链接。'],
  [409, '贺卡已更新，请重新打开制作链接后再修改。'],
  [410, '这份贺卡已撤下或已到期。']
]);

export async function openCloudbaseRpc(config) {
  const {envId, apiKey} = validateConnection(config?.envId, config?.apiKey);
  const endpoint = 'https://' + envId + '.api.tcloudbasegateway.com/v1/rdb/exec-pgsql';
  let starting = true;

  async function query(sql, parameters = [], installing = false) {
    const body = JSON.stringify({sql, parameters});
    const signal = AbortSignal.timeout(30000);
    let response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json'},
        body,
        redirect: 'error',
        signal
      });
    } catch {
      if (signal.aborted) throw serviceError('连接 CloudBase 数据库超时，请稍后重试。', 504);
      throw serviceError('无法连接 CloudBase 数据库，请核对环境 ID 并检查服务网络。');
    }
    if (!response.ok) {
      // Gateway errors may contain private SQL parameters. Never echo them.
      await response.body?.cancel().catch(() => {});
      if (response.status === 401 || (!installing && response.status === 403)) {
        throw serviceError('CloudBase 拒绝访问数据库，请核对该环境的服务端 API Key 和访问权限。');
      }
      if (installing && [400, 403, 413].includes(response.status)) {
        throw serviceError('自动建表未完成，请在此环境的 PostgreSQL SQL 编辑器执行 service/cloudbase.sql 后重新部署。');
      }
      if (starting && response.status === 500) {
        throw serviceError('CloudBase 初始化时返回 500，请稍后重试。若持续失败，请在此环境的 PostgreSQL SQL 编辑器手动执行 service/cloudbase.sql 后重新部署。');
      }
      throw serviceError('CloudBase 数据库请求失败，请检查环境状态和数据库权限。');
    }
    let rows;
    try {
      rows = await response.json();
    } catch {
      if (signal.aborted) throw serviceError('读取 CloudBase 数据库响应超时，请稍后重试。', 504);
      throw serviceError('未能读取 CloudBase 数据库的响应。');
    }
    if (!Array.isArray(rows)) throw serviceError('CloudBase 数据库返回了无效的查询结果。');
    return rows;
  }

  async function operate(action, payload = {}) {
    const [row] = await query(operationSql, [action, JSON.stringify(payload)]);
    if (!row || !Object.hasOwn(row, 'result')) throw serviceError('未能读取 CloudBase 贺卡操作的结果。');
    let result = row.result;
    if (typeof result === 'string') {
      try {
        result = JSON.parse(result);
      } catch {
        throw serviceError('CloudBase 返回了无效的贺卡操作结果。');
      }
    }
    if (result && typeof result === 'object' && Object.hasOwn(result, 'error')) {
      const message = cardErrors.get(result.error);
      if (!message) throw serviceError('CloudBase 未能完成贺卡操作。');
      throw serviceError(message, result.error);
    }
    return result;
  }

  const [state] = await query(lookupSql);
  const ready = pgBooleans.get(state?.ready);
  if (ready === undefined) throw serviceError('未能确认 CloudBase 贺卡数据库的状态。');
  if (!ready) {
    let schema;
    try {
      schema = await readFile(schemaFile, 'utf8');
    } catch {
      throw serviceError('未能读取建表脚本，请确认部署代码中包含 service/cloudbase.sql。');
    }
    await query(schema, [], true);
  }
  if (await operate('health') !== true) throw serviceError('CloudBase 贺卡数据库健康检查未通过。');
  starting = false;
  return operate;
}
