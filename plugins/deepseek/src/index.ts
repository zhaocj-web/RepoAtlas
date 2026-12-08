import type { Context } from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-tools';
import type {} from '@deepseek-ai/dsh-workspace';
import { createWorkspaceTool } from './tools/create-workspace-tool.js';

export const name = 'repo-atlas';
export const inject = ['tools'];

export type ApplyPluginParams = Context;

/** DSH 原生插件入口；通过宿主注册工具，生命周期由 Cordis 管理。 */
export function apply(params: ApplyPluginParams): void {
  /** 可选服务在每次调用时解析，以支持宿主服务的加载、卸载及替换。 */
  function getRegistry() {
    return params.get('workspaceRegistry');
  }

  params.tools.register(createWorkspaceTool({ getRegistry }));
}
