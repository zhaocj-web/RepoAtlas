import type { WikiJob, WikiJobLog, WikiModel } from '@repo-atlas/wiki';
import type { WikiAction } from './types.ts';

type WikiTaskProps = {
  readonly host?: string | undefined;
  readonly models: readonly WikiModel[];
  readonly job: WikiJob | null;
  readonly busy: boolean;
  readonly onAction: (params: { readonly action: WikiAction }) => void;
};
export const wikiTaskStages: Readonly<Record<string, string>> = {
  queued: '等待开始',
  scan: '扫描源码',
  plan: '规划目录',
  pages: '写作与核验',
  verify: '核验内容',
  write: '保存版本',
  export: '导出文档',
  done: '生成完成',
  partial: '部分完成',
  paused: '已暂停',
  cancelled: '已取消',
  failed: '生成失败',
  interrupted: '等待恢复',
};
type WikiTaskLogProps = { readonly entries: readonly WikiJobLog[] };
type WikiTaskProgressProps = {
  readonly job: WikiJob;
  readonly active: boolean;
};

/** 最新记录靠前，轮询更新时可直接查看任务阶段和页面结果。 */
function WikiTaskLog(props: WikiTaskLogProps) {
  return (
    <section className="task-log" aria-label="任务日志">
      <h3>任务日志</h3>
      {props.entries.length ? (
        <ol className="task-log-list" aria-label="任务记录，最新在前" tabIndex={0}>
          {[...props.entries].reverse().map((entry) => (
            <li key={entry.id} data-level={entry.level}>
              <time dateTime={entry.at} title={new Date(entry.at).toLocaleString()}>
                {new Date(entry.at).toLocaleTimeString([], { hour12: false })}
              </time>
              <span>
                {entry.level === 'warning' && <span className="sr-only">警告：</span>}
                {entry.level === 'error' && <span className="sr-only">错误：</span>}
                {entry.message}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="secondary">本轮暂无日志记录。</p>
      )}
    </section>
  );
}

/** 用同一条进度轨道分别显示已保存正文与已核验正文。 */
function WikiTaskProgress(props: WikiTaskProgressProps) {
  const total = props.job.outline?.pages.length ?? 0;
  const saved = props.job.pages.length;
  const verified = props.job.pages.filter((page) => page.verified).length;
  const pending = props.active && !total;
  const text = total
    ? `共 ${total} 页，已保存 ${saved} 页，已核验 ${verified} 页`
    : pending
      ? '等待目录，页数尚未确定'
      : '目录待规划';
  return (
    <div className="task-progress">
      <div className="task-progress-labels" aria-hidden="true">
        <span>
          <span className="task-progress-dot saved" />
          {total ? `已保存 ${saved} / ${total} 页` : text}
        </span>
        {total > 0 && (
          <span>
            <span className="task-progress-dot verified" />
            已核验 {verified} 页
          </span>
        )}
      </div>
      <div
        className="task-progress-track"
        role="progressbar"
        aria-label="Wiki 生成进度"
        aria-valuetext={text}
        aria-valuemax={pending ? undefined : total || 1}
        aria-valuenow={pending ? undefined : Math.min(saved, total)}
      >
        {total > 0 && (
          <>
            <span
              className="task-progress-fill saved"
              style={{ transform: `scaleX(${Math.min(saved, total) / total})` }}
            />
            <span
              className="task-progress-fill verified"
              style={{ transform: `scaleX(${Math.min(verified, total) / total})` }}
            />
          </>
        )}
        {pending && <span className="task-progress-pending" />}
      </div>
    </div>
  );
}

/** 任务摘要使用实际页面计数；未完成的核验结果始终明确显示。 */
export function WikiTask(props: WikiTaskProps) {
  const job = props.job;
  const active = Boolean(
    job &&
    ['queued', 'scan', 'plan', 'pages', 'verify', 'write', 'export'].includes(job.status),
  );
  return (
    <section className="wiki-task" aria-label="生成任务">
      <div className="task-title">
        <div>
          <p className="secondary">当前任务</p>
          <h2>
            <span className={active ? 'wiki-spinner' : 'status-dot'} aria-hidden="true" />
            {job ? wikiTaskStages[job.status] : '开始构建项目知识库'}
          </h2>
        </div>
        <div className="actions">
          {active ? (
            <>
              <button
                disabled={props.busy}
                onClick={() => props.onAction({ action: 'pause' })}
              >
                暂停
              </button>
              <button
                disabled={props.busy}
                onClick={() => props.onAction({ action: 'cancel' })}
              >
                取消
              </button>
            </>
          ) : (
            job &&
            job.status !== 'done' && (
              <button
                disabled={props.busy}
                onClick={() => props.onAction({ action: 'resume' })}
              >
                恢复 / 重试
              </button>
            )
          )}
        </div>
      </div>
      {job ? (
        <>
          <WikiTaskProgress job={job} active={active} />
          <p className="task-message" role="status">
            {job.currentPages.length ? job.currentPages.join('、') : job.message}
          </p>
          <div className="task-meta">
            <span>
              模型{' '}
              {props.models.find((model) => model.model === job.settings.model?.model)
                ?.displayName ??
                job.settings.model?.model ??
                `${props.host ?? 'Codex'} 默认`}
            </span>
            <span>最近保存 {new Date(job.updatedAt).toLocaleString()}</span>
          </div>
          <WikiTaskLog entries={job.logs} />
          <details className="task-details">
            <summary>任务详情</summary>
            <p>{job.message}</p>
            {job.snapshot?.warnings.map((warning) => (
              <p key={warning}>{warning}</p>
            ))}
          </details>
        </>
      ) : (
        <p className="secondary">选择生成语言、目录粒度和模型后，即可开始生成。</p>
      )}
    </section>
  );
}
