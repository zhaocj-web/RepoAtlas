import { readdir, readFile, lstat, realpath } from 'node:fs/promises';
import { join, relative, extname, resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import ignore from 'ignore';
import type { Ignore } from 'ignore';
import type { Snapshot, Source } from '@repo-atlas/wiki';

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
  readonly signal: AbortSignal;
};
type ReadSourcesParams = {
  readonly root: string;
  readonly paths: readonly string[];
  readonly signal: AbortSignal;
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

/** 精选文本材料限制为 24 个文件、每文件 64 KiB、合计 240 KiB。 */
export async function readSources(params: ReadSourcesParams): Promise<readonly Source[]> {
  const sources: Source[] = [];
  let budget = 240 * 1024;
  for (const path of [...new Set(params.paths)].slice(0, 24)) {
    params.signal.throwIfAborted();
    const absolute = await safeSourcePath({ root: params.root, path });
    const info = await lstat(absolute);
    if (!info.isFile() || info.size > 8 * 1024 * 1024) continue;
    const { open } = await import('node:fs/promises');
    const file = await open(absolute, 'r');
    let data: Buffer;
    try {
      const buffer = Buffer.alloc(Math.min(64 * 1024, budget, info.size));
      const result = await file.read(buffer);
      data = buffer.subarray(0, result.bytesRead);
    } finally {
      await file.close();
    }
    if (data.includes(0)) continue;
    let text = data.toString('utf8');
    const truncated = data.length < info.size;
    if (truncated) text = text.slice(0, text.lastIndexOf('\n'));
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
    if (budget < 1024) break;
  }
  return sources;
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
  const sources = await readSources({ root: params.root, paths, signal: params.signal });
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
