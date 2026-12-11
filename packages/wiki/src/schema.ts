import { z } from 'zod';

/** 宿主模型目录提供的保存标识和显示名称。 */
export const wikiModelSchema = z
  .object({
    model: z.string().min(1),
    displayName: z.string().min(1),
    defaultReasoningEffort: z.string().optional(),
    supportedReasoningEfforts: z
      .array(z.object({ reasoningEffort: z.string() }))
      .readonly()
      .optional(),
  })
  .readonly();
export type WikiModel = z.infer<typeof wikiModelSchema>;

/**
 * 两端共用的 Wiki 数据契约：Zod 在运行时校验数据，底部的 z.infer 同步推导 TS 类型。
 * 本文件只定义结构、默认值与字段约束；数据库读写、文件访问及引用核验由运行时处理。
 * 兼容历史记录的对象使用 passthrough 保留额外字段，但不会校验这些额外字段的内容。
 * readonly 约束解析结果的修改；嵌套对象和集合分别声明，不代表任意深度的冻结。
 */

const modelSelection = z
  .object({
    model: z.string().trim().min(1),
    reasoningEffort: z.string().nullable(),
    displayName: z.string().min(1).optional(),
  })
  .passthrough()
  .readonly()
  .nullable();

/** 生成偏好只在设置中读写，历史保留参数仍供本地数据管理使用。 */
const preferenceFields = {
  language: z.enum(['zh', 'en']),
  granularity: z.enum(['standard', 'deep']),
  model: modelSelection,
  autoUpdate: z.boolean(),
  autoExport: z.boolean(),
  agentReference: z.boolean(),
  collaboration: z.enum(['single', 'collaborative']),
  concurrency: z.number().int().min(1).max(3),
  roles: z
    .object({
      planner: modelSelection,
      writer: modelSelection,
      verifier: modelSelection,
    })
    .passthrough()
    .readonly(),
  exclude: z.array(z.string().trim().min(1).max(200)).max(200).readonly(),
  pageTimeoutMs: z.number().int().min(5000).max(3600000),
  plannerAttemptTimeoutMs: z.number().int().min(60000).max(1800000),
  totalTimeoutMs: z.number().int().min(10000).max(7200000),
  agentJobTimeoutMs: z.number().int().min(60000).max(7200000),
  stalledMinutes: z.number().int().min(1).max(240),
  // 清理时分别保留的旧任务记录和发布版本数量，并非达到数量后自动删除。
  keepJobs: z.number().int().min(1).max(1000),
  keepRevisions: z.number().int().min(1).max(100),
  // 超出保留数量的记录还需超过此天数，才进入清理候选。
  olderThanDays: z.number().int().min(1).max(3650),
};

/** 设置调用只更新明确提交的字段。 */
export const wikiPreferencesPatchSchema = z.object(preferenceFields).partial();

/** 读取没有完整设置的历史项目时补上默认值。 */
export const wikiPreferencesSchema = z.object({
  language: preferenceFields.language.default('zh'),
  granularity: preferenceFields.granularity.default('deep'),
  model: preferenceFields.model.default(null),
  autoUpdate: preferenceFields.autoUpdate.default(false),
  autoExport: preferenceFields.autoExport.default(false),
  agentReference: preferenceFields.agentReference.default(true),
  collaboration: preferenceFields.collaboration.default('collaborative'),
  concurrency: preferenceFields.concurrency.default(2),
  roles: preferenceFields.roles.default({ planner: null, writer: null, verifier: null }),
  exclude: preferenceFields.exclude.default([]),
  pageTimeoutMs: preferenceFields.pageTimeoutMs.default(600000),
  plannerAttemptTimeoutMs: preferenceFields.plannerAttemptTimeoutMs.default(600000),
  totalTimeoutMs: preferenceFields.totalTimeoutMs.default(1800000),
  agentJobTimeoutMs: preferenceFields.agentJobTimeoutMs.default(7200000),
  stalledMinutes: preferenceFields.stalledMinutes.default(30),
  keepJobs: preferenceFields.keepJobs.default(20),
  keepRevisions: preferenceFields.keepRevisions.default(3),
  olderThanDays: preferenceFields.olderThanDays.default(30),
});

/** 保存偏好时兼容旧数据中的其他字段。 */
export const settingsSchema = wikiPreferencesSchema.passthrough().readonly();

/** 单个目录节点；只校验字段格式，不在这里检查 ID 唯一性、父节点存在性或循环关系。 */
const directoryPageSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/),
    title: z.string(),
    // null 表示一级页面，其他值关联父页面的 id。
    parentId: z.string().nullable(),
    summary: z.string().optional(),
  })
  .passthrough()
  .readonly();

/** 整份 Wiki 的目录说明；pages 用平铺列表保存节点，由 parentId 表达层级。 */
const outlineSchema = z
  .object({
    title: z.string(),
    description: z.string(),
    pages: z.array(directoryPageSchema).readonly(),
  })
  .passthrough()
  .readonly();

/** 源码定位范围；行号从 1 开始，路径安全与起止顺序由读取逻辑另行检查。 */
const sourceRangeSchema = z.object({
  path: z.string(),
  startLine: z.number().int().positive(),
  endLine: z.number().int().positive(),
});

/** 保存时的源码片段；按需阅读引用使用该快照，不代表当前文件内容。 */
const sourceSchema = sourceRangeSchema
  .extend({
    text: z.string(),
    // 保留来源内容哈希供追溯；读取快照不核对当前文件，本契约只检查它是字符串。
    hash: z.string(),
    // 标记材料被截断，避免把有限片段当作完整源码。
    truncated: z.boolean(),
  })
  .passthrough()
  .readonly();

/** 一份 Wiki 对应的源码材料集合；页面状态返回时可省略材料内容，按需读取。 */
const snapshotSchema = z
  .object({
    sources: z.array(sourceSchema).readonly(),
  })
  .passthrough()
  .readonly();

/** 可检索、可引用的知识卡片；关键词用于匹配问题，证据记录引用位置与原文摘录。 */
const cardSchema = z
  .object({
    summary: z.string(),
    keywords: z.array(z.string()).readonly(),
    evidence: z
      .array(sourceRangeSchema.extend({ quote: z.string() }).readonly())
      .readonly(),
  })
  .passthrough()
  .readonly();

/** 已保存的文档正文及核验结果；结构校验通过不代表正文或证据已经核实。 */
const pageSchema = z
  .object({
    // 与目录使用同一节点结构，保留页面标识和所属层级。
    plan: directoryPageSchema,
    content: z.string(),
    // 文档已知的覆盖边界，与核验发现的 issues 分开保存。
    limitations: z.array(z.string()).readonly(),
    // 未产出卡片时为 null，文档仍可阅读。
    card: cardSchema.nullable(),
    // 沿用已保存的核验标记；parse 不会重新执行内容核验。
    verified: z.boolean(),
    issues: z.array(z.string()).readonly(),
  })
  .passthrough()
  .readonly();

/** 已发布版本的完整数据，供阅读、来源追溯和手动导出使用。 */
const manifestSchema = z
  .object({
    // Wiki 发布版本标识，不要求等于 Git 提交号。
    revision: z.string(),
    // 沿用历史字符串格式，此处不额外验证日期格式。
    createdAt: z.string(),
    // 保存该版本自身的配置，与项目当前可调整的阅读偏好区分。
    settings: settingsSchema,
    outline: outlineSchema,
    pages: z.array(pageSchema).readonly(),
    snapshot: snapshotSchema,
  })
  .passthrough()
  .readonly();

/** 兼容旧生成任务留下的文档与来源；保留数据用于阅读，不表示当前仍支持执行任务。 */
const savedWikiSchema = z
  .object({
    id: z.string(),
    createdAt: z.string(),
    pages: z.array(pageSchema).readonly(),
    // 旧记录或面向页面的精简响应允许暂不携带快照和目录。
    snapshot: snapshotSchema.nullable(),
    outline: outlineSchema.nullable(),
    // 兼容旧版保存的不同目录阶段，字段可以不存在。
    directoryTree: outlineSchema.optional(),
    directoryPreview: outlineSchema.optional(),
  })
  .passthrough()
  .readonly();

/** 按工作区根目录存储的 Wiki 档案；持久层在读取及保存时用它校验整体结构。 */
export const projectSchema = z
  .object({
    // 这里只校验字符串；是否属于当前宿主已登记根目录由操作入口检查。
    root: z.string(),
    settings: settingsSchema,
    // 沿用旧字段名；job 保存旧任务文档，manifest 保存已发布版本，二者均可为空。
    job: savedWikiSchema.nullable(),
    manifest: manifestSchema.nullable(),
  })
  .passthrough()
  .readonly();

// 从解析后的结构推导类型，默认值和只读约束随 Schema 同步，避免手写类型发生偏差。
export type WikiSettings = z.infer<typeof settingsSchema>;
export type WikiPreferences = z.infer<typeof wikiPreferencesSchema>;
export type PagePlan = z.infer<typeof directoryPageSchema>;
export type SourceRange = z.infer<typeof sourceRangeSchema>;
export type Source = z.infer<typeof sourceSchema>;
export type WikiPage = z.infer<typeof pageSchema>;
export type WikiManifest = z.infer<typeof manifestSchema>;
export type SavedWiki = z.infer<typeof savedWikiSchema>;
export type WikiProject = z.infer<typeof projectSchema>;
