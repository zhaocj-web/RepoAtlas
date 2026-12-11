import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import CloseIcon from './assets/close.svg?react';

export type ModalProps = {
  readonly id: string;
  readonly open: boolean;
  readonly title: string;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
  readonly onClose: () => void;
};

/** 插件内复用的受控弹窗：原生 dialog 管理模态焦点，关闭只通知调用方，不卸载内容。 */
export function Modal(props: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // 浏览器副作用集中在生命周期中；原生关闭会恢复打开前的焦点。
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (props.open) dialog.showModal();
    else dialog.close();
    return () => {
      dialog.close();
    };
  }, [props.open]);

  return (
    <dialog
      ref={dialogRef}
      id={props.id}
      className="atlas-modal"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        props.onClose();
      }}
    >
      <div className="atlas-modal-layout">
        <header className="atlas-modal-header">
          <h2 id={titleId}>{props.title}</h2>
          <button
            className="modal-close"
            type="button"
            onClick={props.onClose}
            aria-label="关闭弹窗"
            title="关闭"
          >
            <CloseIcon aria-hidden="true" />
          </button>
        </header>
        <div className="atlas-modal-body">{props.children}</div>
        {props.footer && <footer className="atlas-modal-footer">{props.footer}</footer>}
      </div>
    </dialog>
  );
}
