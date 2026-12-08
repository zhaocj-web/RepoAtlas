import { isAbsolute, normalize } from 'node:path';
import { normalizeWorkspaces } from '@repo-atlas/core';
import type { WorkspaceReadResult } from '@repo-atlas/core';
import { z } from 'zod';

const workspacesSchema = z.array(
  z.object({
    id: z.string().min(1),
    title: z.string(),
    path: z.string().refine(isAbsolute),
  }),
);

export type NormalizeDeepSeekWorkspacesParams = {
  readonly workspaces: unknown;
  readonly currentWorkspacePath?: string;
};

/** 校验原生工作区并转换为公共结构，只投影标识、标题和路径，不读取会话属性。 */
export function normalizeDeepSeekWorkspaces(
  params: NormalizeDeepSeekWorkspacesParams,
): WorkspaceReadResult {
  const parsed = workspacesSchema.safeParse(params.workspaces);
  if (
    !parsed.success ||
    new Set(parsed.data.map((workspace) => workspace.id)).size !== parsed.data.length ||
    (params.currentWorkspacePath !== undefined &&
      !isAbsolute(params.currentWorkspacePath))
  ) {
    return {
      status: 'error',
      scope: 'unknown',
      source: 'deepseek-workspace-registry',
      workspaces: [],
      code: 'invalid-data',
      message: 'DeepSeek Harness 工作区记录或当前根目录格式不符合预期。',
    };
  }

  const workspaces = normalizeWorkspaces({
    platform: 'deepseek',
    projects: parsed.data.map((workspace) => ({
      id: workspace.id,
      name: workspace.title,
      paths: [normalize(workspace.path)],
    })),
    ...(params.currentWorkspacePath === undefined
      ? {}
      : { currentWorkspacePath: normalize(params.currentWorkspacePath) }),
  });

  return {
    status: workspaces.length === 0 ? 'empty' : 'success',
    scope: 'registered-local',
    source: 'deepseek-workspace-registry',
    workspaces,
  };
}
