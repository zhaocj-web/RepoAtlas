import { isAbsolute, normalize } from 'node:path';
import type { WorkspaceProject } from '@repo-atlas/core';
import { z } from 'zod';

const projectRowsSchema = z.array(
  z.object({
    projectId: z.string().min(1),
    projectName: z.string().trim().min(1),
    rootPath: z.string().min(1).nullable(),
  }),
);

export type ParseProjectRowsParams = {
  readonly rows: unknown;
};

export type ParseProjectRowsResult =
  | { readonly valid: true; readonly projects: readonly WorkspaceProject[] }
  | { readonly valid: false };

/** 校验宿主数据并按项目聚合多根目录，不把损坏记录静默丢弃为正常列表。 */
export function parseProjectRows(params: ParseProjectRowsParams): ParseProjectRowsResult {
  const parsed = projectRowsSchema.safeParse(params.rows);
  if (!parsed.success) {
    return { valid: false };
  }

  const projects = new Map<string, WorkspaceProject>();
  for (const row of parsed.data) {
    if (row.rootPath !== null && !isAbsolute(row.rootPath)) {
      return { valid: false };
    }

    const previous = projects.get(row.projectId);
    if (previous && previous.name !== row.projectName) {
      return { valid: false };
    }

    projects.set(row.projectId, {
      id: row.projectId,
      name: row.projectName,
      paths: [
        ...(previous?.paths ?? []),
        ...(row.rootPath === null ? [] : [normalize(row.rootPath)]),
      ],
    });
  }

  return { valid: true, projects: [...projects.values()] };
}
