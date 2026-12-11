import { useState } from 'react';
import type { WikiPanelProps } from './types.ts';
import { WikiSettingsForm } from './wiki-settings.tsx';
import { AtlasIcon } from '../atlas-icon.tsx';

type WikiManagementProps = Pick<
  WikiPanelProps,
  'project' | 'settings' | 'loadModels' | 'busy' | 'cleanup' | 'onAction' | 'onChange'
>;
type ManagementSection = 'task' | 'general' | 'advanced';
const sections = [
  { id: 'task', label: '生成任务', icon: 'book' },
  { id: 'general', label: '生成设置', icon: 'settings' },
  { id: 'advanced', label: '高级设置', icon: 'menu' },
] as const;

/** 管理弹窗沿用原有的分类布局，切换分类只改变显示内容。 */
export function WikiManagement(props: WikiManagementProps) {
  const [section, setSection] = useState<ManagementSection>('task');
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
          <section aria-label="生成任务">
            <h2>生成任务</h2>
            <div className="generation-actions">
              <button type="button" className="primary-button" disabled>
                {props.project.manifest || props.project.job?.pages.length
                  ? '重新生成 Wiki'
                  : '开始生成 Wiki'}
              </button>
              {props.project.manifest && (
                <button
                  type="button"
                  disabled={props.busy}
                  onClick={() => props.onAction({ action: 'export' })}
                >
                  导出 Markdown
                </button>
              )}
              <p className="secondary">生成流程尚未接入，可先保存生成设置。</p>
            </div>
            <h2>AI 查阅 Wiki</h2>
            <p className="secondary">
              对话中的 AI 可按需查看目录、文章、知识卡片和对应的源码快照。
            </p>
          </section>
        ) : (
          <>
            <WikiSettingsForm
              section={section}
              settings={props.settings}
              loadModels={props.loadModels}
              busy={props.busy}
              onChange={props.onChange}
            />
            {section === 'advanced' && (
              <details className="cleanup">
                <summary>本地数据</summary>
                <button
                  type="button"
                  disabled={props.busy}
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
                      type="button"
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
