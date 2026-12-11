import { lstat, realpath } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';
import type { Source } from '@repo-atlas/wiki';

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
