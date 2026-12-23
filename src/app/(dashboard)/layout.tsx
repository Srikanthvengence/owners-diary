'use client';

import React, { useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { Sidebar } from '@/components/layout/Sidebar';
import { Topbar } from '@/components/layout/Topbar';
import Link from 'next/link';
import {
  LayoutDashboard,
  Building2,
  ReceiptIndianRupee,
  Droplets,
  Zap,
  Users,
  MoreHorizontal,
  X,
} from 'lucide-react';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Auth gate check
  React.useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/login');
    } else if (status === 'authenticated') {
      const user = session.user as unknown as { accessStatus?: string };
      if (user?.accessStatus === 'PENDING') {
        router.push('/awaiting-approval');
      } else if (user?.accessStatus === 'DENIED' || user?.accessStatus === 'SUSPENDED') {
        router.push('/access-denied');
      }
    }
  }, [status, session, router]);

  if (status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#171719] text-[#C8A56A]">
        <div className="flex flex-col items-center space-y-3">
          <div className="w-10 h-10 border-2 border-[#C8A56A] border-t-transparent rounded-full animate-spin" />
          <p className="text-xs uppercase tracking-widest text-[#C8A56A] font-semibold">
            Owners Diary Loading...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F0E6] dark:bg-[#171719] transition-colors duration-200">
      <Topbar
        isMobileMenuOpen={isMobileMenuOpen}
        onToggleMobileMenu={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
      />

      <div className="flex-1 flex overflow-hidden">
        {/* Desktop Sidebar */}
        <Sidebar
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        />

        {/* Mobile Drawer Overlay */}
        {isMobileMenuOpen && (
          <div className="fixed inset-0 z-50 md:hidden flex">
            <div
              className="fixed inset-0 bg-black/60 backdrop-blur-sm"
              onClick={() => setIsMobileMenuOpen(false)}
            />
            <div className="relative w-72 max-w-[80vw] bg-white dark:bg-[#242428] border-r border-[#C8A56A]/30 flex flex-col z-10">
              <div className="p-4 border-b border-[#C8A56A]/20 flex items-center justify-between">
                <span className="font-bold text-sm text-[#C8A56A]">NAVIGATION</span>
                <button
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="p-1 rounded text-gray-400 hover:text-[#C8A56A]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-3" onClick={() => setIsMobileMenuOpen(false)}>
                <Sidebar isCollapsed={false} onToggleCollapse={() => {}} />
              </div>
            </div>
          </div>
        )}

        {/* Main Content Pane */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 pb-20 md:pb-6 focus:outline-none">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (Quick Nav for top 5 modules on phones) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 h-16 bg-white/95 dark:bg-[#242428]/95 backdrop-blur border-t border-[#C8A56A]/20 flex items-center justify-around px-2 z-40">
        <Link
          href="/dashboard"
          className="flex flex-col items-center justify-center text-[10px] text-gray-500 dark:text-gray-400 hover:text-[#C8A56A]"
        >
          <LayoutDashboard className="w-5 h-5 mb-0.5" />
          <span>Overview</span>
        </Link>
        <Link
          href="/properties"
          className="flex flex-col items-center justify-center text-[10px] text-gray-500 dark:text-gray-400 hover:text-[#C8A56A]"
        >
          <Building2 className="w-5 h-5 mb-0.5" />
          <span>Units</span>
        </Link>
        <Link
          href="/tenants"
          className="flex flex-col items-center justify-center text-[10px] text-gray-500 dark:text-gray-400 hover:text-[#C8A56A]"
        >
          <Users className="w-5 h-5 mb-0.5" />
          <span>Tenants</span>
        </Link>
        <Link
          href="/rent"
          className="flex flex-col items-center justify-center text-[10px] text-gray-500 dark:text-gray-400 hover:text-[#C8A56A]"
        >
          <ReceiptIndianRupee className="w-5 h-5 mb-0.5" />
          <span>Rent</span>
        </Link>
        <button
          onClick={() => setIsMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center text-[10px] text-gray-500 dark:text-gray-400 hover:text-[#C8A56A]"
        >
          <MoreHorizontal className="w-5 h-5 mb-0.5" />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
