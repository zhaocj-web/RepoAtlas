import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { WikiJob, WikiManifest } from '@repo-atlas/wiki';
import { createReaderState } from './reader-state.ts';
import type { WikiReaderEntry } from './reader-state.ts';
import { wikiTaskStages } from './wiki-task.tsx';
import type { WikiPanelProps } from './types.ts';
import { MermaidDiagram } from './mermaid-diagram.tsx';
import { WikiIcon } from './wiki-icon.tsx';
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
type DirectoryProps = {
  readonly pages: readonly WikiReaderEntry[];
  readonly parent: string | null;
  readonly selected: string;
  readonly onSelect: WikiReaderProps['onSelect'];
  readonly depth: number;
};

/** 解析已有正文的行号引用，供来源列表和文档跳转共同使用。 */
function citations(params: ContentParams) {
  const entries = [
    ...params.content.matchAll(/([\w./@+\-\u4e00-\u9fff]+):L(\d+)(?:-L?(\d+))?/g),
  ].map((match) => ({
    path: match[1] ?? '',
    startLine: Number(match[2]),
    endLine: Number(match[3] ?? match[2]),
  }));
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

/** 将段落内行号引用变为只读快照入口，不执行模型生成的 HTML。 */
function linkedContent(params: ContentParams): string {
  return params.content.replace(
    /`([\w./@+\-\u4e00-\u9fff]+):L(\d+)(?:-L?(\d+))?`/g,
    (_match, path: string, start: string, end: string | undefined) =>
      `[${path}:L${start}-L${end ?? start}](#source=${encodeURIComponent(path)}&start=${start}&end=${end ?? start})`,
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

/** 目录项可在正文生成前选择；标签展示本轮进度，不把规划当作已发布文档。 */
function DirectoryButton(props: DirectoryButtonProps) {
  return (
    <button
      type="button"
      aria-current={props.selected === props.entry.plan.id ? 'page' : undefined}
      onClick={() => props.onSelect({ id: props.entry.plan.id })}
    >
      <span className="directory-item-title" title={props.entry.plan.title}>
        {props.entry.plan.title}
      </span>
      <span className="directory-item-status">{props.entry.status}</span>
    </button>
  );
}

/** 递归显示最多三层目录；使用原生 details 提供折叠和键盘操作。 */
function PageDirectory(props: DirectoryProps) {
  return (
    <ul>
      {props.pages
        .filter((page) => page.plan.parentId === props.parent)
        .map((page) => (
          <li key={page.plan.id}>
            {props.depth < 3 &&
            props.pages.some((item) => item.plan.parentId === page.plan.id) ? (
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
                  depth={props.depth + 1}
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

/** 阅读布局包含常驻目录、文档/Markdown/来源切换，以及文内目录。 */
export function WikiReader(props: WikiReaderProps) {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<'read' | 'cards'>('read');
  const [view, setView] = useState<'document' | 'markdown' | 'sources'>('document');
  const reader = createReaderState({
    manifest: props.manifest,
    job: props.job,
  });
  const pages = reader.entries;
  const entry = pages.find((item) => item.plan.id === props.selected);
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
          <div className="directory-view-switch" role="group" aria-label="项目视图">
            <button
              className="icon-button"
              type="button"
              aria-label="Wiki"
              title="Wiki"
              aria-pressed={mode === 'read'}
              onClick={() => setMode('read')}
            >
              <WikiIcon name="book" />
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label="知识卡片"
              title="知识卡片"
              aria-pressed={mode === 'cards'}
              onClick={() => setMode('cards')}
            >
              <WikiIcon name="cards" />
            </button>
          </div>
        </div>
        <nav aria-label="Wiki 页面目录">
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
              depth={1}
            />
          )}
          {visible.length === 0 && (
            <p className="directory-empty">
              {pages.length ? '没有匹配的页面' : '目录将在规划完成后显示'}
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
            <nav className="reader-view-controls" aria-label="阅读方式">
              <div className="reader-view-switch">
                <button
                  type="button"
                  aria-label="文档"
                  title="文档"
                  aria-pressed={view === 'document'}
                  onClick={() => setView('document')}
                >
                  <WikiIcon name="eye" />
                </button>
                <button
                  type="button"
                  aria-label="Markdown"
                  title="Markdown"
                  aria-pressed={view === 'markdown'}
                  onClick={() => setView('markdown')}
                >
                  <WikiIcon name="code" />
                </button>
              </div>
              <button
                className="reader-source-button"
                type="button"
                aria-label="来源"
                title="来源"
                aria-pressed={view === 'sources'}
                onClick={() => setView('sources')}
              >
                <WikiIcon name="menu" />
              </button>
            </nav>
          </div>
        )}
        <div className="reader-scroll">
          {!page && entry ? (
            <section className="wiki-plan-preview">
              <div className="article-breadcrumb">
                {reader.outline?.title} / {entry.plan.title}
              </div>
              <div className="article-meta">
                <span>{entry.status}</span>
                <span>{reader.planning ? '本轮规划' : '已发布目录'}</span>
              </div>
              <h1>{entry.plan.title}</h1>
              <p>{entry.plan.summary}</p>
              <p className="notice compact" role="status">
                {reader.planning
                  ? `目录已规划完成，当前任务：${props.job ? wikiTaskStages[props.job.status] : '等待生成'}。本页状态：${entry.status}；该页生成并保存后自动显示正文。`
                  : '此目录项尚未生成正文。'}
              </p>
              <h2>本页规划</h2>
              <ol>
                {entry.plan.sections.map((title, index) => (
                  <li key={index}>{title}</li>
                ))}
              </ol>
              <button type="button" onClick={props.onManage}>
                查看生成任务
              </button>
            </section>
          ) : !page ? (
            <div className="wiki-empty">
              <WikiIcon name="book" size={40} />
              <h1>{pages.length ? '请选择左侧文档' : '还没有 Wiki 文档'}</h1>
              <p>
                {pages.length
                  ? '选择目录中的文档，查看内容或生成规划。'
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
              <div className="article-breadcrumb">
                {reader.outline?.title} / {page.plan.title}
              </div>
              {view === 'document' && (
                <div className="article-layout">
                  <article className="wiki-content">
                    <div className="article-meta">
                      <span>{page.verified ? '已核验' : '待核验'}</span>
                      <span>{new Date(reader.createdAt ?? '').toLocaleDateString()}</span>
                    </div>
                    {(reader.planning || !page.verified) && (
                      <p className="notice compact">
                        {reader.planning
                          ? '正在展示本轮生成的最新内容；自动引用在发布后按核验结果启用。'
                          : '此页仍有待核验事项，不参与自动引用。'}
                      </p>
                    )}
                    <ReactMarkdown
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
                        code: (props) =>
                          props.className === 'language-mermaid' &&
                          typeof props.children === 'string' ? (
                            <MermaidDiagram source={props.children} />
                          ) : (
                            <code className={props.className}>{props.children}</code>
                          ),
                        a: (link) => (
                          <a
                            href={link.href}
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
                          onClick={() =>
                            props.onSelect({ id: pages[pageIndex - 1]?.plan.id ?? '' })
                          }
                        >
                          ← {pages[pageIndex - 1]?.plan.title}
                        </button>
                      )}
                      {pages[pageIndex + 1] && (
                        <button
                          onClick={() =>
                            props.onSelect({ id: pages[pageIndex + 1]?.plan.id ?? '' })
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
              {view === 'sources' && (
                <section className="page-sources">
                  <h1>来源</h1>
                  <p className="secondary">以下引用来自生成时读取的源码快照。</p>
                  {references.map((source, index) => (
                    <button
                      key={index}
                      className="source-row"
                      onClick={() => openSource(source)}
                    >
                      <WikiIcon name="file" />
                      <span>{source.path}</span>
                      <code>
                        L{source.startLine}–L{source.endLine}
                      </code>
                    </button>
                  ))}
                  {references.length === 0 && <p>本页没有可解析的行号引用。</p>}
                </section>
              )}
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
