import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { WikiProject, WikiSettings, WikiModel } from '@repo-atlas/wiki';
import { MermaidDiagram } from './mermaid-diagram.tsx';
import { WikiSettingsForm } from './wiki-settings.tsx';

export type WikiAction =
  | 'save'
  | 'generate'
  | 'update'
  | 'resume'
  | 'pause'
  | 'cancel'
  | 'export'
  | 'refreshModels'
  | 'cleanupPreview'
  | 'cleanup';
export type WikiPanelProps = {
  readonly project: WikiProject;
  readonly settings: WikiSettings;
  readonly models: readonly WikiModel[];
  readonly busy: boolean;
  readonly dirty: boolean;
  readonly message: string | null;
  readonly error: string | null;
  readonly cleanup: { readonly count: number; readonly bytes: number } | null;
  readonly onAction: (params: { readonly action: WikiAction }) => void;
  readonly onChange: (params: {
    readonly settings: WikiSettings;
    readonly immediate?: boolean;
  }) => void;
  readonly onSource: (params: {
    readonly path: string;
    readonly startLine: number;
    readonly endLine: number;
  }) => void;
};
const stages: Readonly<Record<string, string>> = {
  queued: '等待开始',
  scan: '扫描源码',
  plan: '规划目录',
  pages: '写作与核验',
  verify: '核验',
  write: '保存版本',
  export: '导出',
  done: '完成',
  partial: '部分完成',
  paused: '已暂停',
  cancelled: '已取消',
  failed: '失败',
  interrupted: '已中断',
};
type LinkCitationsParams = { readonly content: string };

/** 只将明确的行号引用转换成快照链接，不执行模型生成的 HTML。 */
function linkCitations(params: LinkCitationsParams): string {
  return params.content.replace(
    /`([\w./@+\-\u4e00-\u9fff]+):L(\d+)(?:-L?(\d+))?`/g,
    (_match, path: string, start: string, end: string | undefined) =>
      `[${path}:L${start}-L${end ?? start}](#source=${encodeURIComponent(path)}&start=${start}&end=${end ?? start})`,
  );
}

/** 共享 Wiki 界面：配置、任务操作、阅读路线和带证据的页面。 */
export function WikiPanel(props: WikiPanelProps) {
  const [selected, setSelected] = useState('');
  const job = props.project.job;
  const manifest = props.project.manifest;
  const page =
    manifest?.pages.find((page) => page.plan.id === selected) ?? manifest?.pages[0];
  const active =
    job &&
    ['queued', 'scan', 'plan', 'pages', 'verify', 'write', 'export'].includes(job.status);
  return (
    <section className="wiki-panel" aria-label="项目 Wiki">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">项目知识库</p>
          <h1>Wiki</h1>
          <code className="selected-root">{props.project.root}</code>
        </div>
        <div className="actions">
          <button
            type="button"
            disabled={props.busy || Boolean(active) || props.dirty}
            onClick={() => props.onAction({ action: 'generate' })}
          >
            生成 Wiki
          </button>
          <button
            type="button"
            disabled={props.busy || Boolean(active) || !manifest || props.dirty}
            onClick={() => props.onAction({ action: 'update' })}
          >
            增量更新
          </button>
        </div>
      </div>
      <p className="intro">
        扫描源码 → 规划目录 → 逐页写作 → 知识卡片 → 事实与可读性核验 →
        发布。源码只读；模型调用使用你的 Codex 额度。
      </p>
      {props.error && (
        <p role="alert" className="notice">
          {props.error}
        </p>
      )}
      {props.message && (
        <p role="status" className="notice">
          {props.message}
        </p>
      )}
      {props.project.autoUpdateNotice && (
        <p role="status" className="notice">
          {props.project.autoUpdateNotice}
        </p>
      )}
      {job && (
        <section className="job-status" aria-label="生成进度">
          <h2>{stages[job.status] ?? job.status}</h2>
          <p role="status">{job.message}</p>
          <p>
            {job.pages.length} / {job.outline?.pages.length ?? '待规划'} 页 ·{' '}
            {job.pages.filter((page) => page.verified).length} 页已核验
          </p>
          {job.currentPages.length > 0 && <p>处理中：{job.currentPages.join('、')}</p>}
          {job.snapshot?.warnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
          <div className="actions">
            {active ? (
              <>
                <button
                  type="button"
                  disabled={props.busy}
                  onClick={() => props.onAction({ action: 'pause' })}
                >
                  暂停
                </button>
                <button
                  type="button"
                  disabled={props.busy}
                  onClick={() => props.onAction({ action: 'cancel' })}
                >
                  取消
                </button>
              </>
            ) : (
              job.status !== 'done' && (
                <button
                  type="button"
                  disabled={props.busy}
                  onClick={() => props.onAction({ action: 'resume' })}
                >
                  恢复 / 重试未完成页面
                </button>
              )
            )}
          </div>
        </section>
      )}
      <WikiSettingsForm
        settings={props.settings}
        models={props.models}
        disabled={props.busy}
        dirty={props.dirty}
        hookLastSeenAt={props.project.hookLastSeenAt}
        onChange={props.onChange}
        onSave={() => props.onAction({ action: 'save' })}
        onRefreshModels={() => props.onAction({ action: 'refreshModels' })}
      />
      {manifest && (
        <section aria-label="Wiki 阅读器">
          <div className="panel-heading">
            <div>
              <h2>{manifest.outline.title}</h2>
              <p>{manifest.outline.description}</p>
              <p className="secondary">
                发布于 {new Date(manifest.createdAt).toLocaleString()} ·
                引用为生成时的源码快照
              </p>
            </div>
            <button
              type="button"
              disabled={props.busy || Boolean(active)}
              onClick={() => props.onAction({ action: 'export' })}
            >
              导出到项目
            </button>
          </div>
          <nav className="reading-paths" aria-label="阅读路线">
            {(['user', 'developer', 'maintainer'] as const).map((route) => (
              <details key={route}>
                <summary>
                  {
                    {
                      user: '使用者路线',
                      developer: '开发者路线',
                      maintainer: '维护者路线',
                    }[route]
                  }
                </summary>
                <ol>
                  {manifest.outline.readingPaths[route].map((id) => (
                    <li key={id}>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => setSelected(id)}
                      >
                        {manifest.pages.find((page) => page.plan.id === id)?.plan.title}
                      </button>
                    </li>
                  ))}
                </ol>
              </details>
            ))}
          </nav>
          <div className="wiki-reader">
            <nav aria-label="页面目录">
              <ul>
                {manifest.pages.map((item) => (
                  <li
                    key={item.plan.id}
                    className={item.plan.parentId ? 'child-page' : ''}
                  >
                    <button
                      type="button"
                      aria-current={page?.plan.id === item.plan.id ? 'page' : undefined}
                      onClick={() => setSelected(item.plan.id)}
                    >
                      {item.plan.title}
                      {!item.verified && <span className="secondary"> · 待核验</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
            <article className="wiki-content">
              {page && (
                <>
                  {!page.verified && (
                    <p className="notice">此页存在待核验事项，不参与自动引用。</p>
                  )}
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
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
                    {linkCitations({ content: page.content })}
                  </ReactMarkdown>
                  {page.issues.length > 0 && (
                    <details>
                      <summary>核验事项（{page.issues.length}）</summary>
                      <ul>
                        {page.issues.map((issue, index) => (
                          <li key={index}>{issue}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                  {page.limitations.length > 0 && (
                    <details>
                      <summary>材料限制</summary>
                      <ul>
                        {page.limitations.map((limitation, index) => (
                          <li key={index}>{limitation}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </>
              )}
            </article>
          </div>
        </section>
      )}
      {!manifest && (
        <p className="notice">尚未发布 Wiki。选择生成配置后点击“生成 Wiki”。</p>
      )}
      <details className="cleanup">
        <summary>本地存储清理</summary>
        <p>
          仅清理插件目录中超过 {props.project.settings.olderThanDays}{' '}
          天的旧版本与任务，至少保留最近 {props.project.settings.keepJobs} 个任务、
          {props.project.settings.keepRevisions}
          个版本和当前发布版本；不删除项目源码和导出文件。
        </p>
        <button
          type="button"
          disabled={props.busy || Boolean(active)}
          onClick={() => props.onAction({ action: 'cleanupPreview' })}
        >
          预览可清理内容
        </button>
        {props.cleanup && (
          <p role="status">
            {props.cleanup.count} 个历史文件，约 {Math.ceil(props.cleanup.bytes / 1024)}{' '}
            KiB。
            <button
              type="button"
              disabled={props.busy || props.cleanup.count === 0}
              onClick={() => props.onAction({ action: 'cleanup' })}
            >
              确认清理这些版本
            </button>
          </p>
        )}
      </details>
    </section>
  );
}
