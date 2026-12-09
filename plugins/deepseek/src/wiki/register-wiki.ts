import type { Context } from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-client-connection';
import { realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { z } from 'zod';
import { createWikiOperations, WikiEngine, WikiStore } from '@repo-atlas/wiki-runtime';
import type { WikiOperation } from '@repo-atlas/wiki-runtime';
import { DeepSeekModelClient } from './model-client.ts';
import { registerReference } from './reference.ts';
import { readDeepSeekWorkspaces } from '../workspaces/read-workspaces.ts';

type RegisterWikiParams = { readonly context: Context };
const rpcRequestSchema = z.object({
  type: z.literal('client-request'),
  rpcId: z.string().min(1),
  method: z.string().min(1),
  payload: z.unknown(),
});

type WikiRequestParams = {
  readonly request: Request;
  readonly method: string;
  readonly execute: WikiOperation['execute'];
};

/** DSH 对独立 Fetch 路由执行认证。这里校验 RPC 信封并按宿主协议返回结果。 */
async function wikiRequest(params: WikiRequestParams): Promise<Response> {
  if (!params.request.headers.get('content-type')?.startsWith('application/json'))
    return new Response('需要 JSON 请求。', { status: 415 });
  let value: unknown;
  try {
    value = await params.request.json();
  } catch {
    return new Response('无效的 JSON 请求。', { status: 400 });
  }
  const parsed = rpcRequestSchema.safeParse(value);
  if (!parsed.success || parsed.data.method !== params.method)
    return new Response('无效的 RepoAtlas 请求。', { status: 400 });

  const envelope = { type: 'server-response', rpcId: parsed.data.rpcId };
  try {
    params.request.signal.throwIfAborted();
    return Response.json({
      ...envelope,
      result: { ok: true, value: await params.execute(parsed.data.payload) },
    });
  } catch (error) {
    return Response.json({
      ...envelope,
      result: {
        ok: false,
        error: {
          code: 'repo-atlas',
          message: error instanceof Error ? error.message : 'Wiki 操作失败。',
          details: {},
        },
      },
    });
  }
}

/** 仅在宿主模型服务可用时挂载 Wiki。页面与原生工具共用同一实例。 */
export function registerWiki(params: RegisterWikiParams): void {
  const context = params.context;
  const directory =
    process.env.REPO_ATLAS_DSH_WIKI_DATA_DIR ||
    join(
      process.env.DSH_HOME?.trim() || join(homedir(), '.dsh'),
      'plugin-data',
      'repo-atlas',
    );
  if (!isAbsolute(directory)) throw new Error('DSH Wiki 数据目录必须是绝对路径。');

  /** 将宿主登记快照规范为公共工作区格式。 */
  function readWorkspaces() {
    const registry = context.get('workspaceRegistry');
    return readDeepSeekWorkspaces(registry ? { registry } : {});
  }

  /** 每次读取宿主登记目录，路径失效时禁止 Wiki 继续读写。 */
  async function registeredRoots(): Promise<readonly string[]> {
    const result = readWorkspaces();
    if (result.status === 'error' || result.status === 'unsupported')
      throw new Error(result.message);
    const paths = await Promise.allSettled(
      result.workspaces
        .flatMap((workspace) => workspace.paths)
        .map((path) => realpath(path)),
    );
    return paths.flatMap((path) => (path.status === 'fulfilled' ? [path.value] : []));
  }

  const store = new WikiStore({ directory });
  const client = new DeepSeekModelClient({
    llm: context.llm,
    agentDefaultModel: context.agentDefaultModel,
  });
  const engine = new WikiEngine({ store, client, registeredRoots });
  const operations = createWikiOperations({
    store,
    client,
    engine,
    registeredRoots,
    host: 'DSH',
    provider: 'DeepSeek Harness',
    modelNotice: '使用 DSH 已配置的供应商和模型。Wiki 请求只携带当前工作区的生成资料。',
  });
  const rpc = new Map<string, WikiOperation['execute']>();
  rpc.set('repo-atlas.list_workspaces', async () => ({ ...readWorkspaces() }));
  for (const operation of operations) {
    rpc.set(`repo-atlas.${operation.name}`, operation.execute);
    context.tools.register({
      name: `repo_atlas_${operation.name}`,
      description: operation.title,
      parameters: z.toJSONSchema(operation.schema, { io: 'input' }),
      output: {
        schema: { type: 'object' },
        render: (_input, value) => [{ type: 'text', text: JSON.stringify(value) }],
      },
      isConcurrencySafe: () => operation.readOnly,
      /** 工具与桌面页面使用相同的入参和根目录检查。 */
      async execute(input, execution) {
        execution.signal.throwIfAborted();
        return operation.execute(input);
      },
    });
  }
  context.inject(['connection'], (scoped) => {
    // /api 的共享拦截器归宿主网关所有，插件只注册自己的精确路径。
    for (const [method, execute] of rpc) {
      scoped.connection.fetch.register({
        path: `/api/${method}`,
        methods: ['POST'],
        requestBody: 'buffered',
        fetch: (request) => wikiRequest({ request, method, execute }),
      });
    }
  });
  registerReference({ context, store, registeredRoots });
  context.effect(() => () => engine.stop());
}
