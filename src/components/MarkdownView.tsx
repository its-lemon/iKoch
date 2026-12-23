import type { ReactNode } from "react";

function isSafeUrl(url: string): boolean {
  const trimmed = url.trim().toLowerCase();
  return trimmed.startsWith("https://") || trimmed.startsWith("http://");
}

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let i = 0;
  let key = 0;
  let buffer = "";

  const flush = () => {
    if (buffer) {
      nodes.push(buffer);
      buffer = "";
    }
  };

  while (i < text.length) {
    if (text.startsWith("**", i)) {
      const end = text.indexOf("**", i + 2);
      if (end > i + 2) {
        flush();
        nodes.push(
          <strong key={key++} className="font-semibold text-white">
            {renderInline(text.slice(i + 2, end))}
          </strong>
        );
        i = end + 2;
        continue;
      }
    }
    if (text[i] === "`") {
      const end = text.indexOf("`", i + 1);
      if (end > i + 1) {
        flush();
        nodes.push(
          <code
            key={key++}
            className="rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-[11px] text-amber-200"
          >
            {text.slice(i + 1, end)}
          </code>
        );
        i = end + 1;
        continue;
      }
    }
    if (text[i] === "[") {
      const labelEnd = text.indexOf("](", i + 1);
      if (labelEnd > i + 1) {
        const urlEnd = text.indexOf(")", labelEnd + 2);
        if (urlEnd > labelEnd + 2) {
          const label = text.slice(i + 1, labelEnd);
          const url = text.slice(labelEnd + 2, urlEnd);
          if (isSafeUrl(url)) {
            flush();
            nodes.push(
              <a
                key={key++}
                href={url}
                target="_blank"
                rel="noreferrer"
                className="text-[var(--accent-hover)] underline decoration-white/20 underline-offset-2 hover:text-white"
              >
                {renderInline(label)}
              </a>
            );
            i = urlEnd + 1;
            continue;
          }
        }
      }
    }
    buffer += text[i];
    i += 1;
  }
  flush();
  return nodes;
}

/**
 * Lightweight Markdown renderer for GitHub release notes (headings, lists, bold, inline
 * code, links and fenced code blocks). Avoids external dependencies and raw HTML injection.
 */
export function MarkdownView({ source }: { source: string }) {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim().startsWith("```")) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <pre
          key={key++}
          className="overflow-x-auto rounded-xl bg-black/45 p-3.5 font-mono text-[11px] leading-relaxed text-slate-200 ring-1 ring-white/[0.06]"
        >
          <code>{codeLines.join("\n")}</code>
        </pre>
      );
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      const content = renderInline(heading[2].trim());
      if (level <= 1) {
        blocks.push(
          <h2 key={key++} className="text-base font-bold text-white">
            {content}
          </h2>
        );
      } else if (level === 2) {
        blocks.push(
          <h3
            key={key++}
            className="border-b border-white/[0.08] pb-1.5 text-sm font-bold text-white"
          >
            {content}
          </h3>
        );
      } else {
        blocks.push(
          <h4 key={key++} className="text-xs font-bold text-slate-100">
            {content}
          </h4>
        );
      }
      i += 1;
      continue;
    }

    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      blocks.push(<hr key={key++} className="border-white/[0.08]" />);
      i += 1;
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items: ReactNode[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const text = lines[i].replace(/^\s*[-*]\s+/, "");
        items.push(
          <li key={key++} className="pl-1 marker:text-[var(--accent-hover)]">
            {renderInline(text)}
          </li>
        );
        i += 1;
      }
      blocks.push(
        <ul key={key++} className="list-disc space-y-1.5 pl-5 text-slate-300">
          {items}
        </ul>
      );
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items: ReactNode[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const text = lines[i].replace(/^\s*\d+\.\s+/, "");
        items.push(
          <li key={key++} className="pl-1 marker:text-[var(--accent-hover)]">
            {renderInline(text)}
          </li>
        );
        i += 1;
      }
      blocks.push(
        <ol key={key++} className="list-decimal space-y-1.5 pl-5 text-slate-300">
          {items}
        </ol>
      );
      continue;
    }

    if (line.trim() === "") {
      i += 1;
      continue;
    }

    const paragraph: string[] = [line.trim()];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,4})\s+/.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !lines[i].trim().startsWith("```") &&
      !/^\s*(-{3,}|\*{3,})\s*$/.test(lines[i])
    ) {
      paragraph.push(lines[i].trim());
      i += 1;
    }
    blocks.push(
      <p key={key++} className="text-xs leading-relaxed text-slate-300">
        {renderInline(paragraph.join(" "))}
      </p>
    );
  }

  return <div className="space-y-3">{blocks}</div>;
}
