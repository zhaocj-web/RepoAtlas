import { z } from 'zod';

/** 只编辑仍在使用的阅读与历史偏好。 */
export const wikiPreferencesSchema = z.object({
  agentReference: z.boolean().default(true),
  keepJobs: z.number().int().min(1).max(1000).default(20),
  keepRevisions: z.number().int().min(1).max(100).default(3),
  olderThanDays: z.number().int().min(1).max(3650).default(30),
});

/** 保留旧数据中的其他字段，保存阅读偏好时不会删除历史配置。 */
export const settingsSchema = wikiPreferencesSchema
  .extend({
    language: z.enum(['zh', 'en']).default('zh'),
  })
  .passthrough()
  .readonly();

const directoryPageSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/),
    title: z.string(),
    parentId: z.string().nullable(),
    summary: z.string().optional(),
  })
  .passthrough()
  .readonly();
const outlineSchema = z
  .object({
    title: z.string(),
    description: z.string(),
    pages: z.array(directoryPageSchema).readonly(),
  })
  .passthrough()
  .readonly();

const sourceRangeSchema = z.object({
  path: z.string(),
  startLine: z.number().int().positive(),
  endLine: z.number().int().positive(),
});
const sourceSchema = sourceRangeSchema
  .extend({
    text: z.string(),
    hash: z.string(),
    truncated: z.boolean(),
  })
  .passthrough()
  .readonly();
const snapshotSchema = z
  .object({
    sources: z.array(sourceSchema).readonly(),
  })
  .passthrough()
  .readonly();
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
const pageSchema = z
  .object({
    plan: directoryPageSchema,
    content: z.string(),
    limitations: z.array(z.string()).readonly(),
    card: cardSchema.nullable(),
    verified: z.boolean(),
    issues: z.array(z.string()).readonly(),
  })
  .passthrough()
  .readonly();
const manifestSchema = z
  .object({
    revision: z.string(),
    createdAt: z.string(),
    settings: settingsSchema,
    outline: outlineSchema,
    pages: z.array(pageSchema).readonly(),
    snapshot: snapshotSchema,
  })
  .passthrough()
  .readonly();

/** 旧任务只作为可阅读的已保存文档与来源处理。 */
const savedWikiSchema = z
  .object({
    id: z.string(),
    createdAt: z.string(),
    pages: z.array(pageSchema).readonly(),
    snapshot: snapshotSchema.nullable(),
    outline: outlineSchema.nullable(),
    directoryTree: outlineSchema.optional(),
    directoryPreview: outlineSchema.optional(),
  })
  .passthrough()
  .readonly();

export const projectSchema = z
  .object({
    root: z.string(),
    settings: settingsSchema,
    job: savedWikiSchema.nullable(),
    manifest: manifestSchema.nullable(),
    hookLastSeenAt: z.string().nullable(),
  })
  .passthrough()
  .readonly();

export type WikiSettings = z.infer<typeof settingsSchema>;
export type WikiPreferences = z.infer<typeof wikiPreferencesSchema>;
export type PagePlan = z.infer<typeof directoryPageSchema>;
export type SourceRange = z.infer<typeof sourceRangeSchema>;
export type Source = z.infer<typeof sourceSchema>;
export type WikiPage = z.infer<typeof pageSchema>;
export type WikiManifest = z.infer<typeof manifestSchema>;
export type SavedWiki = z.infer<typeof savedWikiSchema>;
export type WikiProject = z.infer<typeof projectSchema>;
