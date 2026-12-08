import { isAbsolute } from 'node:path';
import type { ToolDefinition } from '@deepseek-ai/dsh-tools';
import { z } from 'zod';
import { readDeepSeekWorkspaces } from '../workspaces/read-workspaces.ts';
import type { DeepSeekWorkspaceRegistry } from '../workspaces/read-workspaces.ts';

const inputSchema = z
  .object({
    currentWorkspacePath: z.string().refine(isAbsolute).optional(),
  })
  .strict();

export type CreateWorkspaceToolParams = {
  readonly getRegistry: () => DeepSeekWorkspaceRegistry | undefined;
};

/** 构造 DSH 原生工具定义；宿主负责注册、参数快照、执行结果与卸载生命周期。 */
export function createWorkspaceTool(params: CreateWorkspaceToolParams): ToolDefinition {
  const getRegistry = params.getRegistry;

  return {
    name: 'repo_atlas_list_workspaces',
    description:
      '只读列出当前 DeepSeek Harness 宿主登记的本机工作区，不包含其他 Agent、远程主机或云端工作区。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        currentWorkspacePath: {
          type: 'string',
          description:
            '可选：调用方明确知道的当前工作区根目录绝对路径。不传时当前状态为未知。',
        },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['status', 'scope', 'source', 'workspaces'],
        properties: {
          status: { type: 'string', enum: ['success', 'empty', 'unsupported', 'error'] },
          scope: { type: 'string', enum: ['registered-local', 'unknown'] },
          source: { type: 'string', const: 'deepseek-workspace-registry' },
          workspaces: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['id', 'name', 'paths', 'platform', 'isCurrent'],
              properties: {
                id: { type: 'string' },
                name: { type: 'string' },
                paths: { type: 'array', items: { type: 'string' } },
                platform: { type: 'string', const: 'deepseek' },
                isCurrent: { oneOf: [{ type: 'boolean' }, { type: 'null' }] },
              },
            },
          },
          code: { type: 'string' },
          message: { type: 'string' },
        },
      },
      /** 原生工具回调遵循宿主双参数签名，只将规范化结果序列化为文本。 */
      render(_params, value) {
        return [{ type: 'text', text: JSON.stringify(value) }];
      },
    },
    /** 只读且不缓存，可以与其他工具并发读取宿主提供的工作区快照。 */
    isConcurrencySafe() {
      return true;
    },
    /** 校验调用参数，直接返回带明确状态的数据；不使用插件进程目录推断上下文。 */
    async execute(params, execution) {
      execution.signal.throwIfAborted();
      const parsed = inputSchema.safeParse(params);
      if (!parsed.success) {
        throw new Error('currentWorkspacePath 必须是绝对路径，且不接受其他参数。');
      }
      const registry = getRegistry();
      return readDeepSeekWorkspaces({
        ...(registry === undefined ? {} : { registry }),
        ...(parsed.data.currentWorkspacePath === undefined
          ? {}
          : { currentWorkspacePath: parsed.data.currentWorkspacePath }),
      });
    },
  };
}
