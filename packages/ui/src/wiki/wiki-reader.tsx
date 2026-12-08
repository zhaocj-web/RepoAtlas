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

type WikiReaderProps = {
  readonly manifest: WikiManifest | null;
  readonly job: WikiJob | null;
  readonly selected: string;
  readonly onSelect: (params: { readonly id: string }) => void;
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
      <WikiIcon name="file" size={14} />
      <span className="directory-item-title">{props.entry.plan.title}</span>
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

/** 对照参考项目的阅读布局：可收起目录、文档/Markdown/来源，以及文内目录。 */
export function WikiReader(props: WikiReaderProps) {
  const [query, setQuery] = useState('');
  const [route, setRoute] = useState('all');
  const [sidebar, setSidebar] = useState(true);
  const [view, setView] = useState<'document' | 'markdown' | 'sources'>('document');
  const [version, setVersion] = useState<'latest' | 'published'>('latest');
  const reader = createReaderState({ manifest: props.manifest, job: props.job, version });
  const pages = reader.entries;
  const entry = pages.find((item) => item.plan.id === props.selected) ?? pages[0];
  const page = entry?.page;
  const routeIds =
    route === 'user' || route === 'developer' || route === 'maintainer'
      ? reader.outline?.readingPaths[route]
      : undefined;
  const visible = (
    routeIds
      ? routeIds.flatMap((id) => pages.filter((page) => page.plan.id === id))
      : pages
  ).filter((page) =>
    `${page.plan.title} ${page.plan.summary}`
      .toLocaleLowerCase()
      .includes(query.toLocaleLowerCase()),
  );
  const references = citations({ content: page?.content ?? '' });
  const outline = headings({ content: page?.content ?? '' });
  const pageIndex = pages.findIndex((item) => item.plan.id === entry?.plan.id);
  return (
    <div className="wiki-workspace">
      {sidebar && (
        <aside className="wiki-directory">
          {reader.unpublished && props.manifest && (
            <label className="route-picker">
              <span className="sr-only">Wiki 版本</span>
              <select
                value={version}
                onChange={(event) =>
                  setVersion(event.target.value === 'published' ? 'published' : 'latest')
                }
              >
                <option value="latest">本轮规划</option>
                <option value="published">已发布版本</option>
              </select>
            </label>
          )}
          <input
            type="search"
            aria-label="搜索 Wiki 页面"
            placeholder="搜索文档"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <label className="route-picker">
            <span className="sr-only">阅读路线</span>
            <select value={route} onChange={(event) => setRoute(event.target.value)}>
              <option value="all">全部文档</option>
              <option value="user">使用者路线</option>
              <option value="developer">开发者路线</option>
              <option value="maintainer">维护者路线</option>
            </select>
          </label>
          <nav aria-label="Wiki 页面目录">
            {query || route !== 'all' ? (
              <ul>
                {visible.map((item) => (
                  <li key={item.plan.id}>
                    <DirectoryButton
                      entry={item}
                      selected={entry?.plan.id ?? ''}
                      onSelect={props.onSelect}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <PageDirectory
                pages={pages}
                parent={null}
                selected={entry?.plan.id ?? ''}
                onSelect={props.onSelect}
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
            {pages.length} 个目录项 · {reader.savedCount} 页已保存 ·{' '}
            {reader.verifiedCount} 页已核验
            {reader.planning && props.job && (
              <p>{wikiTaskStages[props.job.status]} · 本轮尚未发布</p>
            )}
          </footer>
        </aside>
      )}
      <section className="wiki-reader-column">
        <div className="reader-toolbar">
          <button
            className="icon-button"
            aria-label={sidebar ? '收起目录' : '展开目录'}
            aria-expanded={sidebar}
            onClick={() => setSidebar(!sidebar)}
          >
            <WikiIcon name="menu" />
          </button>
          <nav className="view-tabs" aria-label="阅读方式">
            {(['document', 'markdown', 'sources'] as const).map((item) => (
              <button
                key={item}
                aria-pressed={view === item}
                onClick={() => setView(item)}
              >
                {{ document: '文档', markdown: 'Markdown', sources: '来源' }[item]}
              </button>
            ))}
          </nav>
          <span className="toolbar-meta">
            {page ? `${references.length} 处来源` : ''}
          </span>
        </div>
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
                  ? `目录已规划完成，当前任务：${props.job ? wikiTaskStages[props.job.status] : '等待生成'}。本页状态：${entry.status}；本轮发布后即可阅读正文。`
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
              <h1>还没有 Wiki 文档</h1>
              <p>从项目源码生成一份可以阅读、核验和引用的知识库。</p>
              <button className="primary-button" onClick={props.onManage}>
                配置并开始生成
              </button>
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
                      <span>
                        {new Date(props.manifest?.createdAt ?? '').toLocaleDateString()}
                      </span>
                    </div>
                    {!page.verified && (
                      <p className="notice compact">
                        此页仍有待核验事项，不参与自动引用。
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
                                props.onSource({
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
                      onClick={() => props.onSource(source)}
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
    </div>
  );
}
