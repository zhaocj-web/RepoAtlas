import { readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { transform } from '@svgr/core';
import type { Plugin } from 'esbuild';

/** 将本地 SVG 编译为组件，保留 currentColor 和 SVG 元素上的宿主样式。 */
export function svgReactPlugin(): Plugin {
  return {
    name: 'repo-atlas-svg-react',
    setup(build) {
      build.onLoad({ filter: /\.svg$/ }, async (args) => {
        if (args.suffix !== '?react') return;
        const source = await readFile(args.path, 'utf8');
        const contents = await transform(
          source,
          {
            plugins: ['@svgr/plugin-jsx'],
            runtimeConfig: false,
            svgo: false,
            jsxRuntime: 'automatic',
            expandProps: 'end',
          },
          {
            componentName: 'SvgIcon',
            filePath: args.path,
            caller: { name: 'repo-atlas-build' },
          },
        );
        return { contents, loader: 'jsx', resolveDir: dirname(args.path) };
      });
    },
  };
}
