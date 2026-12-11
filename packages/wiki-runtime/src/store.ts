import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { projectSchema, settingsSchema } from '@repo-atlas/wiki';
import type { WikiProject } from '@repo-atlas/wiki';

type StoreParams = { readonly directory: string };
type RootParams = { readonly root: string };
type ChangeParams = RootParams & { readonly change: (state: WikiProject) => WikiProject };

/** 读取插件私有数据，事务保存阅读偏好。 */
export class WikiStore {
  private readonly database: DatabaseSync;
  readonly directory: string;

  /** 插件数据沿用原有 SQLite 文件。 */
  constructor(params: StoreParams) {
    mkdirSync(params.directory, { recursive: true, mode: 0o700 });
    this.directory = params.directory;
    this.database = new DatabaseSync(join(params.directory, 'wiki.sqlite'));
    this.database.exec(
      'PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS wiki_projects (root TEXT PRIMARY KEY, data TEXT NOT NULL)',
    );
  }

  /** 插件卸载时关闭自身的数据库连接。 */
  close(): void {
    this.database.close();
  }

  /** 缺失项目返回空档案，损坏的记录保留并报告错误。 */
  read(params: RootParams): WikiProject {
    const row = this.database
      .prepare('SELECT data FROM wiki_projects WHERE root = ?')
      .get(params.root);
    if (!row)
      return {
        root: params.root,
        settings: settingsSchema.parse({}),
        job: null,
        manifest: null,
      };
    if (typeof row.data !== 'string') throw new Error('Wiki 数据格式错误。');
    return projectSchema.parse(JSON.parse(row.data));
  }

  /** 事务内读取最新档案，避免并发保存覆盖已有配置。 */
  change(params: ChangeParams): WikiProject {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const state = projectSchema.parse(params.change(this.read(params)));
      this.database
        .prepare(
          'INSERT INTO wiki_projects(root,data) VALUES(?,?) ON CONFLICT(root) DO UPDATE SET data=excluded.data',
        )
        .run(params.root, JSON.stringify(state));
      this.database.exec('COMMIT');
      return state;
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }
}
