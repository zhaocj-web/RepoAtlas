import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

type ConfigureRuntimeParams = {
  readonly source: URL;
  readonly destination: URL;
};

/** 仅在本机安装副本中固定 Node 路径，源码声明保持可移植。 */
async function configureRuntime(params: ConfigureRuntimeParams): Promise<void> {
  const manifest: unknown = JSON.parse(await readFile(params.source, 'utf8'));
  if (typeof manifest !== 'object' || manifest === null || !('mcpServers' in manifest)) {
    throw new Error('Invalid MCP manifest.');
  }
  const servers = manifest.mcpServers;
  if (
    typeof servers !== 'object' ||
    servers === null ||
    !('repo-atlas-codex' in servers)
  ) {
    throw new Error('Missing RepoAtlas MCP server.');
  }
  const server = servers['repo-atlas-codex'];
  if (
    typeof server !== 'object' ||
    server === null ||
    !('command' in server) ||
    server.command !== 'node'
  ) {
    throw new Error('Expected a Node.js RepoAtlas MCP server.');
  }
  const configured = {
    ...manifest,
    mcpServers: {
      ...servers,
      'repo-atlas-codex': {
        ...server,
        env: {
          PATH: `${dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`,
        },
      },
    },
  };
  await writeFile(params.destination, `${JSON.stringify(configured, null, 2)}\n`);
}

/** 准备独立安装包并通过 Codex CLI 安装；不修改宿主 Node 或其他插件。 */
async function installCodex(): Promise<void> {
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 24) {
    throw new Error('Installing RepoAtlas requires Node.js 24 or newer.');
  }
  const root = new URL('../', import.meta.url);
  const source = new URL('plugins/codex/', root);
  const destination = new URL('dist/plugin/', source);
  await mkdir(new URL('dist/', destination), { recursive: true });
  for (const file of [
    'plugin.json',
    '.codex-plugin',
    'dist/index.js',
    'dist/package.json',
    'dist/skills',
    'dist/workspaces.html',
    'hooks',
  ]) {
    await cp(new URL(file, source), new URL(file, destination), { recursive: true });
  }
  const executable =
    process.env.REPO_ATLAS_CODEX_EXECUTABLE ||
    execFileSync('which', ['codex'], { encoding: 'utf8' }).trim();
  await writeFile(
    new URL('dist/runtime-config.json', destination),
    JSON.stringify({
      executable,
      ...(process.env.CODEX_HOME ? { codexHome: process.env.CODEX_HOME } : {}),
      ...(process.env.REPO_ATLAS_WIKI_DATA_DIR
        ? { directory: process.env.REPO_ATLAS_WIKI_DATA_DIR }
        : {}),
      ...(process.env.REPO_ATLAS_CODEX_STATE_DB
        ? { databasePath: process.env.REPO_ATLAS_CODEX_STATE_DB }
        : {}),
    }),
  );
  const hook = {
    description: 'RepoAtlas Wiki 自动引用',
    hooks: {
      UserPromptSubmit: [
        {
          hooks: [
            {
              type: 'command',
              command: `'${process.execPath.replaceAll("'", "'\\''")}' "${'${PLUGIN_ROOT}'}/dist/index.js" --reference`,
              timeout: 5,
              additionalContextLimit: 2500,
            },
          ],
        },
      ],
    },
  };
  await writeFile(
    new URL('hooks/hooks.json', destination),
    `${JSON.stringify(hook, null, 2)}\n`,
  );
  await cp(
    new URL('THIRD_PARTY_NOTICES.md', root),
    new URL('THIRD_PARTY_NOTICES.md', destination),
  );
  for (const file of ['mcp.json', '.mcp.json']) {
    await configureRuntime({
      source: new URL(file, source),
      destination: new URL(file, destination),
    });
  }
  const cwd = fileURLToPath(root);
  execFileSync('codex', ['plugin', 'marketplace', 'add', cwd, '--json'], {
    cwd,
    stdio: 'inherit',
  });
  execFileSync(
    'codex',
    ['plugin', 'add', 'repo-atlas-codex@repo-atlas-local', '--json'],
    {
      cwd,
      stdio: 'inherit',
    },
  );
}

await installCodex();
