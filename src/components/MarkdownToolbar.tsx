import React from 'react';
import { Bold, Code, Italic, List, Quote } from 'lucide-react';
import { MarkdownFormatAction } from '../utils/markdown';

interface MarkdownToolbarProps {
  disabled?: boolean;
  compact?: boolean;
  onFormat: (action: MarkdownFormatAction) => void;
}

const TOOLBAR_ITEMS: ReadonlyArray<{
  action: MarkdownFormatAction;
  label: string;
  hint: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    action: 'bold',
    label: 'Bold',
    hint: 'Bold (**text**)',
    Icon: Bold,
  },
  {
    action: 'italic',
    label: 'Italic',
    hint: 'Italic (*text*)',
    Icon: Italic,
  },
  {
    action: 'code',
    label: 'Code',
    hint: 'Inline Code (`code`)',
    Icon: Code,
  },
  {
    action: 'bullet',
    label: 'Bullet list',
    hint: 'Bullet List (- item)',
    Icon: List,
  },
  {
    action: 'quote',
    label: 'Quote',
    hint: 'Quote (> text)',
    Icon: Quote,
  },
];

export function MarkdownToolbar({
  disabled = false,
  compact = false,
  onFormat,
}: MarkdownToolbarProps) {
  return (
    <div
      role="toolbar"
      aria-label="Message formatting"
      className={`flex flex-wrap items-center justify-between gap-2 rounded-t-xl border border-b-0 border-slate-300 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/90 px-2.5 ${
        compact ? 'py-1.5' : 'py-2'
      }`}
    >
      <div className="flex flex-wrap items-center gap-1">
        {TOOLBAR_ITEMS.map(({ action, label, hint, Icon }) => (
          <button
            key={action}
            type="button"
            disabled={disabled}
            title={hint}
            aria-label={hint}
            onMouseDown={(e) => {
              // Keep textarea selection & focus intact
              e.preventDefault();
            }}
            onClick={() => onFormat(action)}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-transparent px-2 text-xs font-medium text-slate-600 dark:text-slate-300 transition-colors hover:border-slate-200 dark:hover:border-slate-700 hover:bg-white dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>

      <span className="hidden md:inline font-mono text-[10px] font-medium text-slate-400 dark:text-slate-500 whitespace-nowrap">
        Markdown
      </span>
    </div>
  );
}
