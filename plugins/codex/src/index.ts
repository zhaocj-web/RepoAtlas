import { homedir } from 'node:os';
import { join, isAbsolute } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server/create-server.js';

/** 唯一启动入口：读取环境配置并启动 MCP 服务，供 Codex 调用工作区工具。 */
async function main(): Promise<void> {
  const codexHome = process.env.CODEX_HOME || join(homedir(), '.codex');
  const databasePath =
    process.env.REPO_ATLAS_CODEX_STATE_DB || join(codexHome, 'state_5.sqlite');
  if (!isAbsolute(databasePath)) {
    throw new Error('Database path must be absolute');
  }

  const server = createServer({ databasePath });
  await server.connect(new StdioServerTransport());
}

await main();
