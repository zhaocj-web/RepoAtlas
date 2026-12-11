import { pluginVersion } from '../version.ts';
import { readFile } from 'node:fs/promises';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types';
import { RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';

type RegisterPanelParams = {
  readonly server: McpServer;
  readonly readWorkspaces: () => Promise<CallToolResult>;
};

const resourceUri = `ui://repo-atlas/workspaces-${pluginVersion}.html`;

/** 注册左侧全局入口和已打包 UI；仅返回只读数据，不创建或修改工作区。 */
export function registerPanel(params: RegisterPanelParams): void {
  params.server.registerResource(
    'repo-atlas-workspaces',
    resourceUri,
    { mimeType: RESOURCE_MIME_TYPE },
    async () => ({
      contents: [
        {
          uri: resourceUri,
          mimeType: RESOURCE_MIME_TYPE,
          text: await readFile(new URL('./workspaces.html', import.meta.url), 'utf8'),
          _meta: {
            ui: { csp: { connectDomains: [], resourceDomains: [] } },
            'openai/ui': {
              preferredDisplayMode: 'fullscreen',
              availableDisplayModes: ['fullscreen'],
            },
          },
        },
      ],
    }),
  );
  params.server.registerTool(
    'open_workspaces',
    {
      title: 'RepoAtlas',
      description:
        '从左侧导航打开 RepoAtlas，展示 Codex 工作区，并阅读和管理已保存的项目 Wiki。',
      inputSchema: {},
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      _meta: {
        ui: { resourceUri, visibility: ['app'] },
        'openai/ui': { entrypoints: [{ type: 'global' }] },
      },
    },
    params.readWorkspaces,
  );
}
