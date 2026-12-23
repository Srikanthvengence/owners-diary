'use client';

import React from 'react';
import { Check, X, Circle, AlertCircle } from 'lucide-react';

interface TrackerItem {
  month: string | Date;
  monthLabel: string;
  statusMarker: 'PAID' | 'OVERDUE' | 'PARTIAL' | 'VACANT' | 'UNPAID' | 'EMPTY';
}

interface TwelveMonthTrackerProps {
  items: TrackerItem[];
  className?: string;
}

export const TwelveMonthTracker: React.FC<TwelveMonthTrackerProps> = ({
  items,
  className = '',
}) => {
  return (
    <div className={`mt-3 pt-3 border-t border-[#C8A56A]/10 ${className}`}>
      <div className="flex items-center justify-between mb-1.5 text-[10px] text-gray-500 dark:text-gray-400 font-medium">
        <span>12-Month Payment Ledger</span>
        <div className="flex items-center space-x-3 text-[9px]">
          <span className="flex items-center space-x-1">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
            <span>Paid</span>
          </span>
          <span className="flex items-center space-x-1">
            <span className="w-2 h-2 rounded-full bg-red-500 inline-block" />
            <span>Overdue</span>
          </span>
          <span className="flex items-center space-x-1">
            <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />
            <span>Partial</span>
          </span>
          <span className="flex items-center space-x-1">
            <span className="w-2 h-2 rounded-full bg-yellow-400 inline-block" />
            <span>Vacant</span>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-1 text-center">
        {items.map((item, idx) => {
          let bgClass = 'bg-gray-100 dark:bg-[#171719]/40 border-gray-300 dark:border-gray-800 text-gray-400';
          let icon = null;
          let title = `${item.monthLabel}: Not Billed`;

          if (item.statusMarker === 'PAID') {
            bgClass = 'bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400';
            icon = <Check className="w-3 h-3 stroke-[3]" />;
            title = `${item.monthLabel}: Paid in Full`;
          } else if (item.statusMarker === 'OVERDUE') {
            bgClass = 'bg-red-500/15 border-red-500/40 text-red-600 dark:text-red-400';
            icon = <X className="w-3 h-3 stroke-[3]" />;
            title = `${item.monthLabel}: Overdue`;
          } else if (item.statusMarker === 'PARTIAL') {
            bgClass = 'bg-amber-500/15 border-amber-500/40 text-amber-600 dark:text-amber-400';
            icon = <AlertCircle className="w-3 h-3" />;
            title = `${item.monthLabel}: Partially Paid`;
          } else if (item.statusMarker === 'VACANT') {
            bgClass = 'bg-yellow-400/20 border-yellow-400/50 text-yellow-600 dark:text-yellow-400';
            icon = <Circle className="w-2.5 h-2.5 fill-current" />;
            title = `${item.monthLabel}: Vacancy Claimed`;
          } else if (item.statusMarker === 'UNPAID') {
            bgClass = 'bg-gray-200 dark:bg-gray-800 border-gray-300 dark:border-gray-700 text-gray-500';
            title = `${item.monthLabel}: Pending Due Date`;
          }

          return (
            <div
              key={idx}
              className={`p-1 rounded-md border flex flex-col items-center justify-between min-h-[44px] transition hover:scale-105 ${bgClass}`}
              title={title}
            >
              <span className="text-[8px] font-bold uppercase truncate max-w-full">
                {item.monthLabel}
              </span>
              <div className="my-0.5 flex items-center justify-center">
                {icon || <span className="w-1.5 h-1.5 rounded-full bg-gray-400/50" />}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
