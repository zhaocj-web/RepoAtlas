import type { Context } from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-llm';
import type { WikiModel } from '@repo-atlas/wiki';

type ListModelsParams = { readonly context: Context };

/** 从 DSH 列出支持文本输入的模型，保存标识沿用既有的供应商和模型组合。 */
export async function listDeepSeekModels(params: ListModelsParams) {
  const llm = params.context.get('llm');
  if (!llm) throw new Error('当前 DSH 未提供模型目录。');

  const providers = llm.listProviders();
  const catalogs = await Promise.allSettled(
    providers.map(async (provider) => {
      const entries = (await llm.listModels(provider.id)).filter(
        (entry) => entry.inputModalities?.includes('text') ?? true,
      );
      return await Promise.all(
        entries.map(async (entry): Promise<WikiModel> => {
          const model = JSON.stringify([provider.id, entry.id]);
          const displayName = `${entry.name} · ${provider.name}`;
          try {
            const info = await llm.resolveModelInfo(
              provider.id,
              entry.id,
              AbortSignal.timeout(5000),
            );
            return {
              model,
              displayName,
              defaultReasoningEffort: info.reasoning?.defaultEffort,
              supportedReasoningEfforts: info.reasoning?.efforts.map((effort) => ({
                reasoningEffort: effort.id,
              })),
            };
          } catch {
            return { model, displayName };
          }
        }),
      );
    }),
  );
  const models = catalogs.flatMap((result) =>
    result.status === 'fulfilled' ? result.value : [],
  );
  if (models.length === 0 && catalogs.some((result) => result.status === 'rejected'))
    throw new Error('无法读取 DSH 模型目录。');
  return [...new Map(models.map((entry) => [entry.model, entry])).values()];
}
