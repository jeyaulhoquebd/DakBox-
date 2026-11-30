import { useState } from 'react';
import { Mail } from 'lucide-react';

interface DakBoxLogoProps {
  size?: 'sm' | 'md' | 'lg';
}

export function DakBoxLogo({ size = 'md' }: DakBoxLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const dimensions =
    size === 'sm'
      ? 'h-9 w-9 rounded-xl'
      : size === 'lg'
        ? 'h-14 w-14 rounded-2xl'
        : 'h-11 w-11 rounded-xl';

  if (imgFailed) {
    return (
      <div
        className={`${dimensions} flex shrink-0 items-center justify-center bg-gradient-to-br from-blue-600 to-sky-500 text-white shadow-sm`}
        aria-label="DakBox"
      >
        <Mail className={size === 'sm' ? 'h-5 w-5' : 'h-6 w-6'} />
      </div>
    );
  }

  return (
    <img
      src="/assets/aistudio/Glossy_DakBox_Mailbox_Icon_2a703ed0.png"
      alt="DakBox mailbox icon"
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`${dimensions} shrink-0 object-contain bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 p-0.5 shadow-sm`}
    />
  );
}
