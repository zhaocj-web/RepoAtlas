import { posix } from 'node:path';
import { parse } from 'jsonc-parser/lib/esm/main.js';
import type { ParseError } from 'jsonc-parser/lib/esm/main.js';
import { z } from 'zod';
import type { Source } from '@repo-atlas/wiki';

type SourceAlias = {
  readonly pattern: string;
  readonly targets: readonly string[];
};
type ReadAliasesParams = { readonly sources: readonly Source[] };
type ResolvePathParams = {
  readonly specifier: string;
  readonly importer: string;
  readonly aliases: readonly SourceAlias[];
};
type RelatedSourcePathsParams = ReadAliasesParams & {
  readonly knownPaths: ReadonlySet<string>;
  readonly aliases: readonly SourceAlias[];
};

const configSchema = z.object({
  compilerOptions: z.object({
    baseUrl: z.string().optional(),
    paths: z.record(z.string(), z.array(z.string())),
  }),
});
const extensions = ['.ts', '.tsx', '.js', '.jsx', '.vue', '.mjs', '.cjs'];

/** 从冻结的根级 tsconfig 读取显式别名，不执行构建配置。 */
export function readSourceAliases(params: ReadAliasesParams): readonly SourceAlias[] {
  const config = params.sources.find((source) => source.path === 'tsconfig.json');
  if (!config || config.truncated) return [];
  const errors: ParseError[] = [];
  const value: unknown = parse(config.text, errors, { allowTrailingComma: true });
  if (errors.length) return [];
  const validated = configSchema.safeParse(value);
  if (!validated.success) return [];
  const base = validated.data.compilerOptions.baseUrl ?? '.';
  if (posix.isAbsolute(base)) return [];
  return Object.entries(validated.data.compilerOptions.paths)
    .map(([pattern, targets]) => ({
      pattern,
      targets: targets
        .filter((target) => !posix.isAbsolute(target))
        .map((target) => posix.join(base, target)),
    }))
    .sort(
      (a, b) =>
        (b.pattern.split('*')[0]?.length ?? 0) - (a.pattern.split('*')[0]?.length ?? 0),
    );
}

/** 精确别名优先，其次使用具有最长匹配前缀的通配别名。 */
function importPaths(params: ResolvePathParams): readonly string[] {
  if (/^\.{1,2}\//.test(params.specifier))
    return [posix.join(posix.dirname(params.importer), params.specifier)];
  const exact = params.aliases.find((alias) => alias.pattern === params.specifier);
  if (exact) return exact.targets;
  for (const alias of params.aliases) {
    const wildcard = alias.pattern.indexOf('*');
    if (wildcard < 0) continue;
    const prefix = alias.pattern.slice(0, wildcard);
    const suffix = alias.pattern.slice(wildcard + 1);
    if (
      suffix.includes('*') ||
      params.specifier.length < prefix.length + suffix.length ||
      !params.specifier.startsWith(prefix) ||
      !params.specifier.endsWith(suffix)
    )
      continue;
    const segment = params.specifier.slice(
      prefix.length,
      params.specifier.length - suffix.length,
    );
    return alias.targets.map((target) =>
      posix.normalize(target.replace('*', () => segment)),
    );
  }
  return [];
}

/** 仅保留扫描清单内实际存在的直接依赖，供选取跨文件源码。 */
export function relatedSourcePaths(params: RelatedSourcePathsParams): readonly string[] {
  const paths = new Set<string>();
  for (const source of params.sources) {
    if (!/\.(?:[cm]?[jt]sx?|vue)$/.test(source.path)) continue;
    const imports = source.text.matchAll(
      /(?:\bfrom\s*|^\s*import\s*|\b(?:import|require)\s*\(\s*)['"]([^'"\r\n]+)['"]/gm,
    );
    for (const match of imports) {
      if (!match[1]) continue;
      const candidates = importPaths({
        specifier: match[1],
        importer: source.path,
        aliases: params.aliases,
      });
      const resolved = candidates
        .flatMap((path) => [
          path,
          path.replace(/\.jsx?$/, '.ts'),
          path.replace(/\.jsx?$/, '.tsx'),
          ...extensions.map((extension) => path + extension),
          ...extensions.map((extension) => posix.join(path, 'index' + extension)),
        ])
        .find((path) => params.knownPaths.has(path));
      if (resolved) paths.add(resolved);
    }
  }
  return [...paths];
}
