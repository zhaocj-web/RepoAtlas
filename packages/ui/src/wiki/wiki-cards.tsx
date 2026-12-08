import type { WikiPage } from '@repo-atlas/wiki';
import type { WikiPanelProps } from './types.ts';

type WikiCardsProps = {
  readonly query: string;
  readonly pages: readonly WikiPage[];
  readonly published: boolean;
  readonly onRead: (params: { readonly id: string }) => void;
  readonly onSource: WikiPanelProps['onSource'];
  readonly onManage: () => void;
};

/** 展示当前轮次的知识卡片与证据，发布前的卡片不标记为可自动引用。 */
export function WikiCards(props: WikiCardsProps) {
  const cards = props.pages.filter(
    (page) =>
      page.card &&
      `${page.plan.title} ${page.card.summary} ${page.card.keywords.join(' ')}`
        .toLocaleLowerCase()
        .includes(props.query.toLocaleLowerCase()),
  );
  return (
    <section className="wiki-cards-view">
      <header>
        <div>
          <h1>知识卡片</h1>
          <p className="secondary">
            从 Wiki 提取的关键知识与源码证据，供后续对话按需引用。
          </p>
        </div>
      </header>
      <div className="wiki-cards-grid">
        {cards.map((page) => (
          <article key={page.plan.id} className="knowledge-card">
            <div className="card-heading">
              <h2>{page.plan.title}</h2>
              <span className="small-status">
                {page.verified ? (props.published ? '可引用' : '已核验待发布') : '待核验'}
              </span>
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
          <h2>{props.query ? '没有匹配的卡片' : '尚无可用知识卡片'}</h2>
          <p>
            {props.query
              ? '试试其他关键词。'
              : '卡片会随 Wiki 生成，并保留可追溯的源码证据。'}
          </p>
          {!props.query && <button onClick={props.onManage}>前往生成设置</button>}
        </div>
      )}
    </section>
  );
}
