import React from 'react';

interface LogoMarkProps {
  className?: string;
  size?: number;
}

export const LogoMark: React.FC<LogoMarkProps> = ({ className = '', size = 40 }) => {
  return (
    <div
      style={{ width: size, height: size }}
      className={`rounded-full overflow-hidden border-2 border-[#C8A56A] shadow-sm bg-[#171719] flex items-center justify-center shrink-0 ${className}`}
      title="BLACK DOG'S — Owners Diary"
    >
      <svg
        style={{ width: size * 0.55, height: size * 0.55 }}
        className="text-[#C8A56A]"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
          d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
        />
      </svg>
    </div>
  );
};
