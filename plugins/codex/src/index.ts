import { homedir } from 'node:os';
import { join, isAbsolute } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server/create-server.ts';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { referenceHook } from './wiki/reference-hook.ts';

/** 唯一启动入口：读取环境配置并启动 MCP 服务，供 Codex 调用工作区工具。 */
async function main(): Promise<void> {
  let installed: {
    directory?: string | undefined;
    executable?: string | undefined;
    databasePath?: string | undefined;
    codexHome?: string | undefined;
  } = {};
  try {
    installed = z
      .object({
        directory: z.string().optional(),
        executable: z.string().optional(),
        databasePath: z.string().optional(),
        codexHome: z.string().optional(),
      })
      .parse(
        JSON.parse(
          await readFile(new URL('./runtime-config.json', import.meta.url), 'utf8'),
        ),
      );
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT'))
      throw error;
  }
  const codexHome =
    process.env.CODEX_HOME || installed.codexHome || join(homedir(), '.codex');
  const databasePath =
    process.env.REPO_ATLAS_CODEX_STATE_DB ||
    installed.databasePath ||
    join(codexHome, 'state_5.sqlite');
  const directory =
    process.env.REPO_ATLAS_WIKI_DATA_DIR ||
    installed.directory ||
    join(codexHome, 'repo-atlas');
  const executable =
    process.env.REPO_ATLAS_CODEX_EXECUTABLE || installed.executable || 'codex';
  if (!isAbsolute(databasePath)) {
    throw new Error('Database path must be absolute');
  }

  if (!isAbsolute(directory)) throw new Error('Wiki data directory must be absolute');
  if (process.argv.includes('--reference')) {
    try {
      await referenceHook({ directory });
    } catch {
      /* 引用失败不阻塞用户消息，也不注入旧数据。 */
    }
    return;
  }
  const server = createServer({ databasePath, directory, executable, codexHome });
  await server.connect(new StdioServerTransport());
}

await main();
