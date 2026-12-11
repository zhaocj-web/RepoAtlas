import { realpath, readdir, stat, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { WikiProject } from '@repo-atlas/wiki';
import { wikiPreferencesSchema } from '@repo-atlas/wiki';
import { readWikiSource } from './source-reader.ts';
import type { WikiStore } from './store.ts';
import { digest } from './source-file.ts';
import { exportWiki } from './export.ts';

const rootInput = z.object({ root: z.string().min(1) });
type RootParams = z.infer<typeof rootInput>;
type RegisterToolParams<T> = {
  readonly name: string;
  readonly title: string;
  readonly schema: z.ZodType<T>;
  readonly readOnly: boolean;
  readonly execute: (input: T) => Promise<Record<string, unknown>>;
};

type ViewParams = { readonly state: WikiProject };

/** UI 返回状态和正文，不把大块源码快照反复发送到浏览器。 */
function view(params: ViewParams): WikiProject {
  const job = params.state.job;
  const manifest = params.state.manifest;
  return {
    root: params.state.root,
    settings: {
      language: params.state.settings.language,
      ...wikiPreferencesSchema.parse(params.state.settings),
    },
    hookLastSeenAt: params.state.hookLastSeenAt,
    job: job
      ? {
          id: job.id,
          createdAt: job.createdAt,
          outline: job.outline,
          directoryTree: job.directoryTree,
          directoryPreview: job.directoryPreview,
          pages: job.pages,
          snapshot: null,
        }
      : null,
    manifest: manifest ? { ...manifest, snapshot: { sources: [] } } : null,
  };
}

export type WikiOperation = {
  readonly name: string;
  readonly title: string;
  readonly schema: z.ZodType;
  readonly readOnly: boolean;
  readonly execute: (input: unknown) => Promise<Record<string, unknown>>;
};

type WikiOperationsParams = {
  readonly store: WikiStore;
  readonly registeredRoots: () => Promise<readonly string[]>;
  readonly host: string;
};

/** 把共用 Wiki 操作交给宿主桥接，校验输入和当前登记根目录。 */
export function createWikiOperations(
  params: WikiOperationsParams,
): readonly WikiOperation[] {
  const store = params.store;
  const operations: WikiOperation[] = [];

  /** 解析真实路径，输入必须是已登记根目录。 */
  async function root(input: RootParams): Promise<string> {
    const path = await realpath(input.root);
    if (!(await params.registeredRoots()).includes(path))
      throw new Error(`此目录不是当前 ${params.host} 登记的工作区根目录。`);
    return path;
  }

  /** 收集 schema 和执行函数，供工具和页面共用。 */
  function register<T>(input: RegisterToolParams<T>): void {
    operations.push({
      ...input,
      execute: async (value) => input.execute(input.schema.parse(value)),
    });
  }

  register({
    name: 'wiki_status',
    title: '读取 Wiki 状态',
    schema: rootInput,
    readOnly: true,
    execute: async (input) => ({
      project: view({ state: store.read({ root: await root(input) }) }),
    }),
  });
  register({
    name: 'wiki_settings',
    title: '保存 Wiki 阅读设置',
    schema: z.object({ ...rootInput.shape, settings: wikiPreferencesSchema }),
    readOnly: false,
    execute: async (input) => {
      const state = store.change({
        root: await root(input),
        change: (current) => ({
          ...current,
          settings: { ...current.settings, ...input.settings },
        }),
      });
      return { project: view({ state }) };
    },
  });
  register({
    name: 'wiki_export',
    title: '导出 Wiki 到项目',
    schema: rootInput,
    readOnly: false,
    execute: async (input) => {
      const path = await root(input);
      const manifest = store.read({ root: path }).manifest;
      if (!manifest) throw new Error('尚未发布 Wiki。');
      await exportWiki({ root: path, manifest, directory: store.directory });
      return {
        message: `已导出至 ${path}/.repo-atlas/wiki/${manifest.settings.language}`,
      };
    },
  });
  register({
    name: 'wiki_source',
    title: '读取 Wiki 引用快照',
    schema: z.object({
      ...rootInput.shape,
      jobId: z.string().min(1).optional(),
      path: z.string(),
      startLine: z.number().int().positive(),
      endLine: z.number().int().positive(),
    }),
    readOnly: true,
    execute: async (input) => {
      const state = store.read({ root: await root(input) });
      if (input.jobId && state.job?.id !== input.jobId)
        throw new Error('保存记录已更新，请重新打开 Wiki 查看引用。');
      const snapshot = input.jobId ? state.job?.snapshot : state.manifest?.snapshot;
      return readWikiSource({
        ...input,
        sources: snapshot?.sources ?? [],
        maxLines: 251,
      });
    },
  });
  register({
    name: 'wiki_cleanup',
    title: '清理旧 Wiki 版本',
    schema: z.object({
      ...rootInput.shape,
      keepJobs: z.number().int().min(1).max(1000).optional(),
      keepRevisions: z.number().int().min(1).max(100).optional(),
      olderThanDays: z.number().int().min(1).max(3650).optional(),
      previewToken: z.string().optional(),
    }),
    readOnly: false,
    execute: async (input) => {
      const path = await root(input);
      const directory = join(store.directory, 'history', digest({ text: path }));
      let names: string[];
      try {
        names = await readdir(directory);
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
          return { files: [], bytes: 0, token: '' };
        throw error;
      }
      const project = store.read({ root: path });
      const activeRevision = project.manifest?.revision;
      const keepJobs = input.keepJobs ?? project.settings.keepJobs;
      const keepRevisions = input.keepRevisions ?? project.settings.keepRevisions;
      const olderThanDays = input.olderThanDays ?? project.settings.olderThanDays;
      const allFiles = (
        await Promise.all(
          names
            .filter((name) => /^(?:job-)?[a-f0-9-]+\.json$/.test(name))
            .map(async (name) => ({ name, info: await stat(join(directory, name)) })),
        )
      ).sort((a, b) => b.info.mtimeMs - a.info.mtimeMs);
      const archives = [
        ...allFiles.filter((file) => file.name.startsWith('job-')).slice(keepJobs),
        ...allFiles.filter((file) => !file.name.startsWith('job-')).slice(keepRevisions),
      ].filter(
        (file) =>
          file.name !== `${activeRevision}.json` &&
          file.name !== `job-${project.job?.id}.json` &&
          file.info.mtimeMs < Date.now() - olderThanDays * 86400000,
      );
      const namesSet = new Set(names);
      const logs = await Promise.all(
        archives
          .filter((file) => file.name.startsWith('job-'))
          .map((file) => file.name.replace(/\.json$/, '.model-input.jsonl'))
          .filter((name) => namesSet.has(name))
          .map(async (name) => ({ name, info: await stat(join(directory, name)) })),
      );
      const files = [...archives, ...logs];
      const token = digest({
        text: JSON.stringify(
          files.map((file) => [file.name, file.info.size, file.info.mtimeMs]),
        ),
      });
      if (input.previewToken !== undefined) {
        if (input.previewToken !== token) throw new Error('清理预览已变化，请重新预览。');
        for (const file of files) {
          await rm(join(directory, file.name));
        }
      }
      return {
        files: files.map((file) => file.name),
        bytes: files.reduce((total, file) => total + file.info.size, 0),
        token,
        deleted: input.previewToken !== undefined,
      };
    },
  });
  return operations;
}
