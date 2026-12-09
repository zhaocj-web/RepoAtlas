import type { PagePlan, WikiJob, WikiManifest, WikiPage } from '@repo-atlas/wiki';

export type WikiReaderEntry = {
  readonly plan: PagePlan;
  readonly page: WikiPage | null;
  readonly generating: boolean;
};

type ReaderStateParams = {
  readonly manifest: WikiManifest | null;
  readonly job: WikiJob | null;
};

/** 最新规划覆盖旧目录，已保存正文立即展示；正文、卡片与引用始终来自同一轮。 */
export function createReaderState(params: ReaderStateParams) {
  const job = params.job;
  const manifest = params.manifest;
  const planning = Boolean(
    job?.outline &&
    (!manifest || Date.parse(job.createdAt) > Date.parse(manifest.createdAt)),
  );
  const outline = planning ? job?.outline : manifest?.outline;
  const currentPages = (planning ? job?.pages : manifest?.pages) ?? [];
  const entries: readonly WikiReaderEntry[] = (outline?.pages ?? []).map((plan) => {
    const page = currentPages.find((item) => item.plan.id === plan.id) ?? null;
    const generating =
      page === null &&
      planning &&
      job?.status === 'pages' &&
      job.currentPages.includes(plan.title);
    return {
      plan,
      page,
      generating,
    };
  });
  return {
    entries,
    outline: outline ?? null,
    planning,
    sourceJobId: planning ? job?.id : undefined,
    pages: currentPages,
    savedCount: planning ? (job?.pages.length ?? 0) : (manifest?.pages.length ?? 0),
    verifiedCount: planning
      ? (job?.pages.filter((page) => page.verified).length ?? 0)
      : (manifest?.pages.filter((page) => page.verified).length ?? 0),
  };
}
