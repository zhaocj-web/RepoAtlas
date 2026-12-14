import { constants } from 'node:fs';
import { lstat, open, readdir, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep, matchesGlob } from 'node:path';
import { createHash } from 'node:crypto';
import type { AnalysisEvidence, AnalysisReply } from '@repo-atlas/wiki';

export const defaultExclusions = [
  '.git',
  '.env*',
  '*credential*',
  '*secret*',
  '*.pem',
  '*.key',
  '*.p12',
  '*.pfx',
  '*.keystore',
  '*.jks',
  '.npmrc',
  '.pypirc',
  '.netrc',
  '.ssh',
  '.aws',
  '.azure',
  '.kube',
  '.docker',
  '.gnupg',
  '.config',
  '.vscode',
  '.idea',
  '*.sqlite*',
  '*.db',
  '*token*',
  '*password*',
  '*service-account*',
  'id_rsa*',
  'id_ed25519*',
  '.codex',
  '.dsh',
  '.claude',
  '.cursor',
  '.qoder',
  '.repo-atlas',
  '*chat*history*',
  '*session*.jsonl',
  'node_modules',
  'vendor',
  'dist',
  'build',
  'coverage',
  '.next',
  '.nuxt',
  '.cache',
  '.turbo',
  '.venv',
  'venv',
  '__pycache__',
  'Pods',
  '.gradle',
  'target',
  '*.min.js',
  '*.map',
] as const;
type SourceToolsParams = {
  readonly root: string;
  readonly exclude: readonly string[];
  readonly signal: AbortSignal;
  readonly onEvidence: (params: { readonly evidence: AnalysisEvidence }) => void;
  readonly onFile?: (params: { readonly path: string; readonly hash: string }) => void;
};
type PathParams = { readonly path: string; readonly directory?: boolean };
type ReadParams = {
  readonly path: string;
  readonly startLine: number;
  readonly endLine: number;
};
type ToolCall = AnalysisReply['calls'][number];
type HashParams = { readonly bytes: Uint8Array | string };
/** 哈希覆盖完整文件字节，行段仅限定交给模型的内容。 */
function hash(params: HashParams): string {
  return createHash('sha256').update(params.bytes).digest('hex');
}

/** 每个任务独立限定根目录、排除规则和取消信号；不跟随任何符号链接。 */
export class AnalysisSourceTools {
  private readonly options: SourceToolsParams;
  private readonly evidenceIds = new Map<string, string>();
  constructor(params: SourceToolsParams) {
    this.options = params;
  }

  /** 默认排除匹配任意路径段；用户规则另支持相对路径 glob。 */
  private excluded(params: PathParams): boolean {
    const parts = params.path.split('/');
    return [...defaultExclusions, ...this.options.exclude].some(
      (rule) =>
        parts.some((part) => matchesGlob(part.toLowerCase(), rule.toLowerCase())) ||
        matchesGlob(params.path.toLowerCase(), rule.toLowerCase()),
    );
  }

  /** 逐级拒绝链接及排除目录，规范路径后再次核对实际范围。 */
  private async safePath(params: PathParams): Promise<string> {
    this.options.signal.throwIfAborted();
    if (
      isAbsolute(params.path) ||
      params.path.includes('\\') ||
      params.path.split('/').includes('..')
    )
      throw new Error('拒绝绝对路径或越界路径。');
    const path = resolve(this.options.root, params.path || '.');
    const local = relative(this.options.root, path);
    if (local.startsWith(`..${sep}`) || isAbsolute(local)) throw new Error('路径越界。');
    if (this.excluded({ path: local }))
      throw new Error('文件被凭证、产物或自定义排除规则拒绝。');
    let cursor = this.options.root;
    for (const part of local.split(sep).filter(Boolean)) {
      this.options.signal.throwIfAborted();
      cursor = join(cursor, part);
      if ((await lstat(cursor)).isSymbolicLink()) throw new Error('不读取符号链接。');
    }
    if ((await realpath(path)) !== path) throw new Error('路径在检查期间变化。');
    return path;
  }

  /** 有界读取普通文本文件，拒绝硬链接、二进制及明显凭证内容。 */
  private async file(params: PathParams): Promise<{ text: string; hash: string }> {
    const path = await this.safePath(params);
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const before = await file.stat();
      if (!before.isFile() || before.nlink > 1)
        throw new Error('仅允许普通且非硬链接的源码文件。');
      if (before.size > 1024 * 1024) throw new Error('文件超过 1 MiB 读取上限。');
      const buffer = Buffer.alloc(before.size + 1);
      this.options.signal.throwIfAborted();
      const read = await file.read(buffer, 0, buffer.length, 0);
      const after = await file.stat();
      if (
        before.size !== after.size ||
        before.mtimeMs !== after.mtimeMs ||
        read.bytesRead !== before.size
      )
        throw new Error('文件在读取期间变化，请重试。');
      await this.safePath(params);
      const bytes = buffer.subarray(0, read.bytesRead);
      if (bytes.includes(0)) throw new Error('不读取二进制文件。');
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      if (
        /-----BEGIN (?:[A-Z ]*PRIVATE KEY|OPENSSH)|(?:AKIA|ASIA)[A-Z0-9]{16}|\b(?:ghp_|github_pat_|sk-proj-)[a-zA-Z0-9_-]{16,}/.test(
          text,
        )
      )
        throw new Error('内容包含疑似凭证，已拒绝返回。');
      const fingerprint = hash({ bytes });
      this.options.signal.throwIfAborted();
      this.options.onFile?.({
        path: relative(this.options.root, path),
        hash: fingerprint,
      });
      return { text, hash: fingerprint };
    } finally {
      await file.close();
    }
  }

  /** 返回真实行范围与稳定证据 ID，不把末尾换行算作额外一行。 */
  async read(params: ReadParams): Promise<AnalysisEvidence> {
    if (params.endLine < params.startLine || params.endLine - params.startLine >= 250)
      throw new Error('每个行段限 250 行，起止行号必须递增。');
    const file = await this.file(params);
    const lines = file.text.split('\n');
    if (lines.at(-1) === '') lines.pop();
    if (!lines.length || params.startLine > lines.length)
      throw new Error('请求起始行超出文件。');
    const selected: string[] = [];
    let length = 0;
    for (const line of lines.slice(params.startLine - 1, params.endLine)) {
      if (length + line.length > 24000) break;
      selected.push(line);
      length += line.length + 1;
    }
    if (!selected.length) throw new Error('单行超过 24000 字符上限。');
    const endLine = params.startLine + selected.length - 1;
    const path = relative(this.options.root, resolve(this.options.root, params.path));
    const key = `${path}:${params.startLine}:${endLine}:${file.hash}`;
    let id = this.evidenceIds.get(key);
    if (!id) {
      id = `e${this.evidenceIds.size + 1}`;
      this.evidenceIds.set(key, id);
    }
    const evidence: AnalysisEvidence = {
      id,
      path,
      startLine: params.startLine,
      endLine,
      hash: file.hash,
      text: selected.join('\n'),
      truncated: endLine < lines.length,
      needsConfirmation: false,
    };
    this.options.signal.throwIfAborted();
    this.options.onEvidence({ evidence });
    return evidence;
  }

  /** 按需遍历；每次最多检查 5000 个条目，分页与扫描截断分别显示。 */
  async execute(params: { readonly call: ToolCall }): Promise<Record<string, unknown>> {
    const call = params.call;
    if (call.tool === 'read') {
      const results: Record<string, unknown>[] = [];
      for (const range of call.ranges) {
        this.options.signal.throwIfAborted();
        try {
          results.push({ status: 'success', ...(await this.read(range)) });
        } catch (error) {
          this.options.signal.throwIfAborted();
          results.push({
            status: 'error',
            path: range.path,
            error: error instanceof Error ? error.message : '读取失败。',
          });
        }
      }
      return {
        status: results.some((item) => item.status === 'error')
          ? 'error'
          : results.length
            ? 'success'
            : 'empty',
        results,
        truncated: results.some((item) => item.truncated),
      };
    }
    if ((call.tool === 'find' || call.tool === 'search') && !call.query)
      throw new Error('搜索词不能为空。');
    const start = await this.safePath({ path: call.path });
    const queue = [{ path: start, depth: 0 }];
    const results: Record<string, unknown>[] = [];
    const errors: { path: string; error: string }[] = [];
    let visited = 0;
    let matched = 0;
    let truncated = false;
    while (queue.length) {
      this.options.signal.throwIfAborted();
      const current = queue.shift();
      if (!current) break;
      const localDirectory = relative(this.options.root, current.path);
      try {
        await this.safePath({ path: localDirectory });
      } catch (error) {
        errors.push({
          path: localDirectory,
          error: error instanceof Error ? error.message : '目录读取失败。',
        });
        continue;
      }
      let entries;
      try {
        entries = await readdir(current.path, { withFileTypes: true });
      } catch (error) {
        errors.push({
          path: localDirectory,
          error: error instanceof Error ? error.message : '目录读取失败。',
        });
        continue;
      }
      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        this.options.signal.throwIfAborted();
        if (++visited > 5000) {
          truncated = true;
          break;
        }
        const path = relative(this.options.root, join(current.path, entry.name));
        if (this.excluded({ path })) continue;
        if (entry.isSymbolicLink()) {
          errors.push({ path, error: '符号链接已拒绝。' });
          continue;
        }
        if (
          entry.isDirectory() &&
          (call.tool !== 'browse' || current.depth + 1 < call.depth)
        )
          queue.push({ path: join(current.path, entry.name), depth: current.depth + 1 });
        if (call.tool === 'search') {
          if (!entry.isFile()) continue;
          try {
            const file = await this.file({ path });
            const lines = file.text.split('\n');
            for (let index = 0; index < lines.length; index++) {
              const line = lines[index];
              if (!line?.includes(call.query)) continue;
              if (matched++ < call.offset) continue;
              if (results.length >= 100) {
                truncated = true;
                break;
              }
              // 搜索命中也保存为可追溯来源；真正的分析通常仍需补读上下文。
              const evidence = await this.read({
                path,
                startLine: index + 1,
                endLine: index + 1,
              });
              results.push({ ...evidence });
            }
          } catch (error) {
            errors.push({
              path,
              error: error instanceof Error ? error.message : '搜索读取失败。',
            });
          }
        } else if (
          call.tool === 'browse' ||
          (entry.isFile() &&
            (path.toLowerCase().includes(call.query.toLowerCase()) ||
              matchesGlob(path.toLowerCase(), call.query.toLowerCase()) ||
              matchesGlob(entry.name.toLowerCase(), call.query.toLowerCase())))
        ) {
          if (matched++ < call.offset) continue;
          if (results.length >= 100) {
            truncated = true;
            break;
          }
          results.push({ path, type: entry.isDirectory() ? 'directory' : 'file' });
        }
        if (truncated) break;
      }
      if (truncated) break;
    }
    this.options.signal.throwIfAborted();
    return {
      status: errors.length ? 'error' : results.length ? 'success' : 'empty',
      results,
      errors: errors.slice(0, 100),
      errorsTruncated: errors.length > 100,
      truncated,
      scanLimitReached: visited > 5000,
      nextOffset: truncated && visited <= 5000 ? call.offset + results.length : null,
      visited,
    };
  }

  /** 对已读文件重新计算哈希，失败同样使对应证据失效。 */
  async changed(params: {
    readonly evidence: readonly { readonly path: string; readonly hash: string }[];
  }): Promise<readonly string[]> {
    const changed: string[] = [];
    for (const path of new Set(params.evidence.map((item) => item.path))) {
      this.options.signal.throwIfAborted();
      try {
        const current = await this.file({ path });
        if (
          params.evidence.some((item) => item.path === path && item.hash !== current.hash)
        )
          changed.push(path);
      } catch {
        this.options.signal.throwIfAborted();
        changed.push(path);
      }
    }
    return changed;
  }
}
