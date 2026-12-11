import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { z } from 'zod';
import { wikiModelSchema } from '@repo-atlas/wiki';
import { pluginVersion } from '../version.ts';

export type ListModelsParams = {
  readonly executable: string;
  readonly codexHome: string;
  readonly directory: string;
};

const responseSchema = z.object({
  id: z.number().optional(),
  result: z.unknown().optional(),
  error: z.unknown().optional(),
});
const pageSchema = z.object({
  data: z.array(wikiModelSchema),
  nextCursor: z.string().nullable(),
});
type Catalog = z.infer<typeof pageSchema>['data'];
type FinishParams = { readonly error?: Error };

/** 只通过 Codex 的 model/list 读取模型目录。 */
export async function listCodexModels(
  params: ListModelsParams,
): Promise<readonly Catalog[number][]> {
  const child = spawn(
    params.executable,
    ['--disable', 'plugins', '--disable', 'hooks', 'app-server', '--stdio'],
    {
      cwd: params.directory,
      env: { ...process.env, CODEX_HOME: params.codexHome },
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );
  const lines = createInterface({ input: child.stdout });
  child.stderr.resume();

  return await new Promise((resolve, reject) => {
    const models: Catalog = [];
    const cursors = new Set<string>();
    let done = false;
    const timer = setTimeout(
      () => finish({ error: new Error('Codex 模型目录读取超时。') }),
      20000,
    );

    /** 返回目录或错误并释放用于读取目录的进程。 */
    function finish(params: FinishParams = {}): void {
      if (done) return;
      done = true;
      clearTimeout(timer);
      lines.close();
      child.kill();
      if (params.error) reject(params.error);
      else resolve([...new Map(models.map((entry) => [entry.model, entry])).values()]);
    }

    lines.on('line', (line) => {
      try {
        const packet = responseSchema.parse(JSON.parse(line));
        if (packet.id !== 1 && packet.id !== 2) return;
        if (packet.error) {
          finish({ error: new Error('Codex 无法提供模型目录。') });
          return;
        }
        if (packet.id === 1) {
          child.stdin.write(`${JSON.stringify({ method: 'initialized', params: {} })}\n`);
          child.stdin.write(
            `${JSON.stringify({ id: 2, method: 'model/list', params: { limit: 100 } })}\n`,
          );
          return;
        }
        const page = pageSchema.parse(packet.result);
        models.push(...page.data);
        if (!page.nextCursor) {
          finish();
          return;
        }
        if (cursors.has(page.nextCursor)) {
          finish({ error: new Error('Codex 模型目录返回了重复分页。') });
          return;
        }
        cursors.add(page.nextCursor);
        child.stdin.write(
          `${JSON.stringify({ id: 2, method: 'model/list', params: { limit: 100, cursor: page.nextCursor } })}\n`,
        );
      } catch {
        finish({ error: new Error('Codex 模型目录返回格式不兼容。') });
      }
    });
    child.on('error', () =>
      finish({ error: new Error('无法启动 Codex 模型目录服务。') }),
    );
    child.on('close', () => finish({ error: new Error('Codex 模型目录服务提前退出。') }));
    child.stdin.on('error', () =>
      finish({ error: new Error('Codex 模型目录连接已断开。') }),
    );
    child.stdin.write(
      `${JSON.stringify({ id: 1, method: 'initialize', params: { clientInfo: { name: 'repo-atlas-wiki', version: pluginVersion }, capabilities: { experimentalApi: true } } })}\n`,
    );
  });
}
