import { useState } from 'react';
import type { WikiPanelProps } from './types.ts';
import { WikiSettingsForm } from './wiki-settings.tsx';
import { WikiTask } from './wiki-task.tsx';
import { AtlasIcon } from '../atlas-icon.tsx';

type WikiManagementProps = Pick<
  WikiPanelProps,
  | 'host'
  | 'referenceHint'
  | 'project'
  | 'settings'
  | 'models'
  | 'busy'
  | 'dirty'
  | 'cleanup'
  | 'onAction'
  | 'onChange'
>;
type ManagementSection = 'task' | 'general' | 'advanced';
const sections = [
  { id: 'task', label: '生成任务', icon: 'book' },
  { id: 'general', label: '生成设置', icon: 'settings' },
  { id: 'advanced', label: '高级设置', icon: 'menu' },
] as const;

/** 管理内容按分类展示，草稿留在宿主适配层，切换分类不触发保存或任务控制。 */
export function WikiManagement(props: WikiManagementProps) {
  const [section, setSection] = useState<ManagementSection>('task');
  const job = props.project.job;
  const active = Boolean(
    job &&
    ['queued', 'scan', 'plan', 'pages', 'verify', 'write', 'export'].includes(job.status),
  );
  return (
    <div className="wiki-management">
      <nav className="management-nav" aria-label="管理分类">
        {sections.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={section === item.id ? 'page' : undefined}
            onClick={() => setSection(item.id)}
          >
            <AtlasIcon name={item.icon} />
            {item.label}
          </button>
        ))}
      </nav>
      <div className="management-content">
        {section === 'task' ? (
          <>
            <WikiTask
              job={job}
              busy={props.busy}
              host={props.host}
              models={props.models}
              onAction={props.onAction}
            />
            {props.project.autoUpdateNotice && (
              <p className="notice compact" role="status">
                {props.project.autoUpdateNotice}
              </p>
            )}
            <div className="generation-actions">
              <button
                className="primary-button"
                disabled={props.busy || active || props.dirty}
                onClick={() => props.onAction({ action: 'generate' })}
              >
                {props.project.manifest || job ? '重新生成 Wiki' : '开始生成 Wiki'}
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
                源码只读。生成内容保存在插件数据目录，调用使用 {props.host ?? 'Codex'}{' '}
                的模型额度。
              </p>
              {(props.project.manifest || job) && (
                <p className="secondary">
                  重新生成会清空当前项目的本地 Wiki 和生成历史，保留生成配置。
                </p>
              )}
            </div>
          </>
        ) : (
          <>
            <WikiSettingsForm
              section={section}
              host={props.host}
              referenceHint={props.referenceHint}
              settings={props.settings}
              models={props.models}
              disabled={props.busy}
              hookLastSeenAt={props.project.hookLastSeenAt}
              onChange={props.onChange}
              onRefreshModels={() => props.onAction({ action: 'refreshModels' })}
            />
            {section === 'advanced' && (
              <details className="cleanup">
                <summary>本地数据</summary>
                <p className="secondary">
                  仅清理超过 {props.project.settings.olderThanDays} 天的历史数据，至少保留{' '}
                  {props.project.settings.keepJobs} 个任务和{' '}
                  {props.project.settings.keepRevisions}{' '}
                  个版本；当前版本和项目文件始终保留。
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
            )}
          </>
        )}
      </div>
    </div>
  );
}
