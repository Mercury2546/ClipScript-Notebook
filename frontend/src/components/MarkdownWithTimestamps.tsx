"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Play } from "lucide-react";

type Props = {
  content: string;
  canSeek?: boolean;
  onSeek?: (seconds: number) => void;
};

function parseTimestampSec(ts: string): number {
  const parts = ts.split(":").map(Number);
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

/** Convert [MM:SS] or [01:42, 06:47] into markdown links #ts-MM:SS so ReactMarkdown renders interactive buttons. */
function injectTimestampLinks(md: string): string {
  return md.replace(/\[(\d{1,2}:\d{2}(?::\d{2})?(?:\s*,\s*\d{1,2}:\d{2}(?::\d{2})?)*)\](?!\()/g, (_, group: string) =>
    group
      .split(",")
      .map((ts) => ts.trim())
      .map((ts) => `[${ts}](#ts-${ts})`)
      .join(" ")
  );
}

export default function MarkdownWithTimestamps({ content, canSeek, onSeek }: Props) {
  const processed = injectTimestampLinks(content);

  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        a({ href, children, ...rest }) {
          if (href && href.startsWith("#ts-")) {
            const ts = href.slice(4);
            if (canSeek && onSeek) {
              return (
                <button
                  type="button"
                  onClick={() => onSeek(parseTimestampSec(ts))}
                  className="inline-flex items-center gap-1 mx-0.5 px-1.5 py-0.5 rounded-md bg-red-50 hover:bg-red-100 text-red-600 border border-red-200/80 font-mono text-[12px] font-semibold align-baseline transition-colors cursor-pointer"
                  title={`ข้ามวิดีโอไปที่ ${ts}`}
                >
                  <Play className="w-2.5 h-2.5 fill-red-600" />
                  {ts}
                </button>
              );
            }
            return (
              <span className="inline-block mx-0.5 px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-[12px] font-semibold">
                {ts}
              </span>
            );
          }
          return (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="text-red-600 underline hover:text-red-700"
              {...rest}
            >
              {children}
            </a>
          );
        },
        img({ src, alt, ...rest }) {
          return (
            <figure>
              <img src={src} alt={alt || ""} loading="lazy" {...rest} />
              {alt ? <figcaption>{alt}</figcaption> : null}
            </figure>
          );
        },
      }}
    >
      {processed}
    </ReactMarkdown>
  );
}
