import { createHash } from 'node:crypto';

type DigestParams = { readonly text: string };

/** 稳定内容指纹，用于历史目录和导出内容校验，不依赖时间或外部状态。 */
export function digest(params: DigestParams): string {
  return createHash('sha256').update(params.text).digest('hex');
}
