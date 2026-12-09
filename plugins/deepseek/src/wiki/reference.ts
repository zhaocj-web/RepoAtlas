import type { Context } from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-agent';
import { createUserMessage } from '@deepseek-ai/dsh-llm/message';
import { wikiReference } from '@repo-atlas/wiki-runtime';
import type { WikiStore } from '@repo-atlas/wiki-runtime';
import { realpath } from 'node:fs/promises';

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'repo-atlas-wiki': { readonly kind: 'repo-atlas-wiki' };
  }
}

type RegisterReferenceParams = {
  readonly context: Context;
  readonly store: WikiStore;
  readonly registeredRoots: () => Promise<readonly string[]>;
};

/** 只处理主对话本步收到的用户消息，把已核验卡片放入宿主模型上下文。 */
export function registerReference(params: RegisterReferenceParams): void {
  params.context.on('agent/pre-step', async (step, next) => {
    const decision = await next();
    const header = step.agent.session.header;
    if (decision.kind === 'reject' || !header.cwd || header.origin === 'subagent')
      return decision;
    const prompt = decision.messages
      .filter((message) => message.source.kind === 'user')
      .flatMap((message) => message.content)
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('\n');
    if (!prompt.trim()) return decision;
    try {
      const root = await realpath(header.cwd);
      if (!(await params.registeredRoots()).includes(root)) return decision;
      const text = await wikiReference({
        store: params.store,
        root,
        prompt,
        signal: step.signal,
      });
      if (!text) return decision;
      return {
        ...decision,
        messages: [
          ...decision.messages,
          createUserMessage({
            content: [{ type: 'text', text }],
            source: { kind: 'repo-atlas-wiki' },
          }),
        ],
      };
    } catch {
      // 引用失败不影响宿主对话。
      return decision;
    }
  });
}
