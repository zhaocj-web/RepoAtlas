import type { ReactNode } from 'react';
import type { WikiPanelProps } from './types.ts';
import { ModelPicker, useModelCatalog } from './model-picker.tsx';

type WikiSettingsProps = Pick<
  WikiPanelProps,
  'settings' | 'busy' | 'onChange' | 'loadModels'
> & {
  readonly section: 'general' | 'advanced';
};
type SettingRowProps = {
  readonly title: string;
  readonly description?: string;
  readonly children: ReactNode;
};
type SegmentedProps<T extends string | number> = {
  readonly label: string;
  readonly value: T;
  readonly options: readonly { readonly value: T; readonly label: string }[];
  readonly onChange: (params: { readonly value: T }) => void;
};

const executionFields = [
  { key: 'pageTimeoutMs', label: '单页调用超时（毫秒）', min: 5000, max: 3600000 },
  {
    key: 'plannerAttemptTimeoutMs',
    label: '规划调用超时（毫秒）',
    min: 60000,
    max: 1800000,
  },
  { key: 'totalTimeoutMs', label: '流水线总超时（毫秒）', min: 10000, max: 7200000 },
  { key: 'agentJobTimeoutMs', label: 'Agent 任务超时（毫秒）', min: 60000, max: 7200000 },
  { key: 'stalledMinutes', label: '无进度中止阈值（分钟）', min: 1, max: 240 },
  { key: 'keepJobs', label: '至少保留历史记录数', min: 1, max: 1000 },
  { key: 'keepRevisions', label: '至少保留 Wiki 版本数', min: 1, max: 100 },
  { key: 'olderThanDays', label: '可清理数据的最小天数', min: 1, max: 3650 },
] as const;
const automationFields = [
  { key: 'autoUpdate', label: '自动更新' },
  { key: 'autoExport', label: '自动导出' },
  { key: 'agentReference', label: '自动引用' },
] as const;
const roleFields = [
  { key: 'planner', label: '规划模型' },
  { key: 'writer', label: '写作模型' },
  { key: 'verifier', label: '核验模型' },
] as const;

/** 左侧说明，右侧控件。 */
function SettingRow(props: SettingRowProps) {
  return (
    <div className="setting-row">
      <div className="setting-label">
        <span>{props.title}</span>
        {props.description && <small>{props.description}</small>}
      </div>
      <div className="setting-control">{props.children}</div>
    </div>
  );
}

/** 原生按钮提供可用键盘操作的分段选择。 */
function Segmented<T extends string | number>(props: SegmentedProps<T>) {
  return (
    <div className="segmented" role="group" aria-label={props.label}>
      {props.options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === props.value}
          onClick={() => props.onChange({ value: option.value })}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** 按原有横向设置行编辑生成偏好或历史保留参数。 */
export function WikiSettingsForm(props: WikiSettingsProps) {
  const general = props.section === 'general';
  const title = general ? '生成设置' : '高级设置';
  const modelCatalog = useModelCatalog({ loadModels: props.loadModels });
  return (
    <section className="wiki-settings" aria-label={title}>
      <h2>{title}</h2>
      <p className="settings-description">生成与自动化选项可保存，相关流程尚未启用。</p>
      <fieldset disabled={props.busy}>
        <legend className="sr-only">{title}</legend>
        {general ? (
          <>
            <SettingRow title="语言">
              <Segmented
                label="生成语言"
                value={props.settings.language}
                options={[
                  { value: 'zh', label: '简体中文' },
                  { value: 'en', label: 'English' },
                ]}
                onChange={(params) =>
                  props.onChange({
                    settings: { ...props.settings, language: params.value },
                  })
                }
              />
            </SettingRow>
            <SettingRow title="目录粒度" description="标准聚焦核心主题，深度细分专题。">
              <Segmented
                label="目录粒度"
                value={props.settings.granularity}
                options={[
                  { value: 'standard', label: '标准' },
                  { value: 'deep', label: '深度' },
                ]}
                onChange={(params) =>
                  props.onChange({
                    settings: { ...props.settings, granularity: params.value },
                  })
                }
              />
            </SettingRow>
            <SettingRow title="生成模型">
              <ModelPicker
                label="生成模型"
                inheritLabel="跟随宿主默认"
                value={props.settings.model}
                catalog={modelCatalog.catalog}
                onChange={(params) =>
                  props.onChange({ settings: { ...props.settings, model: params.model } })
                }
              />
            </SettingRow>
            {automationFields.map((field) => (
              <SettingRow key={field.key} title={field.label}>
                <input
                  className="switch"
                  type="checkbox"
                  role="switch"
                  aria-label={field.label}
                  checked={props.settings[field.key]}
                  onChange={(event) =>
                    props.onChange({
                      settings: { ...props.settings, [field.key]: event.target.checked },
                    })
                  }
                />
              </SettingRow>
            ))}
          </>
        ) : (
          <>
            <SettingRow title="协作生成">
              <input
                className="switch"
                type="checkbox"
                role="switch"
                aria-label="协作生成"
                checked={props.settings.collaboration === 'collaborative'}
                onChange={(event) =>
                  props.onChange({
                    settings: {
                      ...props.settings,
                      collaboration: event.target.checked ? 'collaborative' : 'single',
                    },
                  })
                }
              />
            </SettingRow>
            <SettingRow title="并发页数">
              <Segmented
                label="并发页数"
                value={props.settings.concurrency}
                options={[1, 2, 3].map((value) => ({ value, label: String(value) }))}
                onChange={(params) =>
                  props.onChange({
                    settings: { ...props.settings, concurrency: params.value },
                  })
                }
              />
            </SettingRow>
            {roleFields.map((field) => (
              <SettingRow key={field.key} title={field.label}>
                <ModelPicker
                  label={field.label}
                  inheritLabel="跟随项目模型"
                  value={props.settings.roles[field.key]}
                  catalog={modelCatalog.catalog}
                  onChange={(params) =>
                    props.onChange({
                      settings: {
                        ...props.settings,
                        roles: { ...props.settings.roles, [field.key]: params.model },
                      },
                    })
                  }
                />
              </SettingRow>
            ))}
            <SettingRow
              title="排除规则"
              description="每行一条 .gitignore 规则，最多 200 条。"
            >
              <textarea
                aria-label="排除规则"
                rows={4}
                value={props.settings.exclude.join('\n')}
                onChange={(event) =>
                  props.onChange({
                    settings: {
                      ...props.settings,
                      exclude: event.target.value.split('\n'),
                    },
                  })
                }
              />
            </SettingRow>
            <details className="cleanup">
              <summary>执行限制与保留策略</summary>
              {executionFields.map((field) => (
                <SettingRow title={field.label} key={field.key}>
                  <input
                    type="number"
                    aria-label={field.label}
                    min={field.min}
                    max={field.max}
                    value={props.settings[field.key]}
                    onChange={(event) => {
                      const value = event.target.valueAsNumber;
                      if (Number.isFinite(value))
                        props.onChange({
                          settings: { ...props.settings, [field.key]: value },
                        });
                    }}
                  />
                </SettingRow>
              ))}
            </details>
          </>
        )}
        <div className="model-catalog-status">
          {modelCatalog.catalog.status === 'loading' && (
            <small role="status">正在读取模型…</small>
          )}
          {modelCatalog.catalog.status === 'error' && (
            <small role="alert">{modelCatalog.catalog.message}</small>
          )}
          <button
            type="button"
            disabled={modelCatalog.catalog.status === 'loading'}
            onClick={modelCatalog.refresh}
          >
            刷新模型列表
          </button>
        </div>
      </fieldset>
    </section>
  );
}
