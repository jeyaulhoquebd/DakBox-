import React from 'react';
import { Check, Circle } from 'lucide-react';
import { evaluatePasswordStrength } from '../utils/dakboxAuth';

interface PasswordRequirementsChecklistProps {
  password: string;
  showStrengthBar?: boolean;
}

export function PasswordRequirementsChecklist({
  password,
  showStrengthBar = true,
}: PasswordRequirementsChecklistProps) {
  const strength = evaluatePasswordStrength(password);
  const { checks } = strength;

  const requirements = [
    { label: 'At least 8 characters', met: checks.minLength },
    { label: '1 uppercase letter (A-Z)', met: checks.hasUppercase },
    { label: '1 lowercase letter (a-z)', met: checks.hasLowercase },
    { label: '1 number (0-9)', met: checks.hasNumber },
  ];

  return (
    <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/75 p-3.5">
      {showStrengthBar && (
        <>
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-600">Password requirements</span>
            {password.length > 0 && (
              <span
                className={`font-semibold ${
                  strength.score === 3
                    ? 'text-emerald-700'
                    : strength.score === 2
                    ? 'text-amber-700'
                    : 'text-red-700'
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
                  ? 'bg-emerald-600'
                  : strength.score === 2
                  ? 'bg-amber-500'
                  : 'bg-red-500';
              return (
                <div
                  key={segment}
                  className={`h-1.5 rounded-full transition-colors ${
                    active ? barColor : 'bg-slate-200'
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
              item.met ? 'font-medium text-emerald-700' : 'text-slate-500'
            }`}
          >
            {item.met ? (
              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
            ) : (
              <Circle className="h-3 w-3 shrink-0 text-slate-300" />
            )}
            <span>{item.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
