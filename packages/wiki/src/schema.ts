import { z } from 'zod';

export const modelSelectionSchema = z
  .object({ model: z.string().min(1), reasoningEffort: z.string().nullable() })
  .readonly();
export const modelSchema = z
  .object({
    id: z.string(),
    model: z.string(),
    displayName: z.string(),
    description: z.string(),
    isDefault: z.boolean(),
    defaultReasoningEffort: z.string(),
    supportedReasoningEfforts: z
      .array(
        z.object({ reasoningEffort: z.string(), description: z.string() }).readonly(),
      )
      .readonly(),
  })
  .readonly();
export const settingsSchema = z
  .object({
    language: z.enum(['zh', 'en']).default('zh'),
    granularity: z.enum(['standard', 'deep']).default('deep'),
    model: modelSelectionSchema.nullable().default(null),
    autoUpdate: z.boolean().default(false),
    autoExport: z.boolean().default(false),
    agentReference: z.boolean().default(true),
    collaboration: z.enum(['single', 'collaborative']).default('collaborative'),
    concurrency: z.number().int().min(1).max(3).default(2),
    roles: z
      .object({
        planner: modelSelectionSchema.nullable().default(null),
        writer: modelSelectionSchema.nullable().default(null),
        verifier: modelSelectionSchema.nullable().default(null),
      })
      .readonly()
      .default({ planner: null, writer: null, verifier: null }),
    exclude: z.array(z.string().trim().min(1).max(200)).max(200).readonly().default([]),
    pageTimeoutMs: z.number().int().min(5000).max(3600000).default(600000),
    plannerAttemptTimeoutMs: z.number().int().min(60000).max(1800000).default(600000),
    totalTimeoutMs: z.number().int().min(10000).max(7200000).default(1800000),
    agentJobTimeoutMs: z.number().int().min(60000).max(7200000).default(7200000),
    stalledMinutes: z.number().int().min(1).max(240).default(30),
    keepJobs: z.number().int().min(1).max(1000).default(20),
    keepRevisions: z.number().int().min(1).max(100).default(3),
    olderThanDays: z.number().int().min(1).max(3650).default(30),
  })
  .readonly();
const evidenceTargetSchema = z
  .object({ path: z.string().min(1), symbol: z.string().trim().max(120).optional() })
  .readonly();
const evidenceQuestionsSchema = z
  .array(
    z
      .object({
        question: z.string().min(1).max(400),
        targets: z.array(evidenceTargetSchema).min(1).max(4).readonly(),
      })
      .readonly(),
  )
  .max(6)
  .readonly();
export type EvidenceTarget = z.infer<typeof evidenceTargetSchema>;

const pageTypeSchema = z.enum([
  'overview',
  'quickstart',
  'guide',
  'developer',
  'architecture',
  'module',
  'api',
  'data',
  'workflow',
  'config',
  'security',
  'testing',
  'ops',
  'troubleshooting',
  'extension',
]);

export const pagePlanSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/),
    title: z.string().min(1).max(200),
    summary: z.string().max(2000),
    readerQuestion: z.string().max(1000),
    scope: z.string().max(2000),
    type: pageTypeSchema,
    parentId: z.string().nullable(),
    sections: z.array(z.string()).min(1).readonly(),
    relatedPaths: z.array(z.string()).min(1).readonly(),
    relatedPageIds: z.array(z.string()).readonly(),
    delegatedTopics: z
      .array(
        z.object({ question: z.string().min(1).max(400), pageId: z.string() }).readonly(),
      )
      .readonly()
      .optional(),
    evidenceQuestions: evidenceQuestionsSchema.optional(),
  })
  .readonly();
export const outlineSchema = z
  .object({
    title: z.string(),
    description: z.string(),
    pages: z.array(pagePlanSchema).min(1).readonly(),
  })
  .readonly();
const topicPagePlanSchema = pagePlanSchema.unwrap().extend({
  type: pageTypeSchema.exclude(['guide', 'developer']),
  delegatedTopics: pagePlanSchema.unwrap().shape.delegatedTopics.unwrap(),
});

/** 标准目录不请求取证问题，旧任务和发布版本仍按原类型解析。 */
export const topicOutlineSchema = outlineSchema
  .unwrap()
  .extend({
    pages: z
      .array(topicPagePlanSchema.omit({ evidenceQuestions: true }).readonly())
      .min(1)
      .readonly(),
  })
  .readonly();
export const sourceSchema = z
  .object({
    path: z.string(),
    hash: z.string(),
    text: z.string(),
    startLine: z.number().int().positive(),
    endLine: z.number().int().positive(),
    truncated: z.boolean(),
  })
  .readonly();
/** 新目录提供有界的取证线索，旧目录仍可按原结构读取。 */
const evidencePagePlanSchema = topicPagePlanSchema
  .extend({ evidenceQuestions: evidenceQuestionsSchema })
  .readonly();

export const evidenceOutlineSchema = topicOutlineSchema
  .unwrap()
  .extend({
    pages: z.array(evidencePagePlanSchema).min(1).readonly(),
  })
  .readonly();
/** 只为需要进一步判断拆分的主题排队，不把所有叶子重复送入模型。 */
export const hierarchyBranchSchema = z
  .object({
    pageId: z.string(),
    sourcePrefixes: z.array(z.string().min(1)).min(1).readonly(),
    reason: z.string().min(1).max(600),
  })
  .readonly();
export type HierarchyBranch = z.infer<typeof hierarchyBranchSchema>;
/** 首轮同时形成业务功能与技术设计地图，后续只展开已识别主题。 */
const planningTopicSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1).max(160),
    kind: z.enum(['business', 'technical', 'supporting']),
    purpose: z.string().min(1).max(600),
    rootPageId: z.string(),
    sourcePaths: z.array(z.string()).min(1).readonly(),
    responsibilityIds: z
      .array(z.string().regex(/^r[1-9]\d*$/))
      .readonly()
      .optional(),
  })
  .readonly();
export type PlanningTopic = z.infer<typeof planningTopicSchema>;
const topicAssignmentSchema = z
  .object({
    topicId: z.string(),
    pageIds: z.array(z.string()).min(1).readonly(),
  })
  .readonly();
export type TopicAssignment = z.infer<typeof topicAssignmentSchema>;
const planningTopicDraftSchema = planningTopicSchema
  .unwrap()
  .omit({ sourcePaths: true })
  .extend({
    refine: z.boolean().optional(),
    sourceIds: z
      .array(z.string().regex(/^s[1-9]\d*$/))
      .min(1)
      .readonly(),
  })
  .readonly();
const ignoredPlanningSourceSchema = z
  .object({
    sourceId: z.string().regex(/^s[1-9]\d*$/),
    reason: z.string().min(1).max(600),
  })
  .readonly();
export const planningTopicRefinementSchema = z
  .object({
    topics: z
      .array(
        planningTopicDraftSchema
          .unwrap()
          .omit({ rootPageId: true, refine: true })
          .readonly(),
      )
      .readonly(),
  })
  .readonly();
export const hierarchyRootSchema = z
  .object({
    outline: evidenceOutlineSchema,
    branches: z.array(hierarchyBranchSchema).readonly(),
    topics: z.array(planningTopicDraftSchema).min(1).readonly(),
    ignoredSources: z.array(ignoredPlanningSourceSchema).readonly().optional(),
  })
  .readonly();
/** 一级复查允许模型按源码调整尚未展开的栏目。 */
const hierarchyRootPageSchema = evidencePagePlanSchema
  .unwrap()
  .omit({
    parentId: true,
    relatedPageIds: true,
    delegatedTopics: true,
    evidenceQuestions: true,
  })
  .readonly();
export const hierarchyRootReviewSchema = z
  .object({
    groups: z
      .array(
        z
          .object({
            page: hierarchyRootPageSchema,
            topicIds: z.array(z.string()).readonly(),
            expand: z.boolean(),
          })
          .readonly(),
      )
      .readonly(),
  })
  .readonly();
/** 暂存原始一级规划，允许只纠正分类字段后再提交严格校验。 */
export const hierarchyRootResponseSchema = hierarchyRootSchema
  .unwrap()
  .extend({
    outline: evidenceOutlineSchema
      .unwrap()
      .extend({
        pages: z
          .array(
            evidencePagePlanSchema
              .unwrap()
              .extend({ type: z.string().min(1) })
              .readonly(),
          )
          .min(1)
          .readonly(),
      })
      .readonly(),
    topics: z
      .array(
        planningTopicDraftSchema
          .unwrap()
          .extend({ kind: z.string().min(1) })
          .readonly(),
      )
      .min(1)
      .readonly(),
  })
  .readonly();
export const hierarchyRootClassificationSchema = z
  .object({
    pages: z.array(
      z.object({
        index: z.number().int().nonnegative(),
        type: topicPagePlanSchema.shape.type,
      }),
    ),
    topics: z.array(
      z.object({
        index: z.number().int().nonnegative(),
        kind: planningTopicSchema.unwrap().shape.kind,
      }),
    ),
  })
  .readonly();
export const hierarchyTopicRepairSchema = z
  .object({
    assignments: z
      .array(
        z
          .object({ sourceId: z.string().regex(/^s[1-9]\d*$/), topicId: z.string() })
          .readonly(),
      )
      .readonly(),
    topics: z.array(planningTopicDraftSchema).readonly(),
    pages: z.array(evidencePagePlanSchema).readonly(),
    ignoredSources: z.array(ignoredPlanningSourceSchema).readonly().optional(),
    refineTopicIds: z.array(z.string()).readonly().optional(),
    responsibilityAssignments: z
      .array(
        z
          .object({
            responsibilityId: z.string().regex(/^r[1-9]\d*$/),
            topicId: z.string(),
          })
          .readonly(),
      )
      .readonly()
      .optional(),
  })
  .readonly();
export const hierarchyExpansionSchema = z
  .object({
    parent: evidencePagePlanSchema,
    children: z.array(evidencePagePlanSchema).readonly(),
    branches: z.array(hierarchyBranchSchema).readonly(),
    missingPaths: z.array(z.string()).max(8).readonly(),
    coverage: z.array(topicAssignmentSchema).readonly(),
  })
  .readonly();
/** 分支草案可从已给出的读者问题和章节补全遗漏的职责。 */
const hierarchyPageResponseSchema = evidencePagePlanSchema
  .unwrap()
  .omit({ id: true, parentId: true })
  .extend({
    scope: evidencePagePlanSchema.unwrap().shape.scope.optional(),
    relatedPaths: z.array(z.string()).readonly(),
  });
export const hierarchyExpansionResponseSchema = hierarchyExpansionSchema
  .unwrap()
  .extend({
    parent: hierarchyPageResponseSchema.readonly(),
    children: z
      .array(
        hierarchyPageResponseSchema
          .extend({ id: evidencePagePlanSchema.unwrap().shape.id })
          .readonly(),
      )
      .readonly(),
    coverage: z
      .array(
        z
          .object({
            topicId: z.string(),
            pages: z
              .array(
                z
                  .object({
                    pageId: z.string(),
                    sourcePath: z.string(),
                    reason: z.string().min(1).max(600).optional(),
                  })
                  .readonly(),
              )
              .min(1)
              .readonly(),
          })
          .readonly(),
      )
      .readonly(),
  })
  .readonly();
/** 分支结构先保留原始类型，分类修正后才按正式目录契约校验。 */
const hierarchyPageDraftSchema = hierarchyPageResponseSchema.extend({
  type: z.string().min(1),
});
export const hierarchyExpansionDraftSchema = hierarchyExpansionResponseSchema
  .unwrap()
  .extend({
    parent: hierarchyPageDraftSchema.readonly(),
    children: z
      .array(
        hierarchyPageDraftSchema
          .extend({ id: evidencePagePlanSchema.unwrap().shape.id })
          .readonly(),
      )
      .readonly(),
  })
  .readonly();
export const hierarchyBranchClassificationSchema = hierarchyRootClassificationSchema
  .unwrap()
  .pick({ pages: true })
  .readonly();
/** 目录修订统一描述增补、职责修改与合并，允许无需调整。 */
export const outlineRevisionSchema = z
  .object({
    pages: z.array(evidencePagePlanSchema).readonly(),
    merges: z
      .array(z.object({ fromId: z.string(), intoId: z.string() }).readonly())
      .readonly(),
  })
  .readonly();
export type OutlineRevision = z.infer<typeof outlineRevisionSchema>;
export const hierarchyAuditSchema = z
  .object({
    revision: outlineRevisionSchema,
    coverage: z.array(topicAssignmentSchema).readonly(),
  })
  .readonly();
const planningCandidateSchema = z
  .object({
    path: z.string().min(1),
    group: z.string().min(1).max(200),
    purpose: z.string().min(1).max(300).optional(),
  })
  .readonly();
export const planningDiscoverySchema = z
  .object({ candidates: z.array(planningCandidateSchema).readonly() })
  .readonly();
const discoveredTopicSchema = z
  .object({
    title: z.string().min(1).max(160),
    purpose: z.string().min(1).max(600),
    paths: z.array(z.string().min(1)).min(1).readonly(),
  })
  .readonly();
export const planningDiscoveryTopicsSchema = z
  .object({ topics: z.array(discoveredTopicSchema).readonly() })
  .readonly();
export const snapshotSchema = z
  .object({
    tree: z.array(z.string()).readonly(),
    sources: z.array(sourceSchema).readonly(),
    planningCandidates: z.array(planningCandidateSchema).readonly().optional(),
    planningTopics: z.array(discoveredTopicSchema).readonly().optional(),
    fingerprint: z.string(),
    head: z.string().nullable(),
    branch: z.string().nullable(),
    warnings: z.array(z.string()).readonly(),
  })
  .readonly();
export const draftSchema = z
  .object({ content: z.string(), limitations: z.array(z.string()).readonly() })
  .readonly();
const draftEditSchema = z
  .object({ sectionId: z.number().int().nonnegative(), markdown: z.string().min(1) })
  .readonly();
export type DraftEdit = z.infer<typeof draftEditSchema>;
export const draftRevisionSchema = z
  .object({
    edits: z.array(draftEditSchema).readonly(),
    limitations: z.array(z.string()).readonly(),
  })
  .readonly();
export const cardSchema = z
  .object({
    summary: z.string().max(1200),
    keywords: z.array(z.string()).max(20).readonly(),
    evidence: z
      .array(
        z
          .object({
            path: z.string(),
            startLine: z.number().int().positive(),
            endLine: z.number().int().positive(),
            quote: z.string().max(2000),
          })
          .readonly(),
      )
      .min(1)
      .max(8)
      .readonly(),
  })
  .readonly();
export const reviewSchema = z
  .object({
    supported: z.boolean(),
    pass: z.boolean(),
    plainLanguage: z.boolean(),
    relevance: z.boolean(),
    structure: z.boolean(),
    citations: z.boolean(),
    issues: z.array(z.string()).max(8).readonly(),
  })
  .readonly();
const sourceRangeSchema = z
  .object({
    path: z.string().min(1),
    startLine: z.number().int().positive(),
    endLine: z.number().int().positive(),
  })
  .readonly();
export type SourceRange = z.infer<typeof sourceRangeSchema>;
/** 保留旧能力识别任务的检查点；新任务按主题逐层规划。 */
export const capabilitySchema = z
  .object({
    id: z.string().min(1),
    domain: z.string().min(1).max(120),
    title: z.string().min(1).max(160),
    kind: z.enum(['business', 'technical', 'supporting']),
    behavior: z.string().min(1).max(1000),
    relatedPaths: z.array(z.string()).min(1).max(16).readonly(),
    references: z.array(sourceRangeSchema).min(1).readonly(),
  })
  .readonly();
export type Capability = z.infer<typeof capabilitySchema>;
const capabilityAssignmentSchema = z
  .object({ capabilityId: z.string(), pageIds: z.array(z.string()).min(1).readonly() })
  .readonly();
const planIssueSchema = z
  .object({
    kind: z.enum(['unsupported-premise', 'overlap', 'missing-topic']),
    description: z.string().min(1).max(1000),
    references: z.array(sourceRangeSchema).min(1).max(6).readonly(),
  })
  .readonly();
export type PlanIssue = z.infer<typeof planIssueSchema>;
export const articleReviewSchema = reviewSchema
  .unwrap()
  .extend({
    planIssues: z.array(planIssueSchema).max(6).readonly(),
  })
  .readonly();
const planningIssueSchema = z
  .object({
    pageId: z.string(),
    issues: z.array(planIssueSchema).min(1).max(6).readonly(),
  })
  .readonly();
export type PlanningIssue = z.infer<typeof planningIssueSchema>;

export const writingFormatSchema = z.enum(['prose', 'example', 'table', 'diagram']);

const sectionBriefSchema = z
  .object({
    heading: z.string().min(1),
    focus: z.string().min(1).max(400),
    format: writingFormatSchema,
  })
  .readonly();
export type SectionBrief = z.infer<typeof sectionBriefSchema>;

export const sourceSelectionSchema = z
  .object({
    ranges: z.array(sourceRangeSchema).max(16).readonly(),
    sections: z.array(sectionBriefSchema).readonly(),
    planIssues: z.array(planIssueSchema).max(6).readonly(),
  })
  .readonly();

/** 写作任务必须由实际读过的源码支撑，章节下可按任务展开三级小节。 */
const writingTaskSchema = z
  .object({
    title: z.string().min(1).max(160),
    instruction: z.string().min(1).max(1200),
    format: writingFormatSchema,
    references: z.array(sourceRangeSchema).min(1).max(6).readonly(),
  })
  .readonly();
const writingSectionSchema = z.object({
  heading: z.string().min(1),
  tasks: z.array(writingTaskSchema).readonly(),
});
export const writingBriefSchema = z
  .object({
    sections: z
      .array(
        writingSectionSchema
          .extend({ tasks: z.array(writingTaskSchema).min(1).readonly() })
          .readonly(),
      )
      .min(1)
      .readonly(),
  })
  .readonly();
export type WritingBrief = z.infer<typeof writingBriefSchema>;

/** 材料不够时先申请冻结行段，不能把未经核对的要求交给写作者。 */
export const writingPreparationSchema = z
  .object({
    sections: z
      .array(
        writingSectionSchema
          .extend({
            tasks: z
              .array(
                writingTaskSchema
                  .unwrap()
                  .extend({ format: z.string().min(1).max(120) })
                  .readonly(),
              )
              .readonly(),
          })
          .readonly(),
      )
      .readonly(),
    missingRanges: z.array(sourceRangeSchema).max(12).readonly(),
    planIssues: z.array(planIssueSchema).max(6).readonly(),
  })
  .readonly();
const pagePreparationSchema = z
  .object({
    pageId: z.string(),
    brief: writingBriefSchema,
    evidence: z.array(sourceRangeSchema).min(1).readonly(),
  })
  .readonly();
export type PagePreparation = z.infer<typeof pagePreparationSchema>;

const coverageCheckSchema = z
  .object({
    id: z.string().min(1).max(80),
    status: z.enum(['covered', 'missing', 'unsupported']),
    reason: z.string().max(320),
    references: z.array(sourceRangeSchema).readonly(),
  })
  .readonly();
export type CoverageCheck = z.infer<typeof coverageCheckSchema>;

export const evidenceReviewSchema = reviewSchema
  .unwrap()
  .extend({
    missingEvidence: z.array(evidenceTargetSchema).max(6).readonly(),
    missingRanges: z.array(sourceRangeSchema).max(6).readonly(),
    missingSymbols: z.array(z.string().trim().min(1).max(100)).max(6).readonly(),
    diagramOnly: z.boolean(),
    coverage: z.array(coverageCheckSchema).readonly(),
    planIssues: z.array(planIssueSchema).max(6).readonly(),
  })
  .readonly();
/** 模型选择正文来源编号，落盘仍保存实际文件和行段。 */
export const evidenceReviewResponseSchema = evidenceReviewSchema
  .unwrap()
  .extend({
    coverage: z
      .array(
        coverageCheckSchema
          .unwrap()
          .omit({ references: true })
          .extend({ citationIds: z.array(z.string().regex(/^r[1-9]\d*$/)).readonly() })
          .readonly(),
      )
      .readonly(),
  })
  .readonly();
export const pageSchema = z
  .object({
    plan: pagePlanSchema,
    content: z.string(),
    limitations: z.array(z.string()).readonly(),
    card: cardSchema.nullable(),
    review: reviewSchema.nullable(),
    verified: z.boolean(),
    issues: z.array(z.string()).readonly(),
    coverage: z.array(coverageCheckSchema).readonly().optional(),
    draftEvidence: z.array(sourceRangeSchema).readonly().optional(),
    writingBrief: writingBriefSchema.optional(),
  })
  .readonly();
export const manifestSchema = z
  .object({
    revision: z.string(),
    createdAt: z.string(),
    settings: settingsSchema,
    outline: outlineSchema,
    pages: z.array(pageSchema).readonly(),
    snapshot: snapshotSchema,
  })
  .readonly();
export const wikiJobLogLimit = 240;
const wikiJobLogSchema = z
  .object({
    id: z.number().int().positive(),
    at: z.string(),
    level: z.enum(['info', 'warning', 'error']),
    message: z.string().max(500),
  })
  .readonly();
export type WikiJobLog = z.infer<typeof wikiJobLogSchema>;

export const jobSchema = z
  .object({
    id: z.string(),
    status: z.enum([
      'queued',
      'scan',
      'plan',
      'pages',
      'verify',
      'write',
      'export',
      'done',
      'partial',
      'paused',
      'cancelled',
      'failed',
      'interrupted',
    ]),
    mode: z.enum(['generate', 'update']),
    createdAt: z.string(),
    updatedAt: z.string(),
    settings: settingsSchema,
    snapshot: snapshotSchema.nullable(),
    outline: outlineSchema.nullable(),
    hierarchyRootDraft: hierarchyRootSchema.optional(),
    hierarchyRootResponse: hierarchyRootResponseSchema.optional(),
    hierarchyRootVersion: z.number().int().optional(),
    planningDiscovery: z
      .array(
        planningDiscoverySchema
          .unwrap()
          .extend({
            group: z.number().int().nonnegative(),
            topics: z.array(discoveredTopicSchema).readonly().optional(),
          })
          .readonly(),
      )
      .readonly()
      .optional(),
    pages: z.array(pageSchema).readonly(),
    message: z.string(),
    pagePreparations: z.array(pagePreparationSchema).readonly().optional(),
    currentPages: z.array(z.string()).readonly(),
    attemptedHead: z.string().nullable(),
    planningIssues: z.array(planningIssueSchema).readonly().optional(),
    planningRepairCounts: z
      .record(z.string(), z.number().int().positive())
      .readonly()
      .optional(),
    outlineReview: z
      .object({ nextGroup: z.number().int().nonnegative(), complete: z.boolean() })
      .readonly()
      .optional(),
    hierarchyPlanning: z
      .object({
        version: z.number().int().optional(),
        topics: z.array(planningTopicSchema).readonly().optional(),
        coverage: z.array(topicAssignmentSchema).readonly().optional(),
        branches: z.array(hierarchyBranchSchema).readonly(),
        nextBranch: z.number().int().nonnegative(),
        complete: z.boolean(),
        rootReviewVersion: z.number().int().optional(),
        activeRead: z
          .object({ pageId: z.string(), paths: z.array(z.string()).readonly() })
          .readonly()
          .optional(),
      })
      .readonly()
      .optional(),
    capabilityInventory: z
      .object({
        strategyVersion: z.number().int().optional(),
        groups: z.array(z.array(z.string()).readonly()).readonly(),
        nextGroup: z.number().int().nonnegative(),
        complete: z.boolean(),
        capabilities: z.array(capabilitySchema).readonly(),
        activeGroup: z
          .object({
            expandedPaths: z.array(z.string()).readonly(),
            readRounds: z.number().int().nonnegative(),
            validationIssue: z.string().nullable(),
          })
          .readonly()
          .optional(),
      })
      .readonly()
      .optional(),
    planningAudit: z
      .object({
        complete: z.boolean(),
        coverage: z.array(capabilityAssignmentSchema).readonly(),
      })
      .readonly()
      .optional(),
    snapshotPrepared: z.boolean().optional(),
    logs: z.array(wikiJobLogSchema).max(wikiJobLogLimit).readonly().default([]),
  })
  .readonly();
export const projectSchema = z
  .object({
    root: z.string(),
    settings: settingsSchema,
    job: jobSchema.nullable(),
    manifest: manifestSchema.nullable(),
    blockedHead: z.string().nullable(),
    autoUpdateNotice: z.string().nullable(),
    hookLastSeenAt: z.string().nullable(),
  })
  .readonly();
export type WikiSettings = z.infer<typeof settingsSchema>;
export type WikiModel = z.infer<typeof modelSchema>;
export type ModelSelection = z.infer<typeof modelSelectionSchema>;
export type WikiOutline = z.infer<typeof outlineSchema>;
export type PagePlan = z.infer<typeof pagePlanSchema>;
export type Source = z.infer<typeof sourceSchema>;
export type Snapshot = z.infer<typeof snapshotSchema>;
export type WikiPage = z.infer<typeof pageSchema>;
export type WikiManifest = z.infer<typeof manifestSchema>;
export type WikiJob = z.infer<typeof jobSchema>;
export type WikiProject = z.infer<typeof projectSchema>;
export const cardDraftSchema = cardSchema
  .unwrap()
  .extend({
    evidence: z
      .array(
        z
          .object({
            path: z.string(),
            startLine: z.number().int().positive(),
            endLine: z.number().int().positive(),
          })
          .readonly(),
      )
      .min(1)
      .max(8)
      .readonly(),
  })
  .readonly();
export type CardDraft = z.infer<typeof cardDraftSchema>;
