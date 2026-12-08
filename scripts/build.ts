import { writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

/** 把共享核心和 MCP 依赖包含在单个产物内，使 Codex 插件可以独立分发。 */
async function buildCodexPlugin(): Promise<void> {
  await build({
    entryPoints: ['plugins/codex/src/index.ts'],
    outfile: 'plugins/codex/dist/index.js',
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    banner: {
      js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
    },
    legalComments: 'eof',
  });
  await writeFile('plugins/codex/dist/package.json', '{"type":"module"}\n');
}

/** 将 DSH 原生入口及共享逻辑打包为可独立安装的本地包，不包含 Codex 插件。 */
async function buildDeepSeekPlugin(): Promise<void> {
  await build({
    entryPoints: ['plugins/deepseek/src/index.ts'],
    outfile: 'plugins/deepseek/dist/index.js',
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    legalComments: 'eof',
  });
  await writeFile(
    'plugins/deepseek/dist/package.json',
    `${JSON.stringify(
      {
        name: 'dsh-repo-atlas',
        version: '0.1.0',
        private: true,
        type: 'module',
        main: './index.js',
        exports: './index.js',
        description: 'Read registered DeepSeek Harness workspaces.',
        engines: { node: '>=24.0.0' },
      },
      null,
      2,
    )}\n`,
  );
}

await buildCodexPlugin();
await buildDeepSeekPlugin();
