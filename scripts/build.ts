import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { svgReactPlugin } from './svg.ts';

/** 把共享核心和 MCP 依赖包含在单个产物内，使 Codex 插件可以独立分发。 */
async function buildCodexPlugin(): Promise<void> {
  await build({
    entryPoints: ['plugins/codex/src/ui/index.ts'],
    outfile: 'plugins/codex/dist/workspace-ui.js',
    bundle: true,
    platform: 'browser',
    jsx: 'automatic',
    plugins: [svgReactPlugin()],
    format: 'iife',
    target: 'es2022',
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"' },
    legalComments: 'eof',
  });
  const script = await readFile('plugins/codex/dist/workspace-ui.js', 'utf8');
  const styles = await readFile('plugins/codex/dist/workspace-ui.css', 'utf8');
  await writeFile(
    'plugins/codex/dist/workspaces.html',
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RepoAtlas</title><style>body{margin:0}</style><style>${styles.replaceAll('</style', '<\\/style')}</style></head><body><div id="root" class="repo-atlas"></div><script>${script.replaceAll('</script', '<\\/script')}</script></body></html>`,
  );
  await build({
    entryPoints: ['plugins/codex/src/index.ts'],
    outfile: 'plugins/codex/dist/index.js',
    bundle: true,
    platform: 'node',
    loader: { '.svg': 'dataurl' },
    format: 'esm',
    target: 'node24',
    banner: {
      js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
    },
    legalComments: 'eof',
  });
  await writeFile('plugins/codex/dist/package.json', '{"type":"module"}\n');
}

/** 产出 DSH 独立 Host + Client 包，使用宿主 React 和工具服务。 */
async function buildDeepSeekPlugin(): Promise<void> {
  const directory = 'plugins/deepseek/dist';
  await build({
    entryPoints: ['plugins/deepseek/src/index.ts'],
    outfile: `${directory}/index.js`,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    banner: {
      js: "import { createRequire as createRepoAtlasRequire } from 'node:module'; const require = createRepoAtlasRequire(import.meta.url);",
    },
    legalComments: 'eof',
  });
  await build({
    entryPoints: ['plugins/deepseek/src/ui/index.tsx'],
    outfile: `${directory}/client.js`,
    bundle: true,
    platform: 'browser',
    jsx: 'automatic',
    plugins: [svgReactPlugin()],
    format: 'cjs',
    target: 'es2022',
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"' },
    external: ['react'],
    alias: { 'react/jsx-runtime': './plugins/deepseek/src/ui/jsx-runtime.ts' },
    loader: { '.css': 'text' },
    banner: {
      js: 'window.__ModuleLoader__.load({id:"dsh-repo-atlas",factory:(require)=>{var module={exports:{}};var exports=module.exports;',
    },
    footer: { js: 'return module.exports;}});' },
    legalComments: 'eof',
  });
  const manifest: unknown = JSON.parse(
    await readFile('plugins/deepseek/package.json', 'utf8'),
  );
  if (
    !manifest ||
    typeof manifest !== 'object' ||
    !('name' in manifest) ||
    typeof manifest.name !== 'string' ||
    !('version' in manifest) ||
    typeof manifest.version !== 'string' ||
    !('description' in manifest) ||
    typeof manifest.description !== 'string'
  )
    throw new Error('DSH 插件清单无效。');
  await writeFile(
    `${directory}/package.json`,
    `${JSON.stringify(
      {
        name: manifest.name,
        version: manifest.version,
        private: true,
        type: 'module',
        main: './index.js',
        exports: {
          '.': './index.js',
          './client': './client.js',
          './package.json': './package.json',
        },
        description: manifest.description,
        engines: { node: '>=24.0.0' },
        dsh: {
          bundle: { patch: './cordis.patch.yml' },
          client: {
            inject: [
              '@deepseek-ai/dsh-client-connection',
              '@deepseek-ai/dsh-client-ui-slots',
            ],
            platform: 'web',
          },
        },
      },
      null,
      2,
    )}\n`,
  );
  await writeFile(
    `${directory}/cordis.patch.yml`,
    await readFile('plugins/deepseek/cordis.patch.yml', 'utf8'),
  );
}

// TypeScript 不复制静态资源；共享包的公开入口从 dist 引用同目录下的 SVG。
await cp('packages/ui/src/assets', 'packages/ui/dist/assets', { recursive: true });
await buildCodexPlugin();
await buildDeepSeekPlugin();
// 构建目录可能保留旧版本的生成 Skill，打包前从产物中移除。
await Promise.all(
  [
    'packages/wiki-runtime/dist',
    'plugins/codex/dist',
    'plugins/deepseek/dist',
    'plugins/codex/dist/plugin/dist',
  ].map((directory) => rm(`${directory}/skills`, { recursive: true, force: true })),
);
// TypeScript 增量编译不会删除旧模块，避免已移除的自动引用入口残留在分发目录。
await Promise.all(
  [
    'packages/wiki/dist/reference-context',
    'packages/wiki-runtime/dist/reference',
    'plugins/codex/lib/wiki/reference-hook',
    'plugins/deepseek/lib/wiki/reference',
  ].flatMap((path) =>
    ['.js', '.d.ts'].map((extension) => rm(`${path}${extension}`, { force: true })),
  ),
);
await rm('plugins/codex/dist/plugin/hooks', { recursive: true, force: true });
