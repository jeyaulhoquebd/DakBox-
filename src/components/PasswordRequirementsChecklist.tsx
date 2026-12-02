import React from 'react';
import { AlertTriangle, Check, Circle } from 'lucide-react';
import {
  evaluatePasswordStrength,
  PasswordContext,
} from '../utils/dakboxAuth';

interface PasswordRequirementsChecklistProps {
  password: string;
  passwordContext?: PasswordContext;
  showStrengthBar?: boolean;
}

export function PasswordRequirementsChecklist({
  password,
  passwordContext,
  showStrengthBar = true,
}: PasswordRequirementsChecklistProps) {
  const strength = evaluatePasswordStrength(password, passwordContext);
  const { checks } = strength;

  const requirements = [
    { label: 'At least 8 characters', met: checks.minLength },
    { label: '1 uppercase letter (A-Z)', met: checks.hasUppercase },
    { label: '1 lowercase letter (a-z)', met: checks.hasLowercase },
    { label: '1 number (0-9)', met: checks.hasNumber },
    {
      label: 'Not a common password or your name/username',
      met: checks.notCommonOrPersonal,
      spanFull: true,
    },
  ];

  return (
    <div className="space-y-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-950/70 p-3.5">
      {showStrengthBar && (
        <>
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">
              Password requirements
            </span>
            {password.length > 0 && (
              <span
                className={`font-semibold ${
                  strength.score === 3
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : strength.score === 2
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-red-700 dark:text-red-400'
                }`}
              >
                {strength.label}
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {[1, 2, 3].map((segment) => {
              const active = strength.score >= segment;
              const barColor =
                strength.score === 3
                  ? 'bg-emerald-600 dark:bg-emerald-500'
                  : strength.score === 2
                  ? 'bg-amber-500'
                  : 'bg-red-500';
              return (
                <div
                  key={segment}
                  className={`h-1.5 rounded-full transition-colors ${
                    active ? barColor : 'bg-slate-200 dark:bg-slate-800'
                  }`}
                />
              );
            })}
          </div>
        </>
      )}

      <ul
        aria-label="Password policy checklist"
        className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1.5 pt-0.5 text-xs"
      >
        {requirements.map((item) => (
          <li
            key={item.label}
            className={`inline-flex items-center gap-1.5 transition-colors ${
              item.spanFull ? 'sm:col-span-2' : ''
            } ${
              item.met
                ? 'font-medium text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {item.met ? (
              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Circle className="h-3 w-3 shrink-0 text-slate-300 dark:text-slate-600" />
            )}
            <span>{item.label}</span>
          </li>
        ))}
      </ul>

      {strength.weakReason && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-800/70 bg-red-50/90 dark:bg-red-950/45 px-3 py-2 text-xs font-medium text-red-800 dark:text-red-200"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
          <span>{strength.weakReason}</span>
        </div>
      )}
    </div>
  );
}
