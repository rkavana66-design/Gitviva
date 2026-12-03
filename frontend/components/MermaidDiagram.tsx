"use client";

import { useEffect, useId, useState } from "react";

export default function MermaidDiagram({ code }: { code: string }) {
  const id = `mmd-${useId().replace(/:/g, "")}`;
  const [svg, setSvg] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setSvg("");
    setFailed(false);
    (async () => {
      try {
        const mermaid = (await import("mermaid")).default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "base",
          themeVariables: {
            background: "transparent", primaryColor: "#18181b", primaryTextColor: "#e4e4e7",
            primaryBorderColor: "#3f3f46", lineColor: "#71717a", secondaryColor: "#27272a",
            tertiaryColor: "#09090b", clusterBkg: "#0f0f12", clusterBorder: "#27272a",
            fontFamily: "ui-sans-serif, system-ui, sans-serif",
          },
        });
        const { svg: rendered } = await mermaid.render(id, code);
        if (!cancelled) setSvg(rendered);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code, id]);

  if (failed) {
    return (
      <div>
        <p className="mb-2 text-xs text-amber-300">The diagram could not be rendered. Raw Mermaid source:</p>
        <pre className="overflow-auto rounded-lg bg-black/40 p-3 font-mono text-xs text-zinc-300">{code}</pre>
      </div>
    );
  }
  if (!svg) return <div className="skeleton h-48 rounded-xl bg-white/5" aria-label="Rendering diagram" />;
  return <div className="overflow-x-auto [&_svg]:mx-auto [&_svg]:h-auto" dangerouslySetInnerHTML={{ __html: svg }} />;
}
