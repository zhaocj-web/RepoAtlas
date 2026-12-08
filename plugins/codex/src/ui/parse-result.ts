import { z } from 'zod';
import type { WorkspaceReadResult } from '@repo-atlas/core';

const workspaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  paths: z.array(z.string()),
  platform: z.literal('codex'),
  isCurrent: z.boolean().nullable(),
});
const resultSchema = z.union([
  z.object({
    status: z.enum(['success', 'empty']),
    scope: z.literal('registered-local'),
    source: z.string(),
    workspaces: z.array(workspaceSchema),
  }),
  z.object({
    status: z.enum(['error', 'unsupported']),
    scope: z.literal('unknown'),
    source: z.string(),
    workspaces: z.tuple([]),
    code: z.enum([
      'source-not-found',
      'schema-unsupported',
      'invalid-data',
      'read-failed',
    ]),
    message: z.string(),
  }),
]);

type ParseResultParams = { readonly value: unknown };

/** 校验跨 MCP 桥接返回的数据，拒绝把异常内容当作空工作区。 */
export function parseResult(params: ParseResultParams): WorkspaceReadResult | null {
  const parsed = resultSchema.safeParse(params.value);
  return parsed.success ? parsed.data : null;
}
