'use client';

import React from 'react';
import { signOut, useSession } from 'next-auth/react';
import { LogoFull } from '@/components/brand/LogoFull';
import { Clock, ShieldAlert, LogOut, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';

export default function AwaitingApprovalPage() {
  const router = useRouter();
  const { data: session, update } = useSession();
  const [checking, setChecking] = React.useState(false);

  const handleCheckStatus = async () => {
    setChecking(true);
    await update();
    const user = session?.user as unknown as { accessStatus?: string };
    if (user?.accessStatus === 'APPROVED') {
      router.push('/dashboard');
    }
    setChecking(false);
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-[#F5F0E6] dark:bg-[#171719] text-[#171719] dark:text-[#F5F0E6]">
      <div className="w-full max-w-md bg-white dark:bg-[#242428] border border-[#C8A56A]/30 rounded-2xl p-6 sm:p-8 shadow-xl text-center">
        <div className="mb-6 flex justify-center">
          <LogoFull layout="col" size="lg" />
        </div>

        <div className="w-14 h-14 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-500 mx-auto flex items-center justify-center mb-4">
          <Clock className="w-7 h-7" />
        </div>

        <h2 className="text-lg font-bold text-[#171719] dark:text-[#F5F0E6] mb-2">
          Your Request is Awaiting Approval
        </h2>

        <p className="text-xs text-gray-500 dark:text-gray-400 mb-6 leading-relaxed">
          Welcome to Owners Diary. Your account has been registered and is currently queued for
          manual administrator verification to maintain ledger security. You will receive access
          once an administrator approves your landlord profile.
        </p>

        <div className="bg-gray-50 dark:bg-[#171719] border border-[#C8A56A]/20 rounded-xl p-3 mb-6 text-left text-xs">
          <p className="font-semibold text-gray-700 dark:text-gray-300">Registered Details:</p>
          <p className="text-gray-500 dark:text-gray-400 mt-0.5">Name: {session?.user?.name || '-'}</p>
          <p className="text-gray-500 dark:text-gray-400">Phone: {(session?.user as unknown as { phone?: string })?.phone || '-'}</p>
          <p className="text-amber-500 font-semibold mt-1">Status: PENDING REVIEW</p>
        </div>

        <div className="space-y-3">
          <button
            onClick={handleCheckStatus}
            disabled={checking}
            className="w-full py-2.5 px-4 bg-[#C8A56A] text-[#171719] font-bold text-xs rounded-xl hover:bg-[#E3C994] transition shadow-md flex items-center justify-center space-x-2"
          >
            <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
            <span>Check Approval Status</span>
          </button>

          <button
            onClick={() => signOut({ callbackUrl: '/login' })}
            className="w-full py-2 px-4 border border-gray-400/40 text-gray-500 dark:text-gray-400 text-xs rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 transition flex items-center justify-center space-x-2"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );
}
