import { realpath } from 'node:fs/promises';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp';
import { createWikiOperations, WikiStore } from '@repo-atlas/wiki-runtime';
import { readCodexWorkspaces } from '../workspaces/read-workspaces.ts';
import { listCodexModels } from './list-models.ts';
import type { ListModelsParams } from './list-models.ts';
import { callCodexAnalysis } from './analysis-model.ts';

export type RegisterWikiParams = {
  readonly server: McpServer;
  readonly databasePath: string;
} & ListModelsParams;
/** 注册 Wiki 工具；所有项目读取和写入严格限定到 Codex 已登记根目录。 */
export function registerWiki(params: RegisterWikiParams): WikiStore {
  const server = params.server;
  const store = new WikiStore({ directory: params.directory });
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
  const operations = createWikiOperations({
    store,
    registeredRoots,
    host: 'Codex',
    listModels: () => listCodexModels(params),
    analysisModel: (input) => callCodexAnalysis({ ...input, host: params }),
  });
  for (const operation of operations) {
    server.registerTool(
      operation.name,
      {
        title: operation.title,
        description: operation.description ?? operation.title,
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
  return store;
}
