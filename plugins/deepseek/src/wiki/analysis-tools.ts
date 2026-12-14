import { z } from 'zod';
import {
  analysisReplySchema,
  emptyUnderstanding,
  projectUnderstandingSchema,
} from '@repo-atlas/wiki';
import type { AnalysisReply } from '@repo-atlas/wiki';
import type { AnalysisModelParams } from '@repo-atlas/wiki-runtime';

type AnalysisTool = {
  readonly name: string;
  readonly description: string;
  readonly parameters: Record<string, unknown>;
  readonly decode: (value: unknown) => AnalysisReply;
};
type EvidenceSchemaParams = { readonly value: unknown; readonly ids: readonly string[] };

/** 模型只能选择本轮已存在的证据编号；实际提交仍由共享运行时复核。 */
function withEvidence(params: EvidenceSchemaParams): unknown {
  if (Array.isArray(params.value))
    return params.value.map((value: unknown) => withEvidence({ value, ids: params.ids }));
  if (typeof params.value !== 'object' || params.value === null) return params.value;
  return Object.fromEntries(
    Object.entries(params.value).map(([key, value]) => [
      key,
      key === 'evidence'
        ? { type: 'array', minItems: 1, items: { type: 'string', enum: params.ids } }
        : withEvidence({ value, ids: params.ids }),
    ]),
  );
}

/** 把宿主的窄工具协议转换成两端共用的分析动作，不另建分析或存储逻辑。 */
export function createAnalysisTools(
  params: AnalysisModelParams,
): readonly AnalysisTool[] {
  const tools: AnalysisTool[] = [];
  const fields = analysisReplySchema.unwrap().shape.calls.unwrap().element.unwrap().shape;
  const sourceSchemas = {
    browse: z.object({
      path: fields.path.default(''),
      depth: fields.depth.default(1),
      offset: fields.offset.default(0),
    }),
    find: z.object({
      path: fields.path.default(''),
      query: fields.query,
      offset: fields.offset.default(0),
    }),
    search: z.object({
      path: fields.path.default(''),
      query: fields.query,
      offset: fields.offset.default(0),
    }),
    read: z.object({ ranges: fields.ranges.unwrap().min(1).readonly() }),
  };
  for (const name of ['browse', 'find', 'search', 'read'] as const) {
    if (params.checkpoint) continue;
    const schema = sourceSchemas[name];
    tools.push({
      name,
      description: {
        browse: '按相对路径和层数展开目录。',
        find: '按文件名、路径片段或 glob 查找文件，offset 用于分页。',
        search: '在相对目录下搜索字面文本，返回命中行段与证据编号。',
        read: '成组读取相对路径的源码行段，每段最多250行。引用必须等本次读取结果返回后再提交。',
      }[name],
      parameters: z.toJSONSchema(schema),
      decode: (value) =>
        analysisReplySchema.parse({
          calls: [
            {
              path: '',
              query: '',
              depth: 1,
              offset: 0,
              ranges: [],
              ...schema.parse(value),
              tool: name,
            },
          ],
          result: null,
          resolvedUnknowns: [],
          stageComplete: false,
        }),
    });
  }
  const resultFields = projectUnderstandingSchema.unwrap().shape;
  const current = z
    .object({ result: projectUnderstandingSchema })
    .parse(JSON.parse(params.contextJson)).result;
  if (params.checkpoint) {
    const requestSchema = z.object({
      reason: z.string().min(1),
      calls: analysisReplySchema.unwrap().shape.calls,
    });
    tools.push({
      name: 'request_source',
      description:
        '当前阶段存在必须补齐的证据缺口时申请定向读取。说明具体缺口；不要为后续阶段提前补读。',
      parameters: z.toJSONSchema(requestSchema),
      decode: (value) => ({
        calls: requestSchema.parse(value).calls,
        result: null,
        resolvedUnknowns: [],
        stageComplete: false,
      }),
    });
  }
  const categories = {
    identify: ['overview', 'runtime', 'unknowns'],
    modules: ['modules', 'relations', 'unknowns'],
    flows: ['flows', 'unknowns'],
    investigate: [
      'overview',
      'runtime',
      'modules',
      'relations',
      'flows',
      'conventions',
      'unknowns',
    ],
    synthesize: [
      'overview',
      'runtime',
      'modules',
      'relations',
      'flows',
      'conventions',
      'unknowns',
    ],
  } as const;
  for (const category of categories[params.stage]) {
    if (!params.evidenceIds.length && category !== 'unknowns') continue;
    if (category === 'modules') {
      const moduleSchema = resultFields.overview
        .unwrap()
        .element.unwrap()
        .extend({
          name: z.string().min(1),
          paths: z.array(z.string()),
        });
      tools.push({
        name: 'save_modules',
        description:
          '保存一个模块的职责。text 是职责，evidence 是职责的源码证据；公开接口在本工具保存成功后用 save_interfaces 单独提交。不要返回 interfaces 或 responsibility 字段。',
        parameters: z.record(z.string(), z.unknown()).parse(
          withEvidence({
            value: z.toJSONSchema(moduleSchema),
            ids: params.evidenceIds,
          }),
        ),
        decode: (value) => {
          const item = moduleSchema.parse(value);
          const previous = current.modules.find((module) => module.id === item.id);
          return {
            calls: [],
            result: {
              ...emptyUnderstanding(),
              modules: [
                {
                  id: item.id,
                  name: item.name,
                  paths: item.paths,
                  responsibility: {
                    text: item.text,
                    kind: item.kind,
                    evidence: item.evidence,
                  },
                  interfaces: previous?.interfaces ?? [],
                },
              ],
            },
            resolvedUnknowns: [],
            stageComplete: false,
          };
        },
      });
      const interfaceSchema = resultFields.modules
        .unwrap()
        .element.unwrap()
        .shape.responsibility.unwrap()
        .extend({ moduleId: z.string().min(1) });
      tools.push({
        name: 'save_interfaces',
        description:
          '为已保存模块追加一项公开接口，text 说明入口或导出符号及用途。每次只提交一项；不要重复已保存接口。',
        parameters: z.record(z.string(), z.unknown()).parse(
          withEvidence({
            value: z.toJSONSchema(interfaceSchema),
            ids: params.evidenceIds,
          }),
        ),
        decode: (value) => {
          const item = interfaceSchema.parse(value);
          const module = current.modules.find((module) => module.id === item.moduleId);
          if (!module)
            throw new Error('必须先成功保存该 moduleId 的模块职责，再提交公开接口。');
          const claim = { text: item.text, kind: item.kind, evidence: item.evidence };
          return {
            calls: [],
            result: {
              ...emptyUnderstanding(),
              modules: [
                {
                  ...module,
                  interfaces: [
                    ...module.interfaces.filter((entry) => entry.text !== item.text),
                    claim,
                  ],
                },
              ],
            },
            resolvedUnknowns: [],
            stageComplete: false,
          };
        },
      });
      continue;
    }
    const schema = resultFields[category].unwrap().element;
    tools.push({
      name: `save_${category}`,
      description: `保存或更新一项 ${category} 结论。相同 id 替换此前记录；只提交本阶段新增或修正的内容。`,
      parameters: z
        .record(z.string(), z.unknown())
        .parse(withEvidence({ value: z.toJSONSchema(schema), ids: params.evidenceIds })),
      decode: (value) =>
        analysisReplySchema.parse({
          calls: [],
          result: { ...emptyUnderstanding(), [category]: [schema.parse(value)] },
          resolvedUnknowns: [],
          stageComplete: false,
        }),
    });
  }
  const resolveSchema = z.object({ ids: z.array(z.string()).min(1) });
  tools.push({
    name: 'resolve_unknowns',
    description: '移除已经用源码查明的未知项，ids 使用已有未知项编号。',
    parameters: z.toJSONSchema(resolveSchema),
    decode: (value) => ({
      calls: [],
      result: emptyUnderstanding(),
      resolvedUnknowns: resolveSchema.parse(value).ids,
      stageComplete: false,
    }),
  });
  const finishSchema = z.object({ summary: z.string().min(1) });
  tools.push({
    name: 'finish_stage',
    description:
      '本阶段所需结论已保存后结束当前阶段，运行时自动进入下一阶段。未知项可以保留。',
    parameters: z.toJSONSchema(finishSchema),
    decode: (value) => {
      finishSchema.parse(value);
      return { calls: [], result: null, resolvedUnknowns: [], stageComplete: true };
    },
  });
  return tools;
}

/** 部分宿主路由将函数调用作为 XML 包装文本返回，仅解析完整的已声明工具。 */
export function decodeAnalysisText(params: {
  readonly text: string;
  readonly tools: readonly AnalysisTool[];
}): string {
  const blocks = [...params.text.matchAll(/<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/g)];
  if (!blocks.length)
    return JSON.stringify({
      analysisToolError: '请使用本轮声明的工具提交，不要返回自然语言或不完整的工具调用。',
    });
  const submissionSchema = z.object({ name: z.string(), arguments: z.unknown() });
  try {
    const submissions = blocks.map((block) => {
      const value = submissionSchema.parse(JSON.parse(block[1] ?? ''));
      return {
        name: value.name,
        arguments:
          typeof value.arguments === 'string'
            ? value.arguments
            : JSON.stringify(value.arguments),
      };
    });
    return decodeAnalysisTools({ tools: params.tools, submissions });
  } catch (error) {
    return JSON.stringify({
      analysisToolError: error instanceof Error ? error.message : '工具调用文本不完整。',
    });
  }
}

/** 多个小工具合成一个原子检查点；格式错误原样交回共享修正循环。 */
export function decodeAnalysisTools(params: {
  readonly tools: readonly AnalysisTool[];
  readonly submissions: readonly { readonly name: string; readonly arguments: string }[];
}): string {
  try {
    const replies = params.submissions.map((submission) => {
      const tool = params.tools.find((item) => item.name === submission.name);
      if (!tool) throw new Error(`未知分析工具：${submission.name}`);
      return tool.decode(JSON.parse(submission.arguments));
    });
    const results = replies.flatMap((reply) => (reply.result ? [reply.result] : []));
    return JSON.stringify({
      calls: replies.flatMap((reply) => reply.calls),
      result: results.length
        ? Object.fromEntries(
            projectUnderstandingSchema
              .unwrap()
              .keyof()
              .options.map((key) => [
                key,
                results.flatMap<unknown>((result) => result[key]),
              ]),
          )
        : null,
      resolvedUnknowns: replies.flatMap((reply) => reply.resolvedUnknowns),
      stageComplete: replies.some((reply) => reply.stageComplete),
    });
  } catch (error) {
    // 返回可读的错误，让共享循环记录并将具体问题送回模型，不能吞掉校验失败。
    return JSON.stringify({
      analysisToolError: error instanceof Error ? error.message : '工具参数无效。',
    });
  }
}
