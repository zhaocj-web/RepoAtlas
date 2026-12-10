import { useEffect, useId, useState, useSyncExternalStore } from 'react';

type MermaidDiagramProps = { readonly source: string };

/** 优先跟随宿主主题，缺省时跟随系统主题。 */
function diagramTheme(): 'dark' | 'neutral' {
  const theme = document.documentElement.dataset.theme;
  return theme === 'dark' ||
    (!theme && matchMedia('(prefers-color-scheme: dark)').matches)
    ? 'dark'
    : 'neutral';
}

/** 只在文档主题或系统主题变化时重新绘图。 */
function observeTheme(onChange: () => void): () => void {
  const media = matchMedia('(prefers-color-scheme: dark)');
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  media.addEventListener('change', onChange);
  return () => {
    observer.disconnect();
    media.removeEventListener('change', onChange);
  };
}

/** 在效果阶段以严格安全模式渲染图；语法错误时保留原文便于排查。 */
export function MermaidDiagram(props: MermaidDiagramProps) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const theme = useSyncExternalStore(observeTheme, diagramTheme);
  useEffect(() => {
    let disposed = false;
    setSvg(null);
    setFailed(false);
    /** Mermaid 在独立容器生成 SVG，严格模式清洗不可信图文本。 */
    async function render(): Promise<void> {
      try {
        const module = await import('mermaid');
        module.default.initialize({
          theme,
          startOnLoad: false,
          securityLevel: 'strict',
          // SVG 文本按图表尺寸布局，避免嵌入的 HTML 标签被宿主页面裁切。
          htmlLabels: false,
          suppressErrorRendering: true,
          maxTextSize: 30000,
        });
        const result = await module.default.render(`wiki-diagram-${id}`, props.source);
        if (!disposed) setSvg(result.svg);
      } catch {
        if (!disposed) setFailed(true);
      }
    }
    void render();
    return () => {
      disposed = true;
    };
  }, [props.source, id, theme]);
  if (failed)
    return (
      <span role="status">
        图表语法无法渲染：<code>{props.source}</code>
      </span>
    );
  if (!svg) return <span role="status">正在绘制图表…</span>;
  return (
    <>
      <div className="diagram-tools">
        <button type="button" onClick={() => setExpanded(!expanded)}>
          {expanded ? '适应宽度' : '放大图表'}
        </button>
      </div>
      <div className="diagram-scroll" tabIndex={0} role="region" aria-label="图表预览">
        <div
          className="mermaid-diagram"
          data-expanded={expanded}
          role="img"
          aria-label="Wiki 关系图"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      </div>
    </>
  );
}
