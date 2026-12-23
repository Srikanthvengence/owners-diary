'use client';

import React, { useEffect, useState } from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [errorId] = useState(() => error.digest || `gerr-${Date.now().toString(36)}`);

  useEffect(() => {
    console.error(`[OwnersDiary GlobalError ${errorId}]`, error);
  }, [error, errorId]);

  return (
    <html lang="en" className="dark">
      <body className="min-h-screen flex items-center justify-center p-4 bg-[#171719] text-[#F5F0E6] font-sans">
        <div className="w-full max-w-md bg-[#242428] border border-[#C8A56A]/30 rounded-2xl p-6 text-center shadow-xl">
          <h2 className="text-lg font-bold text-[#C8A56A] mb-2">Application Recovery</h2>
          <p className="text-xs text-gray-400 mb-4">
            A critical rendering error occurred. Please reload or reset your session cookies.
          </p>
          <p className="text-[11px] font-mono text-gray-500 mb-6">Error ID: {errorId}</p>
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => reset()}
              className="w-full py-2.5 px-4 bg-[#C8A56A] text-[#171719] font-bold text-xs rounded-xl hover:bg-[#E3C994]"
            >
              Reload
            </button>
            <button
              type="button"
              onClick={() => {
                window.location.href = '/api/auth/reset-session';
              }}
              className="w-full py-2 px-4 border border-gray-600 text-gray-300 text-xs font-semibold rounded-xl hover:bg-gray-800"
            >
              Sign out and reset session
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
