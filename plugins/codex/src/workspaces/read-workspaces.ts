import { stat } from 'node:fs/promises';
import { isAbsolute, normalize } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { normalizeWorkspaces } from '@repo-atlas/core';
import type { WorkspaceReadResult } from '@repo-atlas/core';
import { parseProjectRows } from './parse-project-rows.ts';

const source = 'codex-state-db';

export type ReadCodexWorkspacesParams = {
  readonly databasePath: string;
  readonly currentWorkspacePath?: string;
};

type ReadProjectRowsParams = {
  readonly databasePath: string;
};

type HasProjectSchemaParams = {
  readonly database: DatabaseSync;
};

/** 只接受已验证的项目表结构，防止宿主升级后错误解释私有数据格式。 */
function hasProjectSchema(params: HasProjectSchemaParams): boolean {
  const projects = params.database.prepare('PRAGMA table_info(projects)').all();
  const roots = params.database.prepare('PRAGMA table_info(project_roots)').all();
  const projectColumns = new Set(projects.map((column) => column.name));
  const rootColumns = new Set(roots.map((column) => column.name));

  return (
    ['id', 'name', 'position'].every((column) => projectColumns.has(column)) &&
    ['project_id', 'path', 'position'].every((column) => rootColumns.has(column))
  );
}

/** 用只读连接获取同一条查询的项目快照，及时关闭连接以免占用宿主数据库。 */
function readProjectRows(params: ReadProjectRowsParams): unknown[] | null {
  const database = new DatabaseSync(params.databasePath, {
    readOnly: true,
    allowExtension: false,
    timeout: 1000,
  });

  try {
    if (!hasProjectSchema({ database })) {
      return null;
    }

    return database
      .prepare(
        `SELECT p.id AS projectId, p.name AS projectName, r.path AS rootPath
         FROM projects AS p
         LEFT JOIN project_roots AS r ON r.project_id = p.id
         ORDER BY p.position, p.id, r.position`,
      )
      .all();
  } finally {
    database.close();
  }
}

/** 读取本机 Codex 登记的项目，不扫描目录、不查询聊天、不回退到旧配置快照。 */
export async function readCodexWorkspaces(
  params: ReadCodexWorkspacesParams,
): Promise<WorkspaceReadResult> {
  if (
    !isAbsolute(params.databasePath) ||
    (params.currentWorkspacePath !== undefined &&
      !isAbsolute(params.currentWorkspacePath))
  ) {
    return {
      status: 'error',
      scope: 'unknown',
      source,
      workspaces: [],
      code: 'invalid-data',
      message: '数据库位置和当前工作区位置必须使用绝对路径。',
    };
  }

  try {
    const metadata = await stat(params.databasePath);
    if (!metadata.isFile()) {
      throw new Error('Not a regular file');
    }

    const rows = readProjectRows({ databasePath: params.databasePath });
    if (rows === null) {
      return {
        status: 'unsupported',
        scope: 'unknown',
        source,
        workspaces: [],
        code: 'schema-unsupported',
        message: '当前 Codex 数据库不包含已支持的项目表结构。',
      };
    }

    const parsed = parseProjectRows({ rows });
    if (!parsed.valid) {
      return {
        status: 'error',
        scope: 'unknown',
        source,
        workspaces: [],
        code: 'invalid-data',
        message: 'Codex 工作区记录格式不符合预期，无法返回可靠列表。',
      };
    }

    const workspaces = normalizeWorkspaces({
      projects: parsed.projects,
      platform: 'codex',
      ...(params.currentWorkspacePath === undefined
        ? {}
        : { currentWorkspacePath: normalize(params.currentWorkspacePath) }),
    });

    return {
      status: workspaces.length === 0 ? 'empty' : 'success',
      scope: 'registered-local',
      source,
      workspaces,
    };
  } catch (error) {
    const missing = error instanceof Error && 'code' in error && error.code === 'ENOENT';
    return {
      status: missing ? 'unsupported' : 'error',
      scope: 'unknown',
      source,
      workspaces: [],
      code: missing ? 'source-not-found' : 'read-failed',
      message: missing
        ? '未找到当前版本的 Codex 项目数据库，不能读取已登记的工作区。'
        : '无法读取 Codex 项目数据库，请检查访问权限、占用情况或文件完整性。',
    };
  }
}
