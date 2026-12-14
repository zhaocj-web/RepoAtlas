import { z } from 'zod';
import { analysisReplySchema, projectUnderstandingSchema } from '@repo-atlas/wiki';
import {
  createAssistantMessage,
  createToolResultMessage,
  ToolCallId,
} from '@deepseek-ai/dsh-llm';
import type { RequestMessage } from '@deepseek-ai/dsh-llm';
import type { AnalysisModelParams } from '@repo-atlas/wiki-runtime';

type AnalysisMessagesParams = {
  readonly analysis: AnalysisModelParams;
  readonly provider: string;
  readonly model: string;
};

/** 用宿主标准 assistant/tool 消息回放真实检索结果，避免每轮被当成新任务重复取材。 */
export function createAnalysisMessages(params: AnalysisMessagesParams): RequestMessage[] {
  const snapshot = z
    .record(z.string(), z.unknown())
    .parse(JSON.parse(params.analysis.contextJson));
  const messages: RequestMessage[] = [
    {
      role: 'user',
      content: [
        {
          type: 'text',
          text: `继续当前项目分析。以下为已经保存的结论与来源，不要重做：\n${JSON.stringify({ ...snapshot, lastResults: undefined })}`,
        },
      ],
    },
  ];
  const historySchema = z.object({
    call: analysisReplySchema.unwrap().shape.calls.unwrap().element,
    result: z.record(z.string(), z.unknown()),
  });
  const errors: string[] = [];
  for (const [index, item] of params.analysis.toolHistory.entries()) {
    const saved = z.object({ saved: projectUnderstandingSchema }).safeParse(item);
    if (saved.success) {
      for (const category of projectUnderstandingSchema.unwrap().keyof().options) {
        for (const [entryIndex, entry] of saved.data.saved[category].entries()) {
          const module =
            category === 'modules'
              ? projectUnderstandingSchema
                  .unwrap()
                  .shape.modules.unwrap()
                  .element.parse(entry)
              : null;
          const argumentsValue = module
            ? {
                id: module.id,
                name: module.name,
                paths: module.paths,
                ...module.responsibility,
              }
            : entry;
          const id = ToolCallId(`atlas_saved_${index}_${category}_${entryIndex}`);
          messages.push(
            createAssistantMessage({
              source: { provider: params.provider, model: params.model },
              content: [
                {
                  type: 'tool-call',
                  id,
                  name: `save_${category}`,
                  arguments: JSON.stringify(argumentsValue),
                },
              ],
            }),
          );
          messages.push(
            createToolResultMessage({
              callId: id,
              content: [
                {
                  type: 'text',
                  text: JSON.stringify({ status: 'success', savedId: entry.id }),
                },
              ],
              isError: false,
            }),
          );
        }
      }
      continue;
    }
    const parsed = historySchema.safeParse(item);
    if (!parsed.success) {
      const error = z.object({ error: z.string() }).safeParse(item);
      if (error.success) errors.push(error.data.error);
      continue;
    }
    const call = parsed.data.call;
    const id = ToolCallId(`atlas_source_${index}`);
    messages.push(
      createAssistantMessage({
        source: { provider: params.provider, model: params.model },
        content: [
          {
            type: 'tool-call',
            id,
            name: call.tool,
            arguments: JSON.stringify({
              path: call.path,
              query: call.query,
              depth: call.depth,
              offset: call.offset,
              ranges: call.ranges,
            }),
          },
        ],
      }),
    );
    messages.push(
      createToolResultMessage({
        callId: id,
        content: [{ type: 'text', text: JSON.stringify(parsed.data.result) }],
        isError: parsed.data.result.status === 'error',
      }),
    );
  }
  messages.push({
    role: 'user',
    content: [
      {
        type: 'text',
        text: [
          `以上检索已经执行完毕。当前阶段是 ${params.analysis.stage}，请根据已有结果选择下一步，不要重复历史调用。`,
          params.analysis.checkpoint
            ? '当前处于阶段收尾检查点：逐项 save_* 保存已确认事实，随后必须 finish_stage。只有当前阶段缺少必要证据时才用 request_source 说明缺口并定向补读。后续阶段的细节留给后续阶段。'
            : '根据本轮声明的工具继续补读、保存新增结论或结束阶段。',
          ...errors.slice(-3).map((error) => `前次提交需修正：${error}`),
        ].join('\n'),
      },
    ],
  });
  return messages;
}
