"use client";

import mermaid from "mermaid";
import { useEffect, useId, useRef, useState } from "react";

export default function MermaidView({ chart }: { chart: string }) {
  const id = useId().replace(/:/g, "");
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const match = chart.match(/```mermaid\s*([\s\S]*?)```/i);
    const code = (match ? match[1] : chart).trim();
    if (!code) return;

    (async () => {
      try {
        mermaid.initialize({ startOnLoad: false, theme: "neutral" });
        const { svg } = await mermaid.render(`mermaid_${id}`, code);
        if (active && containerRef.current) {
          containerRef.current.innerHTML = svg;
          setError("");
        }
      } catch (e) {
        if (active) setError(String(e));
      }
    })();

    return () => {
      active = false;
    };
  }, [chart, id]);

  if (error) {
    return (
      <pre className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700 overflow-x-auto border border-slate-200">
        {chart}
      </pre>
    );
  }
  return <div ref={containerRef} className="overflow-x-auto py-2 flex justify-center" />;
}
