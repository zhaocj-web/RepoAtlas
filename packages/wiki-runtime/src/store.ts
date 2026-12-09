import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { projectSchema, settingsSchema } from '@repo-atlas/wiki';
import type { WikiProject } from '@repo-atlas/wiki';
import { recordJobLog } from './job-log.ts';
import type { JobLogMessage } from './job-log.ts';

export type StoreParams = { readonly directory: string };
type RootParams = { readonly root: string };
type ChangeParams = RootParams & {
  readonly change: (state: WikiProject) => WikiProject;
  readonly event?: JobLogMessage;
};
type LeaseParams = RootParams & { readonly owner: string };

/** 插件私有数据库；事务隔离多个 MCP 实例，不接触宿主项目数据库。 */
export class WikiStore {
  readonly database: DatabaseSync;
  readonly directory: string;
  readonly owner = randomUUID();

  /** 启动边界创建插件自身存储。 */
  constructor(params: StoreParams) {
    mkdirSync(params.directory, { recursive: true, mode: 0o700 });
    this.directory = params.directory;
    this.database = new DatabaseSync(join(params.directory, 'wiki.sqlite'));
    this.database.exec(
      'PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS wiki_projects (root TEXT PRIMARY KEY, data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS wiki_leases (root TEXT PRIMARY KEY, owner TEXT NOT NULL, expires INTEGER NOT NULL)',
    );
  }

  /** 缺失项目返回默认配置；损坏数据直接报错。 */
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
        blockedHead: null,
        autoUpdateNotice: null,
        hookLastSeenAt: null,
      };
    if (typeof row.data !== 'string') throw new Error('Wiki 数据格式错误。');
    return projectSchema.parse(JSON.parse(row.data));
  }

  /** 配置和任务状态通过事务更新，保留其他实例最新写入的字段。 */
  change(params: ChangeParams): WikiProject {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const previous = this.read(params);
      const next = params.change(previous);
      const state = projectSchema.parse({
        ...next,
        job:
          next.job &&
          recordJobLog({
            previous: previous.job,
            job: next.job,
            at: new Date().toISOString(),
            ...(params.event ? { event: params.event } : {}),
          }),
      });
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

  /** 只枚举插件已配置项目，不扫描电脑目录。 */
  list(): readonly WikiProject[] {
    return this.database
      .prepare('SELECT data FROM wiki_projects')
      .all()
      .map((row) => {
        if (typeof row.data !== 'string') throw new Error('Wiki 数据格式错误。');
        return projectSchema.parse(JSON.parse(row.data));
      });
  }

  /** 租约原子抢占，防止多个宿主连接重复生成同一个项目。 */
  acquire(params: RootParams): boolean {
    const result = this.database
      .prepare(
        'INSERT INTO wiki_leases(root,owner,expires) VALUES(?,?,?) ON CONFLICT(root) DO UPDATE SET owner=excluded.owner,expires=excluded.expires WHERE wiki_leases.expires < ?',
      )
      .run(params.root, this.owner, Date.now() + 60000, Date.now());
    return Number(result.changes) === 1;
  }

  /** 延长当前进程的租约；失去所有权时不覆盖新实例。 */
  heartbeat(params: RootParams): boolean {
    return (
      Number(
        this.database
          .prepare('UPDATE wiki_leases SET expires=? WHERE root=? AND owner=?')
          .run(Date.now() + 60000, params.root, this.owner).changes,
      ) === 1
    );
  }

  /** 判断任务是否仍由活跃实例持有。 */
  active(params: RootParams): boolean {
    return Boolean(
      this.database
        .prepare('SELECT root FROM wiki_leases WHERE root=? AND expires>?')
        .get(params.root, Date.now()),
    );
  }

  /** 只释放调用者自己的租约。 */
  release(params: LeaseParams): void {
    this.database
      .prepare('DELETE FROM wiki_leases WHERE root=? AND owner=?')
      .run(params.root, params.owner);
  }
}
