import React, { useCallback, useState } from 'react';

export function useCapsLockMonitor() {
  const [capsLockOn, setCapsLockOn] = useState(false);

  const handleKeyEvent = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (typeof e.getModifierState === 'function') {
        setCapsLockOn(e.getModifierState('CapsLock'));
      }
    },
    []
  );

  const handleBlur = useCallback(() => {
    setCapsLockOn(false);
  }, []);

  return {
    capsLockOn,
    capsLockHandlers: {
      onKeyDown: handleKeyEvent,
      onKeyUp: handleKeyEvent,
      onBlur: handleBlur,
    },
  };
}

interface CapsLockWarningBadgeProps {
  visible: boolean;
  className?: string;
}

export function CapsLockWarningBadge({
  visible,
  className = '',
}: CapsLockWarningBadgeProps) {
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-amber-300/90 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/50 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:text-amber-200 animate-dakbox-fade ${className}`}
    >
      <span>⚠️ Caps Lock is ON</span>
    </div>
  );
}
