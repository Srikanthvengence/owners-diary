'use client';

import React from 'react';
import { signOut, useSession } from 'next-auth/react';
import { LogoFull } from '@/components/brand/LogoFull';
import { ShieldAlert, LogOut } from 'lucide-react';

export default function AccessDeniedPage() {
  const { data: session } = useSession();

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-[#F5F0E6] dark:bg-[#171719] text-[#171719] dark:text-[#F5F0E6]">
      <div className="w-full max-w-md bg-white dark:bg-[#242428] border border-red-500/30 rounded-2xl p-6 sm:p-8 shadow-xl text-center">
        <div className="mb-6 flex justify-center">
          <LogoFull layout="col" size="lg" />
        </div>

        <div className="w-14 h-14 rounded-full bg-red-500/10 border border-red-500/30 text-red-500 mx-auto flex items-center justify-center mb-4">
          <ShieldAlert className="w-7 h-7" />
        </div>

        <h2 className="text-lg font-bold text-[#171719] dark:text-[#F5F0E6] mb-2">
          Access Restricted
        </h2>

        <p className="text-xs text-gray-500 dark:text-gray-400 mb-6 leading-relaxed">
          Your access request to Owners Diary has been denied or suspended by the platform administrator.
          If you believe this is an error, please contact the administrator for clarification.
        </p>

        <div className="bg-gray-50 dark:bg-[#171719] border border-red-500/20 rounded-xl p-3 mb-6 text-left text-xs">
          <p className="font-semibold text-gray-700 dark:text-gray-300">Account Reference:</p>
          <p className="text-gray-500 dark:text-gray-400 mt-0.5">Name: {session?.user?.name || '-'}</p>
          <p className="text-gray-500 dark:text-gray-400">Phone: {(session?.user as unknown as { phone?: string })?.phone || '-'}</p>
          <p className="text-red-500 font-semibold mt-1">Status: ACCESS DENIED</p>
        </div>

        <button
          onClick={() => signOut({ callbackUrl: '/login' })}
          className="w-full py-2.5 px-4 bg-[#C8A56A] text-[#171719] font-bold text-xs rounded-xl hover:bg-[#E3C994] transition shadow-md flex items-center justify-center space-x-2"
        >
          <LogOut className="w-4 h-4" />
          <span>Return to Sign In</span>
        </button>
      </div>
    </div>
  );
}
