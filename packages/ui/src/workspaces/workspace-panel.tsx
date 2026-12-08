import type { Workspace, WorkspaceReadResult } from '@repo-atlas/core';

export type WorkspacePanelState =
  | { readonly status: 'loading' }
  | { readonly status: 'failed'; readonly message: string }
  | { readonly status: 'ready'; readonly result: WorkspaceReadResult };

export type WorkspacePanelProps = {
  readonly state: WorkspacePanelState;
  readonly canRefresh: boolean;
  readonly onRefresh: () => void;
  readonly onOpenWiki?: (params: { readonly root: string }) => void;
};

type WorkspaceItemProps = {
  readonly workspace: Workspace;
  readonly onOpenWiki: WorkspacePanelProps['onOpenWiki'];
};

/** 展示单个项目及全部根目录，不推断或改变宿主的当前项目。 */
function WorkspaceItem(props: WorkspaceItemProps) {
  return (
    <li className="workspace">
      <div className="workspace-heading">
        <h2>{props.workspace.name}</h2>
        {props.workspace.isCurrent === true && <span className="badge">当前工作区</span>}
        <span className="root-count">{props.workspace.paths.length} 个根目录</span>
      </div>
      {props.workspace.paths.length === 0 ? (
        <p className="secondary">此项目未登记根目录</p>
      ) : (
        <ul className="paths">
          {props.workspace.paths.map((path, index) => (
            <li key={`${index}:${path}`}>
              <code>{path}</code>
              {props.onOpenWiki && (
                <button type="button" onClick={() => props.onOpenWiki?.({ root: path })}>
                  打开 Wiki
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** 共享只读工作区视图；宿主连接与刷新副作用由调用方负责。 */
export function WorkspacePanel(props: WorkspacePanelProps) {
  const result = props.state.status === 'ready' ? props.state.result : undefined;
  return (
    <main className="workspace-panel">
      <header className="panel-heading">
        <div>
          <p className="eyebrow">RepoAtlas</p>
          <h1>工作区</h1>
        </div>
        <button
          type="button"
          onClick={props.onRefresh}
          disabled={!props.canRefresh || props.state.status === 'loading'}
        >
          刷新列表
        </button>
      </header>
      <p className="intro">Codex 本机登记的项目与根目录，只读展示。</p>
      <section aria-label="工作区列表" aria-busy={props.state.status === 'loading'}>
        {props.state.status === 'loading' && (
          <p role="status" className="notice">
            正在读取工作区…
          </p>
        )}
        {props.state.status === 'failed' && (
          <p role="alert" className="notice">
            {props.state.message}
          </p>
        )}
        {result?.status === 'error' && (
          <div role="alert" className="notice">
            <h2>读取失败</h2>
            <p>{result.message}</p>
          </div>
        )}
        {result?.status === 'unsupported' && (
          <div role="status" className="notice">
            <h2>暂不支持当前数据源</h2>
            <p>{result.message}</p>
          </div>
        )}
        {result?.status === 'empty' && (
          <p role="status" className="notice">
            尚未登记工作区
          </p>
        )}
        {result?.status === 'success' && (
          <>
            <p role="status" className="summary">
              共 {result.workspaces.length} 个登记项目
            </p>
            <ul className="workspaces">
              {result.workspaces.map((workspace) => (
                <WorkspaceItem
                  key={workspace.id}
                  workspace={workspace}
                  onOpenWiki={props.onOpenWiki}
                />
              ))}
            </ul>
          </>
        )}
      </section>
    </main>
  );
}
