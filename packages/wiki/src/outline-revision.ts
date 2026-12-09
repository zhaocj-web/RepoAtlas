import type {
  OutlineRevision,
  PagePlan,
  PagePreparation,
  Snapshot,
  WikiOutline,
  WikiPage,
} from './schema.ts';
import { validateOutline } from './validation.ts';

type DestinationParams = { readonly id: string };
type ReadingRouteParams = { readonly ids: readonly string[] };

type OutlineRevisionParams = {
  readonly outline: WikiOutline;
  readonly revision: OutlineRevision;
  readonly snapshot: Snapshot;
};
type PageContextParams = { readonly outline: WikiOutline; readonly page: PagePlan };
type RetainPagesParams = {
  readonly before: WikiOutline;
  readonly after: WikiOutline;
  readonly pages: readonly WikiPage[];
};
type RetainPreparationsParams = {
  readonly before: WikiOutline;
  readonly after: WikiOutline;
  readonly preparations: readonly PagePreparation[];
};
type SameResponsibilitiesParams = {
  readonly before: WikiOutline;
  readonly after: WikiOutline;
  readonly pageId: string;
};

/** 页面或相邻职责调整后，旧写作任务与旧正文不能跨职责复用。 */
function sameResponsibilities(params: SameResponsibilitiesParams): boolean {
  const before = params.before.pages.find((page) => page.id === params.pageId);
  const after = params.after.pages.find((page) => page.id === params.pageId);
  return Boolean(
    before &&
    after &&
    JSON.stringify(before) === JSON.stringify(after) &&
    JSON.stringify(pageContext({ outline: params.before, page: before })) ===
      JSON.stringify(pageContext({ outline: params.after, page: after })),
  );
}

/** 写作与复用共用邻页职责，父子页的范围变化也会使相关旧稿失效。 */
export function pageContext(params: PageContextParams) {
  const linked = new Set([
    ...params.page.relatedPageIds,
    ...(params.page.delegatedTopics ?? []).map((topic) => topic.pageId),
  ]);
  return params.outline.pages
    .filter(
      (page) =>
        page.id !== params.page.id &&
        (page.id === params.page.parentId ||
          page.parentId === params.page.id ||
          (params.page.parentId !== null && page.parentId === params.page.parentId) ||
          linked.has(page.id) ||
          page.relatedPageIds.includes(params.page.id) ||
          page.delegatedTopics?.some((topic) => topic.pageId === params.page.id)),
    )
    .map((page) => ({
      id: page.id,
      title: page.title,
      parentId: page.parentId,
      readerQuestion: page.readerQuestion,
      scope: page.scope,
      sections: page.sections,
      delegatedTopics: page.delegatedTopics ?? [],
    }));
}

/** 原子应用增补、范围修改与合并，拒绝丢失页面、循环合并和悬空职责。 */
export function applyOutlineRevision(params: OutlineRevisionParams): WikiOutline {
  const original = new Map(params.outline.pages.map((page) => [page.id, page]));
  const updates = new Map(params.revision.pages.map((page) => [page.id, page]));
  if (updates.size !== params.revision.pages.length)
    throw new Error('目录修订包含重复页面。');
  const merges = new Map(
    params.revision.merges.map((merge) => [merge.fromId, merge.intoId]),
  );
  if (merges.size !== params.revision.merges.length)
    throw new Error('同一页面不能合并多次。');
  /** 合并目标必须最终落在保留页，并显式更新其完整职责。 */
  function destination(params: DestinationParams): string {
    let id = params.id;
    const seen = new Set<string>();
    while (merges.has(id)) {
      if (seen.has(id)) throw new Error('目录合并存在循环。');
      seen.add(id);
      id = merges.get(id) ?? id;
    }
    return id;
  }
  for (const [fromId] of merges) {
    if (!original.has(fromId) || updates.has(fromId))
      throw new Error('合并来源必须是未同时修改的已有页面。');
    if (!updates.has(destination({ id: fromId })))
      throw new Error('合并必须同时提供目标页的完整职责。');
  }
  const pages = [
    ...params.outline.pages.map((page) => updates.get(page.id) ?? page),
    ...params.revision.pages.filter((page) => !original.has(page.id)),
  ]
    .filter((page) => !merges.has(page.id))
    .map((page) => {
      let parentId = page.parentId;
      const visited = new Set<string>();
      while (
        parentId !== null &&
        merges.has(parentId) &&
        destination({ id: parentId }) === page.id
      ) {
        if (visited.has(parentId)) throw new Error('合并后的父页面形成循环。');
        visited.add(parentId);
        parentId = original.get(parentId)?.parentId ?? null;
      }
      return {
        ...page,
        parentId: parentId === null ? null : destination({ id: parentId }),
        relatedPageIds: [
          ...new Set(page.relatedPageIds.map((id) => destination({ id }))),
        ].filter((id) => id !== page.id),
        ...(page.delegatedTopics
          ? {
              delegatedTopics: page.delegatedTopics
                .map((topic) => ({ ...topic, pageId: destination({ id: topic.pageId }) }))
                .filter((topic) => topic.pageId !== page.id),
            }
          : {}),
      };
    });
  const routes = params.revision.readingPaths ?? params.outline.readingPaths;
  const routeIds = new Set(Object.values(routes).flat());
  if (pages.some((page) => !original.has(page.id) && !routeIds.has(page.id)))
    throw new Error('新增页面需要纳入至少一条阅读路线。');
  /** 阅读路线沿用顺序，多个旧页合并后只出现一次。 */
  function route(params: ReadingRouteParams) {
    return [...new Set(params.ids.map((id) => destination({ id })))];
  }
  const outline = {
    ...params.outline,
    pages,
    readingPaths: {
      user: route({ ids: routes.user }),
      developer: route({ ids: routes.developer }),
      maintainer: route({ ids: routes.maintainer }),
    },
  };
  validateOutline({ outline, snapshot: params.snapshot, topicOnly: true });
  return outline;
}

/** 只保留本页和相邻职责均未改变的正文；其余正文与卡片一起重新生成。 */
export function retainPlannedPages(params: RetainPagesParams): readonly WikiPage[] {
  const plans = new Map(params.after.pages.map((page) => [page.id, page]));
  return params.pages.filter((page) => {
    const plan = plans.get(page.plan.id);
    return (
      plan &&
      JSON.stringify(page.plan) === JSON.stringify(plan) &&
      sameResponsibilities({ ...params, pageId: page.plan.id })
    );
  });
}

/** 未开始正文的准备结果也随目录校准失效，避免恢复时带回旧写作要求。 */
export function retainPagePreparations(
  params: RetainPreparationsParams,
): readonly PagePreparation[] {
  return params.preparations.filter((preparation) =>
    sameResponsibilities({ ...params, pageId: preparation.pageId }),
  );
}
