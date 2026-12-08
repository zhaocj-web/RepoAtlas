import type { WikiSettings, WikiModel } from '@repo-atlas/wiki';
import { ModelPicker } from './model-picker.tsx';

export type WikiSettingsProps = {
  readonly settings: WikiSettings;
  readonly models: readonly WikiModel[];
  readonly disabled: boolean;
  readonly dirty: boolean;
  readonly hookLastSeenAt: string | null;
  readonly onChange: (params: {
    readonly settings: WikiSettings;
    readonly immediate?: boolean;
  }) => void;
  readonly onSave: () => void;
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

/** 展示上游配置语义；宿主调用和持久化由插件适配层完成。 */
export function WikiSettingsForm(props: WikiSettingsProps) {
  return (
    <section className="wiki-settings" aria-label="Wiki 生成配置">
      <h2>生成配置</h2>
      <fieldset disabled={props.disabled}>
        <legend>内容与模型</legend>
        <div className="settings-grid">
          <label>
            语言
            <select
              value={props.settings.language}
              onChange={(event) =>
                props.onChange({
                  settings: {
                    ...props.settings,
                    language: event.target.value === 'en' ? 'en' : 'zh',
                  },
                })
              }
            >
              <option value="zh">简体中文</option>
              <option value="en">English</option>
            </select>
          </label>
          <label>
            目录颗粒度
            <select
              value={props.settings.granularity}
              onChange={(event) =>
                props.onChange({
                  settings: {
                    ...props.settings,
                    granularity: event.target.value === 'deep' ? 'deep' : 'standard',
                  },
                })
              }
            >
              <option value="standard">标准 · 聚焦核心主题</option>
              <option value="deep">深度 · 展开子系统与契约</option>
            </select>
          </label>
          <ModelPicker
            label="项目模型"
            value={props.settings.model}
            models={props.models}
            inheritLabel="Codex 默认模型"
            disabled={props.disabled}
            onChange={(params) =>
              props.onChange({ settings: { ...props.settings, model: params.selection } })
            }
          />
        </div>
        <p className="secondary">
          模型来源：Codex / OpenAI。使用本机 Codex
          登录；不继承聊天中的其他插件。切换模型后，不兼容的思考强度恢复为模型默认。
        </p>
        <button type="button" onClick={props.onRefreshModels}>
          刷新模型列表
        </button>
      </fieldset>
      <fieldset disabled={props.disabled}>
        <legend>自动化</legend>
        <label className="toggle">
          <input
            type="checkbox"
            checked={props.settings.autoUpdate}
            onChange={(event) =>
              props.onChange({
                settings: { ...props.settings, autoUpdate: event.target.checked },
                immediate: true,
              })
            }
          />
          自动更新<span>插件运行时每分钟检查 Git 提交；切换分支后需手动更新。</span>
        </label>
        <label className="toggle">
          <input
            type="checkbox"
            checked={props.settings.autoExport}
            onChange={(event) =>
              props.onChange({
                settings: { ...props.settings, autoExport: event.target.checked },
                immediate: true,
              })
            }
          />
          自动导出<span>生成完成后写入项目 .repo-atlas/wiki/语言；不覆盖手工修改。</span>
        </label>
        <label className="toggle">
          <input
            type="checkbox"
            checked={props.settings.agentReference}
            onChange={(event) =>
              props.onChange({
                settings: { ...props.settings, agentReference: event.target.checked },
                immediate: true,
              })
            }
          />
          自动引用<span>仅使用源码未变化的已核验卡片，最多 4 张、6000 字符。</span>
        </label>
        <p className="secondary">
          {props.hookLastSeenAt
            ? `最近收到引用 Hook：${new Date(props.hookLastSeenAt).toLocaleString()}。`
            : '尚未收到引用 Hook。请在 Codex 设置 → Hooks 审阅 RepoAtlas，再在该工作区发送消息。'}{' '}
          开关启用不代表宿主已信任 Hook。
        </p>
      </fieldset>
      <details>
        <summary>高级配置</summary>
        <fieldset disabled={props.disabled}>
          <legend>任务与角色</legend>
          <div className="settings-grid">
            <label>
              生成方式
              <select
                value={props.settings.collaboration}
                onChange={(event) =>
                  props.onChange({
                    settings: {
                      ...props.settings,
                      collaboration:
                        event.target.value === 'single' ? 'single' : 'collaborative',
                    },
                  })
                }
              >
                <option value="collaborative">协作生成 · 多页并发</option>
                <option value="single">单路生成 · 顺序执行</option>
              </select>
            </label>
            <label>
              并发页数
              <select
                value={props.settings.concurrency}
                onChange={(event) =>
                  props.onChange({
                    settings: {
                      ...props.settings,
                      concurrency: Number(event.target.value),
                    },
                  })
                }
              >
                {[1, 2, 3].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <label>
              最多页面
              <input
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
            </label>
            {(['planner', 'writer', 'verifier'] as const).map((role) => (
              <ModelPicker
                key={role}
                label={
                  { planner: '规划模型', writer: '写作模型', verifier: '核验模型' }[role]
                }
                value={props.settings.roles[role]}
                models={props.models}
                inheritLabel="继承项目模型"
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
          </div>
          <label>
            排除规则（每行一条 .gitignore 规则，最多 200 条）
            <textarea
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
          </label>
        </fieldset>
        <fieldset disabled={props.disabled}>
          <legend>内部执行限制</legend>
          <div className="settings-grid">
            {limits.map((limit) => (
              <label key={limit.key}>
                {limit.label}
                <input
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
              </label>
            ))}
          </div>
          <p className="secondary">
            扫描上限：10000 条目、12 层目录；单次材料最多 24 文件 / 240 KiB，单文件最多 64
            KiB。任务恢复使用已保存快照；修改配置在下次新任务生效。
          </p>
        </fieldset>
      </details>
      <button
        type="button"
        disabled={props.disabled || !props.dirty}
        onClick={props.onSave}
      >
        {props.dirty ? '保存配置' : '配置已保存'}
      </button>
    </section>
  );
}
