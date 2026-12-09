import type { z } from 'zod';
import type { ModelSelection, WikiModel } from '@repo-atlas/wiki';

export type GenerateParams<T> = {
  readonly prompt: string;
  readonly model: ModelSelection;
  readonly schema: z.ZodType<T>;
  readonly timeoutMs: number;
  readonly signal: AbortSignal;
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
  readonly models: () => Promise<readonly WikiModel[]>;
  readonly generate: <T>(params: GenerateParams<T>) => Promise<T>;
};
