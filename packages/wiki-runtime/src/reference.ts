import { referenceContext } from '@repo-atlas/wiki';
import type { WikiStore } from './store.ts';
import { sourceUnchanged } from './source-file.ts';

type WikiReferenceParams = {
  readonly store: WikiStore;
  readonly root: string;
  readonly prompt: string;
  readonly signal?: AbortSignal;
};

/** 只给当前问题选取已核验卡片，使用前核对来源是否仍匹配。 */
export async function wikiReference(params: WikiReferenceParams): Promise<string> {
  const state = params.store.read({ root: params.root });
  if (!state.settings.agentReference || !state.manifest) return '';
  params.store.change({
    root: params.root,
    change: (current) => ({ ...current, hookLastSeenAt: new Date().toISOString() }),
  });
  const eligible = state.manifest.pages.filter((page) => page.verified && page.card);
  const paths = [
    ...new Set(
      eligible.flatMap(
        (page) => page.card?.evidence.map((evidence) => evidence.path) ?? [],
      ),
    ),
  ];
  const timeout = AbortSignal.timeout(3000);
  const signal = params.signal ? AbortSignal.any([timeout, params.signal]) : timeout;
  const unchanged = new Set<string>();
  for (const path of paths.slice(0, 24)) {
    const source = state.manifest.snapshot.sources.find((item) => item.path === path);
    if (source && (await sourceUnchanged({ root: params.root, source, signal })))
      unchanged.add(path);
  }
  const pages = eligible.filter((page) =>
    page.card?.evidence.every((evidence) => unchanged.has(evidence.path)),
  );
  return referenceContext({ pages, prompt: params.prompt });
}
