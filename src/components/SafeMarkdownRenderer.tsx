import React from 'react';

interface SafeMarkdownRendererProps {
  text: string;
  className?: string;
}

function renderInlineMarkdown(
  input: string,
  keyPrefix: string,
  depth = 0
): React.ReactNode[] {
  if (!input) return [];
  if (depth > 4) return [input];

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let tokenIndex = 0;

  while (cursor < input.length) {
    // 1. Inline code: `code`
    if (input[cursor] === '`') {
      const closeIdx = input.indexOf('`', cursor + 1);
      if (closeIdx > cursor + 1) {
        const codeText = input.slice(cursor + 1, closeIdx);
        nodes.push(
          <code
            key={`${keyPrefix}-code-${tokenIndex++}`}
            className="rounded-md border border-slate-200/90 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/90 px-1.5 py-0.5 font-mono text-[0.875em] font-medium text-rose-700 dark:text-rose-300 break-words"
          >
            {codeText}
          </code>
        );
        cursor = closeIdx + 1;
        continue;
      }
    }

    // 2. Bold: **text**
    if (input.startsWith('**', cursor)) {
      const closeIdx = input.indexOf('**', cursor + 2);
      if (closeIdx > cursor + 2) {
        const inner = input.slice(cursor + 2, closeIdx);
        nodes.push(
          <strong
            key={`${keyPrefix}-bold-${tokenIndex++}`}
            className="font-semibold text-slate-900 dark:text-white"
          >
            {renderInlineMarkdown(inner, `${keyPrefix}-b${tokenIndex}`, depth + 1)}
          </strong>
        );
        cursor = closeIdx + 2;
        continue;
      }
    }

    // 3. Italic: *text* (avoid matching ** or empty **)
    if (input[cursor] === '*' && !input.startsWith('**', cursor)) {
      let searchFrom = cursor + 1;
      let closeIdx = -1;
      while (searchFrom < input.length) {
        const idx = input.indexOf('*', searchFrom);
        if (idx === -1) break;
        if (input[idx + 1] === '*') {
          searchFrom = idx + 2;
          continue;
        }
        closeIdx = idx;
        break;
      }
      if (closeIdx > cursor + 1) {
        const inner = input.slice(cursor + 1, closeIdx);
        if (inner.trim().length > 0) {
          nodes.push(
            <em key={`${keyPrefix}-em-${tokenIndex++}`} className="italic">
              {renderInlineMarkdown(inner, `${keyPrefix}-i${tokenIndex}`, depth + 1)}
            </em>
          );
          cursor = closeIdx + 1;
          continue;
        }
      }
    }

    // Consume plain text until next potential formatting character (` or *)
    let nextSpecial = cursor + 1;
    while (
      nextSpecial < input.length &&
      input[nextSpecial] !== '`' &&
      input[nextSpecial] !== '*'
    ) {
      nextSpecial += 1;
    }
    const plainChunk = input.slice(cursor, nextSpecial);
    if (
      nodes.length > 0 &&
      typeof nodes[nodes.length - 1] === 'string'
    ) {
      nodes[nodes.length - 1] = `${nodes[nodes.length - 1]}${plainChunk}`;
    } else {
      nodes.push(plainChunk);
    }
    cursor = nextSpecial;
  }

  return nodes;
}

function renderLinesWithBreaks(
  lines: string[],
  keyPrefix: string
): React.ReactNode {
  return lines.map((line, idx) => (
    <React.Fragment key={`${keyPrefix}-line-${idx}`}>
      {idx > 0 && <br />}
      {renderInlineMarkdown(line, `${keyPrefix}-l${idx}`)}
    </React.Fragment>
  ));
}

export function SafeMarkdownRenderer({
  text,
  className = '',
}: SafeMarkdownRendererProps) {
  const normalized = (text || '').replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');

  type Block =
    | { type: 'paragraph'; lines: string[] }
    | { type: 'list'; items: string[] }
    | { type: 'blockquote'; lines: string[] };

  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines between blocks
    if (line.trim() === '') {
      i += 1;
      continue;
    }

    // Blockquote (> text)
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    // Bullet list (- item or * item)
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'list', items });
      continue;
    }

    // Paragraph (stop at blank line, quote, or list item)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push({ type: 'paragraph', lines: paraLines });
  }

  if (blocks.length === 0) {
    return null;
  }

  return (
    <div className={`space-y-3 break-words ${className}`}>
      {blocks.map((block, blockIdx) => {
        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={`bq-${blockIdx}`}
              className="rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-800/45 px-4 py-2.5 text-[14.5px] leading-relaxed text-slate-700 dark:text-slate-300 italic"
            >
              {renderLinesWithBreaks(block.lines, `bq-${blockIdx}`)}
            </blockquote>
          );
        }

        if (block.type === 'list') {
          return (
            <ul
              key={`ul-${blockIdx}`}
              className="list-disc pl-5 space-y-1.5 text-[15px] leading-7"
            >
              {block.items.map((item, itemIdx) => (
                <li key={`li-${blockIdx}-${itemIdx}`} className="pl-0.5">
                  {renderInlineMarkdown(item, `ul-${blockIdx}-${itemIdx}`)}
                </li>
              ))}
            </ul>
          );
        }

        return (
          <p key={`p-${blockIdx}`} className="text-[15px] leading-7">
            {renderLinesWithBreaks(block.lines, `p-${blockIdx}`)}
          </p>
        );
      })}
    </div>
  );
}
