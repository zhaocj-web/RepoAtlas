import { z } from 'zod';

export const analysisStageSchema = z.enum([
  'identify',
  'modules',
  'flows',
  'investigate',
  'synthesize',
]);
export const analysisStages = analysisStageSchema.options;
export const analysisConfigSchema = z
  .object({
    exclude: z.array(z.string().min(1).max(200)).max(200).readonly().default([]),
    maxCalls: z.number().int().min(5).max(200).default(120),
    timeoutMs: z.number().int().min(10000).max(7200000).default(1800000),
    model: z
      .object({ model: z.string().min(1), reasoningEffort: z.string().nullable() })
      .readonly()
      .nullable()
      .default(null),
    language: z.enum(['zh', 'en']).default('zh'),
  })
  .readonly();

const evidenceSchema = z
  .object({
    id: z.string().min(1),
    path: z.string().min(1),
    startLine: z.number().int().positive(),
    endLine: z.number().int().positive(),
    hash: z.string().regex(/^[a-f0-9]{64}$/),
    text: z.string(),
    truncated: z.boolean(),
    needsConfirmation: z.boolean(),
  })
  .readonly();
const claimSchema = z
  .object({
    text: z.string().min(1),
    kind: z.enum(['fact', 'inference']),
    evidence: z.array(z.string().min(1)).min(1).readonly(),
  })
  .readonly();
const identifiedClaimSchema = claimSchema
  .unwrap()
  .extend({ id: z.string().min(1) })
  .readonly();
const unknownSchema = z
  .object({
    id: z.string().min(1),
    question: z.string().min(1),
    reason: z.string().min(1),
    nextReads: z.array(z.string()).readonly(),
  })
  .readonly();

/** 所有结论都引用实际读取的行段；留空表示尚未确认，不以占位事实补齐结构。 */
export const projectUnderstandingSchema = z
  .object({
    overview: z.array(identifiedClaimSchema).readonly(),
    runtime: z.array(identifiedClaimSchema).readonly(),
    modules: z
      .array(
        z
          .object({
            id: z.string().min(1),
            name: z.string().min(1),
            paths: z.array(z.string()).readonly(),
            responsibility: claimSchema,
            interfaces: z.array(claimSchema).readonly(),
          })
          .readonly(),
      )
      .readonly(),
    relations: z
      .array(
        z
          .object({
            id: z.string().min(1),
            from: z.string().min(1),
            to: z.string().min(1),
            kind: z.enum(['call', 'dependency', 'shared-data', 'external']),
            claim: claimSchema,
          })
          .readonly(),
      )
      .readonly(),
    flows: z
      .array(
        z
          .object({
            id: z.string().min(1),
            name: z.string().min(1),
            trigger: claimSchema,
            steps: z.array(claimSchema).readonly(),
            outcomes: z.array(claimSchema).readonly(),
            exceptions: z.array(claimSchema).readonly(),
          })
          .readonly(),
      )
      .readonly(),
    conventions: z.array(identifiedClaimSchema).readonly(),
    unknowns: z.array(unknownSchema).readonly(),
  })
  .readonly();

/** 模型提交增量检查点，运行时按 ID 合并，不因后续失败丢弃此前结论。 */
export const analysisReplySchema = z
  .object({
    calls: z
      .array(
        z
          .object({
            tool: z.enum(['browse', 'find', 'search', 'read']),
            path: z.string(),
            query: z.string(),
            depth: z.number().int().min(1).max(4),
            offset: z.number().int().min(0),
            ranges: z
              .array(
                z
                  .object({
                    path: z.string(),
                    startLine: z.number().int().positive(),
                    endLine: z.number().int().positive(),
                  })
                  .readonly(),
              )
              .max(8)
              .readonly(),
          })
          .readonly(),
      )
      .max(8)
      .readonly(),
    result: projectUnderstandingSchema.nullable(),
    resolvedUnknowns: z.array(z.string()).readonly(),
    stageComplete: z.boolean(),
  })
  .readonly();

export const analysisRunSchema = z
  .object({
    id: z.string(),
    root: z.string(),
    ownerPid: z.number().int(),
    createdAt: z.string(),
    updatedAt: z.string(),
    status: z.enum([
      'running',
      'completed',
      'partial',
      'failed',
      'cancelled',
      'interrupted',
    ]),
    stage: analysisStageSchema,
    completedStages: z.array(analysisStageSchema).readonly(),
    calls: z.number().int().min(0),
    config: analysisConfigSchema,
    baseline: z
      .object({
        branch: z.string().nullable(),
        commit: z.string().nullable(),
        dirty: z.boolean().nullable(),
        gitError: z.string().nullable(),
        exclusions: z.array(z.string()).readonly(),
      })
      .readonly(),
    result: projectUnderstandingSchema,
    evidence: z.array(evidenceSchema).readonly(),
    files: z
      .array(
        z
          .object({ path: z.string(), hash: z.string().regex(/^[a-f0-9]{64}$/) })
          .readonly(),
      )
      .readonly()
      .default([]),
    changedPaths: z.array(z.string()).readonly(),
    events: z
      .array(
        z
          .object({
            at: z.string(),
            stage: analysisStageSchema,
            operation: z.string(),
            status: z.enum(['success', 'empty', 'error']),
            message: z.string(),
            truncated: z.boolean(),
          })
          .readonly(),
      )
      .readonly(),
    error: z.string().nullable(),
  })
  .readonly();

export type ProjectUnderstanding = z.infer<typeof projectUnderstandingSchema>;
export type AnalysisRun = z.infer<typeof analysisRunSchema>;
export type AnalysisConfig = z.infer<typeof analysisConfigSchema>;
export type AnalysisReply = z.infer<typeof analysisReplySchema>;
export type AnalysisEvidence = AnalysisRun['evidence'][number];
export type AnalysisClaim = z.infer<typeof claimSchema>;

/** 空结果不声称已理解项目。 */
export function emptyUnderstanding(): ProjectUnderstanding {
  return {
    overview: [],
    runtime: [],
    modules: [],
    relations: [],
    flows: [],
    conventions: [],
    unknowns: [],
  };
}

type ValidateUnderstandingParams = {
  readonly result: ProjectUnderstanding;
  readonly evidence: readonly AnalysisEvidence[];
};
/** 引用必须对应实际读取的来源；关系的内部端点必须是已保存模块。 */
export function validateUnderstanding(params: ValidateUnderstandingParams): void {
  const ids = new Set(params.evidence.map((item) => item.id));
  const claims = [
    ...params.result.overview,
    ...params.result.runtime,
    ...params.result.conventions,
    ...params.result.modules.flatMap((item) => [item.responsibility, ...item.interfaces]),
    ...params.result.relations.map((item) => item.claim),
    ...params.result.flows.flatMap((item) => [
      item.trigger,
      ...item.steps,
      ...item.outcomes,
      ...item.exceptions,
    ]),
  ];
  for (const claim of claims) {
    const missing = claim.evidence.filter((id) => !ids.has(id));
    if (missing.length)
      throw new Error(
        `结论「${claim.text.slice(0, 100)}」引用了未读取的证据：${missing.join('、')}。请改用已返回的 evidence.id。`,
      );
  }
  for (const items of Object.values(params.result)) {
    if (new Set(items.map((item) => item.id)).size !== items.length)
      throw new Error('结论 ID 重复。');
  }
  const modules = new Set(params.result.modules.map((item) => item.id));
  for (const relation of params.result.relations) {
    if (
      !modules.has(relation.from) ||
      (relation.kind !== 'external' && !modules.has(relation.to))
    )
      throw new Error('模块关系引用了不存在的内部模块。');
  }
}
