import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { analysisRunSchema } from '@repo-atlas/wiki';
import type { AnalysisClaim, AnalysisRun, AnalysisEvidence } from '@repo-atlas/wiki';
import type { CallParams } from '../repo-atlas-app.tsx';

type ProjectUnderstandingProps = {
  readonly onEvidence: (params: { readonly evidence: AnalysisEvidence }) => void;
  readonly root: string;
  readonly disabled: boolean;
  readonly call: (params: CallParams) => Promise<unknown>;
};
const statusSchema = z.object({
  run: analysisRunSchema.nullable(),
  records: z.array(
    z.object({ id: z.string(), createdAt: z.string(), status: z.string() }),
  ),
});
const stageNames = {
  identify: '初步识别',
  modules: '模块梳理',
  flows: '流程追踪',
  investigate: '定向补读',
  synthesize: '整理结论',
};
const statusNames = {
  running: '分析中',
  completed: '已完成',
  partial: '部分完成',
  failed: '失败',
  cancelled: '已取消',
  interrupted: '已中断',
};
type ClaimsProps = {
  readonly claims: readonly AnalysisClaim[];
  readonly run: AnalysisRun;
  readonly onEvidence: (params: { readonly id: string }) => void;
};

/** 事实与推断分别标注；变化来源使相应结论显式进入待确认状态。 */
function Claims(props: ClaimsProps) {
  return (
    <ul className="understanding-claims">
      {props.claims.map((claim, index) => {
        const stale = claim.evidence.some((id) =>
          props.run.evidence.some(
            (item) =>
              item.id === id &&
              (item.needsConfirmation || props.run.changedPaths.includes(item.path)),
          ),
        );
        return (
          <li key={index}>
            <span className="secondary">
              {claim.kind === 'inference' ? '分析推断' : '源码事实'}
              {stale ? ' · 需重新确认' : ''}
            </span>
            <p>{claim.text}</p>
            <div className="understanding-evidence-links">
              {claim.evidence.map((id) => {
                const source = props.run.evidence.find((item) => item.id === id);
                return source ? (
                  <button key={id} type="button" onClick={() => props.onEvidence({ id })}>
                    {source.path}:L{source.startLine}–{source.endLine}
                  </button>
                ) : (
                  <span key={id}>证据缺失</span>
                );
              })}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** 按根目录查看独立分析历史，轮询只读状态；关闭页面不取消后台分析。 */
export function ProjectUnderstandingPanel(props: ProjectUnderstandingProps) {
  const [run, setRun] = useState<AnalysisRun | null>(null);
  const [records, setRecords] = useState<z.infer<typeof statusSchema>['records']>([]);
  const [selected, setSelected] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(false);
  const generation = useRef(0);
  const call = props.call;
  const root = props.root;
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const current = ++generation.current;
    setLoading(true);
    /** 失败显示明确错误，不以空结果覆盖已保存的分析。 */
    async function load(): Promise<void> {
      try {
        const result = statusSchema.parse(
          await call({
            name: 'understanding_status',
            args: { root, ...(selected ? { id: selected } : {}) },
          }),
        );
        if (disposed || generation.current !== current) return;
        setRun(result.run);
        setRecords(result.records);
        setError(null);
        setLoading(false);
        if (result.run?.status === 'running') timer = setTimeout(() => void load(), 2000);
      } catch (error) {
        if (!disposed && generation.current === current) {
          setError(error instanceof Error ? error.message : '读取分析失败。');
          setLoading(false);
        }
      }
    }
    void load();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [call, root, selected, refresh]);

  /** 用户明确点击后启动或取消；运行参数沿用已保存的项目设置。 */
  async function action(params: { readonly cancel: boolean }): Promise<void> {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    generation.current++;
    try {
      const value = z.object({ run: analysisRunSchema }).parse(
        await call({
          name: params.cancel ? 'understanding_cancel' : 'understanding_start',
          args: { root, ...(params.cancel && run ? { id: run.id } : {}) },
        }),
      );
      setRun(value.run);
      setSelected(value.run.id);
      setRefresh((value) => value + 1);
    } catch (error) {
      setError(error instanceof Error ? error.message : '分析操作失败。');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  /** 使用与 Wiki 小节来源相同的快照侧边框。 */
  const onEvidence = (params: { readonly id: string }) => {
    const evidence = run?.evidence.find((item) => item.id === params.id);
    if (evidence)
      props.onEvidence({
        evidence: {
          ...evidence,
          needsConfirmation:
            evidence.needsConfirmation ||
            Boolean(run?.changedPaths.includes(evidence.path)),
        },
      });
  };
  return (
    <section className="understanding-panel" aria-label="项目理解">
      <div className="panel-heading">
        <h2>项目理解</h2>
        <div className="generation-actions">
          <button
            type="button"
            className="primary-button"
            disabled={props.disabled || busy || loading || run?.status === 'running'}
            onClick={() => void action({ cancel: false })}
          >
            {run ? '重新分析' : '开始分析'}
          </button>
          {run?.status === 'running' && (
            <button
              type="button"
              disabled={props.disabled || busy}
              onClick={() => void action({ cancel: true })}
            >
              取消分析
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => setRefresh((value) => value + 1)}
          >
            刷新状态
          </button>
        </div>
      </div>
      <p className="secondary">
        基于当前根目录按需读取源码，保存结论、证据和未知项。使用管理中已保存的模型与排除规则。
      </p>
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      {loading && <p role="status">正在读取分析记录…</p>}
      {records.length > 0 && (
        <label className="understanding-history">
          分析记录
          <select
            value={selected}
            onChange={(event) => {
              setSelected(event.target.value);
            }}
          >
            <option value="">最新记录</option>
            {records.map((item) => (
              <option value={item.id} key={item.id}>
                {new Date(item.createdAt).toLocaleString()} · {item.status}
              </option>
            ))}
          </select>
        </label>
      )}
      {!run && !loading && !error && <p>尚未分析此项目。</p>}
      {run && (
        <>
          <p role="status">
            {statusNames[run.status]} · {stageNames[run.stage]} · 已完成{' '}
            {run.completedStages.length} / 5 阶段 · 模型调用 {run.calls} /{' '}
            {run.config.maxCalls}
          </p>
          {run.error && (
            <p className="notice" role={run.status === 'failed' ? 'alert' : 'status'}>
              {run.error}
            </p>
          )}
          <details>
            <summary>源码基线与分析配置</summary>
            <p>{run.root}</p>
            <p>
              分支：{run.baseline.branch ?? '未知 / 分离头指针'} · 提交：
              {run.baseline.commit ?? '未知'} · 未提交修改：
              {run.baseline.dirty === null ? '未知' : run.baseline.dirty ? '有' : '无'}
            </p>
            {run.baseline.gitError && <p>{run.baseline.gitError}</p>}
            <p>
              开始：{run.createdAt} · 最近保存：{run.updatedAt}
            </p>
            <pre>
              {JSON.stringify(
                {
                  config: run.config,
                  exclusions: run.baseline.exclusions,
                  changedPaths: run.changedPaths,
                },
                null,
                2,
              )}
            </pre>
          </details>
          <h3>项目概览</h3>
          <Claims claims={run.result.overview} run={run} onEvidence={onEvidence} />
          <h3>运行入口</h3>
          <Claims claims={run.result.runtime} run={run} onEvidence={onEvidence} />
          <h3>模块与接口 · {run.result.modules.length}</h3>
          {run.result.modules.map((item) => (
            <details key={item.id}>
              <summary>{item.name}</summary>
              <p className="secondary">{item.paths.join(' · ')}</p>
              <Claims
                claims={[item.responsibility, ...item.interfaces]}
                run={run}
                onEvidence={onEvidence}
              />
            </details>
          ))}
          <h3>模块关系</h3>
          {run.result.relations.map((item) => (
            <div key={item.id}>
              <p>
                {run.result.modules.find((module) => module.id === item.from)?.name ??
                  item.from}{' '}
                →{' '}
                {run.result.modules.find((module) => module.id === item.to)?.name ??
                  item.to}{' '}
                · {item.kind}
              </p>
              <Claims claims={[item.claim]} run={run} onEvidence={onEvidence} />
            </div>
          ))}
          <h3>核心流程 · {run.result.flows.length}</h3>
          {run.result.flows.map((item) => (
            <details key={item.id}>
              <summary>{item.name}</summary>
              <h4>触发点</h4>
              <Claims claims={[item.trigger]} run={run} onEvidence={onEvidence} />
              <h4>关键步骤</h4>
              <Claims claims={item.steps} run={run} onEvidence={onEvidence} />
              <h4>结果</h4>
              <Claims claims={item.outcomes} run={run} onEvidence={onEvidence} />
              <h4>异常路径</h4>
              <Claims claims={item.exceptions} run={run} onEvidence={onEvidence} />
            </details>
          ))}
          <h3>工程约定</h3>
          <Claims claims={run.result.conventions} run={run} onEvidence={onEvidence} />
          <h3>未知项 · {run.result.unknowns.length}</h3>
          {run.result.unknowns.map((item) => (
            <div key={item.id}>
              <strong>{item.question}</strong>
              <p>{item.reason}</p>
              <p className="secondary">
                后续读取：{item.nextReads.join(' · ') || '待确定'}
              </p>
            </div>
          ))}
          <details>
            <summary>检索记录 · {run.events.length}</summary>
            <ul>
              {run.events.map((item, index) => (
                <li key={index}>
                  {stageNames[item.stage]} · {item.operation} · {item.status}
                  {item.truncated ? ' · 结果截断' : ''}
                  <pre>{item.message}</pre>
                </li>
              ))}
            </ul>
          </details>
          <details>
            <summary>已读取证据 · {run.evidence.length}</summary>
            {run.evidence.map((item) => (
              <p key={item.id}>
                <button type="button" onClick={() => onEvidence({ id: item.id })}>
                  {item.path}:L{item.startLine}–{item.endLine}
                </button>
                {item.truncated ? ' · 片段' : ''}
                {item.needsConfirmation || run.changedPaths.includes(item.path)
                  ? ' · 需重新确认'
                  : ''}
              </p>
            ))}
          </details>
        </>
      )}
    </section>
  );
}
