export type MarkdownFormatAction = 'bold' | 'italic' | 'code' | 'bullet' | 'quote';

export interface ApplyMarkdownResult {
  nextValue: string;
  nextSelectionStart: number;
  nextSelectionEnd: number;
  truncated: boolean;
}

export function applyMarkdownFormat(params: {
  value: string;
  selectionStart: number;
  selectionEnd: number;
  action: MarkdownFormatAction;
  maxLength?: number;
}): ApplyMarkdownResult {
  const { value, action, maxLength = 10000 } = params;
  const safeStart = Math.max(0, Math.min(params.selectionStart, value.length));
  const safeEnd = Math.max(safeStart, Math.min(params.selectionEnd, value.length));

  if (action === 'bold' || action === 'italic' || action === 'code') {
    const marker =
      action === 'bold' ? '**' : action === 'italic' ? '*' : '`';
    const placeholder =
      action === 'bold' ? 'bold text' : action === 'italic' ? 'italic text' : 'code';

    const selected = value.slice(safeStart, safeEnd);
    const hasSelection = safeEnd > safeStart;

    if (hasSelection) {
      // Toggle off if already wrapped directly by this marker
      const before = value.slice(0, safeStart);
      const after = value.slice(safeEnd);
      if (
        before.endsWith(marker) &&
        after.startsWith(marker) &&
        !(action === 'italic' && before.endsWith('**') && after.startsWith('**'))
      ) {
        const nextValue =
          before.slice(0, before.length - marker.length) +
          selected +
          after.slice(marker.length);
        const nextStart = safeStart - marker.length;
        return {
          nextValue,
          nextSelectionStart: nextStart,
          nextSelectionEnd: nextStart + selected.length,
          truncated: false,
        };
      }

      const wrapped = `${marker}${selected}${marker}`;
      const nextValue = before + wrapped + after;
      if (nextValue.length > maxLength) {
        return {
          nextValue: value,
          nextSelectionStart: safeStart,
          nextSelectionEnd: safeEnd,
          truncated: true,
        };
      }
      return {
        nextValue,
        nextSelectionStart: safeStart + marker.length,
        nextSelectionEnd: safeStart + marker.length + selected.length,
        truncated: false,
      };
    }

    const before = value.slice(0, safeStart);
    const after = value.slice(safeEnd);
    const inserted = `${marker}${placeholder}${marker}`;
    if (before.length + inserted.length + after.length <= maxLength) {
      return {
        nextValue: before + inserted + after,
        nextSelectionStart: safeStart + marker.length,
        nextSelectionEnd: safeStart + marker.length + placeholder.length,
        truncated: false,
      };
    }

    const emptyPair = `${marker}${marker}`;
    if (before.length + emptyPair.length + after.length <= maxLength) {
      return {
        nextValue: before + emptyPair + after,
        nextSelectionStart: safeStart + marker.length,
        nextSelectionEnd: safeStart + marker.length,
        truncated: false,
      };
    }

    return {
      nextValue: value,
      nextSelectionStart: safeStart,
      nextSelectionEnd: safeEnd,
      truncated: true,
    };
  }

  // Line-based formatting: bullet ('- ') or quote ('> ')
  const prefix = action === 'bullet' ? '- ' : '> ';
  const lineStart = value.lastIndexOf('\n', Math.max(0, safeStart - 1)) + 1;
  const rawLineEnd = value.indexOf('\n', safeEnd);
  const lineEnd = rawLineEnd === -1 ? value.length : rawLineEnd;

  const block = value.slice(lineStart, lineEnd);
  const lines = block.split('\n');

  const allPrefixed =
    lines.length > 0 && lines.every((line) => line.startsWith(prefix));

  const transformedLines = lines.map((line) => {
    if (allPrefixed) {
      return line.slice(prefix.length);
    }
    if (line.startsWith(prefix)) {
      return line;
    }
    return `${prefix}${line}`;
  });

  const nextBlock = transformedLines.join('\n');
  const nextValue =
    value.slice(0, lineStart) + nextBlock + value.slice(lineEnd);

  if (nextValue.length > maxLength) {
    return {
      nextValue: value,
      nextSelectionStart: safeStart,
      nextSelectionEnd: safeEnd,
      truncated: true,
    };
  }

  if (lines.length === 1 && safeStart === safeEnd) {
    const delta = allPrefixed ? -prefix.length : lines[0].startsWith(prefix) ? 0 : prefix.length;
    const nextCursor = Math.max(lineStart, safeStart + delta);
    return {
      nextValue,
      nextSelectionStart: nextCursor,
      nextSelectionEnd: nextCursor,
      truncated: false,
    };
  }

  return {
    nextValue,
    nextSelectionStart: lineStart,
    nextSelectionEnd: lineStart + nextBlock.length,
    truncated: false,
  };
}

export function stripMarkdownForPreview(text: string): string {
  if (!text) return '';
  return text
    .replace(/```[\s\S]*?```/g, (match) => match.replace(/```/g, ' '))
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1$2')
    .replace(/^\s*(?:[-*]|\d+\.|>)\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}
