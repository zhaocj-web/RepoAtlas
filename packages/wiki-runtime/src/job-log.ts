import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { wikiJobLogLimit } from '@repo-atlas/wiki';
import type { ModelSelection, WikiJob, WikiJobLog } from '@repo-atlas/wiki';

export type JobLogMessage = Pick<WikiJobLog, 'level' | 'message'>;
type RecordJobLogParams = {
  readonly previous: WikiJob | null;
  readonly job: WikiJob;
  readonly at: string;
  readonly event?: JobLogMessage;
};
const warningStages = new Set<WikiJob['status']>(['paused', 'partial', 'interrupted']);

type ModelInputLogNameParams = { readonly jobId: string };

/** 模型输入随任务存放在插件历史目录中。 */
export function modelInputLogName(params: ModelInputLogNameParams): string {
  return `job-${encodeURIComponent(params.jobId)}.model-input.jsonl`;
}

type AppendPlanningInputParams = {
  readonly directory: string;
  readonly job: Pick<WikiJob, 'id' | 'message'>;
  readonly model: ModelSelection;
  readonly prompt: string;
  readonly schema: object;
};

/** 将实际规划请求追加到本机私有日志，保留完整提示词和返回结构约束。 */
export async function appendPlanningInput(
  params: AppendPlanningInputParams,
): Promise<string> {
  await mkdir(params.directory, { recursive: true, mode: 0o700 });
  const path = join(params.directory, modelInputLogName({ jobId: params.job.id }));
  await appendFile(
    path,
    `${JSON.stringify({
      at: new Date().toISOString(),
      jobId: params.job.id,
      stage: params.job.message,
      model: params.model,
      prompt: params.prompt,
      schema: params.schema,
    })}\n`,
    { encoding: 'utf8', mode: 0o600 },
  );
  return path;
}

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
