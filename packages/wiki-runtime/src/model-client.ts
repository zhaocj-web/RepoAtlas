import type { z } from 'zod';
import type { ModelSelection, Snapshot, SourceRange, WikiModel } from '@repo-atlas/wiki';

export type SourceToolEvent = {
  readonly name: string;
  readonly path?: string;
};

/** 提供当前任务的已冻结材料，宿主只通过这份数据实现模型读取。 */
export type ModelSourceAccess = Pick<Snapshot, 'tree' | 'sources'> & {
  readonly onToolUse?: (params: SourceToolEvent) => void;
  readonly onEvidence?: (params: { readonly ranges: readonly SourceRange[] }) => void;
};

export type GenerateParams<T> = {
  readonly prompt: string;
  readonly model: ModelSelection;
  readonly schema: z.ZodType<T>;
  readonly timeoutMs: number;
  readonly signal: AbortSignal;
  readonly sourceAccess?: ModelSourceAccess;
};

/** 单次模型调用达到时限，调用方可按任务阶段处理。 */
export class ModelCallTimeoutError extends Error {
  constructor() {
    super('模型调用超时。');
  }
}

type ModelCallExitParams = { readonly message: string };

/** 子进程异常退出且没有识别出身份、配额或请求结构错误，允许重试页面。 */
export class ModelCallExitError extends Error {
  constructor(params: ModelCallExitParams) {
    super(params.message);
  }
}

/** 生成引擎通过各宿主的模型目录和结构化调用读写 Wiki。 */
export type WikiModelClient = {
  readonly sourceTools?: true;
  readonly models: () => Promise<readonly WikiModel[]>;
  readonly generate: <T>(params: GenerateParams<T>) => Promise<T>;
};
