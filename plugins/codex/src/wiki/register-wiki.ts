import { realpath, readdir, stat, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp';
import type { WikiProject } from '@repo-atlas/wiki';
import { settingsSchema, resolveModel } from '@repo-atlas/wiki';
import { readCodexWorkspaces } from '../workspaces/read-workspaces.ts';
import { WikiStore } from './store.ts';
import { CodexModelClient } from './model-client.ts';
import { WikiEngine } from './engine.ts';
import { digest, gitRead } from './scanner.ts';
import { exportWiki } from './export.ts';

export type RegisterWikiParams = {
  readonly server: McpServer;
  readonly databasePath: string;
  readonly directory: string;
  readonly executable: string;
  readonly codexHome: string;
};
const rootInput = z.object({ root: z.string().min(1) });
type RootParams = z.infer<typeof rootInput>;
type RegisterToolParams<T extends z.ZodRawShape> = {
  readonly name: string;
  readonly title: string;
  readonly schema: T;
  readonly readOnly: boolean;
  readonly execute: (input: z.infer<z.ZodObject<T>>) => Promise<Record<string, unknown>>;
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

/** 注册 Wiki 工具；所有项目读取和写入严格限定到 Codex 已登记根目录。 */
export function registerWiki(params: RegisterWikiParams): WikiEngine {
  const server = params.server;
  const store = new WikiStore({ directory: params.directory });
  const client = new CodexModelClient({
    executable: params.executable,
    codexHome: params.codexHome,
    directory: params.directory,
  });
  /** 从宿主数据库重新确认当前登记目录，错误不替换为空列表。 */
  async function registeredRoots(): Promise<readonly string[]> {
    const result = await readCodexWorkspaces({ databasePath: params.databasePath });
    if (result.status === 'error' || result.status === 'unsupported')
      throw new Error(result.message);
    const paths = await Promise.allSettled(
      result.workspaces
        .flatMap((workspace) => workspace.paths)
        .map((path) => realpath(path)),
    );
    return paths.flatMap((path) => (path.status === 'fulfilled' ? [path.value] : []));
  }
  const engine = new WikiEngine({ store, client, registeredRoots });
  /** 每次工具调用重新校验真实路径，不信任浏览器传入任意目录。 */
  async function root(params: RootParams): Promise<string> {
    const path = await realpath(params.root);
    if (!(await registeredRoots()).includes(path))
      throw new Error('此目录不是当前 Codex 登记的工作区根目录。');
    return path;
  }
  /** 统一工具错误协议，避免在 UI 中保留假成功状态。 */
  function register<T extends z.ZodRawShape>(params: RegisterToolParams<T>): void {
    server.registerTool(
      params.name,
      {
        title: params.title,
        inputSchema: z.object(params.schema),
        annotations: {
          readOnlyHint: params.readOnly,
          destructiveHint: params.name === 'wiki_cleanup',
          idempotentHint: params.readOnly,
          openWorldHint: !params.readOnly,
        },
        _meta: { ui: { visibility: ['app', 'model'] } },
      },
      async (input: unknown) => {
        try {
          const result = await params.execute(z.object(params.schema).parse(input));
          return {
            content: [{ type: 'text' as const, text: JSON.stringify(result) }],
            structuredContent: result,
          };
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Wiki 操作失败。';
          return {
            isError: true,
            content: [{ type: 'text' as const, text: message }],
            structuredContent: { error: message },
          };
        }
      },
    );
  }
  register({
    name: 'wiki_models',
    title: '读取 Codex Wiki 模型',
    schema: {},
    readOnly: true,
    execute: async () => ({
      models: await client.models(),
      provider: 'Codex / OpenAI',
      notice:
        '使用 Codex 登录和内置模型；默认项取自模型目录。生成会话不继承其他 MCP、插件及项目执行规则。',
    }),
  });
  register({
    name: 'wiki_status',
    title: '读取 Wiki 状态',
    schema: rootInput.shape,
    readOnly: true,
    execute: async (input) => ({
      project: view({ state: engine.state({ root: await root(input) }) }),
    }),
  });
  register({
    name: 'wiki_settings',
    title: '保存 Wiki 配置',
    schema: { ...rootInput.shape, settings: settingsSchema },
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
    schema: { ...rootInput.shape, mode: z.enum(['generate', 'update', 'resume']) },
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
    schema: { ...rootInput.shape, action: z.enum(['pause', 'cancel']) },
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
    schema: rootInput.shape,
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
    schema: {
      ...rootInput.shape,
      jobId: z.string().min(1).optional(),
      path: z.string(),
      startLine: z.number().int().positive(),
      endLine: z.number().int().positive(),
    },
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
    schema: {
      ...rootInput.shape,
      keepJobs: z.number().int().min(1).max(1000).optional(),
      keepRevisions: z.number().int().min(1).max(100).optional(),
      olderThanDays: z.number().int().min(1).max(3650).optional(),
      previewToken: z.string().optional(),
    },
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
      const files = [
        ...allFiles.filter((file) => file.name.startsWith('job-')).slice(keepJobs),
        ...allFiles.filter((file) => !file.name.startsWith('job-')).slice(keepRevisions),
      ].filter(
        (file) =>
          file.name !== `${activeRevision}.json` &&
          file.name !== `job-${project.job?.id}.json` &&
          file.info.mtimeMs < Date.now() - olderThanDays * 86400000,
      );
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
  return engine;
}
