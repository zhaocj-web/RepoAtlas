import { realpath } from 'node:fs/promises';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp';
import { createWikiOperations, WikiEngine, WikiStore } from '@repo-atlas/wiki-runtime';
import { readCodexWorkspaces } from '../workspaces/read-workspaces.ts';
import { CodexModelClient } from './model-client.ts';

export type RegisterWikiParams = {
  readonly server: McpServer;
  readonly databasePath: string;
  readonly directory: string;
  readonly executable: string;
  readonly codexHome: string;
};
/** 注册 Wiki 工具；所有项目读取和写入严格限定到 Codex 已登记根目录。 */
export function registerWiki(params: RegisterWikiParams): WikiEngine {
  const server = params.server;
  const store = new WikiStore({ directory: params.directory });
  const client = new CodexModelClient({
    executable: params.executable,
    codexHome: params.codexHome,
    directory: params.directory,
  });
  /** 从宿主数据库重新确认当前登记目录，错误不替换为空列表。 */
  async function registeredRoots(): Promise<readonly string[]> {
    const result = await readCodexWorkspaces({ databasePath: params.databasePath });
    if (result.status === 'error' || result.status === 'unsupported')
      throw new Error(result.message);
    const paths = await Promise.allSettled(
      result.workspaces
        .flatMap((workspace) => workspace.paths)
        .map((path) => realpath(path)),
    );
    return paths.flatMap((path) => (path.status === 'fulfilled' ? [path.value] : []));
  }
  const engine = new WikiEngine({ store, client, registeredRoots });

  const operations = createWikiOperations({
    store,
    client,
    engine,
    registeredRoots,
    host: 'Codex',
    provider: 'Codex / OpenAI',
    modelNotice:
      '使用 Codex 登录和内置模型；默认项取自模型目录。生成会话不继承其他 MCP、插件及项目执行规则。',
  });
  for (const operation of operations) {
    server.registerTool(
      operation.name,
      {
        title: operation.title,
        inputSchema: operation.schema,
        annotations: {
          readOnlyHint: operation.readOnly,
          destructiveHint: operation.name === 'wiki_cleanup',
          idempotentHint: operation.readOnly,
          openWorldHint: !operation.readOnly,
        },
        _meta: { ui: { visibility: ['app', 'model'] } },
      },
      async (input: unknown) => {
        try {
          const result = await operation.execute(input);
          return {
            content: [{ type: 'text' as const, text: JSON.stringify(result) }],
            structuredContent: result,
          };
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Wiki 操作失败。';
          return {
            isError: true,
            content: [{ type: 'text' as const, text: message }],
            structuredContent: { error: message },
          };
        }
      },
    );
  }
  return engine;
}
