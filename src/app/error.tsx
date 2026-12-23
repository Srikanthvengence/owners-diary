'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, RotateCcw, LogOut } from 'lucide-react';

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [errorId] = useState(() => error.digest || `err-${Date.now().toString(36)}`);

  useEffect(() => {
    console.error(`[OwnersDiary Error ${errorId}]`, error);
  }, [error, errorId]);

  const handleResetSession = () => {
    window.location.href = '/api/auth/reset-session';
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[#F5F0E6] dark:bg-[#171719] text-[#171719] dark:text-[#F5F0E6]">
      <div className="w-full max-w-md bg-white dark:bg-[#242428] border border-[#C8A56A]/30 rounded-2xl p-6 sm:p-8 shadow-xl text-center">
        <div className="w-12 h-12 rounded-full bg-red-500/10 border border-red-500/30 text-red-500 mx-auto flex items-center justify-center mb-4">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold mb-2">Something went wrong</h2>
        <p className="text-xs text-gray-500 dark:text-gray-400 mb-4 leading-relaxed">
          Owners Diary encountered an unexpected issue while loading this page. Your financial data is safe.
        </p>
        <p className="text-[11px] font-mono text-gray-400 mb-6">Error ID: {errorId}</p>
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => reset()}
            className="w-full py-2.5 px-4 bg-[#C8A56A] text-[#171719] font-bold text-xs rounded-xl hover:bg-[#E3C994] transition flex items-center justify-center gap-2"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reload Page</span>
          </button>
          <button
            type="button"
            onClick={handleResetSession}
            className="w-full py-2 px-4 border border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-300 text-xs font-semibold rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 transition flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign out and reset session</span>
          </button>
        </div>
      </div>
    </div>
  );
}
