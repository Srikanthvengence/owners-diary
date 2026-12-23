import React from 'react';
import { LogoMark } from './LogoMark';

interface LogoFullProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  layout?: 'row' | 'col';
}

export const LogoFull: React.FC<LogoFullProps> = ({
  className = '',
  size = 'md',
  layout = 'row',
}) => {
  const markSize = size === 'sm' ? 36 : size === 'lg' ? 56 : 44;

  if (layout === 'col') {
    return (
      <div className={`flex flex-col items-center text-center ${className}`}>
        <LogoMark size={markSize} className="mb-2" />
        <h2 className="font-bold text-xs tracking-[0.2em] text-[#C8A56A] uppercase">
          BLACK DOG&apos;S
        </h2>
        <span className="font-bold text-base text-[#171719] dark:text-[#F5F0E6]">
          Owners Diary
        </span>
        <p className="text-[10px] text-gray-500 dark:text-gray-400 italic mt-0.5">
          True to Reality. Loyal to Your Finances.
        </p>
      </div>
    );
  }

  return (
    <div className={`flex items-center space-x-3 ${className}`}>
      <LogoMark size={markSize} />
      <div className="flex flex-col">
        <span className="font-bold text-[10px] tracking-[0.18em] text-[#C8A56A] uppercase leading-tight">
          BLACK DOG&apos;S
        </span>
        <span className="font-bold text-sm text-[#171719] dark:text-[#F5F0E6] leading-tight">
          Owners Diary
        </span>
        <span className="text-[9px] text-gray-500 dark:text-gray-400 italic leading-tight">
          True to Reality. Loyal to Your Finances.
        </span>
      </div>
    </div>
  );
};
