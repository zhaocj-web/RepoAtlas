import { z } from 'zod';
import { realpath } from 'node:fs/promises';
import { wikiReference, WikiStore } from '@repo-atlas/wiki-runtime';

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
    const context = await wikiReference({ store, root, prompt: input.prompt });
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
