import type { PagePlan, SavedWiki, WikiManifest, WikiPage } from '@repo-atlas/wiki';

export type WikiReaderEntry = {
  readonly plan: Pick<PagePlan, 'id' | 'parentId' | 'title' | 'summary'>;
  readonly page: WikiPage | null;
};

type ReaderStateParams = {
  readonly manifest: WikiManifest | null;
  readonly job: SavedWiki | null;
};

/** 展示已发布版本或更新的已保存草稿，文档和源码引用始终使用同一份记录。 */
export function createReaderState(params: ReaderStateParams) {
  const job = params.job;
  const manifest = params.manifest;
  const draft =
    job?.pages.length &&
    (!manifest || Date.parse(job.createdAt) > Date.parse(manifest.createdAt))
      ? job
      : null;
  const pages = (draft ?? manifest)?.pages ?? [];
  const directory = draft
    ? (draft.outline ?? draft.directoryTree ?? draft.directoryPreview)?.pages
    : manifest?.outline.pages;
  const plans = directory ?? pages.map((page) => page.plan);
  const saved = new Map(pages.map((page) => [page.plan.id, page]));
  const byId = new Map(plans.map((plan) => [plan.id, plan]));
  const visible = new Set<string>();
  for (const page of pages) {
    let id: string | null = page.plan.id;
    while (id !== null && !visible.has(id)) {
      visible.add(id);
      id = byId.get(id)?.parentId ?? null;
    }
  }
  const entries: readonly WikiReaderEntry[] = plans
    .filter((plan) => visible.has(plan.id))
    .map((plan) => ({ plan, page: saved.get(plan.id) ?? null }));
  return {
    entries,
    published: draft === null && manifest !== null,
    sourceJobId: draft?.id,
    pages,
    savedCount: pages.length,
    verifiedCount: pages.filter((page) => page.verified).length,
  };
}
