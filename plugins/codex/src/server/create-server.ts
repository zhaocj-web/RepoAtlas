import { pluginVersion } from '../version.ts';
import { isAbsolute } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Icon } from '@modelcontextprotocol/sdk/types';
import { z } from 'zod';
import { readCodexWorkspaces } from '../workspaces/read-workspaces.ts';
import { registerPanel } from './register-panel.ts';
import { registerWiki } from '../wiki/register-wiki.ts';

export type CreateServerParams = {
  readonly databasePath: string;
  readonly directory: string;
  readonly executable: string;
  readonly codexHome: string;
};

const listWorkspacesInput = z.object({
  currentWorkspacePath: z
    .string()
    .refine(isAbsolute, '必须是当前工作区根目录的绝对路径')
    .optional()
    .describe('仅在调用方明确知道当前工作区根目录时传入；不要使用插件进程目录。'),
});

type ListWorkspacesParams = z.infer<typeof listWorkspacesInput>;
type SidebarIconParams = { readonly theme: 'light' | 'dark' };

/** 以主题对应的颜色提供本地罗盘图标，供 Codex 侧栏读取。 */
function sidebarIcon(params: SidebarIconParams): Icon {
  const stroke = params.theme === 'dark' ? '#ededed' : '#202124';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none" stroke="${stroke}" stroke-width="1.33" stroke-linejoin="round"><circle cx="10" cy="10" r="7.5"/><path d="m13.5 6.5-2 5-5 2 2-5z"/></svg>`;
  return {
    src: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
    mimeType: 'image/svg+xml',
    sizes: ['any'],
    theme: params.theme,
  };
}

/** 创建工作区读取和 Wiki MCP 服务，数据库位置由启动配置固定。 */
export function createServer(params: CreateServerParams): McpServer {
  const server = new McpServer({
    name: 'repo-atlas-codex',
    version: pluginVersion,
    icons: [sidebarIcon({ theme: 'light' }), sidebarIcon({ theme: 'dark' })],
  });
  const databasePath = params.databasePath;

  /** 将读取状态同时提供为结构化数据和文本，不将失败伪装为成功空列表。 */
  async function listWorkspaces(params: ListWorkspacesParams) {
    const result = await readCodexWorkspaces({
      databasePath,
      ...(params.currentWorkspacePath === undefined
        ? {}
        : { currentWorkspacePath: params.currentWorkspacePath }),
    });

    return {
      content: [{ type: 'text' as const, text: JSON.stringify(result) }],
      structuredContent: result,
      isError: result.status === 'error' || result.status === 'unsupported',
    };
  }

  server.registerTool(
    'list_workspaces',
    {
      title: '读取 Codex 工作区',
      description:
        '读取本机 Codex 已登记的项目及其根目录，仅覆盖本地项目数据库，不含远程或云端工作区。不修改任何工作区。',
      inputSchema: listWorkspacesInput,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    listWorkspaces,
  );

  registerPanel({ server, readWorkspaces: () => listWorkspaces({}) });
  const engine = registerWiki({
    server,
    databasePath,
    directory: params.directory,
    executable: params.executable,
    codexHome: params.codexHome,
  });
  server.server.onclose = () => engine.stop();
  return server;
}
