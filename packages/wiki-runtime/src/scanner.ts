import { readdir, readFile, lstat, realpath } from 'node:fs/promises';
import { basename, dirname, join, relative, extname, resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import ignore from 'ignore';
import type { Ignore } from 'ignore';
import type { Snapshot, Source, WikiOutline, WikiSettings } from '@repo-atlas/wiki';
import { isMobileBuildManifest, usesTechnicalEvidence } from '@repo-atlas/wiki';
import { readSourceAliases, relatedSourcePaths } from './source-dependencies.ts';

const execute = promisify(execFile);
const skipped = new Set([
  'node_modules',
  '.git',
  '.hg',
  '.svn',
  'dist',
  'build',
  'out',
  'output',
  'target',
  '.venv',
  'venv',
  'env',
  '__pycache__',
  '.idea',
  '.vscode',
  '.gradle',
  'coverage',
  '.next',
  '.nuxt',
  '.svelte-kit',
  'vendor',
  'bundles',
  'deps',
  '_build',
  'Pods',
]);
const textExtensions = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.ts',
  '.tsx',
  '.jsx',
  '.mts',
  '.cts',
  '.py',
  '.go',
  '.rs',
  '.java',
  '.kt',
  '.swift',
  '.m',
  '.mm',
  '.c',
  '.h',
  '.cpp',
  '.hpp',
  '.cs',
  '.rb',
  '.php',
  '.dart',
  '.scala',
  '.groovy',
  '.vue',
  '.svelte',
  '.astro',
  '.sql',
  '.sh',
  '.lua',
  '.ex',
  '.exs',
  '.zig',
  '.proto',
  '.graphql',
  '.yml',
  '.yaml',
  '.toml',
  '.json',
  '.md',
  '.txt',
  '.rst',
]);
type GitParams = { readonly root: string; readonly args: readonly string[] };
type ScanParams = {
  readonly root: string;
  readonly exclude: readonly string[];
  readonly granularity: WikiSettings['granularity'];
  readonly signal: AbortSignal;
};
type ReadSourcesParams = {
  readonly root: string;
  readonly paths: readonly string[];
  readonly signal: AbortSignal;
  readonly expanded?: boolean;
  readonly byteBudget?: number;
  readonly fileByteLimit?: number;
};
type OutlineSourcesParams = {
  readonly root: string;
  readonly snapshot: Snapshot;
  readonly outline?: WikiOutline;
  readonly unreadDirectoriesOnly?: boolean;
  readonly signal: AbortSignal;
};
type FreezeSourcesParams = {
  readonly root: string;
  readonly snapshot: Snapshot;
  readonly outline: WikiOutline;
  readonly settings: WikiSettings;
  readonly signal: AbortSignal;
};
type VerifySourceParams = {
  readonly root: string;
  readonly source: Source;
  readonly signal: AbortSignal;
};
type ReadPrefixParams = {
  readonly root: string;
  readonly path: string;
  readonly byteLimit: number;
};
type SafePathParams = { readonly root: string; readonly path: string };
type DigestParams = { readonly text: string };

/** 稳定内容指纹，不依赖时间或外部状态。 */
export function digest(params: DigestParams): string {
  return createHash('sha256').update(params.text).digest('hex');
}

/** 仅执行固定 Git 只读参数；无 Git 仓库时返回 null。 */
export async function gitRead(params: GitParams): Promise<string | null> {
  try {
    return (
      await execute('git', ['-C', params.root, ...params.args], {
        timeout: 10000,
        maxBuffer: 1024 * 1024,
        env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
      })
    ).stdout.trim();
  } catch (error) {
    if (
      error instanceof Error &&
      'stderr' in error &&
      typeof error.stderr === 'string' &&
      /not a git repository|unknown revision|Needed a single revision|does not have any commits|ambiguous argument 'HEAD'/.test(
        error.stderr,
      )
    )
      return null;
    throw new Error('无法读取 Git 状态，请确认 Git 可用且项目目录可访问。', {
      cause: error,
    });
  }
}

/** 拒绝符号链接与逃逸目录；每次读取前重新核对实际路径。 */
export async function safeSourcePath(params: SafePathParams): Promise<string> {
  const absolute = resolve(params.root, params.path);
  if (!absolute.startsWith(`${params.root}${sep}`))
    throw new Error('源码路径超出所选根目录。');
  if ((await realpath(absolute)) !== absolute) throw new Error('不读取符号链接源码。');
  return absolute;
}

/** 打开已校验的普通文件，仅从开头读取有界字节。 */
async function readPrefix(
  params: ReadPrefixParams,
): Promise<{ readonly data: Buffer; readonly size: number } | null> {
  const absolute = await safeSourcePath(params);
  const info = await lstat(absolute);
  if (!info.isFile() || info.size > 8 * 1024 * 1024) return null;
  const { open } = await import('node:fs/promises');
  const file = await open(absolute, 'r');
  try {
    const buffer = Buffer.alloc(Math.min(params.byteLimit, info.size));
    const { bytesRead } = await file.read(buffer);
    return { data: buffer.subarray(0, bytesRead), size: info.size };
  } finally {
    await file.close();
  }
}

/** 按已冻结的材料范围检查现有文件，兼容扩展快照与历史快照。 */
export async function sourceUnchanged(params: VerifySourceParams): Promise<boolean> {
  params.signal.throwIfAborted();
  const byteLimit = Buffer.byteLength(params.source.text);
  const prefix = await readPrefix({
    root: params.root,
    path: params.source.path,
    byteLimit,
  });
  return (
    prefix !== null &&
    (params.source.truncated || prefix.size === byteLimit) &&
    digest({ text: prefix.data.toString('utf8') }) === params.source.hash
  );
}

/** 按标准或深度预算冻结材料，截断时保留完整行。 */
export async function readSources(params: ReadSourcesParams): Promise<readonly Source[]> {
  const sources: Source[] = [];
  const fileLimit = Math.min(
    (params.expanded ? 256 : 64) * 1024,
    params.fileByteLimit ?? Infinity,
  );
  let budget = Math.min(
    (params.expanded ? 768 : 240) * 1024,
    params.byteBudget ?? Infinity,
  );
  for (const path of [...new Set(params.paths)].slice(0, 24)) {
    params.signal.throwIfAborted();
    if (budget < 1024) break;
    const prefix = await readPrefix({
      root: params.root,
      path,
      byteLimit: Math.min(fileLimit, budget),
    });
    if (!prefix || prefix.data.includes(0)) continue;
    let text = prefix.data.toString('utf8');
    const truncated = prefix.data.length < prefix.size;
    if (truncated) {
      const lastLine = text.lastIndexOf('\n');
      if (lastLine < 0) continue;
      text = text.slice(0, lastLine);
    }
    if (!text) continue;
    budget -= Buffer.byteLength(text);
    sources.push({
      path,
      text,
      hash: digest({ text }),
      startLine: 1,
      endLine: text.split('\n').length,
      truncated,
    });
  }
  return sources;
}

/** 为目录复查按目录采样未纳入规划的实现，优先读取各模块入口。 */
export async function sampleOutlineSources(
  params: OutlineSourcesParams,
): Promise<readonly Source[]> {
  const planned = params.outline?.pages.flatMap((page) => page.relatedPaths) ?? [];
  const knownPaths = new Set([
    ...planned,
    ...params.snapshot.sources.map((source) => source.path),
  ]);
  const plannedDirectories = new Set(planned.map((path) => dirname(path)));
  const sampledDirectories = new Set(
    params.snapshot.sources.map((source) => dirname(source.path)),
  );
  const entry = /^(?:index|main|app|route|router)\.[^.]+$/i;
  const candidates = params.snapshot.tree
    .filter(
      (path) =>
        !knownPaths.has(path) &&
        !/\.(?:md|rst|txt|json|ya?ml|toml)$/i.test(path) &&
        (!params.unreadDirectoriesOnly || !sampledDirectories.has(dirname(path))),
    )
    .map((path) => ({
      path,
      directory: dirname(path),
      entry: entry.test(basename(path)),
      depth: path.split('/').length,
    }))
    .sort(
      (a, b) =>
        Number(b.entry) - Number(a.entry) ||
        Number(plannedDirectories.has(a.directory)) -
          Number(plannedDirectories.has(b.directory)) ||
        a.depth - b.depth ||
        a.path.localeCompare(b.path),
    );
  const pathsByDirectory = new Map<string, string>();
  for (const candidate of candidates) {
    if (!pathsByDirectory.has(candidate.directory))
      pathsByDirectory.set(candidate.directory, candidate.path);
  }
  const paths = [...pathsByDirectory.values()];
  const sources: Source[] = [];
  let budget = 8 * 1024 * 1024;
  for (let offset = 0; offset < paths.length && budget >= 1024; offset += 24) {
    const batch = await readSources({
      root: params.root,
      paths: paths.slice(offset, offset + 24),
      signal: params.signal,
      fileByteLimit: 32 * 1024,
      // 24 个候选各 32 KiB，避免普通批次预算先耗尽后跳过后面的目录。
      expanded: true,
      byteBudget: budget,
    });
    for (const source of batch) {
      sources.push(source);
      budget -= Buffer.byteLength(source.text);
    }
  }
  return sources;
}

/** 写作前冻结计划引用的材料，深度模式优先读取技术页的符号所在文件。 */
export async function freezeSources(params: FreezeSourcesParams): Promise<Snapshot> {
  const frozen = new Map(params.snapshot.sources.map((source) => [source.path, source]));
  const expanded = new Set<string>();
  const warnings = [...params.snapshot.warnings];
  let budget = 8 * 1024 * 1024;
  const technical = params.outline.pages.filter((page) =>
    usesTechnicalEvidence({ page, settings: params.settings }),
  );
  const priority = new Set(technical.map((page) => page.id));
  const order = [
    ...technical,
    ...params.outline.pages.filter((page) => !priority.has(page.id)),
  ];
  for (const page of order) {
    const expand = priority.has(page.id);
    if (expand && budget < 1024) {
      warnings.push('深度取证达到全局读取预算，部分文件仅保留初始材料。');
      continue;
    }
    const targets =
      page.evidenceQuestions?.flatMap((item) =>
        item.targets.map((target) => target.path),
      ) ?? [];
    const paths = [...new Set([...targets, ...page.relatedPaths])].filter((path) => {
      const before = frozen.get(path);
      return !before || (expand && before.truncated && !expanded.has(path));
    });
    const sources = await readSources({
      root: params.root,
      paths,
      signal: params.signal,
      expanded: expand,
      ...(expand ? { byteBudget: budget } : {}),
    });
    for (const source of sources) {
      if (expand) {
        expanded.add(source.path);
        budget -= Buffer.byteLength(source.text);
      }
      const before = frozen.get(source.path);
      if (before && !source.text.startsWith(before.text)) {
        warnings.push(`扫描后文件发生变化，沿用初始快照：${source.path}`);
        continue;
      }
      if (!before || source.endLine >= before.endLine) frozen.set(source.path, source);
    }
  }
  const technicalPaths = new Set(technical.flatMap((page) => page.relatedPaths));
  const dependencies = relatedSourcePaths({
    sources: [...frozen.values()].filter((source) => technicalPaths.has(source.path)),
    knownPaths: new Set(params.snapshot.tree),
    aliases: readSourceAliases({ sources: params.snapshot.sources }),
  }).filter((path) => !frozen.has(path));
  for (let offset = 0; offset < dependencies.length && budget >= 1024; offset += 24) {
    const sources = await readSources({
      root: params.root,
      paths: dependencies.slice(offset, offset + 24),
      signal: params.signal,
      expanded: true,
      byteBudget: budget,
    });
    for (const source of sources) {
      frozen.set(source.path, source);
      budget -= Buffer.byteLength(source.text);
    }
  }
  const sources = [...frozen.values()];
  return {
    ...params.snapshot,
    sources,
    warnings: [...new Set(warnings)],
    fingerprint: digest({
      text: JSON.stringify(sources.map((source) => [source.path, source.hash])),
    }),
  };
}

/** 有界遍历已选工作区，继承 .gitignore，排除凭证和生成目录。 */
export async function scanRepository(params: ScanParams): Promise<Snapshot> {
  const manual = ignore().add(params.exclude);
  const tree: string[] = [];
  const warnings: string[] = [];
  const queue: {
    directory: string;
    depth: number;
    rules: readonly { base: string; matcher: Ignore }[];
  }[] = [{ directory: params.root, depth: 0, rules: [] }];
  let visited = 0;
  while (queue.length && visited < 10000) {
    params.signal.throwIfAborted();
    const current = queue.shift();
    if (!current) break;
    const rules = [...current.rules];
    try {
      const file = join(current.directory, '.gitignore');
      const info = await lstat(file);
      if (info.isFile() && !info.isSymbolicLink() && info.size <= 65536)
        rules.push({
          base: current.directory,
          matcher: ignore().add(await readFile(file, 'utf8')),
        });
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT'))
        throw error;
    }
    const entries = (await readdir(current.directory, { withFileTypes: true })).sort(
      (a, b) => a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      if (++visited > 10000) break;
      if (
        entry.isSymbolicLink() ||
        (entry.name.startsWith('.') && !['.github', '.gitlab'].includes(entry.name)) ||
        /(?:^|[-_.])(credentials?|secrets?|tokens?|passwords?)(?:[-_.]|$)|\.(pem|key|p12|pfx|keystore)$|lock(?:\.json|\.yaml)?$/i.test(
          entry.name,
        )
      )
        continue;
      const absolute = join(current.directory, entry.name);
      const path = relative(params.root, absolute).split(sep).join('/');
      const suffix = entry.isDirectory() ? '/' : '';
      if (
        manual.ignores(path + suffix) ||
        rules.some((rule) =>
          rule.matcher.ignores(
            relative(rule.base, absolute).split(sep).join('/') + suffix,
          ),
        )
      )
        continue;
      if (entry.isDirectory()) {
        if (skipped.has(entry.name)) continue;
        if (current.depth >= 12) {
          warnings.push('目录深度超过 12，部分文件未读取。');
          continue;
        }
        queue.push({ directory: absolute, depth: current.depth + 1, rules });
      } else if (
        entry.isFile() &&
        (textExtensions.has(extname(entry.name).toLowerCase()) ||
          isMobileBuildManifest({ path }) ||
          /^(readme|makefile|dockerfile|gemfile)$/i.test(entry.name))
      )
        tree.push(path);
    }
  }
  if (visited >= 10000) warnings.push('扫描达到 10000 个条目上限。');
  const paths = [...tree].sort(
    (a, b) =>
      Number(/(?:readme|package\.json|index\.[tj]s|main\.)/i.test(b)) -
        Number(/(?:readme|package\.json|index\.[tj]s|main\.)/i.test(a)) ||
      a.localeCompare(b),
  );
  const entrySources = await readSources({
    root: params.root,
    paths,
    signal: params.signal,
  });
  const entryPaths = new Set(entrySources.map((source) => source.path));
  const buildPaths = new Set(paths.filter((path) => isMobileBuildManifest({ path })));
  const implementationPaths = [
    ...[...buildPaths].filter((path) => !entryPaths.has(path)),
    ...paths.filter(
      (path) =>
        !entryPaths.has(path) &&
        !buildPaths.has(path) &&
        /(?:^|[/_.-])(?:engine|pipeline|workflow|worker|runner|scheduler|state|store|storage|repository|schema|scanner|client|adapter|server|router|routes|build|install|publish|deploy)(?:[/_.-]|$)/i.test(
          path,
        ) &&
        !/\.(?:md|rst|txt|json|ya?ml|toml)$/i.test(path),
    ),
  ];
  const implementationSources =
    params.granularity === 'deep'
      ? await readSources({
          root: params.root,
          paths: implementationPaths,
          signal: params.signal,
          byteBudget: 192 * 1024,
        })
      : [];
  const aliasConfigSources =
    params.granularity === 'deep' &&
    !entryPaths.has('tsconfig.json') &&
    tree.includes('tsconfig.json')
      ? await readSources({
          root: params.root,
          paths: ['tsconfig.json'],
          signal: params.signal,
        })
      : [];
  const sources = [...entrySources, ...implementationSources, ...aliasConfigSources];
  const head = await gitRead({
    root: params.root,
    args: ['rev-parse', '--verify', 'HEAD'],
  });
  const branch = head
    ? await gitRead({ root: params.root, args: ['rev-parse', '--abbrev-ref', 'HEAD'] })
    : null;
  return {
    tree,
    sources,
    fingerprint: digest({ text: JSON.stringify({ tree, sources, head }) }),
    head,
    branch,
    warnings: [...new Set(warnings)],
  };
}
