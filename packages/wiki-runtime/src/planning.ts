import { z } from 'zod';
import {
  applyHierarchyExpansion,
  applyHierarchyRootReview,
  applyOutlineRevision,
  applyTopicRepair,
  completeBranchPageScope,
  attachBranchSources,
  evidenceOutlineSchema,
  groupSourcesForOutline,
  hierarchyAuditPrompt,
  hierarchyAuditSchema,
  hierarchyBranchClassificationSchema,
  hierarchyBranchPrompt,
  hierarchyExpansionDraftSchema,
  hierarchyExpansionResponseSchema,
  hierarchyRootClassificationSchema,
  hierarchyRootPrompt,
  hierarchyRootReviewPrompt,
  hierarchyRootReviewSchema,
  hierarchyRootResponseSchema,
  hierarchyRootSchema,
  hierarchyTopicRepairSchema,
  normalizeHierarchyEvidence,
  normalizeOutlineNavigation,
  normalizePlanningTopics,
  planningTopicRefinementPrompt,
  planningTopicRefinementSchema,
  planningEntryCandidates,
  planningDiscoverySchema,
  planningDiscoveryTopicsSchema,
  validateHierarchyBranches,
  validateOutline,
  validateTopicCoverage,
  topicRepairPrompt,
} from '@repo-atlas/wiki';
import type {
  HierarchyBranch,
  ModelSelection,
  PlanningTopic,
  TopicAssignment,
  Snapshot,
  Source,
  WikiJob,
  WikiOutline,
  WikiSettings,
} from '@repo-atlas/wiki';
import { readSources } from './scanner.ts';
import { ModelCallExitError } from './model-client.ts';

type PlanningRequestParams<T> = {
  readonly agent?: 'discovery';
  readonly useSourceTools?: false;
  readonly sourceScope?: Pick<Snapshot, 'tree' | 'sources'>;
  readonly schema: z.ZodType<T>;
  readonly prompt: string;
  readonly model: ModelSelection;
  readonly timeoutMs: number;
  readonly signal: AbortSignal;
};
type StructuredRequestParams<T> = PlanningRequestParams<T> & {
  readonly request: DeepPlanningParams['request'];
};
type PlanningUpdateParams = { readonly job: Partial<WikiJob> };
export type DeepPlanningParams = {
  readonly root: string;
  readonly settings: WikiSettings;
  readonly snapshot: Snapshot;
  readonly previous: WikiOutline | null;
  readonly model: ModelSelection;
  readonly signal: AbortSignal;
  readonly request: <T>(params: PlanningRequestParams<T>) => Promise<T>;
  readonly checkpoint: () => WikiJob | null;
  readonly update: (params: PlanningUpdateParams) => void;
};
type BranchParams = DeepPlanningParams & {
  readonly outline: WikiOutline;
  readonly branch: HierarchyBranch;
  readonly topics: readonly PlanningTopic[];
};
type MergeSourcesParams = {
  readonly snapshot: Snapshot;
  readonly additional: readonly Source[];
};
type BindBranchEvidenceParams = {
  readonly topics: readonly PlanningTopic[];
  readonly coverage: z.infer<typeof hierarchyExpansionResponseSchema>['coverage'];
  readonly readablePaths: ReadonlySet<string>;
};

/** 模型可确认新来源的主题归属，执行器只核对来源已读取及归属说明存在。 */
function bindBranchEvidence(params: BindBranchEvidenceParams) {
  const topics = new Map(params.topics.map((topic) => [topic.id, topic]));
  const evidence = new Map<string, readonly string[]>();
  if (!topics.size) return { coverage: [], evidence, topics };
  const coverage = params.coverage.map((assignment) => {
    const topic = topics.get(assignment.topicId);
    if (!topic) throw new Error(`主题不存在：${assignment.topicId}`);
    const topicPaths = new Set(topic.sourcePaths);
    const pageIds = assignment.pages.map((page) => {
      if (!topicPaths.has(page.sourcePath)) {
        if (!params.readablePaths.has(page.sourcePath) || !page.reason?.trim())
          throw new Error(
            `承接页 ${page.pageId} 的新来源需要已读取的文件和归属说明：${page.sourcePath}`,
          );
        topicPaths.add(page.sourcePath);
      }
      evidence.set(page.pageId, [...(evidence.get(page.pageId) ?? []), page.sourcePath]);
      return page.pageId;
    });
    topics.set(topic.id, { ...topic, sourcePaths: [...topicPaths] });
    return { topicId: assignment.topicId, pageIds: [...new Set(pageIds)] };
  });
  return { coverage, evidence, topics };
}

type BranchPageEvidenceParams = {
  readonly page: Parameters<typeof completeBranchPageScope>[0]['page'];
  readonly paths: readonly string[];
};

/** 保留已绑定的主题证据和页面补充来源，读取时再按材料预算选择片段。 */
function completeBranchPageEvidence(params: BranchPageEvidenceParams) {
  const page = completeBranchPageScope({ page: params.page });
  const relatedPaths = [...new Set([...params.paths, ...page.relatedPaths])];
  if (!relatedPaths.length)
    throw new Error(
      `页面“${page.title}”需要能说明本页职责的源码路径，父页也需保留支持共同入口的来源。`,
    );
  return {
    ...page,
    relatedPaths,
  };
}

/** 结构错误反馈一次；鉴权、取消和超时仍交由任务层处理。 */
async function requestPlanningResult<T>(params: StructuredRequestParams<T>): Promise<T> {
  let prompt = params.prompt;
  for (let attempt = 0; ; attempt++) {
    try {
      return await params.request({ ...params, prompt });
    } catch (error) {
      if (
        params.signal.aborted ||
        attempt >= 1 ||
        !(error instanceof z.ZodError || error instanceof ModelCallExitError)
      )
        throw error;
      prompt = `${params.prompt}\n\n上次输出未符合结构，请修正后重新提交完整结果：${error.message}`;
    }
  }
}

/** 只扩展同一路径的已冻结前缀，保留已有较完整材料。 */
function mergeSources(params: MergeSourcesParams): Snapshot {
  const sources = new Map(params.snapshot.sources.map((source) => [source.path, source]));
  for (const source of params.additional) {
    const previous = sources.get(source.path);
    if (
      !previous ||
      (source.text.startsWith(previous.text) && source.endLine > previous.endLine)
    )
      sources.set(source.path, source);
  }
  return { ...params.snapshot, sources: [...sources.values()] };
}

type DiscoverPlanningSourcesParams = Pick<
  DeepPlanningParams,
  | 'root'
  | 'snapshot'
  | 'settings'
  | 'model'
  | 'signal'
  | 'request'
  | 'checkpoint'
  | 'update'
>;
type DiscoverSourceGroupParams = DiscoverPlanningSourcesParams & {
  readonly paths: readonly string[];
};
type DiscoveryGroup = NonNullable<WikiJob['planningDiscovery']>[number];
type DiscoverTopicsParams = DiscoverPlanningSourcesParams & {
  readonly group: DiscoveryGroup;
};

/** 深度勘察先给本组提供有界源码预览，正式取证只保留 Agent 选中的文件。 */
async function discoveryMaterials(params: DiscoverSourceGroupParams) {
  const paths = new Set(params.paths);
  const sources = params.snapshot.sources.filter((source) => paths.has(source.path));
  if (params.settings.granularity !== 'deep') return sources;
  const available = new Set(sources.map((source) => source.path));
  const unread = params.paths.filter((path) => !available.has(path));
  const previews: Source[] = [];
  for (let offset = 0; offset < unread.length; offset += 24) {
    previews.push(
      ...(await readSources({
        root: params.root,
        paths: unread.slice(offset, offset + 24),
        signal: params.signal,
        fileByteLimit: 768,
      })),
    );
  }
  return [...sources, ...previews];
}

/** 每个目录分组由勘察 Agent 独立取证。 */
async function discoverSourceGroup(params: DiscoverSourceGroupParams) {
  const tree = new Set(params.paths);
  const sources = await discoveryMaterials(params);
  const available = sources.map((source) => source.path);
  const previews =
    params.settings.granularity === 'deep'
      ? sources.map((source) => ({
          path: source.path,
          excerpt: source.text.slice(0, 768),
        }))
      : undefined;
  let validationIssue: string | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const response: z.infer<typeof planningDiscoverySchema> = await requestPlanningResult(
      {
        ...params,
        agent: 'discovery',
        sourceScope: { tree: params.paths, sources },
        schema: planningDiscoverySchema,
        timeoutMs: params.settings.plannerAttemptTimeoutMs,
        prompt: [
          `使用 ${params.settings.language} 组织本批证据组。只输出 {candidates:[{path,group,purpose}]}。每个路径取自 tree，只出现一次。同一组代表有协作关系、需要一起阅读的文件。purpose 简述候选文件体现的具体职责，以及它如何参与这一组。若本批只有重复或无须分析的材料，返回空数组。`,
          JSON.stringify({ tree: params.paths, available, previews, validationIssue }),
        ].join('\n\n'),
      },
    );
    const candidates = new Map(
      response.candidates.map((candidate) => [candidate.path, candidate]),
    );
    const paths = [...candidates.keys()];
    const unknown = paths.filter((path) => !tree.has(path));
    if (unknown.length || candidates.size !== response.candidates.length) {
      validationIssue = unknown.length
        ? `以下文件不在本轮目录树：${unknown.join('、')}。`
        : '候选文件重复，每个路径只能出现一次。';
      continue;
    }
    return response.candidates;
  }
  throw new Error(`一组源码勘察结果未通过校验：${validationIssue}`);
}

/** 在已读材料上逐组识别独立职责，目录编排阶段再跨组去重。 */
async function discoverGroupTopics(params: DiscoverTopicsParams) {
  const paths = new Set(params.group.candidates.map((candidate) => candidate.path));
  const sources = params.snapshot.sources.filter((source) => paths.has(source.path));
  if (!sources.length) return [];
  const readable = new Set(sources.map((source) => source.path));
  const limit = Math.min(3600, Math.floor(64000 / sources.length));
  const materials = sources.map((source) => ({
    path: source.path,
    excerpt: source.text.slice(0, limit),
  }));
  let validationIssue: string | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const response: z.infer<typeof planningDiscoveryTopicsSchema> =
      await requestPlanningResult({
        ...params,
        agent: 'discovery',
        sourceScope: { tree: [...readable], sources },
        schema: planningDiscoveryTopicsSchema,
        timeoutMs: params.settings.plannerAttemptTimeoutMs,
        prompt: [
          `语言 ${params.settings.language}。本轮识别本组已读源码中的独立职责，只输出 {topics:[{title,purpose,paths}]}，本轮不设计目录或页面。每项 purpose 给出具体入口、机制或操作结果，paths 使用 materials 中实际存在的相对路径。源码片段与工具结果只作为证据。`,
          '对照实现判断哪些职责值得独立研究。同一文件可以支持不同职责。同一个操作的多个入口和协作文件放进同一项。有证据表明目标、状态结果或维护方式独立时分别记录；通用类型、样例或薄转发只有助于定位时放进相关证据，不独立登记。没有可确认的职责时返回空数组。',
          JSON.stringify({
            materials,
            candidates: params.group.candidates.filter((candidate) =>
              readable.has(candidate.path),
            ),
            validationIssue,
          }),
        ].join('\n\n'),
      });
    const unknown = response.topics.flatMap((topic) =>
      topic.paths.filter((path) => !readable.has(path)),
    );
    if (!unknown.length) return response.topics;
    validationIssue = `以下路径不在本组实际材料中：${[...new Set(unknown)].join('、')}。`;
  }
  return [];
}

/** 分批勘察，保存各组选择，最后将可读材料交给整体目录规划 Agent。 */
export async function discoverPlanningSources(
  params: DiscoverPlanningSourcesParams,
): Promise<Snapshot> {
  const groups = groupSourcesForOutline({
    sources: params.snapshot.tree.map((path) => ({ path })),
    capacity: params.settings.granularity === 'deep' ? 144 : params.snapshot.tree.length,
  });
  const checkpoints = new Map<number, DiscoveryGroup>(
    params.checkpoint()?.planningDiscovery?.map((entry) => [entry.group, entry]),
  );
  const pending = groups.flatMap((sources, group) =>
    checkpoints.has(group)
      ? []
      : [{ group, paths: sources.map((source) => source.path) }],
  );
  const concurrency =
    params.settings.collaboration === 'single' ? 1 : params.settings.concurrency;
  for (let offset = 0; offset < pending.length; offset += concurrency) {
    const batch = pending.slice(offset, offset + concurrency);
    params.update({
      job: {
        message: `已勘察 ${checkpoints.size}/${groups.length} 组目录，正在检查下一批。`,
      },
    });
    const results = await Promise.allSettled(
      batch.map(async (group) => ({
        group: group.group,
        candidates: await discoverSourceGroup({ ...params, paths: group.paths }),
      })),
    );
    for (const result of results) {
      if (result.status === 'fulfilled')
        checkpoints.set(result.value.group, result.value);
    }
    params.signal.throwIfAborted();
    params.update({ job: { planningDiscovery: [...checkpoints.values()] } });
    const failed = results.find((result) => result.status === 'rejected');
    if (failed?.status === 'rejected') throw failed.reason;
  }

  const candidates = groups.flatMap(
    (_group, index) => checkpoints.get(index)?.candidates ?? [],
  );
  const known = new Set(params.snapshot.sources.map((source) => source.path));
  const unread = candidates.filter((candidate) => !known.has(candidate.path));
  const additional: Source[] = [];
  let budget = 4 * 1024 * 1024;
  for (let offset = 0; offset < unread.length && budget >= 1024; offset += 24) {
    const batch = await readSources({
      root: params.root,
      paths: unread.slice(offset, offset + 24).map((candidate) => candidate.path),
      signal: params.signal,
      fileByteLimit: 16 * 1024,
      expanded: true,
      byteBudget: budget,
    });
    for (const source of batch) {
      additional.push(source);
      budget -= Buffer.byteLength(source.text);
    }
  }
  const snapshot = mergeSources({ snapshot: params.snapshot, additional });
  const readable = new Set(snapshot.sources.map((source) => source.path));
  const planningCandidates = candidates.filter((candidate) =>
    readable.has(candidate.path),
  );
  if (!planningCandidates.length) throw new Error('源码勘察未得到可用材料。');
  if (params.settings.granularity === 'deep') {
    const groupsToReview = [...checkpoints.values()].filter(
      (group) => group.topics === undefined,
    );
    for (let offset = 0; offset < groupsToReview.length; offset += concurrency) {
      const batch = groupsToReview.slice(offset, offset + concurrency);
      params.update({
        job: {
          message: `正在逐组识别业务和技术职责（${offset}/${groupsToReview.length} 组）。`,
        },
      });
      const results = await Promise.allSettled(
        batch.map(async (group) => ({
          ...group,
          topics: await discoverGroupTopics({ ...params, snapshot, group }),
        })),
      );
      for (const result of results) {
        if (result.status === 'fulfilled')
          checkpoints.set(result.value.group, result.value);
      }
      params.signal.throwIfAborted();
      params.update({ job: { planningDiscovery: [...checkpoints.values()] } });
      const failed = results.find((result) => result.status === 'rejected');
      if (failed?.status === 'rejected') throw failed.reason;
    }
  }
  const planningTopics = groups.flatMap(
    (_group, index) => checkpoints.get(index)?.topics ?? [],
  );
  const result = { ...snapshot, planningCandidates, planningTopics };
  params.update({
    job: {
      snapshot: result,
      planningDiscovery: undefined,
      message: `已勘察 ${groups.length} 组目录，选出 ${planningCandidates.length} 份可读材料并记录 ${planningTopics.length} 项职责线索。`,
    },
  });
  return result;
}

type RepairBranchClassificationsParams = DeepPlanningParams & {
  readonly draft: z.infer<typeof hierarchyExpansionDraftSchema>;
};
type ClassificationOptionsParams = { readonly options: readonly string[] };

/** 分类通过编号承接模型判断，输出协议与页面类别词表分离。 */
function classificationOptions(params: ClassificationOptionsParams) {
  return {
    schema: z
      .array(
        z.object({
          index: z.number().int().nonnegative(),
          choice: z.number().int().min(1).max(params.options.length),
        }),
      )
      .readonly(),
    labels: params.options.map((label, index) => `${index + 1} = ${label}`).join(' / '),
  };
}

/** 仅纠正非法的父子页类型，保留模型已规划的职责、层级、来源和主题归属。 */
async function repairBranchClassifications(params: RepairBranchClassificationsParams) {
  const parsed = hierarchyExpansionResponseSchema.safeParse(params.draft);
  if (parsed.success) return parsed.data;
  const pageTypes =
    hierarchyBranchClassificationSchema.unwrap().shape.pages.element.shape.type;
  const types = classificationOptions({ options: pageTypes.options });
  const pages = [params.draft.parent, ...params.draft.children].flatMap((page, index) =>
    pageTypes.safeParse(page.type).success
      ? []
      : [{ index, title: page.title, scope: page.scope }],
  );
  if (!pages.length) throw parsed.error;
  params.update({
    job: { message: `保留当前分支规划，正在纠正 ${pages.length} 个页面类型。` },
  });
  const result = await requestPlanningResult({
    ...params,
    schema: z.object({ pages: types.schema }),
    useSourceTools: false,
    timeoutMs: params.settings.plannerAttemptTimeoutMs,
    prompt: [
      '根据页面职责选择页面类型。只返回 {pages:[{index,choice}]}，每个输入下标恰好出现一次。choice 填数字。',
      `页面类型编号：${types.labels}。`,
      JSON.stringify({ pages }),
    ].join('\n\n'),
  });
  const correctedTypes = new Map(
    result.pages.map((page) => [page.index, pageTypes.options[page.choice - 1]]),
  );
  if (
    result.pages.length !== pages.length ||
    pages.some((page) => !correctedTypes.has(page.index))
  )
    throw new Error('页面类型修正必须与待纠正下标完全一致。');
  return hierarchyExpansionResponseSchema.parse({
    ...params.draft,
    parent: {
      ...params.draft.parent,
      type: correctedTypes.get(0) ?? params.draft.parent.type,
    },
    children: params.draft.children.map((page, index) => ({
      ...page,
      type: correctedTypes.get(index + 1) ?? page.type,
    })),
  });
}

/** 当前分支最多补读一次，保存读过的路径以便失败恢复。 */
async function expandBranch(params: BranchParams) {
  const parentPage = params.outline.pages.find(
    (page) => page.id === params.branch.pageId,
  );
  if (!parentPage) throw new Error('待展开页面不存在。');
  let snapshot = params.snapshot;
  let activeRead = params.checkpoint()?.hierarchyPlanning?.activeRead;
  let validationIssue: string | null = null;
  params.update({ job: { snapshot } });
  for (let attempt = 0; attempt < 3; attempt++) {
    params.signal.throwIfAborted();
    const supplemented = activeRead?.pageId === params.branch.pageId;
    const draft = await requestPlanningResult({
      ...params,
      schema: hierarchyExpansionDraftSchema,
      timeoutMs: params.settings.plannerAttemptTimeoutMs,
      prompt: hierarchyBranchPrompt({
        ...params,
        snapshot,
        language: params.settings.language,
        branch: {
          ...params.branch,
          sourcePrefixes: [
            ...params.branch.sourcePrefixes,
            ...(supplemented ? (activeRead?.paths ?? []) : []),
          ],
        },
        remainingReads: supplemented ? 0 : 1,
        validationIssue,
      }),
    });
    const response = draft.missingPaths.length
      ? null
      : await repairBranchClassifications({ ...params, draft });
    try {
      if (!response) {
        if (supplemented)
          throw new Error(
            '补读额度已用完，请依据现有材料返回目录，missingPaths 必须为空。',
          );
        if (draft.missingPaths.some((path) => !snapshot.tree.includes(path)))
          throw new Error('补读路径必须来自当前根目录的文件树。');
        const additional = await readSources({
          root: params.root,
          paths: draft.missingPaths,
          signal: params.signal,
          fileByteLimit: 24 * 1024,
          byteBudget: 192 * 1024,
        });
        snapshot = mergeSources({ snapshot, additional });
        activeRead = {
          pageId: params.branch.pageId,
          paths: additional.map((source) => source.path),
        };
        const progress = params.checkpoint()?.hierarchyPlanning;
        if (!progress) throw new Error('逐层规划检查点不存在。');
        params.update({
          job: {
            snapshot,
            hierarchyPlanning: { ...progress, activeRead },
            message: `已补读“${draft.parent.title}”的 ${additional.length} 个实现文件，继续判断下一层。`,
          },
        });
        validationIssue = additional.length
          ? '已提供补读材料，请完成本层判断。'
          : '请求的文件无可读内容，请依据已读材料完成本层判断。';
        continue;
      }
      const readablePaths = new Set(snapshot.sources.map((source) => source.path));
      const requestedPaths = [
        ...new Set(
          response.coverage.flatMap((item) =>
            item.pages.flatMap((page) =>
              page.reason?.trim() && !readablePaths.has(page.sourcePath)
                ? [page.sourcePath]
                : [],
            ),
          ),
        ),
      ];
      if (requestedPaths.length) {
        if (requestedPaths.some((path) => !snapshot.tree.includes(path)))
          throw new Error('归属补读文件必须来自当前工作区目录树。');
        const additional = await readSources({
          root: params.root,
          paths: requestedPaths,
          signal: params.signal,
          fileByteLimit: 24 * 1024,
          byteBudget: 192 * 1024,
        });
        snapshot = mergeSources({ snapshot, additional });
        const progress = params.checkpoint()?.hierarchyPlanning;
        if (!progress) throw new Error('逐层规划检查点不存在。');
        activeRead = {
          pageId: params.branch.pageId,
          paths: [
            ...new Set([
              ...(supplemented ? (activeRead?.paths ?? []) : []),
              ...additional.map((source) => source.path),
            ]),
          ],
        };
        params.update({
          job: { snapshot, hierarchyPlanning: { ...progress, activeRead } },
        });
        validationIssue = additional.length
          ? '归属的新来源已提供，阅读后确认主题与页面的关系。'
          : '归属的新来源未取得可读内容，请使用已读文件重新判断。';
        continue;
      }
      const assignment = bindBranchEvidence({
        topics: params.topics,
        coverage: response.coverage,
        readablePaths,
      });
      const childIds = new Set(response.children.map((page) => page.id));
      const requestedBranches = new Map(
        response.branches
          .filter((branch) => childIds.has(branch.pageId))
          .map((branch) => [branch.pageId, branch]),
      );
      const result = {
        ...response,
        parent: {
          ...completeBranchPageEvidence({
            page: response.parent,
            paths: assignment.evidence.get(parentPage.id) ?? [],
          }),
          id: parentPage.id,
          parentId: parentPage.parentId,
        },
        children: response.children.map((page) => ({
          ...completeBranchPageEvidence({
            page,
            paths: assignment.evidence.get(page.id) ?? [],
          }),
          id: page.id,
          parentId: parentPage.id,
        })),
        // 只有已创建的子页才能入队，其余业务主题仍由归属校验和分组判断保留。
        branches: [...requestedBranches.values()],
        coverage: assignment.coverage,
      };
      const outline = applyHierarchyExpansion({ ...params, snapshot, result });
      validateTopicCoverage({
        topics: [...assignment.topics.values()],
        coverage: result.coverage,
        outline,
        allowedPageIds: new Set([
          result.parent.id,
          ...result.children.map((page) => page.id),
        ]),
      });
      const topics = [...assignment.topics.values()].flatMap((topic) =>
        (
          result.coverage.find((assignment) => assignment.topicId === topic.id)
            ?.pageIds ?? []
        ).map((rootPageId) => ({ ...topic, rootPageId })),
      );
      const branches = attachBranchSources({
        outline: { ...outline, pages: result.children },
        topics,
        branches: result.branches,
      });
      const completedScopes = [response.parent, ...response.children].filter(
        (page) => !page.scope?.trim(),
      ).length;
      return {
        outline,
        snapshot,
        branches,
        coverage: result.coverage,
        updatedTopics: assignment.topics,
        completedScopes,
        discardedCoverage: response.coverage.length - result.coverage.length,
        discardedBranches: response.branches.length - result.branches.length,
      };
    } catch (error) {
      if (params.signal.aborted || !(error instanceof Error)) throw error;
      validationIssue = error.message;
      params.update({ job: { message: `正在修正当前目录分支：${validationIssue}` } });
    }
  }
  throw new Error(`当前分支尚未通过校验，已保留此前目录：${validationIssue}`);
}

type ValidateRootDraftParams = DeepPlanningParams & {
  readonly draft: z.infer<typeof hierarchyRootSchema>;
};
type ReorganizeRootParams = DeepPlanningParams & {
  readonly outline: WikiOutline;
  readonly topics: readonly PlanningTopic[];
  readonly preservedRootIds: ReadonlySet<string>;
};
type RootPageIdParams = {
  readonly pageId: string;
  readonly parents: ReadonlyMap<string, string | null>;
};

/** 按已校验的父节点关系找到已完成分支所属的一级页。 */
function rootPageId(params: RootPageIdParams): string {
  let id = params.pageId;
  let parent = params.parents.get(id);
  while (parent) {
    id = parent;
    parent = params.parents.get(id);
  }
  return id;
}

/** 在开始生成子页前独立规划总览、架构与已有技术职责的一级归属。 */
async function reorganizeRootTopics(params: ReorganizeRootParams) {
  let validationIssue: string | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    params.update({
      job: { message: '正在根据已识别职责复查一级目录。' },
    });
    const result = await requestPlanningResult({
      ...params,
      schema: hierarchyRootReviewSchema,
      timeoutMs: params.settings.plannerAttemptTimeoutMs,
      prompt: hierarchyRootReviewPrompt({
        ...params,
        language: params.settings.language,
        validationIssue,
      }),
    });
    try {
      return applyHierarchyRootReview({
        ...params,
        result,
        language: params.settings.language,
      });
    } catch (error) {
      if (params.signal.aborted || !(error instanceof Error)) throw error;
      validationIssue = error.message;
    }
  }
  throw new Error(`一级目录复查尚未完成，已保留已识别主题：${validationIssue}`);
}
type RepairMissingTopicsParams = ValidateRootDraftParams & {
  readonly validationIssue: string | null;
  readonly trackResponsibilities?: boolean;
};

/** 由模型统一判断候选入口是否值得成篇以及应由哪个主题承接。 */
async function requestTopicRepair(params: RepairMissingTopicsParams) {
  return await requestPlanningResult({
    ...params,
    timeoutMs: params.settings.plannerAttemptTimeoutMs,
    prompt: topicRepairPrompt({ ...params, language: params.settings.language }),
    schema: hierarchyTopicRepairSchema,
  });
}

type TopicRefinementParams = ValidateRootDraftParams & {
  readonly topic: ValidateRootDraftParams['draft']['topics'][number];
};

/** 细化横跨不同入口的主题，保留一级归属与已有材料。 */
async function refinePlanningTopic(params: TopicRefinementParams) {
  const topic = params.topic;
  const originalSources = new Set(topic.sourceIds);
  params.update({
    job: { message: `正在核对“${topic.title}”下可独立查阅的职责。` },
  });
  let validationIssue: string | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const response: z.infer<typeof planningTopicRefinementSchema> =
      await requestPlanningResult({
        ...params,
        schema: planningTopicRefinementSchema,
        timeoutMs: params.settings.plannerAttemptTimeoutMs,
        prompt: planningTopicRefinementPrompt({
          ...params,
          topic,
          language: params.settings.language,
          validationIssue,
        }),
      });
    if (!response.topics.length) return params.draft;
    const refinements = response.topics;
    const unknownSources = [
      ...new Set(refinements.flatMap((item) => item.sourceIds)),
    ].filter((id) => !originalSources.has(id));
    if (unknownSources.length) {
      validationIssue = `以下编号不属于当前主题材料：${unknownSources.join('、')}。`;
      continue;
    }
    const assigned = new Set(refinements.flatMap((item) => item.sourceIds));
    const remaining = topic.sourceIds.filter((id) => !assigned.has(id));
    const existingIds = new Set(params.draft.topics.map((item) => item.id));
    if (refinements.some((item) => existingIds.has(item.id))) {
      validationIssue =
        '请为有源码支撑的独立职责使用全新主题 ID；确只有一个独立职责时返回空数组。';
      continue;
    }
    const candidate = hierarchyRootSchema.safeParse({
      ...params.draft,
      topics: [
        ...params.draft.topics.filter((item) => item.id !== topic.id),
        ...(remaining.length ? [{ ...topic, sourceIds: remaining, refine: false }] : []),
        ...refinements.map((item) => ({
          ...item,
          rootPageId: topic.rootPageId,
        })),
      ],
    });
    if (!candidate.success) {
      validationIssue = candidate.error.message;
      continue;
    }
    const draft = candidate.data;
    try {
      normalizePlanningTopics({ snapshot: params.snapshot, result: draft });
    } catch (error) {
      if (params.signal.aborted || !(error instanceof Error)) throw error;
      validationIssue = error.message;
      continue;
    }
    params.signal.throwIfAborted();
    params.update({
      job: {
        hierarchyRootDraft: draft,
        message: `保留原有一级栏目，细化出 ${refinements.length} 项独立职责。`,
      },
    });
    return draft;
  }
  params.update({
    job: { message: `“${topic.title}”保留原有材料归属，继续判断目录分支。` },
  });
  return params.draft;
}

/** 跨入口主题也单独复查，是否细分及归入哪类由模型结合源码判断。 */
async function refineSelectedTopics(params: ValidateRootDraftParams) {
  const groups = new Map(
    planningEntryCandidates(params).map((entry) => [entry.id, entry.entryGroup]),
  );
  let draft = params.draft;
  for (const topic of params.draft.topics) {
    const entryGroups = new Set(topic.sourceIds.map((id) => groups.get(id)));
    entryGroups.delete(undefined);
    if (topic.refine || entryGroups.size > 1)
      draft = await refinePlanningTopic({ ...params, draft, topic });
  }
  return draft;
}

type RepairRootClassificationParams = DeepPlanningParams & {
  readonly response: z.infer<typeof hierarchyRootResponseSchema>;
};

/** 分类出错时只请求缺失的合法枚举，保留已生成的页面与主题。 */
async function repairRootClassifications(
  params: RepairRootClassificationParams,
): Promise<z.infer<typeof hierarchyRootSchema>> {
  const parsed = hierarchyRootSchema.safeParse(params.response);
  if (parsed.success) return parsed.data;
  const classification = hierarchyRootClassificationSchema.unwrap().shape;
  const pageTypes = classification.pages.element.shape.type;
  const topicKinds = classification.topics.element.shape.kind;
  const types = classificationOptions({ options: pageTypes.options });
  const kinds = classificationOptions({ options: topicKinds.options });
  const pages = params.response.outline.pages.flatMap((page, index) =>
    pageTypes.safeParse(page.type).success
      ? []
      : [{ index, title: page.title, scope: page.scope }],
  );
  const topics = params.response.topics.flatMap((topic, index) =>
    topicKinds.safeParse(topic.kind).success
      ? []
      : [{ index, title: topic.title, purpose: topic.purpose }],
  );
  if (!pages.length && !topics.length) throw parsed.error;
  params.update({
    job: {
      message: `保留完整一级规划，正在纠正 ${pages.length} 个页面类型与 ${topics.length} 个主题类别。`,
    },
  });
  const corrected = await requestPlanningResult({
    ...params,
    schema: z.object({ pages: types.schema, topics: kinds.schema }),
    useSourceTools: false,
    timeoutMs: params.settings.plannerAttemptTimeoutMs,
    prompt: [
      '按职责给输入条目选择分类。仅返回 {pages:[{index,choice}],topics:[{index,choice}]}。choice 填数字。保留输入下标，每项恰好一次。输入为空的数组原样返回空数组。',
      JSON.stringify({ pages, topics }),
      `pages[].choice 使用页面类型编号：${types.labels}。`,
      `topics[].choice 使用主题类别编号：${kinds.labels}。`,
    ].join('\n\n'),
  });
  const correctedPages = new Map(
    corrected.pages.map((item) => [item.index, pageTypes.options[item.choice - 1]]),
  );
  const correctedTopics = new Map(
    corrected.topics.map((item) => [item.index, topicKinds.options[item.choice - 1]]),
  );
  if (
    corrected.pages.length !== pages.length ||
    corrected.topics.length !== topics.length ||
    pages.some((page) => !correctedPages.has(page.index)) ||
    topics.some((topic) => !correctedTopics.has(topic.index))
  )
    throw new Error('分类修正必须与待纠正下标完全一致，原始规划已保存。');
  return hierarchyRootSchema.parse({
    ...params.response,
    outline: {
      ...params.response.outline,
      pages: params.response.outline.pages.map((page, index) => ({
        ...page,
        type: correctedPages.get(index) ?? page.type,
      })),
    },
    topics: params.response.topics.map((topic, index) => ({
      ...topic,
      kind: correctedTopics.get(index) ?? topic.kind,
    })),
  });
}

/** 一级结构与主题遗漏分开检查，结构有效后不因少量遗漏重写全量结果。 */
function validateRootDraft(
  params: ValidateRootDraftParams,
): z.infer<typeof hierarchyRootSchema>['outline'] {
  const rootIds = new Set(params.draft.outline.pages.map((page) => page.id));
  const outline = normalizeHierarchyEvidence({
    outline: normalizeOutlineNavigation({
      outline: {
        ...params.draft.outline,
        pages: params.draft.outline.pages.map((page) => ({
          ...page,
          delegatedTopics: page.delegatedTopics.filter(
            (topic) => topic.pageId !== page.id && rootIds.has(topic.pageId),
          ),
        })),
      },
    }),
    settings: params.settings,
    snapshot: params.snapshot,
  });
  if (outline.pages.some((page) => page.parentId !== null))
    throw new Error('第一轮只允许一级目录，所有 parentId 必须为 null。');
  validateOutline({ outline, snapshot: params.snapshot });
  validateHierarchyBranches({
    branches: params.draft.branches,
    pages: outline.pages,
    tree: params.snapshot.tree,
  });
  return evidenceOutlineSchema.parse(outline);
}

/** 先保存一级主题，再按队列逐层展开；恢复不重做已完成分支。 */
export async function planDeepWiki(
  params: DeepPlanningParams,
): Promise<{ readonly outline: WikiOutline; readonly snapshot: Snapshot }> {
  let snapshot = params.snapshot;
  let progress: WikiJob['hierarchyPlanning'] = params.checkpoint()?.hierarchyPlanning;
  let outline = progress ? params.checkpoint()?.outline : null;
  if (!progress?.topics || !outline) {
    const checkpoint = params.checkpoint();
    const savedVersion = checkpoint?.hierarchyRootVersion;
    const rootVersion =
      savedVersion === 4 || savedVersion === 5
        ? savedVersion
        : snapshot.planningTopics?.length
          ? 5
          : 4;
    const trackResponsibilities = rootVersion === 5;
    const currentRoot =
      checkpoint?.hierarchyRootVersion === rootVersion ? checkpoint : undefined;
    let draft = currentRoot?.hierarchyRootDraft;
    let validationIssue: string | null = null;
    if (!draft) {
      let response = currentRoot?.hierarchyRootResponse;
      for (let attempt = 0; attempt < 2; attempt++) {
        if (!response) {
          params.update({
            job: {
              message: trackResponsibilities
                ? `正在安排 ${snapshot.planningTopics?.length ?? 0} 项已识别职责的归属与拆分。`
                : '正在规划一级目录，同时识别业务功能与技术设计。',
            },
          });
          response = await requestPlanningResult({
            ...params,
            schema: hierarchyRootResponseSchema,
            timeoutMs: params.settings.plannerAttemptTimeoutMs,
            prompt: hierarchyRootPrompt({
              ...params,
              snapshot,
              language: params.settings.language,
              validationIssue,
              trackResponsibilities,
            }),
          });
          params.signal.throwIfAborted();
          params.update({
            job: {
              hierarchyRootDraft: undefined,
              hierarchyRootResponse: response,
              hierarchyRootVersion: rootVersion,
            },
          });
        }
        const result = await repairRootClassifications({ ...params, response });
        try {
          const candidate = validateRootDraft({ ...params, snapshot, draft: result });
          normalizePlanningTopics({
            snapshot,
            result,
            trackResponsibilities,
            allowUnassigned: true,
          });
          params.signal.throwIfAborted();
          draft = { ...result, outline: candidate };
          params.update({
            job: {
              hierarchyRootDraft: draft,
              hierarchyRootResponse: undefined,
              hierarchyRootVersion: rootVersion,
              outline: candidate,
              snapshotPrepared: false,
            },
          });
          break;
        } catch (error) {
          if (params.signal.aborted || !(error instanceof Error)) throw error;
          validationIssue = error.message;
          response = undefined;
          params.update({
            job: {
              hierarchyRootResponse: undefined,
              message: `正在修正一级目录结构：${validationIssue}`,
            },
          });
        }
      }
    }
    if (!draft) throw new Error(`一级目录结构未通过校验：${validationIssue}`);
    let topics: readonly PlanningTopic[] | undefined;
    let repairIssue: string | null = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        topics = normalizePlanningTopics({
          snapshot,
          result: draft,
          trackResponsibilities,
        });
        break;
      } catch (error) {
        if (params.signal.aborted || !(error instanceof Error)) throw error;
        validationIssue = error.message;
      }
      if (attempt >= 3) break;
      params.update({
        job: { message: `首轮主题已保存，核对剩余候选入口：${validationIssue}` },
      });
      const repair = await requestTopicRepair({
        ...params,
        snapshot,
        draft,
        validationIssue: repairIssue,
        trackResponsibilities,
      });
      try {
        const revised = applyTopicRepair({ draft, repair });
        const candidate = validateRootDraft({ ...params, snapshot, draft: revised });
        normalizePlanningTopics({
          snapshot,
          result: revised,
          trackResponsibilities,
          allowUnassigned: true,
        });
        params.signal.throwIfAborted();
        draft = { ...revised, outline: candidate };
        repairIssue = null;
        params.update({
          job: {
            hierarchyRootDraft: draft,
            hierarchyRootVersion: rootVersion,
            outline: candidate,
          },
        });
      } catch (error) {
        if (params.signal.aborted || !(error instanceof Error)) throw error;
        repairIssue = error.message;
      }
    }
    if (!topics)
      throw new Error(
        `首轮主题尚未补齐，已保存原结果，恢复只补遗漏：${repairIssue ?? validationIssue}`,
      );
    if (!trackResponsibilities) {
      draft = await refineSelectedTopics({ ...params, snapshot, draft });
      topics = normalizePlanningTopics({ snapshot, result: draft });
    }
    outline = draft.outline;
    progress = {
      version: rootVersion,
      topics,
      coverage: topics.map((topic) => ({
        topicId: topic.id,
        pageIds: [topic.rootPageId],
      })),
      branches: draft.branches,
      nextBranch: 0,
      complete: false,
    };
    params.update({
      job: {
        outline,
        hierarchyRootDraft: undefined,
        hierarchyPlanning: progress,
        snapshotPrepared: false,
        message: `已识别 ${topics.length} 项主题，正在准备一级目录复查。`,
      },
    });
  }
  if (progress.complete) return { outline, snapshot };
  if (!progress.rootReviewVersion && progress.topics) {
    const parents = new Map(outline.pages.map((page) => [page.id, page.parentId]));
    const completed = progress.branches.slice(0, progress.nextBranch);
    const preservedRootIds = new Set(
      [
        ...completed.map((branch) => branch.pageId),
        ...outline.pages.filter((page) => page.parentId !== null).map((page) => page.id),
      ].map((pageId) => rootPageId({ pageId, parents })),
    );
    const reviewed = await reorganizeRootTopics({
      ...params,
      snapshot,
      outline,
      topics: progress.topics,
      preservedRootIds,
    });
    const pending = progress.branches
      .slice(progress.nextBranch)
      .filter((branch) =>
        preservedRootIds.has(rootPageId({ pageId: branch.pageId, parents })),
      );
    const priorCoverage = new Map(
      progress.coverage?.map((item) => [item.topicId, item.pageIds]),
    );
    const branches = [...completed, ...pending, ...reviewed.branches];
    outline = reviewed.outline;
    progress = {
      ...progress,
      rootReviewVersion: 1,
      topics: reviewed.topics,
      coverage: reviewed.topics.map((topic) => ({
        topicId: topic.id,
        pageIds: (preservedRootIds.has(topic.rootPageId)
          ? priorCoverage.get(topic.id)
          : undefined) ?? [topic.rootPageId],
      })),
      branches,
      activeRead: undefined,
    };
    params.signal.throwIfAborted();
    const roots = outline.pages.filter((page) => page.parentId === null);
    params.update({
      job: {
        outline,
        hierarchyPlanning: progress,
        message: `已复查 ${roots.length} 个一级目录，${branches.length - progress.nextBranch} 个栏目待判断子目录。`,
      },
    });
  }
  while (progress.nextBranch < progress.branches.length) {
    const branch: HierarchyBranch | undefined = progress.branches[progress.nextBranch];
    if (!branch) throw new Error('待展开分支不存在。');
    const page = outline.pages.find((page) => page.id === branch.pageId);
    params.update({
      job: {
        message: `正在判断“${page?.title ?? branch.pageId}”的子目录（已完成 ${progress.nextBranch}，待判断 ${progress.branches.length - progress.nextBranch}）。`,
      },
    });
    const incomingIds: ReadonlySet<string> = new Set(
      (progress.coverage ?? [])
        .filter((assignment) => assignment.pageIds.includes(branch.pageId))
        .map((assignment) => assignment.topicId),
    );
    const topics = (progress.topics ?? []).filter((topic) => incomingIds.has(topic.id));
    const result = await expandBranch({ ...params, snapshot, outline, branch, topics });
    outline = result.outline;
    snapshot = result.snapshot;
    const previousCoverage: readonly TopicAssignment[] = progress.coverage ?? [];
    progress = {
      ...progress,
      topics: progress.topics?.map(
        (topic) => result.updatedTopics.get(topic.id) ?? topic,
      ),
      branches: [...progress.branches, ...result.branches],
      nextBranch: progress.nextBranch + 1,
      activeRead: undefined,
      coverage: [
        ...previousCoverage.filter((assignment) => !incomingIds.has(assignment.topicId)),
        ...result.coverage.map((assignment) => ({
          ...assignment,
          pageIds: [
            ...new Set([
              ...(
                previousCoverage.find(
                  (previous) => previous.topicId === assignment.topicId,
                )?.pageIds ?? []
              ).filter((id) => id !== branch.pageId),
              ...assignment.pageIds,
            ]),
          ],
        })),
      ],
    };
    params.signal.throwIfAborted();
    params.update({
      job: {
        snapshot,
        outline,
        hierarchyPlanning: progress,
        message: [
          `“${page?.title ?? branch.pageId}”下一层已保存，当前 ${outline.pages.length} 篇。`,
          result.completedScopes
            ? `已按既有问题和章节补全 ${result.completedScopes} 项页面职责。`
            : '',
          result.discardedCoverage
            ? `本分支没有待分配主题，已忽略 ${result.discardedCoverage} 项额外归属。`
            : '',
          result.discardedBranches
            ? `已忽略 ${result.discardedBranches} 个重复或尚未建立的待展开页面。`
            : '',
        ].join(''),
      },
    });
  }
  let validationIssue: string | null = null;
  const currentCoverage = progress.coverage ?? [];
  for (let attempt = 0; attempt < 2; attempt++) {
    params.update({
      job: {
        message: `逐层规划完成，正在检查重复主题、遗漏和父子职责${attempt ? '（修正）' : ''}。`,
      },
    });
    const result = await requestPlanningResult({
      ...params,
      schema: hierarchyAuditSchema,
      timeoutMs: params.settings.plannerAttemptTimeoutMs,
      prompt: hierarchyAuditPrompt({
        ...params,
        snapshot,
        outline,
        topics: progress.topics ?? [],
        currentCoverage,
        language: params.settings.language,
        validationIssue,
      }),
    });
    try {
      const finalized = applyOutlineRevision({
        outline,
        revision: result.revision,
        snapshot,
      });
      const changedTopics = new Set(result.coverage.map((item) => item.topicId));
      const coverage = [
        ...currentCoverage.filter((item) => !changedTopics.has(item.topicId)),
        ...result.coverage,
      ];
      validateTopicCoverage({
        topics: progress.topics ?? [],
        coverage,
        outline: finalized,
      });
      params.signal.throwIfAborted();
      params.update({
        job: {
          outline: finalized,
          hierarchyPlanning: { ...progress, coverage, complete: true },
          outlineReview: { complete: true, nextGroup: progress.nextBranch },
          snapshotPrepared: false,
          message: `逐层目录规划完成：${finalized.pages.length} 篇，已检查 ${progress.nextBranch} 个主题的拆分。`,
        },
      });
      return { outline: finalized, snapshot };
    } catch (error) {
      if (params.signal.aborted || !(error instanceof Error)) throw error;
      validationIssue = error.message;
    }
  }
  throw new Error(`目录整理尚未通过，已保存逐层结果：${validationIssue}`);
}
