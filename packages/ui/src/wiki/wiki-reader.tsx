import { useState } from 'react';
import type { ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import type { ExtraProps } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { WikiJob, WikiManifest } from '@repo-atlas/wiki';
import { findSourceCitations } from '@repo-atlas/wiki';
import { createReaderState } from './reader-state.ts';
import type { WikiReaderEntry } from './reader-state.ts';
import { wikiTaskStages } from './wiki-task.tsx';
import type { WikiPanelProps } from './types.ts';
import { MermaidDiagram } from './mermaid-diagram.tsx';
import { AtlasIcon } from '../atlas-icon.tsx';
import { WikiCards } from './wiki-cards.tsx';

type SelectPageParams = { readonly id: string };
type SourceParams = Parameters<WikiPanelProps['onSource']>[0];

type WikiReaderProps = {
  readonly manifest: WikiManifest | null;
  readonly job: WikiJob | null;
  readonly selected: string;
  readonly onSelect: (params: SelectPageParams) => void;
  readonly onSource: WikiPanelProps['onSource'];
  readonly onManage: () => void;
};
type ContentParams = { readonly content: string };
type WikiCodeBlockProps = ExtraProps & { readonly children?: ReactNode };
type WikiTableProps = { readonly children?: ReactNode };
type DirectoryProps = {
  readonly pages: readonly WikiReaderEntry[];
  readonly parent: string | null;
  readonly selected: string;
  readonly onSelect: WikiReaderProps['onSelect'];
};

/** 提取正文中不重复的行号引用，供工具栏统计。 */
function citations(params: ContentParams) {
  const entries = findSourceCitations(params);
  return entries.filter(
    (entry, index) =>
      entries.findIndex(
        (item) =>
          item.path === entry.path &&
          item.startLine === entry.startLine &&
          item.endLine === entry.endLine,
      ) === index,
  );
}

/** 将行号引用变为只读快照入口，不执行模型生成的 HTML。 */
function linkedContent(params: ContentParams): string {
  const parts: string[] = [];
  let cursor = 0;
  for (const citation of findSourceCitations(params)) {
    const target = new URLSearchParams({
      source: citation.path,
      start: String(citation.startLine),
      end: String(citation.endLine),
    });
    const label = citation.text.slice(1, -1).replace(/[[\]\\]/g, '\\$&');
    parts.push(params.content.slice(cursor, citation.offset), `[${label}](#${target})`);
    cursor = citation.offset + citation.text.length;
  }
  parts.push(params.content.slice(cursor));
  return parts.join('');
}

/** 保持代码块组件身份稳定，让任务状态轮询复用已经绘制的图表。 */
function WikiCodeBlock(props: WikiCodeBlockProps) {
  const code = props.node?.children[0];
  const classes = code?.type === 'element' && code.properties.className;
  if (
    code?.type === 'element' &&
    code.tagName === 'code' &&
    Array.isArray(classes) &&
    classes.includes('language-mermaid') &&
    code.children[0]?.type === 'text'
  )
    return (
      <div className="markdown-diagram">
        <MermaidDiagram source={code.children[0].value} />
      </div>
    );
  return <pre tabIndex={0}>{props.children}</pre>;
}

/** 宽表格独立滚动，状态刷新时保留其横向位置。 */
function WikiTable(props: WikiTableProps) {
  return (
    <div className="markdown-table" role="region" aria-label="表格" tabIndex={0}>
      <table>{props.children}</table>
    </div>
  );
}

/** 文内目录忽略代码围栏，使用原文行号作为稳定锚点。 */
function headings(params: ContentParams) {
  let fenced = false;
  const items: {
    readonly line: number;
    readonly title: string;
    readonly level: number;
  }[] = [];
  for (const [index, line] of params.content.split('\n').entries()) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const match = !fenced && /^(#{2,3})\s+(.+)$/.exec(line);
    if (match)
      items.push({
        line: index + 1,
        title: match[2] ?? '',
        level: match[1]?.length ?? 2,
      });
  }
  return items;
}

type DirectoryButtonProps = {
  readonly entry: WikiReaderEntry;
  readonly selected: string;
  readonly onSelect: WikiReaderProps['onSelect'];
};

/** 有正文的条目可选择，只有正在写首稿的条目显示加载图标。 */
function DirectoryButton(props: DirectoryButtonProps) {
  return (
    <button
      type="button"
      disabled={!props.entry.page}
      aria-busy={props.entry.generating || undefined}
      aria-label={
        props.entry.generating ? `${props.entry.plan.title}（生成中）` : undefined
      }
      aria-current={
        props.entry.page && props.selected === props.entry.plan.id ? 'page' : undefined
      }
      onClick={() => props.onSelect({ id: props.entry.plan.id })}
    >
      <span className="directory-item-title" title={props.entry.plan.title}>
        {props.entry.plan.title}
      </span>
      {props.entry.generating && (
        <span className="directory-spinner directory-item-spinner" aria-hidden="true" />
      )}
    </button>
  );
}

/** 按实际父子关系显示目录；使用原生 details 提供折叠和键盘操作。 */
function PageDirectory(props: DirectoryProps) {
  return (
    <ul>
      {props.pages
        .filter((page) => page.plan.parentId === props.parent)
        .map((page) => (
          <li key={page.plan.id}>
            {props.pages.some((item) => item.plan.parentId === page.plan.id) ? (
              <details open>
                <summary>
                  <DirectoryButton
                    entry={page}
                    selected={props.selected}
                    onSelect={props.onSelect}
                  />
                </summary>
                <PageDirectory
                  pages={props.pages}
                  parent={page.plan.id}
                  selected={props.selected}
                  onSelect={props.onSelect}
                />
              </details>
            ) : (
              <DirectoryButton
                entry={page}
                selected={props.selected}
                onSelect={props.onSelect}
              />
            )}
          </li>
        ))}
    </ul>
  );
}

/** 阅读布局包含常驻目录、文档和 Markdown 切换，以及文内目录。 */
export function WikiReader(props: WikiReaderProps) {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<'read' | 'cards'>('read');
  const [view, setView] = useState<'document' | 'markdown'>('document');
  const reader = createReaderState({
    manifest: props.manifest,
    job: props.job,
  });
  const pages = reader.entries;
  const pendingDirectory =
    props.job &&
    !props.job.outline &&
    ['queued', 'scan', 'plan'].includes(props.job.status)
      ? props.job
      : null;
  const entry = pages.find((item) => item.plan.id === props.selected && item.page);
  const page = entry?.page;
  const visible = pages.filter((page) =>
    `${page.plan.title} ${page.plan.summary}`
      .toLocaleLowerCase()
      .includes(query.toLocaleLowerCase()),
  );
  const references = citations({ content: page?.content ?? '' });
  const outline = headings({ content: page?.content ?? '' });
  const pageIndex = pages.findIndex((item) => item.plan.id === entry?.plan.id);
  /** 将正文和卡片引用绑定到正在展示的生成任务，避免误读旧发布快照。 */
  function openSource(params: SourceParams): void {
    props.onSource({
      ...params,
      ...(reader.sourceJobId ? { jobId: reader.sourceJobId } : {}),
    });
  }
  /** 从目录或知识卡片进入关联文档，保留当前搜索条件。 */
  function selectPage(params: SelectPageParams): void {
    if (!pages.some((item) => item.plan.id === params.id && item.page)) return;
    props.onSelect(params);
    setMode('read');
  }
  return (
    <div className="wiki-workspace">
      <aside className="wiki-directory">
        <div className="directory-search-row">
          <input
            type="search"
            aria-label="搜索文档"
            placeholder="搜索文档"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className="atlas-view-switch" role="group" aria-label="项目视图">
            <button
              type="button"
              aria-label="Wiki"
              title="Wiki"
              aria-pressed={mode === 'read'}
              onClick={() => setMode('read')}
            >
              <AtlasIcon name="book" size={12} />
            </button>
            <button
              type="button"
              aria-label="知识卡片"
              title="知识卡片"
              aria-pressed={mode === 'cards'}
              onClick={() => setMode('cards')}
            >
              <AtlasIcon name="cards" size={12} />
            </button>
          </div>
        </div>
        <nav aria-label="Wiki 页面目录">
          {pendingDirectory && (
            <div className="directory-loading" role="status">
              <span className="directory-spinner" aria-hidden="true" />
              <span>{pendingDirectory.message}</span>
            </div>
          )}
          {query ? (
            <ul>
              {visible.map((item) => (
                <li key={item.plan.id}>
                  <DirectoryButton
                    entry={item}
                    selected={entry?.plan.id ?? ''}
                    onSelect={selectPage}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <PageDirectory
              pages={pages}
              parent={null}
              selected={entry?.plan.id ?? ''}
              onSelect={selectPage}
            />
          )}
          {visible.length === 0 && !pendingDirectory && (
            <p className="directory-empty">
              {pages.length ? '没有匹配的页面' : '目录尚未生成'}
            </p>
          )}
        </nav>
        <footer>
          {pages.length} 个目录项 · {reader.savedCount} 页已保存 · {reader.verifiedCount}{' '}
          页已核验
          {reader.planning && props.job && (
            <p>{wikiTaskStages[props.job.status]} · 本轮尚未发布</p>
          )}
        </footer>
      </aside>
      <section hidden={mode !== 'read'} className="wiki-reader-column">
        {entry && (
          <div className="reader-toolbar">
            <span className="toolbar-meta">
              {page ? `${references.length} 处来源` : ''}
            </span>
            <nav className="reader-view-controls atlas-view-switch" aria-label="阅读方式">
              <button
                type="button"
                aria-label="文档"
                title="文档"
                aria-pressed={view === 'document'}
                onClick={() => setView('document')}
              >
                <AtlasIcon name="eye" size={12} />
              </button>
              <button
                type="button"
                aria-label="Markdown"
                title="Markdown"
                aria-pressed={view === 'markdown'}
                onClick={() => setView('markdown')}
              >
                <AtlasIcon name="code" size={12} />
              </button>
            </nav>
          </div>
        )}
        <div className="reader-scroll">
          {!page ? (
            <div className="wiki-empty">
              <AtlasIcon name="book" size={40} />
              <h1>{pages.length ? '请选择左侧文档' : '还没有 Wiki 文档'}</h1>
              <p>
                {pages.length
                  ? '选择已生成的文档查看内容，灰色目录项正在等待生成。'
                  : '从项目源码生成一份可以阅读、核验和引用的知识库。'}
              </p>
              {pages.length === 0 && (
                <button className="primary-button" onClick={props.onManage}>
                  配置并开始生成
                </button>
              )}
            </div>
          ) : (
            <>
              {view === 'document' && (
                <div className="article-layout">
                  <article className="wiki-content">
                    <ReactMarkdown
                      key={page.plan.id}
                      remarkPlugins={[remarkGfm]}
                      components={{
                        h2: (props) => (
                          <h2 id={`wiki-line-${props.node?.position?.start.line}`}>
                            {props.children}
                          </h2>
                        ),
                        h3: (props) => (
                          <h3 id={`wiki-line-${props.node?.position?.start.line}`}>
                            {props.children}
                          </h3>
                        ),
                        pre: WikiCodeBlock,
                        table: WikiTable,
                        a: (link) => (
                          <a
                            href={link.href}
                            className={
                              link.href?.startsWith('#source=')
                                ? 'markdown-citation'
                                : undefined
                            }
                            onClick={(event) => {
                              if (!link.href?.startsWith('#source=')) return;
                              event.preventDefault();
                              const query = new URLSearchParams(link.href.slice(1));
                              const path = query.get('source');
                              if (path)
                                openSource({
                                  path,
                                  startLine: Number(query.get('start')),
                                  endLine: Number(query.get('end')),
                                });
                            }}
                          >
                            {link.children}
                          </a>
                        ),
                      }}
                    >
                      {linkedContent({ content: page.content })}
                    </ReactMarkdown>
                    {page.issues.length > 0 && (
                      <details className="article-notes">
                        <summary>核验事项 · {page.issues.length}</summary>
                        <ul>
                          {page.issues.map((issue, index) => (
                            <li key={index}>{issue}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                    {page.limitations.length > 0 && (
                      <details className="article-notes">
                        <summary>材料限制</summary>
                        <ul>
                          {page.limitations.map((item, index) => (
                            <li key={index}>{item}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                    <nav className="page-pagination" aria-label="相邻页面">
                      {pages[pageIndex - 1] && (
                        <button
                          disabled={!pages[pageIndex - 1]?.page}
                          onClick={() =>
                            selectPage({ id: pages[pageIndex - 1]?.plan.id ?? '' })
                          }
                        >
                          ← {pages[pageIndex - 1]?.plan.title}
                        </button>
                      )}
                      {pages[pageIndex + 1] && (
                        <button
                          disabled={!pages[pageIndex + 1]?.page}
                          onClick={() =>
                            selectPage({ id: pages[pageIndex + 1]?.plan.id ?? '' })
                          }
                        >
                          {pages[pageIndex + 1]?.plan.title} →
                        </button>
                      )}
                    </nav>
                  </article>
                  {outline.length > 0 && (
                    <nav className="page-outline" aria-label="本页目录">
                      <p>本页目录</p>
                      {outline.map((item) => (
                        <a
                          key={item.line}
                          className={item.level === 3 ? 'outline-child' : ''}
                          href={`#wiki-line-${item.line}`}
                        >
                          {item.title}
                        </a>
                      ))}
                    </nav>
                  )}
                </div>
              )}
              {view === 'markdown' && <pre className="raw-markdown">{page.content}</pre>}
            </>
          )}
        </div>
      </section>
      <div hidden={mode !== 'cards'} className="wiki-cards-column">
        <WikiCards
          pages={reader.pages}
          published={!reader.planning}
          query={query}
          onRead={selectPage}
          onSource={openSource}
          onManage={props.onManage}
        />
      </div>
    </div>
  );
}
