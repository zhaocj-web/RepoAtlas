import { realpath, readdir, stat, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { WikiProject } from '@repo-atlas/wiki';
import { settingsSchema, resolveModel } from '@repo-atlas/wiki';
import type { WikiModelClient } from './model-client.ts';
import type { WikiStore } from './store.ts';
import type { WikiEngine } from './engine.ts';
import { digest, gitRead } from './scanner.ts';
import { exportWiki } from './export.ts';
import { modelInputLogName } from './job-log.ts';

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
    ...params.state,
    job: job
      ? { ...job, snapshot: job.snapshot ? { ...job.snapshot, sources: [] } : null }
      : null,
    manifest: manifest
      ? { ...manifest, snapshot: { ...manifest.snapshot, sources: [] } }
      : null,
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
  readonly client: WikiModelClient;
  readonly engine: WikiEngine;
  readonly registeredRoots: () => Promise<readonly string[]>;
  readonly host: string;
  readonly provider: string;
  readonly modelNotice: string;
};

/** 把共用 Wiki 操作交给宿主桥接，校验输入和当前登记根目录。 */
export function createWikiOperations(
  params: WikiOperationsParams,
): readonly WikiOperation[] {
  const store = params.store;
  const client = params.client;
  const engine = params.engine;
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
    name: 'wiki_models',
    title: `读取 ${params.host} Wiki 模型`,
    schema: z.object({}),
    readOnly: true,
    execute: async () => ({
      models: await client.models(),
      provider: params.provider,
      notice: params.modelNotice,
    }),
  });
  register({
    name: 'wiki_status',
    title: '读取 Wiki 状态',
    schema: rootInput,
    readOnly: true,
    execute: async (input) => ({
      project: view({ state: engine.state({ root: await root(input) }) }),
    }),
  });
  register({
    name: 'wiki_settings',
    title: '保存 Wiki 配置',
    schema: z.object({ ...rootInput.shape, settings: settingsSchema }),
    readOnly: false,
    execute: async (input) => {
      const path = await root(input);
      const models = await client.models();
      for (const selection of [
        input.settings.model,
        ...Object.values(input.settings.roles),
      ])
        resolveModel({ selection, models });
      if (
        input.settings.autoUpdate &&
        !(await gitRead({ root: path, args: ['rev-parse', '--verify', 'HEAD'] }))
      )
        throw new Error('自动更新需要有提交记录的 Git 仓库。');
      const state = store.change({
        root: path,
        change: (current) => ({ ...current, settings: input.settings }),
      });
      return { project: view({ state }) };
    },
  });
  register({
    name: 'wiki_generate',
    title: '生成或更新 Wiki',
    schema: z.object({
      ...rootInput.shape,
      mode: z.enum(['generate', 'update', 'resume']),
    }),
    readOnly: false,
    execute: async (input) => ({
      project: view({
        state: await engine.start({
          root: await root(input),
          mode: input.mode === 'update' ? 'update' : 'generate',
          resume: input.mode === 'resume',
        }),
      }),
    }),
  });
  register({
    name: 'wiki_control',
    title: '暂停或取消 Wiki',
    schema: z.object({ ...rootInput.shape, action: z.enum(['pause', 'cancel']) }),
    readOnly: false,
    execute: async (input) => ({
      project: view({
        state: engine.control({ root: await root(input), action: input.action }),
      }),
    }),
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
        throw new Error('生成任务已更新，请刷新页面后重新查看引用。');
      const snapshot = input.jobId ? state.job?.snapshot : state.manifest?.snapshot;
      const source = snapshot?.sources.find((source) => source.path === input.path);
      if (
        !source ||
        input.startLine < source.startLine ||
        input.endLine > source.endLine ||
        input.endLine < input.startLine ||
        input.endLine - input.startLine > 250
      )
        throw new Error('引用超出当前文档源码快照范围。');
      return {
        path: source.path,
        hash: source.hash,
        startLine: input.startLine,
        text: source.text
          .split('\n')
          .slice(input.startLine - source.startLine, input.endLine - source.startLine + 1)
          .join('\n'),
      };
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
      if (store.active({ root: path })) throw new Error('生成过程中不能清理版本。');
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
          .map((file) => modelInputLogName({ jobId: file.name.slice(4, -5) }))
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
