import { useEffect, useRef } from 'react';

export type SourceSnapshot = {
  readonly title: string;
  readonly text: string;
  readonly hash: string;
  readonly needsConfirmation: boolean;
};
type SourcePanelProps = {
  readonly source: SourceSnapshot;
  readonly onClose: () => void;
};

/** Wiki 小节来源和项目理解证据共用同一个源码快照侧边框。 */
export function SourcePanel(props: SourcePanelProps) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const trigger = document.activeElement;
    panel.current?.focus();
    return () => {
      if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true });
    };
  }, []);
  return (
    <section
      ref={panel}
      className="source-panel"
      aria-label="源码引用快照"
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === 'Escape') props.onClose();
      }}
    >
      <div className="panel-heading">
        <h2>{props.source.title}</h2>
        <button type="button" onClick={props.onClose}>
          关闭引用
        </button>
      </div>
      <p className="source-fingerprint">保存时快照 · SHA-256：{props.source.hash}</p>
      {props.source.needsConfirmation && (
        <p role="status">源码已变化，相关结论需重新确认。</p>
      )}
      <pre>{props.source.text}</pre>
    </section>
  );
}
