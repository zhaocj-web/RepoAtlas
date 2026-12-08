import { useEffect, useRef, useState } from 'react';
import { Modal } from './components/modal/modal.tsx';
import type { App } from '@modelcontextprotocol/ext-apps';
import { z } from 'zod';
import { projectSchema, modelSchema, settingsSchema } from '@repo-atlas/wiki';
import type { WikiProject, WikiSettings, WikiModel } from '@repo-atlas/wiki';
import { WorkspacePanel, WikiPanel } from '@repo-atlas/ui';
import type { WorkspacePanelState, WikiAction } from '@repo-atlas/ui';

type RepoAtlasAppProps = {
  readonly app: App;
  readonly state: WorkspacePanelState;
  readonly connected: boolean;
  readonly onRefresh: () => void;
};
type ChangeParams = { readonly settings: WikiSettings; readonly immediate?: boolean };
type ActionParams = { readonly action: WikiAction };
type CallParams = { readonly name: string; readonly args: Record<string, unknown> };
type SourceParams = {
  readonly jobId?: string;
  readonly path: string;
  readonly startLine: number;
  readonly endLine: number;
};
const cleanupSchema = z.object({
  files: z.array(z.string()),
  bytes: z.number(),
  token: z.string(),
  deleted: z.boolean().optional(),
});

/** 宿主适配组件：集中处理工具通信、轮询和请求过期，展示组件不接触宿主。 */
export function RepoAtlasApp(props: RepoAtlasAppProps) {
  const [root, setRoot] = useState('');
  const [project, setProject] = useState<WikiProject | null>(null);
  const [settings, setSettings] = useState<WikiSettings | null>(null);
  const [models, setModels] = useState<readonly WikiModel[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [source, setSource] = useState<{
    readonly title: string;
    readonly text: string;
  } | null>(null);
  const [cleanup, setCleanup] = useState<z.infer<typeof cleanupSchema> | null>(null);
  const activeRoot = useRef(root);
  const actionPending = useRef(false);
  const actionRevision = useRef(0);
  useEffect(() => {
    activeRoot.current = root;
  }, [root]);

  /** 解析 MCP 工具错误，避免把失败响应当成有效状态。 */
  async function call(params: CallParams): Promise<unknown> {
    const result = await props.app.callServerTool({
      name: params.name,
      arguments: params.args,
    });
    if (result.isError) {
      const failure = z.object({ error: z.string() }).safeParse(result.structuredContent);
      throw new Error(failure.success ? failure.data.error : '插件操作失败。');
    }
    return result.structuredContent;
  }

  useEffect(() => {
    if (!root || !props.connected) return;
    let disposed = false;
    let polling = false;
    setProject(null);
    setSettings(null);
    setError(null);
    setMessage(null);
    setCleanup(null);
    setSource(null);
    /** 首次读取配置，后续轮询只更新任务状态，保留用户未保存的编辑。 */
    async function load(params: { readonly initial: boolean }): Promise<void> {
      if (polling || actionPending.current) return;
      polling = true;
      const revision = actionRevision.current;
      try {
        const result = z
          .object({ project: projectSchema })
          .parse(await call({ name: 'wiki_status', args: { root } }));
        if (disposed || actionRevision.current !== revision) return;
        setProject(result.project);
        setSettings((current) =>
          params.initial ? result.project.settings : (current ?? result.project.settings),
        );
      } catch (error) {
        if (!disposed) {
          setError(error instanceof Error ? error.message : '读取 Wiki 失败。');
          if (params.initial) setProject(null);
        }
      } finally {
        polling = false;
      }
    }
    void load({ initial: true });
    void call({ name: 'wiki_models', args: {} })
      .then((value) => {
        if (!disposed)
          setModels(z.object({ models: z.array(modelSchema) }).parse(value).models);
      })
      .catch((error: unknown) => {
        if (!disposed)
          setError(error instanceof Error ? error.message : '读取模型失败。');
      });
    const timer = setInterval(() => {
      void load({ initial: false });
    }, 3000);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [root, props.connected]);

  /** 保存完整配置；空排除行在边界归一化，错误由服务端明确返回。 */
  async function save(params: ChangeParams): Promise<void> {
    const validated = settingsSchema.parse({
      ...params.settings,
      exclude: params.settings.exclude.map((rule) => rule.trim()).filter(Boolean),
    });
    const result = z
      .object({ project: projectSchema })
      .parse(await call({ name: 'wiki_settings', args: { root, settings: validated } }));
    if (activeRoot.current !== root) return;
    setProject(result.project);
    setSettings(result.project.settings);
    setMessage('配置已保存，下次新任务生效。');
  }

  /** 自动化开关立即保存；其他字段可一并审阅后提交。 */
  function change(params: ChangeParams): void {
    setSettings(params.settings);
    if (!params.immediate) return;
    actionPending.current = true;
    actionRevision.current += 1;
    setBusy(true);
    setError(null);
    void save(params)
      .catch((error: unknown) => {
        setError(error instanceof Error ? error.message : '保存失败。');
      })
      .finally(() => {
        actionPending.current = false;
        setBusy(false);
      });
  }

  /** 所有有副作用操作由用户按钮触发；清理使用预览令牌限定范围。 */
  async function action(params: ActionParams): Promise<void> {
    if (!settings || actionPending.current) return;
    actionPending.current = true;
    actionRevision.current += 1;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      if (params.action === 'save') await save({ settings });
      else if (params.action === 'refreshModels')
        setModels(
          z
            .object({ models: z.array(modelSchema) })
            .parse(await call({ name: 'wiki_models', args: {} })).models,
        );
      else if (params.action === 'cleanupPreview' || params.action === 'cleanup') {
        const result = cleanupSchema.parse(
          await call({
            name: 'wiki_cleanup',
            args: {
              root,
              ...(params.action === 'cleanup' && cleanup
                ? { previewToken: cleanup.token }
                : {}),
            },
          }),
        );
        setCleanup(result.deleted ? null : result);
        if (result.deleted) setMessage(`已清理 ${result.files.length} 个旧版本。`);
      } else if (params.action === 'export')
        setMessage(
          z
            .object({ message: z.string() })
            .parse(await call({ name: 'wiki_export', args: { root } })).message,
        );
      else {
        const control = params.action === 'pause' || params.action === 'cancel';
        const result = z.object({ project: projectSchema }).parse(
          await call({
            name: control ? 'wiki_control' : 'wiki_generate',
            args: {
              root,
              ...(control ? { action: params.action } : { mode: params.action }),
            },
          }),
        );
        setProject(result.project);
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Wiki 操作失败。');
    } finally {
      actionPending.current = false;
      setBusy(false);
    }
  }

  /** 引用打开生成时快照，绝不使用浏览器路径读取任意文件。 */
  async function openSource(params: SourceParams): Promise<void> {
    try {
      const result = z
        .object({ path: z.string(), startLine: z.number(), text: z.string() })
        .parse(await call({ name: 'wiki_source', args: { root, ...params } }));
      if (activeRoot.current === root)
        setSource({
          title: `${result.path}:L${result.startLine}`,
          text: result.text
            .split('\n')
            .map((line, index) => `${result.startLine + index}  ${line}`)
            .join('\n'),
        });
    } catch (error) {
      setError(error instanceof Error ? error.message : '引用读取失败。');
    }
  }

  if (!root)
    return (
      <WorkspacePanel
        state={props.state}
        canRefresh={props.connected}
        onRefresh={props.onRefresh}
        onOpenWiki={(params) => {
          activeRoot.current = params.root;
          setProject(null);
          setSettings(null);
          setRoot(params.root);
        }}
      />
    );
  return (
    <main className="atlas-app">
      {!project || !settings ? (
        <p role={error ? 'alert' : 'status'} className="notice">
          {error ?? '正在读取 Wiki…'}
          {error && (
            <button
              type="button"
              onClick={() => {
                activeRoot.current = '';
                setRoot('');
              }}
            >
              返回工作区
            </button>
          )}
        </p>
      ) : (
        <WikiPanel
          key={root}
          renderManagement={(params) => (
            <Modal
              id={params.id}
              open={params.open}
              title={params.title}
              footer={params.footer}
              onClose={params.onClose}
            >
              {params.children}
            </Modal>
          )}
          onBack={() => {
            activeRoot.current = '';
            setRoot('');
          }}
          project={project}
          settings={settings}
          models={models}
          busy={busy || !props.connected}
          dirty={JSON.stringify(settings) !== JSON.stringify(project.settings)}
          message={message}
          error={error}
          cleanup={cleanup ? { count: cleanup.files.length, bytes: cleanup.bytes } : null}
          onAction={(params) => {
            void action(params);
          }}
          onChange={change}
          onSource={(params) => {
            void openSource(params);
          }}
        />
      )}
      {source && (
        <section className="source-panel" aria-label="源码引用快照">
          <div className="panel-heading">
            <h2>{source.title}</h2>
            <button type="button" onClick={() => setSource(null)}>
              关闭引用
            </button>
          </div>
          <pre>{source.text}</pre>
        </section>
      )}
    </main>
  );
}
