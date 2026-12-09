import { createElement, useEffect, useState } from 'react';
import type { ComponentType } from 'react';
import type { ClientConnectionRpc } from '@deepseek-ai/dsh-client-connection/client';
import { AtlasIcon, Modal, RepoAtlasApp, parseResult } from '@repo-atlas/ui';
import type { CallParams, WorkspacePanelState } from '@repo-atlas/ui';
import styles from '@repo-atlas/ui/styles.css';
import wikiStyles from '@repo-atlas/ui/wiki.css';
import modalStyles from '@repo-atlas/ui/modal.css';

export const name = 'repo-atlas';
export const inject = ['slots', 'connection'];

type SlotDefinition =
  | { readonly name: 'main'; readonly key: string }
  | {
      readonly name: 'sidebar.panellist';
      readonly id: string;
      readonly order: number;
      readonly label: () => string;
    };
type ClientContext = {
  readonly get: (name: 'connection') => { readonly rpc: ClientConnectionRpc };
  readonly slots: {
    readonly inject: (name: SlotDefinition['name'], register: () => unknown) => unknown;
    readonly register: (definition: SlotDefinition, component: ComponentType) => unknown;
  };
};

const panel = 'repo-atlas';

/** 复用 RepoAtlas 图标与 DSH 自带的侧栏点击行为。 */
function SidebarIcon() {
  return <AtlasIcon name="book" />;
}

/** 将安装插件的工作区页面和图标挂到 DSH 的原生槽位。 */
export function apply(params: ClientContext): void {
  const connection = params.get('connection');

  /** 传输只使用 DSH 的已认证连接。 */
  async function call(params: CallParams): Promise<unknown> {
    const result = await connection.rpc.call(
      '/api',
      `repo-atlas.${params.name}`,
      params.args,
    );
    if (!result.ok) throw new Error(result.error.message);
    return result.value;
  }

  /** 管理工作区入口的首次加载与手动刷新，Wiki 交互由共享界面处理。 */
  function WorkspaceView() {
    const [state, setState] = useState<WorkspacePanelState>({ status: 'loading' });
    const [refresh, setRefresh] = useState(0);
    useEffect(() => {
      let disposed = false;

      /** 校验结构化结果，刷新失败时显示明确错误。 */
      async function load(): Promise<void> {
        setState({ status: 'loading' });
        try {
          const result = parseResult({
            value: await call({ name: 'list_workspaces', args: {} }),
          });
          if (disposed) return;
          setState(
            result
              ? { status: 'ready', result }
              : { status: 'failed', message: '无法识别 DSH 工作区数据，请重试。' },
          );
        } catch (error) {
          if (!disposed)
            setState({
              status: 'failed',
              message: error instanceof Error ? error.message : '无法读取 DSH 工作区。',
            });
        }
      }

      void load();
      return () => {
        disposed = true;
      };
    }, [refresh]);
    return (
      <div className="repo-atlas" style={{ height: '100%', minHeight: 0 }}>
        <style>{`${styles}\n${wikiStyles}\n${modalStyles}\n.repo-atlas { --atlas-height: 100%; }`}</style>
        <RepoAtlasApp
          host="DSH"
          referenceHint="启用后，DSH 当前工作区的对话可引用已核验知识卡片。"
          call={call}
          renderManagement={(params) => createElement(Modal, params)}
          state={state}
          connected
          onRefresh={() => setRefresh((value) => value + 1)}
        />
      </div>
    );
  }

  params.slots.inject('main', () =>
    params.slots.register({ name: 'main', key: panel }, WorkspaceView),
  );
  params.slots.inject('sidebar.panellist', () =>
    params.slots.register(
      { name: 'sidebar.panellist', id: panel, order: 6, label: () => 'RepoAtlas' },
      SidebarIcon,
    ),
  );
}
