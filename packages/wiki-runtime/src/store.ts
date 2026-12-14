import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { projectSchema, settingsSchema } from '@repo-atlas/wiki';
import type { WikiProject } from '@repo-atlas/wiki';
import { analysisRunSchema } from '@repo-atlas/wiki';
import type { AnalysisRun } from '@repo-atlas/wiki';

type StoreParams = { readonly directory: string };
type RootParams = { readonly root: string };
type ChangeParams = RootParams & { readonly change: (state: WikiProject) => WikiProject };

/** 读取插件私有数据，事务保存阅读偏好。 */
export class WikiStore {
  private readonly database: DatabaseSync;
  readonly directory: string;
  onClose: (() => void) | undefined;

  /** 插件数据沿用原有 SQLite 文件。 */
  constructor(params: StoreParams) {
    mkdirSync(params.directory, { recursive: true, mode: 0o700 });
    this.directory = params.directory;
    this.database = new DatabaseSync(join(params.directory, 'wiki.sqlite'));
    this.database.exec(
      'PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS wiki_projects (root TEXT PRIMARY KEY, data TEXT NOT NULL)',
    );
    this.database.exec(
      'CREATE TABLE IF NOT EXISTS project_analyses (id TEXT PRIMARY KEY, root TEXT NOT NULL, created_at TEXT NOT NULL, data TEXT NOT NULL); CREATE INDEX IF NOT EXISTS project_analyses_root ON project_analyses(root, created_at)',
    );
  }

  /** 插件卸载时关闭自身的数据库连接。 */
  close(): void {
    this.onClose?.();
    this.database.close();
  }

  /** 历史任务各自保留；宿主异常退出后仍可读取最后一个检查点。 */
  readAnalysis(params: RootParams & { readonly id?: string }): AnalysisRun | null {
    const row = params.id
      ? this.database
          .prepare('SELECT data FROM project_analyses WHERE root = ? AND id = ?')
          .get(params.root, params.id)
      : this.database
          .prepare(
            'SELECT data FROM project_analyses WHERE root = ? ORDER BY created_at DESC LIMIT 1',
          )
          .get(params.root);
    if (!row) return null;
    if (typeof row.data !== 'string') throw new Error('项目分析记录损坏。');
    const run = analysisRunSchema.parse(JSON.parse(row.data));
    if (run.status === 'running') {
      try {
        process.kill(run.ownerPid, 0);
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ESRCH') {
          const interrupted: AnalysisRun = {
            ...run,
            status: 'interrupted',
            error: '执行进程已退出，保留最后检查点。',
          };
          this.saveAnalysis({ run: interrupted });
          return interrupted;
        }
        throw error;
      }
    }
    return run;
  }

  /** 仅写插件自己的数据库，每个检查点都校验契约。 */
  saveAnalysis(params: { readonly run: AnalysisRun }): void {
    const run = analysisRunSchema.parse(params.run);
    this.database
      .prepare(
        'INSERT INTO project_analyses(id,root,created_at,data) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data',
      )
      .run(run.id, run.root, run.createdAt, JSON.stringify(run));
  }

  /** 关闭宿主时同步标记，避免仍在运行的异步回调访问关闭连接。 */
  interruptAnalysis(params: { readonly id: string }): void {
    const row = this.database
      .prepare('SELECT data FROM project_analyses WHERE id = ?')
      .get(params.id);
    if (typeof row?.data !== 'string') return;
    const run = analysisRunSchema.parse(JSON.parse(row.data));
    if (run.status === 'running')
      this.saveAnalysis({
        run: { ...run, status: 'interrupted', error: '宿主关闭，已保留检查点。' },
      });
  }

  /** 列出历史分析摘要，不反复传输源码正文。 */
  listAnalyses(
    params: RootParams,
  ): readonly { id: string; createdAt: string; status: AnalysisRun['status'] }[] {
    return this.database
      .prepare(
        'SELECT data FROM project_analyses WHERE root = ? ORDER BY created_at DESC',
      )
      .all(params.root)
      .map((row) => {
        if (typeof row.data !== 'string') throw new Error('项目分析记录损坏。');
        const run = analysisRunSchema.parse(JSON.parse(row.data));
        return { id: run.id, createdAt: run.createdAt, status: run.status };
      });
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
