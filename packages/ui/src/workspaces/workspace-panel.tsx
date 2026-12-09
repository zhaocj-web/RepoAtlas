import { useState } from 'react';
import type { Workspace, WorkspaceReadResult } from '@repo-atlas/core';
import { AtlasIcon } from '../atlas-icon.tsx';

export type WorkspacePanelState =
  | { readonly status: 'loading' }
  | { readonly status: 'failed'; readonly message: string }
  | { readonly status: 'ready'; readonly result: WorkspaceReadResult };

export type WorkspacePanelProps = {
  readonly state: WorkspacePanelState;
  readonly host?: string | undefined;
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
        <span className="workspace-avatar" aria-hidden="true">
          {props.workspace.name.slice(0, 1).toUpperCase()}
        </span>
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
                <button
                  className="workspace-open"
                  type="button"
                  onClick={() => props.onOpenWiki?.({ root: path })}
                >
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
  const [view, setView] = useState<'cards' | 'list'>('cards');
  const result = props.state.status === 'ready' ? props.state.result : undefined;
  return (
    <main className="workspace-panel">
      <header className="workspace-toolbar">
        <div className="workspace-brand">
          <strong>RepoAtlas</strong>
          <span>项目知识库</span>
        </div>
        <button
          type="button"
          onClick={props.onRefresh}
          disabled={!props.canRefresh || props.state.status === 'loading'}
        >
          刷新列表
        </button>
      </header>
      <div className="workspace-content">
        <header className="workspace-page-heading">
          <div>
            <h1>工作区</h1>
            <p className="intro">选择一个本机项目，阅读或生成它的 Wiki。</p>
          </div>
          <div className="atlas-view-switch" role="group" aria-label="项目展示方式">
            <button
              type="button"
              aria-label="卡片"
              title="卡片"
              aria-pressed={view === 'cards'}
              onClick={() => setView('cards')}
            >
              <AtlasIcon name="cards" size={12} />
            </button>
            <button
              type="button"
              aria-label="列表"
              title="列表"
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
            >
              <AtlasIcon name="menu" size={12} />
            </button>
          </div>
        </header>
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
              <ul className="workspaces" data-view={view}>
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
        <p className="workspace-footnote">
          仅展示 {props.host ?? 'Codex'} 已登记的本机工作区，保留项目的全部根目录。
        </p>
      </div>
    </main>
  );
}
