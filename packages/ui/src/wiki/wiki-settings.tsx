import type { ReactNode } from 'react';
import type { WikiSettings, WikiModel } from '@repo-atlas/wiki';
import { ModelPicker } from './model-picker.tsx';

export type WikiSettingsProps = {
  readonly settings: WikiSettings;
  readonly models: readonly WikiModel[];
  readonly disabled: boolean;
  readonly section: 'general' | 'advanced';
  readonly hookLastSeenAt: string | null;
  readonly onChange: (params: {
    readonly settings: WikiSettings;
    readonly immediate?: boolean;
  }) => void;
  readonly onRefreshModels: () => void;
};

const limits = [
  { key: 'pageTimeoutMs', label: '单页调用超时（毫秒）', min: 5000, max: 3600000 },
  {
    key: 'plannerAttemptTimeoutMs',
    label: '规划调用超时（毫秒）',
    min: 60000,
    max: 1800000,
  },
  { key: 'totalTimeoutMs', label: '流水线总超时（毫秒）', min: 10000, max: 7200000 },
  { key: 'maxPageBytes', label: '单页字节上限', min: 4096, max: 262144 },
  { key: 'agentJobTimeoutMs', label: 'Agent 任务超时（毫秒）', min: 60000, max: 7200000 },
  { key: 'keepJobs', label: '至少保留历史任务数', min: 1, max: 1000 },
  { key: 'keepRevisions', label: '至少保留 Wiki 版本数', min: 1, max: 100 },
  { key: 'olderThanDays', label: '可清理数据的最小天数', min: 1, max: 3650 },
  { key: 'stalledMinutes', label: '无进度中止阈值（分钟）', min: 1, max: 240 },
] as const;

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

/** 左侧说明、右侧控件，保持参考项目的横向设置行。 */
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

/** 原生按钮提供键盘可达的分段选择，不加入额外动画。 */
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

/** 配置按生成内容、自动化和高级设置排列，所有保存操作仍由宿主适配层执行。 */
export function WikiSettingsForm(props: WikiSettingsProps) {
  return (
    <section className="wiki-settings" aria-label="Wiki 生成设置">
      <h2>{props.section === 'general' ? '生成设置' : '高级设置'}</h2>
      <p className="settings-description">
        {props.section === 'general'
          ? '设置文档语言、模型与自动化行为。'
          : '调整协作模型、读取范围与执行限制。'}
      </p>
      <fieldset disabled={props.disabled}>
        <legend className="sr-only">内容与自动化</legend>
        {props.section === 'general' && (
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
            <SettingRow
              title="目录粒度"
              description="标准聚焦核心主题；深度按子系统细拆，生成时间更长。"
            >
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
            <ModelPicker
              label="生成模型"
              value={props.settings.model}
              models={props.models}
              inheritLabel="Codex 默认模型"
              disabled={props.disabled}
              onChange={(params) =>
                props.onChange({
                  settings: { ...props.settings, model: params.selection },
                })
              }
            />
            <SettingRow
              title="自动更新"
              description="Git 有新提交时，在插件运行期间自动增量更新。"
            >
              <input
                className="switch"
                type="checkbox"
                role="switch"
                aria-label="自动更新"
                checked={props.settings.autoUpdate}
                onChange={(event) =>
                  props.onChange({
                    settings: { ...props.settings, autoUpdate: event.target.checked },
                    immediate: true,
                  })
                }
              />
            </SettingRow>
            <SettingRow
              title="自动导出"
              description={`自动导出 Markdown 至 .repo-atlas/wiki/${props.settings.language}/。`}
            >
              <input
                className="switch"
                type="checkbox"
                role="switch"
                aria-label="自动导出"
                checked={props.settings.autoExport}
                onChange={(event) =>
                  props.onChange({
                    settings: { ...props.settings, autoExport: event.target.checked },
                    immediate: true,
                  })
                }
              />
            </SettingRow>
            <SettingRow
              title="自动引用"
              description="对话时按需引用已核验、且来源未变化的知识卡片。"
            >
              <input
                className="switch"
                type="checkbox"
                role="switch"
                aria-label="自动引用"
                checked={props.settings.agentReference}
                onChange={(event) =>
                  props.onChange({
                    settings: { ...props.settings, agentReference: event.target.checked },
                    immediate: true,
                  })
                }
              />
            </SettingRow>
            <p className="hook-hint secondary">
              {props.hookLastSeenAt
                ? `最近收到 Hook：${new Date(props.hookLastSeenAt).toLocaleString()}`
                : '需在 Codex 设置 → Hooks 审阅 RepoAtlas 后生效。当前尚未收到 Hook。'}
            </p>
          </>
        )}
        {props.section === 'advanced' && (
          <div className="advanced-settings">
            <SettingRow title="协作生成" description="并发处理多个页面；关闭后依次生成。">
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
            {(['planner', 'writer', 'verifier'] as const).map((role) => (
              <ModelPicker
                key={role}
                label={
                  { planner: '规划模型', writer: '写作模型', verifier: '核验模型' }[role]
                }
                value={props.settings.roles[role]}
                models={props.models}
                inheritLabel="跟随项目模型"
                disabled={props.disabled}
                onChange={(params) =>
                  props.onChange({
                    settings: {
                      ...props.settings,
                      roles: { ...props.settings.roles, [role]: params.selection },
                    },
                  })
                }
              />
            ))}
            <SettingRow title="最多页面">
              <input
                aria-label="最多页面"
                type="number"
                min={1}
                max={64}
                value={props.settings.maxPages}
                onChange={(event) =>
                  props.onChange({
                    settings: { ...props.settings, maxPages: Number(event.target.value) },
                  })
                }
              />
            </SettingRow>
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
            <details className="execution-settings">
              <summary>执行限制与保留策略</summary>
              {limits.map((limit) => (
                <SettingRow key={limit.key} title={limit.label}>
                  <input
                    aria-label={limit.label}
                    type="number"
                    min={limit.min}
                    max={limit.max}
                    value={props.settings[limit.key]}
                    onChange={(event) =>
                      props.onChange({
                        settings: {
                          ...props.settings,
                          [limit.key]: Number(event.target.value),
                        },
                      })
                    }
                  />
                </SettingRow>
              ))}
            </details>
            <div className="settings-help">
              <p className="secondary">
                模型来自 Codex /
                OpenAI。角色未单独指定时跟随项目模型；切换模型会重置不兼容的思考强度。
              </p>
              <button type="button" onClick={props.onRefreshModels}>
                刷新模型列表
              </button>
            </div>
          </div>
        )}
      </fieldset>
    </section>
  );
}
