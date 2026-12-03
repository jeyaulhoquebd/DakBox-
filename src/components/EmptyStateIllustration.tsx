import React from 'react';
import { MailboxNavFolder } from '../types/email';

export type EmptyIllustrationVariant = MailboxNavFolder | 'search';

interface EmptyStateIllustrationProps {
  variant: EmptyIllustrationVariant;
}

export const EmptyStateIllustration: React.FC<EmptyStateIllustrationProps> = ({
  variant,
}) => {
  if (variant === 'inbox') {
    return (
      <svg
        viewBox="0 0 180 140"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="h-32 w-40 mx-auto"
      >
        <defs>
          <linearGradient id="dakboxInboxAura" x1="20" y1="15" x2="160" y2="125" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#10B981" stopOpacity="0.16" />
          </linearGradient>
          <linearGradient id="dakboxEnvelopeFill" x1="42" y1="42" x2="138" y2="108" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#EFF6FF" />
            <stop offset="100%" stopColor="#DBEAFE" />
          </linearGradient>
        </defs>
        <ellipse cx="90" cy="74" rx="68" ry="50" fill="url(#dakboxInboxAura)" />
        <ellipse cx="90" cy="116" rx="46" ry="7" className="fill-slate-200/80 dark:fill-slate-800/80" />

        {/* Envelope base */}
        <rect
          x="42"
          y="46"
          width="96"
          height="62"
          rx="14"
          fill="url(#dakboxEnvelopeFill)"
          className="dark:fill-slate-800 stroke-blue-300 dark:stroke-blue-500/45"
          strokeWidth="2"
        />
        {/* Envelope flap lines */}
        <path
          d="M46 53L84.4 81.2C87.7 83.6 92.3 83.6 95.6 81.2L134 53"
          className="stroke-blue-400/80 dark:stroke-blue-400/60"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Verified check seal */}
        <circle
          cx="128"
          cy="44"
          r="15"
          className="fill-emerald-500 dark:fill-emerald-500"
        />
        <circle
          cx="128"
          cy="44"
          r="15"
          className="stroke-white dark:stroke-slate-900"
          strokeWidth="3"
        />
        <path
          d="M122 44.2L126 48.2L134.5 39.5"
          stroke="#FFFFFF"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Crisp sparkles */}
        <path
          d="M32 38L34.2 43.8L40 46L34.2 48.2L32 54L29.8 48.2L24 46L29.8 43.8L32 38Z"
          className="fill-amber-400"
        />
        <circle cx="152" cy="78" r="3.5" className="fill-blue-400/75" />
        <circle cx="34" cy="92" r="2.5" className="fill-emerald-400/80" />
      </svg>
    );
  }

  if (variant === 'starred') {
    return (
      <svg
        viewBox="0 0 180 140"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="h-32 w-40 mx-auto"
      >
        <circle cx="90" cy="70" r="52" className="fill-amber-100/70 dark:fill-amber-500/10" />
        <ellipse cx="90" cy="116" rx="42" ry="6.5" className="fill-slate-200/80 dark:fill-slate-800/80" />
        <rect
          x="45"
          y="42"
          width="90"
          height="62"
          rx="14"
          className="fill-white dark:fill-slate-800 stroke-amber-300/90 dark:stroke-amber-500/40"
          strokeWidth="2"
        />
        <path
          d="M90 50L95.5 61.1L107.8 62.9L98.9 71.5L101 83.7L90 77.9L79 83.7L81.1 71.5L72.2 62.9L84.5 61.1L90 50Z"
          className="fill-amber-300/85 dark:fill-amber-400/85 stroke-amber-500 dark:stroke-amber-300"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M142 33L143.8 37.8L148.6 39.6L143.8 41.4L142 46.2L140.2 41.4L135.4 39.6L140.2 37.8L142 33Z"
          className="fill-amber-400"
        />
        <circle cx="38" cy="52" r="3" className="fill-amber-400/70" />
      </svg>
    );
  }

  if (variant === 'trash') {
    return (
      <svg
        viewBox="0 0 180 140"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="h-32 w-40 mx-auto"
      >
        <circle cx="90" cy="70" r="52" className="fill-rose-100/60 dark:fill-rose-500/10" />
        <ellipse cx="90" cy="117" rx="40" ry="6" className="fill-slate-200/80 dark:fill-slate-800/80" />
        {/* Bin lid */}
        <path
          d="M54 44H126"
          className="stroke-slate-400 dark:stroke-slate-500"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M76 44V37C76 34.8 77.8 33 80 33H100C102.2 33 104 34.8 104 37V44"
          className="stroke-slate-400 dark:stroke-slate-500"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        {/* Bin body */}
        <path
          d="M60 46H120L114 102C113.4 107.1 109.1 111 104 111H76C70.9 111 66.6 107.1 66 102L60 46Z"
          className="fill-white dark:fill-slate-800 stroke-slate-300 dark:stroke-slate-600"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path
          d="M79 62V94M90 62V94M101 62V94"
          className="stroke-rose-300 dark:stroke-rose-400/60"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M138 35L140 40L145 42L140 44L138 49L136 44L131 42L136 40L138 35Z"
          className="fill-emerald-400"
        />
        <circle cx="41" cy="70" r="3" className="fill-rose-300 dark:fill-rose-500/60" />
      </svg>
    );
  }

  if (variant === 'search') {
    return (
      <svg
        viewBox="0 0 180 140"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="h-32 w-40 mx-auto"
      >
        <circle cx="90" cy="70" r="52" className="fill-slate-100 dark:fill-slate-800/70" />
        <rect
          x="42"
          y="38"
          width="82"
          height="58"
          rx="12"
          className="fill-white dark:fill-slate-800 stroke-slate-300 dark:stroke-slate-600"
          strokeWidth="2"
        />
        <path
          d="M55 56H92M55 69H82M55 82H74"
          className="stroke-slate-200 dark:stroke-slate-700"
          strokeWidth="3"
          strokeLinecap="round"
        />
        {/* Magnifying lens */}
        <circle
          cx="110"
          cy="76"
          r="21"
          className="fill-blue-50/90 dark:fill-slate-900/90 stroke-blue-500 dark:stroke-blue-400"
          strokeWidth="3"
        />
        <path
          d="M125 91L140 106"
          className="stroke-blue-600 dark:stroke-blue-400"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <path
          d="M104 70C106 67.5 110 66.5 113.5 67.5"
          className="stroke-blue-300 dark:stroke-blue-500/60"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (variant === 'vault') {
    return (
      <svg
        viewBox="0 0 180 140"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="h-32 w-40 mx-auto"
      >
        <circle cx="90" cy="70" r="52" className="fill-emerald-100/60 dark:fill-emerald-500/10" />
        <ellipse cx="90" cy="117" rx="42" ry="6" className="fill-slate-200/80 dark:fill-slate-800/80" />
        <path
          d="M90 30L128 45V71C128 92 111.7 107.7 90 114C68.3 107.7 52 92 52 71V45L90 30Z"
          className="fill-white dark:fill-slate-800 stroke-emerald-500 dark:stroke-emerald-400"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <rect
          x="74"
          y="67"
          width="32"
          height="24"
          rx="6"
          className="fill-emerald-100 dark:fill-emerald-500/20 stroke-emerald-600 dark:stroke-emerald-400"
          strokeWidth="2"
        />
        <path
          d="M81 67V60C81 55 85 51 90 51C95 51 99 55 99 60V67"
          className="stroke-emerald-600 dark:stroke-emerald-400"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="90" cy="78" r="2.8" className="fill-emerald-700 dark:fill-emerald-300" />
      </svg>
    );
  }

  // sent
  return (
    <svg
      viewBox="0 0 180 140"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="h-32 w-40 mx-auto"
    >
      <circle cx="90" cy="70" r="52" className="fill-blue-100/60 dark:fill-blue-500/10" />
      <path
        d="M36 96C52 86 62 78 72 68"
        className="stroke-blue-300 dark:stroke-blue-500/45"
        strokeWidth="2.2"
        strokeDasharray="4 4"
        strokeLinecap="round"
      />
      <path
        d="M52 72L134 40L106 104L88 82L52 72Z"
        className="fill-white dark:fill-slate-800 stroke-blue-500 dark:stroke-blue-400"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M134 40L88 82"
        className="stroke-blue-400 dark:stroke-blue-400/70"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="144" cy="78" r="3" className="fill-blue-400/75" />
    </svg>
  );
};
