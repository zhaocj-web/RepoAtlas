import type { WikiPanelProps } from './types.ts';

type WikiManagementProps = Pick<
  WikiPanelProps,
  'referenceHint' | 'project' | 'settings' | 'busy' | 'cleanup' | 'onAction' | 'onChange'
>;
const retentionFields = [
  { key: 'keepJobs', label: '至少保留历史记录数', max: 1000 },
  { key: 'keepRevisions', label: '至少保留 Wiki 版本数', max: 100 },
  { key: 'olderThanDays', label: '可清理数据的最小天数', max: 3650 },
] as const;

/** 管理现有 Wiki 的自动引用、手动导出和历史保留设置。 */
export function WikiManagement(props: WikiManagementProps) {
  return (
    <div className="management-content">
      <section className="wiki-settings" aria-label="Wiki 阅读设置">
        <h2>阅读设置</h2>
        <fieldset disabled={props.busy}>
          <legend>自动引用</legend>
          <label className="setting-row">
            <span>在对话中引用已核验的知识卡片</span>
            <input
              className="switch"
              type="checkbox"
              role="switch"
              checked={props.settings.agentReference}
              onChange={(event) =>
                props.onChange({
                  settings: { ...props.settings, agentReference: event.target.checked },
                })
              }
            />
          </label>
          {props.referenceHint && <p className="secondary">{props.referenceHint}</p>}
          {props.project.hookLastSeenAt && (
            <p className="secondary">
              最近收到引用请求 {new Date(props.project.hookLastSeenAt).toLocaleString()}
            </p>
          )}
        </fieldset>
      </section>
      <section aria-label="导出与历史">
        <h2>导出与历史</h2>
        <button
          type="button"
          disabled={props.busy || !props.project.manifest}
          onClick={() => props.onAction({ action: 'export' })}
        >
          导出已发布 Wiki
        </button>
        <details className="cleanup">
          <summary>历史版本</summary>
          {retentionFields.map((field) => (
            <label className="setting-row" key={field.key}>
              <span>{field.label}</span>
              <span className="setting-control">
                <input
                  type="number"
                  min={1}
                  max={field.max}
                  value={props.settings[field.key]}
                  disabled={props.busy}
                  onChange={(event) => {
                    const value = event.target.valueAsNumber;
                    if (Number.isFinite(value))
                      props.onChange({
                        settings: { ...props.settings, [field.key]: value },
                      });
                  }}
                />
              </span>
            </label>
          ))}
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
                {props.cleanup.count} 个历史文件 · {Math.ceil(props.cleanup.bytes / 1024)}{' '}
                KiB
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
      </section>
    </div>
  );
}
