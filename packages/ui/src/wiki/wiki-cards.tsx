import { useState } from 'react';
import type { WikiManifest } from '@repo-atlas/wiki';
import type { WikiPanelProps } from './types.ts';

type WikiCardsProps = {
  readonly manifest: WikiManifest | null;
  readonly onRead: (params: { readonly id: string }) => void;
  readonly onSource: WikiPanelProps['onSource'];
  readonly onManage: () => void;
};

/** 展示真实发布的知识卡片与证据，明确区分可引用和待核验内容。 */
export function WikiCards(props: WikiCardsProps) {
  const [query, setQuery] = useState('');
  const cards =
    props.manifest?.pages.filter(
      (page) =>
        page.card &&
        `${page.plan.title} ${page.card.summary} ${page.card.keywords.join(' ')}`
          .toLocaleLowerCase()
          .includes(query.toLocaleLowerCase()),
    ) ?? [];
  return (
    <section className="wiki-cards-view">
      <header>
        <div>
          <h1>知识卡片</h1>
          <p className="secondary">
            从 Wiki 提取的关键知识与源码证据，供后续对话按需引用。
          </p>
        </div>
        <input
          type="search"
          aria-label="搜索知识卡片"
          placeholder="搜索知识卡片"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </header>
      <div className="wiki-cards-grid">
        {cards.map((page) => (
          <article key={page.plan.id} className="knowledge-card">
            <div className="card-heading">
              <h2>{page.plan.title}</h2>
              <span className="small-status">{page.verified ? '可引用' : '待核验'}</span>
            </div>
            <p>{page.card?.summary}</p>
            <div className="card-keywords">
              {page.card?.keywords.map((word) => (
                <span key={word}>{word}</span>
              ))}
            </div>
            <details>
              <summary>来源证据</summary>
              {page.card?.evidence.map((evidence, index) => (
                <button
                  key={index}
                  className="source-link"
                  onClick={() =>
                    props.onSource({
                      path: evidence.path,
                      startLine: evidence.startLine,
                      endLine: evidence.endLine,
                    })
                  }
                >
                  {evidence.path}:L{evidence.startLine}-L{evidence.endLine}
                </button>
              ))}
            </details>
            <button
              className="text-button"
              onClick={() => props.onRead({ id: page.plan.id })}
            >
              阅读关联页面 →
            </button>
          </article>
        ))}
      </div>
      {cards.length === 0 && (
        <div className="wiki-empty">
          <h2>{query ? '没有匹配的卡片' : '尚无可用知识卡片'}</h2>
          <p>
            {query ? '试试其他关键词。' : '卡片会随 Wiki 生成，并保留可追溯的源码证据。'}
          </p>
          {!query && <button onClick={props.onManage}>前往生成设置</button>}
        </div>
      )}
    </section>
  );
}
