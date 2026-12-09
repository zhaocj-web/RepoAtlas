import { z } from 'zod';
import { realpath } from 'node:fs/promises';
import { referenceContext } from '@repo-atlas/wiki';
import { WikiStore } from './store.ts';
import { sourceUnchanged } from './scanner.ts';

type ReferenceHookParams = { readonly directory: string };

/** UserPromptSubmit 只注入已核验且源码未变化的卡片，不读取聊天记录或调用模型。 */
export async function referenceHook(params: ReferenceHookParams): Promise<void> {
  let data = '';
  for await (const chunk of process.stdin) {
    data += String(chunk);
    if (Buffer.byteLength(data) > 1024 * 1024) throw new Error('Hook 输入超过上限。');
  }
  const input = z
    .object({
      hook_event_name: z.literal('UserPromptSubmit'),
      cwd: z.string(),
      prompt: z.string(),
      agent_id: z.string().optional(),
    })
    .parse(JSON.parse(data));
  if (input.agent_id) return;
  const store = new WikiStore(params);
  try {
    const root = await realpath(input.cwd);
    const state = store.read({ root });
    if (!state.settings.agentReference || !state.manifest) return;
    store.change({
      root,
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
    const signal = AbortSignal.timeout(3000);
    const unchanged = new Set<string>();
    for (const path of paths.slice(0, 24)) {
      const source = state.manifest.snapshot.sources.find((item) => item.path === path);
      if (source && (await sourceUnchanged({ root, source, signal })))
        unchanged.add(path);
    }
    const pages = eligible.filter((page) =>
      page.card?.evidence.every((evidence) => unchanged.has(evidence.path)),
    );
    const context = referenceContext({ pages, prompt: input.prompt });
    if (context)
      process.stdout.write(
        JSON.stringify({
          hookSpecificOutput: {
            hookEventName: 'UserPromptSubmit',
            additionalContext: context,
          },
        }),
      );
  } finally {
    store.database.close();
  }
}
