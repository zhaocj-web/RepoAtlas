import type { Context } from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-tools';
import type {} from '@deepseek-ai/dsh-workspace';
import { createWorkspaceTool } from './tools/create-workspace-tool.ts';
import { registerWiki } from './wiki/register-wiki.ts';

export const name = 'repo-atlas';
export const inject = ['tools'];

export type ApplyPluginParams = Context;

/** DSH 原生插件入口；宿主管理工作区工具与 Wiki 运行时的生命周期。 */
export function apply(params: ApplyPluginParams): void {
  params.tools.register(
    createWorkspaceTool({ getRegistry: () => params.get('workspaceRegistry') }),
  );
  params.inject(['llm', 'agentDefaultModel', 'tools'], (context) =>
    registerWiki({ context }),
  );
}
