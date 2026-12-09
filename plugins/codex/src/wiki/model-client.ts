import { pluginVersion } from '../version.ts';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { modelSchema } from '@repo-atlas/wiki';
import type { WikiModel } from '@repo-atlas/wiki';
import { ModelCallExitError, ModelCallTimeoutError } from '@repo-atlas/wiki-runtime';
import type { GenerateParams, WikiModelClient } from '@repo-atlas/wiki-runtime';

export type ModelClientParams = {
  readonly executable: string;
  readonly directory: string;
  readonly codexHome: string;
};
/** 只使用 Codex 登录和内置模型，不继承其他插件、MCP、项目规则或执行工具。 */
export class CodexModelClient implements WikiModelClient {
  readonly options: ModelClientParams;
  /** 运行时配置只从启动边界传入。 */
  constructor(params: ModelClientParams) {
    this.options = params;
  }

  /** 从已安装 Codex 实时读取模型能力，不硬编码模型名单。 */
  async models(): Promise<readonly WikiModel[]> {
    const child = spawn(
      this.options.executable,
      [
        '--disable',
        'plugins',
        '--disable',
        'hooks',
        '-c',
        'model_provider="openai"',
        'app-server',
        '--stdio',
      ],
      { stdio: ['pipe', 'pipe', 'pipe'], cwd: this.options.directory },
    );
    const lines = createInterface({ input: child.stdout });
    child.stderr.resume();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error('Codex 模型目录读取超时。'));
      }, 30000);
      let done = false;
      const models: WikiModel[] = [];
      /** 终结 RPC 并回收进程。 */
      function finish(params: { readonly error: Error | null }): void {
        if (done) return;
        done = true;
        clearTimeout(timer);
        lines.close();
        child.kill();
        if (params.error) reject(params.error);
        else resolve(models);
      }
      lines.on('line', (line) => {
        try {
          const packet = z
            .object({
              id: z.number().optional(),
              result: z.unknown().optional(),
              error: z.unknown().optional(),
            })
            .parse(JSON.parse(line));
          if (packet.error) {
            finish({ error: new Error('Codex 拒绝读取模型目录。') });
            return;
          }
          if (packet.id === 1) {
            child.stdin.write(
              `${JSON.stringify({ method: 'initialized', params: {} })}\n`,
            );
            child.stdin.write(
              `${JSON.stringify({ id: 2, method: 'model/list', params: { limit: 100 } })}\n`,
            );
          } else if (packet.id === 2) {
            const result = z
              .object({ data: z.array(modelSchema), nextCursor: z.string().nullable() })
              .parse(packet.result);
            models.push(...result.data);
            if (result.nextCursor)
              child.stdin.write(
                `${JSON.stringify({ id: 2, method: 'model/list', params: { limit: 100, cursor: result.nextCursor } })}\n`,
              );
            else finish({ error: null });
          }
        } catch {
          finish({ error: new Error('Codex 模型目录返回格式不兼容。') });
        }
      });
      child.on('error', () =>
        finish({
          error: new Error('无法启动 Codex，请检查插件配置的 Codex 可执行文件。'),
        }),
      );
      child.on('exit', () => {
        if (!done) finish({ error: new Error('Codex 模型服务提前退出。') });
      });
      child.stdin.on('error', () =>
        finish({ error: new Error('Codex 模型连接已断开。') }),
      );
      child.stdin.write(
        `${JSON.stringify({ id: 1, method: 'initialize', params: { clientInfo: { name: 'repo-atlas-wiki', version: pluginVersion }, capabilities: { experimentalApi: true } } })}\n`,
      );
    });
  }

  /** 临时只读模型会话；仅将快照交给模型，不创建持久聊天。 */
  async generate<T>(params: GenerateParams<T>): Promise<T> {
    const directory = await mkdtemp(join(this.options.directory, 'request-'));
    const output = join(directory, 'result.json');
    try {
      await writeFile(
        join(directory, 'schema.json'),
        JSON.stringify(z.toJSONSchema(params.schema)),
        { mode: 0o600 },
      );
      const args = [
        'exec',
        '--ignore-user-config',
        '--ignore-rules',
        '--disable',
        'multi_agent',
        '--disable',
        'multi_agent_v2',
        '-c',
        'web_search="disabled"',
        '-c',
        'approval_policy="never"',
        '--disable',
        'shell_tool',
        '--disable',
        'unified_exec',
        '--disable',
        'plugins',
        '--disable',
        'hooks',
        '--ephemeral',
        '--sandbox',
        'read-only',
        '--skip-git-repo-check',
        '--model',
        params.model.model,
        '--json',
        '--output-schema',
        join(directory, 'schema.json'),
        '--output-last-message',
        output,
      ];
      if (params.model.reasoningEffort)
        args.push(
          '-c',
          `model_reasoning_effort=${JSON.stringify(params.model.reasoningEffort)}`,
        );
      args.push('-');
      await new Promise<void>((resolve, reject) => {
        const signal = AbortSignal.any([
          params.signal,
          AbortSignal.timeout(params.timeoutMs),
        ]);
        /** 进程取消可能先触发 error，再触发 close。两个事件统一报告原因。 */
        function abortError(): Error {
          return params.signal.aborted
            ? new Error('生成已停止。')
            : new ModelCallTimeoutError();
        }
        const child = spawn(this.options.executable, args, {
          cwd: directory,
          env: { ...process.env, CODEX_HOME: this.options.codexHome },
          stdio: ['pipe', 'pipe', 'pipe'],
          signal,
          killSignal: 'SIGTERM',
        });
        let errors = '';
        child.stdout.on('data', (data: Buffer) => {
          errors = (errors + data.toString()).slice(-16000);
        });
        child.stderr.on('data', (data: Buffer) => {
          errors = (errors + data.toString()).slice(-16000);
        });
        child.on('error', (error) => reject(signal.aborted ? abortError() : error));
        child.stdin.on('error', () => {
          /* 进程退出由 close 统一报告。 */
        });
        child.on('close', (code) => {
          if (signal.aborted) reject(abortError());
          else if (code === 0) resolve();
          else if (/invalid_json_schema|invalid schema for response_format/i.test(errors))
            reject(
              new Error('Codex 拒绝了 Wiki 请求的输出结构，请更新 RepoAtlas 插件。'),
            );
          else if (
            /401|403|unauthori[sz]ed|authentication|quota|usage limit|insufficient/i.test(
              errors,
            )
          )
            reject(new Error('Codex 登录、权限或配额不可用；请在宿主处理后恢复任务。'));
          else if (
            /429|rate.limit|connection|network|502|503|504|timed.out/i.test(errors)
          )
            reject(new Error('暂时无法连接模型服务，请稍后恢复任务。'));
          else
            reject(
              new ModelCallExitError({
                message:
                  code === null
                    ? 'Codex 模型进程异常退出。'
                    : `Codex 模型进程异常退出（退出码 ${code}）。`,
              }),
            );
        });
        child.stdin.end(params.prompt);
      });
      const response = await readFile(output, 'utf8');
      let value: unknown;
      try {
        value = JSON.parse(response);
      } catch {
        throw new Error('模型返回的结果不是有效 JSON。');
      }
      const parsed = params.schema.safeParse(value);
      if (!parsed.success) {
        const fields = parsed.error.issues
          .slice(0, 3)
          .map((issue) => issue.path.join('.'))
          .filter(Boolean);
        const context = fields.length ? `（${fields.join('、')}）` : '';
        throw new Error(`模型返回的结果不符合预期结构${context}。`);
      }
      return parsed.data;
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
}
