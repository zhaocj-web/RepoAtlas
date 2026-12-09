import { wikiJobLogLimit } from '@repo-atlas/wiki';
import type { WikiJob, WikiJobLog } from '@repo-atlas/wiki';

export type JobLogMessage = Pick<WikiJobLog, 'level' | 'message'>;
type RecordJobLogParams = {
  readonly previous: WikiJob | null;
  readonly job: WikiJob;
  readonly at: string;
  readonly event?: JobLogMessage;
};
const warningStages = new Set<WikiJob['status']>(['paused', 'partial', 'interrupted']);

/** 状态或阶段说明确实变化时才记日志；单页事件与同一次任务写入一并保存。 */
export function recordJobLog(params: RecordJobLogParams): WikiJob {
  const job = params.job;
  const changed =
    params.previous?.id !== job.id ||
    params.previous.status !== job.status ||
    params.previous.message !== job.message;
  const messages: JobLogMessage[] = [];
  if (changed && job.message) {
    const level =
      job.status === 'failed'
        ? 'error'
        : warningStages.has(job.status)
          ? 'warning'
          : 'info';
    messages.push({ level, message: job.message });
  }
  if (params.event) messages.push(params.event);
  if (!messages.length) return job;
  const lastId = job.logs.at(-1)?.id ?? 0;
  const entries = messages.map((event, index) => ({
    id: lastId + index + 1,
    at: params.at,
    level: event.level,
    message: event.message.slice(0, 500),
  }));
  return { ...job, logs: [...job.logs, ...entries].slice(-wikiJobLogLimit) };
}
