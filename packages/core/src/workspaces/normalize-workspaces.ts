import type { Workspace, WorkspaceProject } from './types.ts';

export type NormalizeWorkspacesParams = {
  readonly projects: readonly WorkspaceProject[];
  readonly platform: string;
  readonly currentWorkspacePath?: string;
};

/** 统一工作区结构并复制目录列表；缺少调用方上下文时不推测当前工作区。 */
export function normalizeWorkspaces(params: NormalizeWorkspacesParams): Workspace[] {
  return params.projects.map((project) => ({
    id: project.id,
    name: project.name,
    paths: [...new Set(project.paths)],
    platform: params.platform,
    isCurrent:
      params.currentWorkspacePath === undefined
        ? null
        : project.paths.includes(params.currentWorkspacePath),
  }));
}
