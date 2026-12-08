import type { WorkspaceReadResult } from '@repo-atlas/core';
import { normalizeDeepSeekWorkspaces } from './normalize-deepseek-workspaces.ts';

/** 只暴露所需的只读方法，不向业务层传递宿主创建、删除或修改工作区的能力。 */
export type DeepSeekWorkspaceRegistry = {
  readonly list: () => unknown;
};

export type ReadDeepSeekWorkspacesParams = {
  readonly registry?: DeepSeekWorkspaceRegistry;
  readonly currentWorkspacePath?: string;
};

/** 每次读取当前宿主服务；缺少服务或读取失败时明确返回状态，不回退到其他 Agent。 */
export function readDeepSeekWorkspaces(
  params: ReadDeepSeekWorkspacesParams,
): WorkspaceReadResult {
  if (params.registry === undefined) {
    return {
      status: 'unsupported',
      scope: 'unknown',
      source: 'deepseek-workspace-registry',
      workspaces: [],
      code: 'source-not-found',
      message: '当前 DeepSeek Harness 配置未提供工作区注册服务。',
    };
  }

  try {
    return normalizeDeepSeekWorkspaces({
      workspaces: params.registry.list(),
      ...(params.currentWorkspacePath === undefined
        ? {}
        : { currentWorkspacePath: params.currentWorkspacePath }),
    });
  } catch {
    return {
      status: 'error',
      scope: 'unknown',
      source: 'deepseek-workspace-registry',
      workspaces: [],
      code: 'read-failed',
      message: '无法读取 DeepSeek Harness 工作区注册服务，请检查宿主服务状态。',
    };
  }
}
