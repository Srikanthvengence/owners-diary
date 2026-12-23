'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import {
  LayoutDashboard,
  Building2,
  ShieldCheck,
  ReceiptIndianRupee,
  Droplets,
  Zap,
  Users,
  Home,
  Boxes,
  Wrench,
  UserMinus,
  FileText,
  ArrowUpDown,
  UserCheck,
  Send,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { LogoFull } from '../brand/LogoFull';

interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: '1. Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { id: 'properties', label: '2. Properties & Units', href: '/properties', icon: Building2 },
  { id: 'tenants', label: '3. Tenants & Onboarding', href: '/tenants', icon: Users },
  { id: 'advances', label: '4. Advance & Deposits', href: '/advances', icon: ShieldCheck },
  { id: 'rent', label: '5. Rent Management', href: '/rent', icon: ReceiptIndianRupee },
  { id: 'water', label: '6. Water Billing', href: '/water', icon: Droplets },
  { id: 'electricity', label: '7. Electricity & Charges', href: '/electricity', icon: Zap },
  { id: 'vacancies', label: '8. Vacancy Register', href: '/vacancies', icon: Home },
  { id: 'assets', label: '9. Assets & Audit', href: '/assets', icon: Boxes },
  { id: 'maintenance', label: '10. Repairs & Maintenance', href: '/maintenance', icon: Wrench },
  { id: 'settlement', label: '11. Tenant Discharge', href: '/settlement', icon: UserMinus },
  { id: 'taxes', label: '12. Tax Receipts', href: '/taxes', icon: FileText },
  { id: 'import-export', label: '13. Import / Export', href: '/import-export', icon: ArrowUpDown },
  { id: 'profile', label: '14. Profile / Account', href: '/profile', icon: UserCheck },
  { id: 'telegram', label: '15. Telegram Bot', href: '/telegram', icon: Send },
  { id: 'admin', label: 'Admin Console', href: '/admin', icon: ShieldAlert, adminOnly: true },
];

export const Sidebar: React.FC<{
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}> = ({ isCollapsed, onToggleCollapse }) => {
  const pathname = usePathname();
  const { data: session } = useSession();
  const isAdmin = (session?.user as unknown as { role?: string })?.role === 'ADMIN';

  const visibleNavItems = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);

  return (
    <aside
      className={`hidden md:flex flex-col border-r border-[#C8A56A]/20 bg-white dark:bg-[#242428] transition-all duration-300 z-30 shrink-0 ${
        isCollapsed ? 'w-16' : 'w-64'
      }`}
    >
      {/* Brand Header */}
      <div className="p-3 border-b border-[#C8A56A]/10 flex items-center justify-between min-h-[64px]">
        {!isCollapsed && <LogoFull size="sm" />}
        <button
          onClick={onToggleCollapse}
          className="p-1.5 rounded-lg border border-[#C8A56A]/20 hover:bg-[#C8A56A]/15 text-[#C8A56A] transition-colors ml-auto"
          title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label="Toggle navigation collapse"
        >
          {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Nav List */}
      <nav className="flex-1 overflow-y-auto p-2 space-y-1 text-xs font-medium">
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);

          return (
            <Link
              key={item.id}
              href={item.href}
              className={`w-full flex items-center rounded-lg px-2.5 py-2 transition-colors ${
                isActive
                  ? 'bg-[#C8A56A]/20 text-[#171719] dark:text-[#C8A56A] font-semibold border-l-2 border-[#C8A56A]'
                  : 'text-gray-600 dark:text-gray-300 hover:bg-[#C8A56A]/10 hover:text-[#C8A56A]'
              }`}
              title={isCollapsed ? item.label : undefined}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#C8A56A]' : 'text-gray-400 dark:text-gray-400'}`} />
              {!isCollapsed && <span className="ml-3 truncate">{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      {/* Footer Info */}
      {!isCollapsed && (
        <div className="p-3 border-t border-[#C8A56A]/10 text-[10px] text-gray-500 dark:text-gray-400 text-center">
          <p>Black Dog&apos;s v1.0.0</p>
          <p className="text-[9px] text-[#C8A56A] font-mono mt-0.5">Bengaluru • IST</p>
        </div>
      )}
    </aside>
  );
};
