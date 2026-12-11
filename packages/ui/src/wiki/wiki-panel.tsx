import { useId, useState } from 'react';
import type { WikiPanelProps } from './types.ts';
import { WikiManagement } from './wiki-management.tsx';
import { WikiReader } from './wiki-reader.tsx';
import { AtlasIcon } from '../atlas-icon.tsx';
export type { WikiAction, WikiPanelProps } from './types.ts';

/** 展示已保存的 Wiki 和知识卡片，管理弹窗由宿主承载。 */
export function WikiPanel(props: WikiPanelProps) {
  const [manageOpen, setManageOpen] = useState(false);
  const managementId = useId();
  const [selected, setSelected] = useState('');
  const name = props.project.root.split('/').filter(Boolean).at(-1) ?? '项目';
  const notices = (
    <>
      {props.error && (
        <p role="alert" className="notice app-notice">
          {props.error}
        </p>
      )}
      {props.message && (
        <p role="status" className="notice app-notice">
          {props.message}
        </p>
      )}
    </>
  );
  return (
    <section className="wiki-panel" aria-label="项目 Wiki">
      <header className="wiki-project-header">
        <div className="project-identity">
          <button
            className="icon-button"
            type="button"
            aria-label="返回工作区"
            title="返回工作区"
            disabled={props.busy}
            onClick={props.onBack}
          >
            <AtlasIcon name="back" />
          </button>
          <strong title={props.project.root}>{name}</strong>
        </div>
        <button
          className="management-trigger"
          type="button"
          aria-label={props.dirty ? '管理，有未保存的设置' : '管理'}
          title="管理"
          aria-haspopup="dialog"
          aria-controls={managementId}
          onClick={() => setManageOpen(true)}
        >
          <AtlasIcon name="settings" />
          {props.dirty && (
            <>
              <span className="unsaved-dot" aria-hidden="true" />
              <span className="sr-only">有未保存的设置</span>
            </>
          )}
        </button>
      </header>
      {!manageOpen && notices}
      <div className="project-view">
        <WikiReader
          manifest={props.project.manifest}
          job={props.project.job}
          selected={selected}
          onSelect={(params) => setSelected(params.id)}
          onSource={props.onSource}
          onManage={() => setManageOpen(true)}
        />
      </div>
      {props.renderManagement({
        id: managementId,
        open: manageOpen,
        title: 'Wiki 管理',
        onClose: () => setManageOpen(false),
        footer: (
          <div className="management-save">
            <p
              className="management-feedback"
              role={props.error ? 'alert' : 'status'}
              data-error={Boolean(props.error)}
            >
              {props.error ||
                props.message ||
                (props.dirty ? '有未保存的修改，关闭后保留。' : '所有设置已保存。')}
            </p>
            <button
              type="button"
              className="primary-button"
              disabled={props.busy || !props.dirty}
              onClick={() => props.onAction({ action: 'save' })}
            >
              {props.busy ? '处理中…' : '保存修改'}
            </button>
          </div>
        ),
        children: (
          <WikiManagement
            project={props.project}
            settings={props.settings}
            loadModels={props.loadModels}
            busy={props.busy}
            cleanup={props.cleanup}
            onAction={props.onAction}
            onChange={props.onChange}
          />
        ),
      })}
    </section>
  );
}
