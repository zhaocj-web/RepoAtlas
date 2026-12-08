import type { PagePlan, WikiJob, WikiManifest, WikiPage } from '@repo-atlas/wiki';

export type WikiReaderEntry = {
  readonly plan: PagePlan;
  readonly page: WikiPage | null;
  readonly status: string;
};

type ReaderStateParams = {
  readonly manifest: WikiManifest | null;
  readonly job: WikiJob | null;
  readonly version: 'latest' | 'published';
};

/** 从规划构建完整目录；本轮发布前不混入旧正文，草稿状态与发布状态明确区分。 */
export function createReaderState(params: ReaderStateParams) {
  const job = params.job;
  const manifest = params.manifest;
  const unpublished = Boolean(
    job?.outline &&
    (!manifest || Date.parse(job.createdAt) > Date.parse(manifest.createdAt)),
  );
  const planning = unpublished && params.version === 'latest';
  const outline = planning ? job?.outline : manifest?.outline;
  const entries: readonly WikiReaderEntry[] = (outline?.pages ?? []).map((plan) => {
    const page = planning
      ? null
      : (manifest?.pages.find((item) => item.plan.id === plan.id) ?? null);
    const saved = planning && job?.pages.some((item) => item.plan.id === plan.id);
    const generating =
      planning && job?.status === 'pages' && job.currentPages.includes(plan.title);
    return {
      plan,
      page,
      status: page
        ? page.verified
          ? '已核验'
          : '待核验'
        : generating
          ? '生成中'
          : saved
            ? '已保存待发布'
            : '待生成',
    };
  });
  return {
    entries,
    outline: outline ?? null,
    planning,
    unpublished,
    savedCount: planning ? (job?.pages.length ?? 0) : (manifest?.pages.length ?? 0),
    verifiedCount: planning
      ? (job?.pages.filter((page) => page.verified).length ?? 0)
      : (manifest?.pages.filter((page) => page.verified).length ?? 0),
  };
}
