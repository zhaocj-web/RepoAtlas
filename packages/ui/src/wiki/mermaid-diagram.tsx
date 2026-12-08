import { useEffect, useId, useState } from 'react';

type MermaidDiagramProps = { readonly source: string };

/** 在效果阶段以严格安全模式渲染图；语法错误时保留原文便于排查。 */
export function MermaidDiagram(props: MermaidDiagramProps) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let disposed = false;
    setSvg(null);
    setFailed(false);
    /** Mermaid 在独立容器生成 SVG，严格模式清洗不可信图文本。 */
    async function render(): Promise<void> {
      try {
        const module = await import('mermaid');
        module.default.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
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
  }, [props.source, id]);
  if (failed)
    return (
      <span role="status">
        图表语法无法渲染：<code>{props.source}</code>
      </span>
    );
  if (!svg) return <span role="status">正在绘制图表…</span>;
  return (
    <span
      className="mermaid-diagram"
      role="img"
      aria-label="Wiki 关系图"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
