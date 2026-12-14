import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { projectSchema, wikiModelSchema, wikiPreferencesSchema } from '@repo-atlas/wiki';
import type { WikiProject, WikiPreferences } from '@repo-atlas/wiki';
import { WorkspacePanel } from './workspaces/workspace-panel.tsx';
import type { WorkspacePanelState } from './workspaces/workspace-panel.tsx';
import { WikiPanel } from './wiki/wiki-panel.tsx';
import type { WikiAction, WikiPanelProps } from './wiki/types.ts';
import { SourcePanel } from './wiki/source-panel.tsx';
import type { SourceSnapshot } from './wiki/source-panel.tsx';

type RepoAtlasAppProps = {
  readonly call: (params: CallParams) => Promise<unknown>;
  readonly renderManagement: WikiPanelProps['renderManagement'];
  readonly host: string;
  readonly state: WorkspacePanelState;
  readonly connected: boolean;
  readonly onRefresh: () => void;
};
type ActionParams = { readonly action: WikiAction };
export type CallParams = {
  readonly name: string;
  readonly args: Record<string, unknown>;
};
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

/** 宿主适配组件：集中处理 Wiki 读取、偏好保存和来源查看，展示组件不接触宿主。 */
export function RepoAtlasApp(props: RepoAtlasAppProps) {
  const [root, setRoot] = useState('');
  const [project, setProject] = useState<WikiProject | null>(null);
  const [settings, setSettings] = useState<WikiPreferences | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [source, setSource] = useState<SourceSnapshot | null>(null);
  const [cleanup, setCleanup] = useState<z.infer<typeof cleanupSchema> | null>(null);
  const activeRoot = useRef(root);
  const actionPending = useRef(false);
  useEffect(() => {
    activeRoot.current = root;
  }, [root]);

  const call = props.call;

  /** 设置面板打开时按需读取宿主目录。 */
  const loadModels = useCallback(async () => {
    const result = z
      .object({ models: z.array(wikiModelSchema) })
      .parse(await call({ name: 'wiki_models', args: {} }));
    return result.models;
  }, [call]);

  useEffect(() => {
    if (!root || !props.connected) return;
    let disposed = false;
    setProject(null);
    setSettings(null);
    setError(null);
    setMessage(null);
    setCleanup(null);
    setSource(null);
    /** 进入项目时读取其已保存文档和阅读配置。 */
    async function load(): Promise<void> {
      try {
        const result = z
          .object({ project: projectSchema })
          .parse(await call({ name: 'wiki_status', args: { root } }));
        if (disposed) return;
        setProject(result.project);
        setSettings(wikiPreferencesSchema.parse(result.project.settings));
      } catch (error) {
        if (!disposed)
          setError(error instanceof Error ? error.message : '读取 Wiki 失败。');
      }
    }
    void load();
    return () => {
      disposed = true;
    };
  }, [root, props.connected, call]);

  /** 所有有副作用操作由用户按钮触发；清理使用预览令牌限定范围。 */
  async function action(params: ActionParams): Promise<void> {
    if (!settings || actionPending.current) return;
    actionPending.current = true;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      if (params.action === 'save') {
        const draft = wikiPreferencesSchema.parse({
          ...settings,
          exclude: settings.exclude.map((rule) => rule.trim()).filter(Boolean),
        });
        const saved = new Map(
          Object.entries(wikiPreferencesSchema.parse(project?.settings ?? {})),
        );
        const changed = Object.fromEntries(
          Object.entries(draft).filter(
            ([key, value]) => JSON.stringify(saved.get(key)) !== JSON.stringify(value),
          ),
        );
        const result = z.object({ project: projectSchema }).parse(
          await call({
            name: 'wiki_settings',
            args: { root, settings: changed },
          }),
        );
        if (activeRoot.current !== root) return;
        setProject(result.project);
        setSettings(wikiPreferencesSchema.parse(result.project.settings));
        setMessage('Wiki 设置已保存。');
      } else if (params.action === 'cleanupPreview' || params.action === 'cleanup') {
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
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Wiki 操作失败。');
    } finally {
      actionPending.current = false;
      setBusy(false);
    }
  }

  /** 引用从插件存储读取指定文档保存时的源码快照。 */
  async function openSource(params: SourceParams): Promise<void> {
    try {
      const result = z
        .object({
          path: z.string(),
          startLine: z.number(),
          text: z.string(),
          hash: z.string(),
        })
        .parse(await call({ name: 'wiki_source', args: { root, ...params } }));
      if (activeRoot.current === root)
        setSource({
          title: `${result.path}:L${result.startLine}`,
          hash: result.hash,
          needsConfirmation: false,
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
        host={props.host}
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
          call={call}
          onEvidence={(params) =>
            setSource({
              title: `${params.evidence.path}:L${params.evidence.startLine}–${params.evidence.endLine}`,
              hash: params.evidence.hash,
              needsConfirmation: params.evidence.needsConfirmation,
              text: params.evidence.text
                .split('\n')
                .map((line, index) => `${params.evidence.startLine + index}  ${line}`)
                .join('\n'),
            })
          }
          key={root}
          renderManagement={props.renderManagement}
          onBack={() => {
            activeRoot.current = '';
            setRoot('');
          }}
          project={project}
          settings={settings}
          loadModels={loadModels}
          busy={busy || !props.connected}
          dirty={
            JSON.stringify(settings) !==
            JSON.stringify(wikiPreferencesSchema.parse(project.settings))
          }
          message={message}
          error={error}
          cleanup={cleanup ? { count: cleanup.files.length, bytes: cleanup.bytes } : null}
          onAction={(params) => {
            void action(params);
          }}
          onChange={(params) => setSettings(params.settings)}
          onSource={(params) => {
            void openSource(params);
          }}
        />
      )}
      {source && <SourcePanel source={source} onClose={() => setSource(null)} />}
    </main>
  );
}
