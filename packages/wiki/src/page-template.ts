import type { PagePlan, WikiSettings } from './schema.ts';

type CoverageRequirement = {
  readonly id: string;
  readonly evidence: string;
};

type PageTemplate = {
  readonly suggestedSections: readonly string[];
  readonly considerations: readonly CoverageRequirement[];
  readonly diagram?: {
    readonly types: readonly string[];
    readonly purpose: string;
  };
};

type PageTemplateParams = { readonly type: PagePlan['type'] };
type TechnicalPageParams = {
  readonly settings: WikiSettings;
  readonly page: Pick<PagePlan, 'type' | 'parentId'>;
};

// 目录提纲源自 dsh-repowiki（MIT）。类型仅提供候选问题，验收要求来自具体页面计划。
const templates: Record<PagePlan['type'], PageTemplate> = {
  overview: {
    suggestedSections: ['项目价值与边界', '核心能力与工作方式', '阅读路线'],
    considerations: [],
  },
  quickstart: {
    suggestedSections: ['前置条件', '安装与启用', '首次操作和预期结果', '失败如何定位'],
    considerations: [],
  },
  guide: {
    suggestedSections: ['适用场景', '操作与预期效果', '配置与边界', '常见失败处理'],
    considerations: [],
  },
  developer: {
    suggestedSections: ['开发前提', '构建或调试链路', '关键文件与产物', '验证和失败定位'],
    considerations: [
      { id: 'entry', evidence: '真实命令、运行目录、先决条件及实际调用的脚本入口。' },
      {
        id: 'artifacts',
        evidence:
          '逐步说明构建或调试经过哪些文件，各步骤读写什么，以及修改哪处会影响结果。',
      },
      {
        id: 'verification',
        evidence:
          '给出初次验收动作、成功信号和可复现的常见失败定位。区分静态检查与宿主实测。',
      },
    ],
    diagram: {
      types: ['flowchart', 'sequenceDiagram'],
      purpose: '展示构建产物或宿主调用的流向。',
    },
  },
  architecture: {
    suggestedSections: [
      '系统边界',
      '模块分工',
      '入口与跨模块调用',
      '数据流和异常传播',
      '修改入口',
    ],
    considerations: [
      {
        id: 'dependencies',
        evidence:
          '说明模块归属、依赖方向、宿主边界和关键实现文件。用包声明核对依赖关系，用真实导入或注册点说明运行时交接。',
      },
      {
        id: 'chain',
        evidence:
          '沿同一次真实操作从入口追到最终结果，说明每段交接的数据和状态。涉及接口请求时追到请求结果的实际消费位置，并解释视图如何更新；经宿主工具交互时交代工具注册与回调。',
      },
      {
        id: 'failure',
        evidence:
          '若本页负责失败传播，追踪源码中实际存在的分支到调用方看到的结果，并指出修改入口。',
      },
    ],
    diagram: {
      types: ['flowchart', 'sequenceDiagram'],
      purpose: '用图展示跨模块依赖、数据边界或真实入口到结果的交互。',
    },
  },
  module: {
    suggestedSections: [
      '职责与对外契约',
      '入口与实现链路',
      '可对照的行为示例',
      '失败与修改入口',
    ],
    considerations: [
      { id: 'entry', evidence: '标明公开调用入口、承接数据的类型和具体实现函数。' },
      {
        id: 'chain',
        evidence: '逐步说明实参如何传递、分支在哪里选择、结果怎么组成，覆盖跨文件交接。',
      },
      {
        id: 'behavior',
        evidence:
          '用真实代码、查询、输入输出或状态样例说明关键行为。数据读取模块解释查询条件、排序和结果映射。直接打开数据库或文件时，解释实际打开选项、每项效果、资源复用情况及正常、提前返回和抛错时的释放路径。',
      },
      {
        id: 'failure',
        evidence:
          '交代影响调用方的不同失败分支，包括触发条件、可见错误或状态和定位入口，说明应该在哪一层检查或修改。',
      },
    ],
    diagram: {
      types: ['flowchart', 'sequenceDiagram', 'stateDiagram-v2'],
      purpose: '选一个实际调用过程、状态流转或错误分支画图。',
    },
  },
  api: {
    suggestedSections: [
      '入口与权限',
      '参数与响应契约',
      '成功和失败样例',
      '调用方的后续处理',
    ],
    considerations: [
      {
        id: 'contract',
        evidence: '按接口列出调用名、参数类型、必填项与默认值，以及真实响应字段。',
      },
      {
        id: 'example',
        evidence: '提供可复制的典型请求和与实现一致的精简成功响应，明确省略字段。',
      },
      {
        id: 'failure',
        evidence:
          '给出失败触发条件、错误结果及调用方应检查的状态。存在多种模式时逐一说明影响。',
      },
    ],
  },
  data: {
    suggestedSections: ['数据结构与约束', '读写入口', '生命周期与复用', '异常和兼容'],
    considerations: [
      {
        id: 'contract',
        evidence:
          '逐项说明关键字段的类型、可空值或缺失值语义、约束与数据归属，给出代表性数据示例。仅在本专题涉及写入时说明持久化位置。',
      },
      {
        id: 'lifecycle',
        evidence:
          '沿真实入口解释数据的来源、转换和去向。涉及保存或缓存时，说明写入、复用和废弃条件；纯转换说明输入、输出与不产生写入的边界。',
      },
      {
        id: 'failure',
        evidence:
          '交代源码中确有的失败、隔离和兼容处理，并引用触发条件与返回位置。涉及写入时再说明如何保持数据一致。',
      },
    ],
    diagram: {
      types: ['erDiagram', 'stateDiagram-v2', 'flowchart'],
      purpose: '按实际实现绘制数据关系或版本生命周期。',
    },
  },
  workflow: {
    suggestedSections: ['触发入口', '正常路径', '状态与并发边界', '失败、取消和恢复'],
    considerations: [
      {
        id: 'chain',
        evidence: '从触发命令或方法追到主要阶段，逐个说明输入、执行动作和输出。',
      },
      {
        id: 'state',
        evidence:
          '说明关键阶段如何进入以及各结果如何产生。有跨次状态或并发控制时，说明转移条件、持久化时机和旧请求或恢复任务的边界。实现租约时，说明归属字段、抢占和续期条件、超时后处理、释放触发点及调用方可观察结果。',
      },
      {
        id: 'failure',
        evidence:
          '说明实际异常路径及结果，若支持重试或恢复，明确哪些检查点或数据会复用。',
      },
    ],
    diagram: {
      types: ['stateDiagram-v2', 'sequenceDiagram', 'flowchart'],
      purpose: '展示真实状态转移及其条件，或正常、失败分支的交互顺序。',
    },
  },
  config: {
    suggestedSections: ['配置来源和默认值', '优先级与生效时机', '示例及无效值处理'],
    considerations: [
      {
        id: 'defaults',
        evidence: '依据默认值、校验入口或覆盖顺序列出影响行为的配置项。',
      },
      {
        id: 'example',
        evidence:
          '依据实际支持的配置选择说明可观察结果，以及源码中的无效值或不适用处理。',
      },
    ],
  },
  security: {
    suggestedSections: ['权限与信任边界', '具体检查点', '拒绝路径与数据流向'],
    considerations: [
      {
        id: 'checks',
        evidence: '定位允许、拒绝的判定条件和实际检查入口，交代拒绝后如何返回。',
      },
      {
        id: 'flow',
        evidence: '说明哪些数据进入哪些存储、宿主或模型，区分代码行为与环境前提。',
      },
    ],
  },
  testing: {
    suggestedSections: ['运行命令', '静态和实际验证', '验收动作与覆盖边界'],
    considerations: [
      { id: 'commands', evidence: '列出源码和记录支持的检查命令、环境及覆盖面。' },
      {
        id: 'verification',
        evidence: '说明真实验证的步骤、成功信号和边界，区分已记录结果与建议步骤。',
      },
    ],
  },
  ops: {
    suggestedSections: ['命令与前提', '构建、安装或交付链路', '产物位置', '验收与排障'],
    considerations: [
      { id: 'chain', evidence: '从真实命令或脚本入口追踪到各交付步骤和产物路径。' },
      {
        id: 'handoff',
        evidence:
          '对照同一交付物在构建、安装与运行时的入口和产物，解释跨步骤的路径、版本或运行配置怎样传递。',
      },
      {
        id: 'verification',
        evidence:
          '给出可执行的安装或交付验收动作，沿源码区分各阶段的常见错误，说明检查位置和恢复后的成功信号。',
      },
    ],
    diagram: {
      types: ['flowchart', 'sequenceDiagram'],
      purpose: '对应脚本实际顺序绘制构建、安装或交付链路。',
    },
  },
  troubleshooting: {
    suggestedSections: ['常见现象', '按证据区分原因', '处理与恢复后的结果'],
    considerations: [
      {
        id: 'diagnosis',
        evidence: '从本页负责的具体异常现象追到对应状态、错误分支或日志条件。',
      },
      {
        id: 'recovery',
        evidence: '给出有依据的判断、处理、验收顺序，并说明何时应重试或恢复。',
      },
    ],
    diagram: {
      types: ['flowchart'],
      purpose: '有多种故障分支时，以判断条件为节点构成排障图。',
    },
  },
  extension: {
    suggestedSections: ['扩展点与入口', '处理步骤与适配契约', '限制和验证'],
    considerations: [
      { id: 'entry', evidence: '给出真实接口、实现位置和需保留的依赖及数据契约。' },
      {
        id: 'verification',
        evidence: '说明改哪些文件、怎么识别兼容问题，以及如何验证新适配。',
      },
    ],
  },
};

/** 提供类型的选题与表达参考，不直接作为每页的强制验收清单。 */
export function pageTemplate(params: PageTemplateParams): PageTemplate {
  return templates[params.type];
}

/** 规划者按证据与页面职责挑选候选问题，再形成各页的明确计划。 */
export function planningPageTypes() {
  return Object.fromEntries(
    Object.entries(templates)
      .filter(([type]) => type !== 'guide' && type !== 'developer')
      .map(([type, template]) => [
        type,
        {
          considerations: template.considerations.map((item) => item.evidence),
          diagram: template.diagram?.purpose,
        },
      ]),
  );
}

/** 开发者导览使用简明入口，开发子页与其他技术专题接受深度核验。 */
export function usesTechnicalEvidence(params: TechnicalPageParams): boolean {
  if (params.settings.granularity !== 'deep') return false;
  if (params.page.type === 'developer' && params.page.parentId === null) return false;
  return pageTemplate({ type: params.page.type }).considerations.length > 0;
}

export type { CoverageRequirement };
