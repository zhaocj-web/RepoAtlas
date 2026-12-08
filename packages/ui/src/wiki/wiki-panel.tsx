import { useState } from 'react';
import type { WikiPanelProps } from './types.ts';
import { WikiSettingsForm } from './wiki-settings.tsx';
import { WikiReader } from './wiki-reader.tsx';
import { WikiCards } from './wiki-cards.tsx';
import { WikiTask } from './wiki-task.tsx';
import { WikiIcon } from './wiki-icon.tsx';
export type { WikiAction, WikiPanelProps } from './types.ts';

/** 项目界面按阅读、知识卡片、管理分区，跟随宿主主题并复用已有操作。 */
export function WikiPanel(props: WikiPanelProps) {
  const [view, setView] = useState<'read' | 'cards' | 'manage'>(
    props.project.manifest ? 'read' : 'manage',
  );
  const [selected, setSelected] = useState('');
  const job = props.project.job;
  const active = Boolean(
    job &&
    ['queued', 'scan', 'plan', 'pages', 'verify', 'write', 'export'].includes(job.status),
  );
  const name = props.project.root.split('/').filter(Boolean).at(-1) ?? '项目';
  return (
    <section className="wiki-panel" aria-label="项目 Wiki">
      <header className="wiki-project-header">
        <div className="project-identity">
          <button
            className="icon-button"
            type="button"
            aria-label="返回工作区"
            title="返回工作区"
            disabled={props.busy}
            onClick={props.onBack}
          >
            <WikiIcon name="back" />
          </button>
          <strong title={props.project.root}>{name}</strong>
        </div>
        <nav className="view-tabs project-tabs" aria-label="项目视图">
          {(['read', 'cards', 'manage'] as const).map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={view === item}
              onClick={() => setView(item)}
            >
              {{ read: 'Wiki', cards: '知识卡片', manage: '管理' }[item]}
              {item === 'manage' && props.dirty && (
                <span className="unsaved-dot" title="有未保存的设置" />
              )}
            </button>
          ))}
        </nav>
      </header>
      {props.error && (
        <p role="alert" className="notice app-notice">
          {props.error}
        </p>
      )}
      {props.message && (
        <p role="status" className="notice app-notice">
          {props.message}
        </p>
      )}
      {props.project.autoUpdateNotice && (
        <p role="status" className="notice app-notice">
          {props.project.autoUpdateNotice}
        </p>
      )}
      <div hidden={view !== 'read'} className="project-view">
        <WikiReader
          manifest={props.project.manifest}
          selected={selected}
          onSelect={(params) => setSelected(params.id)}
          onSource={props.onSource}
          onManage={() => setView('manage')}
        />
      </div>
      <div hidden={view !== 'cards'} className="project-view scroll-view">
        <WikiCards
          manifest={props.project.manifest}
          onRead={(params) => {
            setSelected(params.id);
            setView('read');
          }}
          onSource={props.onSource}
          onManage={() => setView('manage')}
        />
      </div>
      <div hidden={view !== 'manage'} className="project-view scroll-view">
        <div className="wiki-management">
          <WikiTask job={job} busy={props.busy} onAction={props.onAction} />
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
          <div className="generation-actions">
            <button
              className="primary-button"
              disabled={props.busy || active || props.dirty}
              onClick={() => props.onAction({ action: 'generate' })}
            >
              {props.project.manifest ? '重新生成 Wiki' : '开始生成 Wiki'}
            </button>
            {props.project.manifest && (
              <>
                <button
                  disabled={props.busy || active || props.dirty}
                  onClick={() => props.onAction({ action: 'update' })}
                >
                  增量更新
                </button>
                <button
                  disabled={props.busy || active}
                  onClick={() => props.onAction({ action: 'export' })}
                >
                  导出 Markdown
                </button>
              </>
            )}
            <p className="secondary">
              源码只读。生成内容保存在插件数据目录，调用使用你的 Codex 额度。
            </p>
          </div>
          <details className="cleanup">
            <summary>本地数据</summary>
            <p className="secondary">
              仅清理超过 {props.project.settings.olderThanDays} 天的历史数据，至少保留{' '}
              {props.project.settings.keepJobs} 个任务和{' '}
              {props.project.settings.keepRevisions} 个版本；当前版本和项目文件始终保留。
            </p>
            <button
              disabled={props.busy || active}
              onClick={() => props.onAction({ action: 'cleanupPreview' })}
            >
              检查可清理数据
            </button>
            {props.cleanup && (
              <div className="cleanup-preview" role="status">
                <span>
                  {props.cleanup.count} 个历史文件 ·{' '}
                  {Math.ceil(props.cleanup.bytes / 1024)} KiB
                </span>
                <button
                  disabled={props.busy || props.cleanup.count === 0}
                  onClick={() => props.onAction({ action: 'cleanup' })}
                >
                  确认清理这些文件
                </button>
              </div>
            )}
          </details>
        </div>
      </div>
    </section>
  );
}
