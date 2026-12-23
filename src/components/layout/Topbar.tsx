'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession, signOut } from 'next-auth/react';
import { Search, Plus, User, LogOut, Menu, X, ShieldAlert } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';
import { LogoMark } from '../brand/LogoMark';

export const Topbar: React.FC<{
  onToggleMobileMenu: () => void;
  isMobileMenuOpen: boolean;
}> = ({ onToggleMobileMenu, isMobileMenuOpen }) => {
  const router = useRouter();
  const { data: session } = useSession();
  const [searchQuery, setSearchQuery] = useState('');
  const [showUserMenu, setShowUserMenu] = useState(false);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    router.push(`/properties?search=${encodeURIComponent(searchQuery.trim())}`);
  };

  const user = session?.user as unknown as { name?: string; phone?: string; role?: string };

  return (
    <header className="h-16 border-b border-[#C8A56A]/20 bg-white/90 dark:bg-[#242428]/90 backdrop-blur sticky top-0 z-40 flex items-center justify-between px-4 sm:px-6">
      <div className="flex items-center space-x-3">
        {/* Mobile menu button */}
        <button
          onClick={onToggleMobileMenu}
          className="md:hidden p-2 rounded-lg border border-[#C8A56A]/20 text-[#C8A56A] hover:bg-[#C8A56A]/10 transition"
          aria-label="Toggle mobile menu"
        >
          {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>

        <Link href="/dashboard" className="md:hidden flex items-center space-x-2">
          <LogoMark size={32} />
          <span className="font-bold text-xs text-[#C8A56A] tracking-wider uppercase">OWNERS DIARY</span>
        </Link>
      </div>

      {/* Global Search Bar */}
      <div className="flex-1 max-w-md mx-4 hidden sm:block">
        <form onSubmit={handleSearchSubmit} className="relative">
          <span className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-[#C8A56A]">
            <Search className="w-4 h-4" />
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Unit ID (OD-...), Tenant, or Phone..."
            className="w-full pl-9 pr-4 py-1.5 text-xs rounded-lg border border-[#C8A56A]/30 bg-white dark:bg-[#171719] text-[#171719] dark:text-[#F5F0E6] focus:outline-none focus:border-[#C8A56A] focus:ring-1 focus:ring-[#C8A56A] transition placeholder:text-gray-400"
          />
        </form>
      </div>

      {/* Actions */}
      <div className="flex items-center space-x-2 sm:space-x-3">
        <Link
          href="/properties?action=new"
          className="hidden sm:inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-[#C8A56A] text-[#171719] font-bold text-xs hover:bg-[#E3C994] transition shadow-sm"
        >
          <Plus className="w-3.5 h-3.5 stroke-[3]" />
          <span>Add Property</span>
        </Link>

        <ThemeToggle />

        {/* User Menu */}
        <div className="relative">
          <button
            onClick={() => setShowUserMenu(!showUserMenu)}
            className="flex items-center space-x-2 p-1 rounded-lg border border-[#C8A56A]/20 hover:border-[#C8A56A]/50 transition"
          >
            <div className="w-7 h-7 rounded-full bg-[#171719] border border-[#C8A56A] text-[#C8A56A] flex items-center justify-center text-xs font-bold">
              {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
            </div>
          </button>

          {showUserMenu && (
            <div className="absolute right-0 mt-2 w-56 rounded-lg bg-white dark:bg-[#242428] border border-[#C8A56A]/30 shadow-lg py-1 z-50 text-xs">
              <div className="px-3 py-2 border-b border-[#C8A56A]/10">
                <p className="font-bold text-[#171719] dark:text-[#F5F0E6] truncate">{user?.name || 'Owner'}</p>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">{user?.phone}</p>
                {user?.role === 'ADMIN' && (
                  <span className="inline-block mt-1 px-1.5 py-0.5 rounded text-[10px] bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold">
                    ADMINISTRATOR
                  </span>
                )}
              </div>

              <Link
                href="/profile"
                onClick={() => setShowUserMenu(false)}
                className="flex items-center px-3 py-2 hover:bg-[#C8A56A]/15 transition text-gray-700 dark:text-gray-300"
              >
                <User className="w-3.5 h-3.5 mr-2 text-[#C8A56A]" />
                <span>Profile &amp; Account</span>
              </Link>

              {user?.role === 'ADMIN' && (
                <Link
                  href="/admin"
                  onClick={() => setShowUserMenu(false)}
                  className="flex items-center px-3 py-2 hover:bg-[#C8A56A]/15 transition text-gray-700 dark:text-gray-300"
                >
                  <ShieldAlert className="w-3.5 h-3.5 mr-2 text-amber-500" />
                  <span>Admin Console</span>
                </Link>
              )}

              <button
                onClick={() => {
                  setShowUserMenu(false);
                  signOut({ callbackUrl: '/login' });
                }}
                className="w-full flex items-center px-3 py-2 hover:bg-red-500/10 text-red-600 dark:text-red-400 transition"
              >
                <LogOut className="w-3.5 h-3.5 mr-2" />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
