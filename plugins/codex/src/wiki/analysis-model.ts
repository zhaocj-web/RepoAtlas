import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { AnalysisModelParams } from '@repo-atlas/wiki-runtime';
import type { ListModelsParams } from './list-models.ts';
type CodexAnalysisParams = AnalysisModelParams & { readonly host: ListModelsParams };

/** 复用 Codex 登录的无工具模型调用，所有源码检索由共享运行时受限执行。 */
export async function callCodexAnalysis(params: CodexAnalysisParams): Promise<string> {
  params.signal.throwIfAborted();
  const directory = await mkdtemp(join(params.host.directory, 'analysis-request-'));
  try {
    const output = join(directory, 'result.json');
    const schema = join(directory, 'schema.json');
    await writeFile(schema, JSON.stringify(params.schema), { mode: 0o600 });
    const args = [
      'exec',
      '--ignore-user-config',
      '--ignore-rules',
      '--disable',
      'multi_agent',
      '--disable',
      'multi_agent_v2',
      '--disable',
      'shell_tool',
      '--disable',
      'unified_exec',
      '--disable',
      'plugins',
      '--disable',
      'hooks',
      '-c',
      'web_search="disabled"',
      '-c',
      'approval_policy="never"',
      '--ephemeral',
      '--sandbox',
      'read-only',
      '--skip-git-repo-check',
      '--json',
      '--output-schema',
      schema,
      '--output-last-message',
      output,
    ];
    if (params.config.model) args.push('--model', params.config.model.model);
    if (params.config.model?.reasoningEffort)
      args.push(
        '-c',
        `model_reasoning_effort=${JSON.stringify(params.config.model.reasoningEffort)}`,
      );
    args.push('-');
    await new Promise<void>((resolve, reject) => {
      const child = spawn(params.host.executable, args, {
        cwd: directory,
        env: { ...process.env, CODEX_HOME: params.host.codexHome },
        stdio: ['pipe', 'pipe', 'pipe'],
        signal: params.signal,
      });
      let diagnostic = '';
      // 仅保留尾部用于归类错误，不将宿主响应正文写入插件日志。
      child.stdout.on('data', (chunk: Buffer) => {
        diagnostic = (diagnostic + chunk.toString()).slice(-16000);
      });
      child.stderr.on('data', (chunk: Buffer) => {
        diagnostic = (diagnostic + chunk.toString()).slice(-16000);
      });
      child.on('error', reject);
      child.stdin.on('error', () => {
        /* close/error 统一返回结果。 */
      });
      child.on('close', (code) => {
        if (params.signal.aborted) reject(params.signal.reason);
        else if (code === 0) resolve();
        else if (/401|403|quota|unauthorized|usage limit/i.test(diagnostic))
          reject(new Error('Codex 登录、模型权限或配额不可用。'));
        else if (/invalid.*schema/i.test(diagnostic))
          reject(new Error('Codex 拒绝分析输出结构。'));
        else reject(new Error(`Codex 分析调用失败（退出码 ${code}）。`));
      });
      child.stdin.end(params.prompt);
    });
    params.signal.throwIfAborted();
    return await readFile(output, 'utf8');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
