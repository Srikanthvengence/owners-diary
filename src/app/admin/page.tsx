'use client';

import React, { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import {
  Users,
  Clock,
  CheckCircle2,
  XCircle,
  Ban,
  Search,
  Filter,
  ShieldAlert,
  ArrowLeft,
  Settings2,
} from 'lucide-react';
import Link from 'next/link';

interface UserRecord {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  role: string;
  accessStatus: 'PENDING' | 'APPROVED' | 'DENIED' | 'SUSPENDED';
  rejectionReason: string | null;
  createdAt: string;
}

interface AdminStats {
  totalUsers: number;
  pendingUsers: number;
  approvedUsers: number;
  deniedUsers: number;
  suspendedUsers: number;
  accessMode: 'MANUAL' | 'SUBSCRIPTION';
}

export default function AdminConsolePage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // Rejection modal
  const [showDenyModal, setShowDenyModal] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserRecord | null>(null);
  const [denyReason, setDenyReason] = useState('');

  const fetchAdminData = async () => {
    try {
      const queryParams = new URLSearchParams();
      if (filterStatus !== 'ALL') queryParams.append('status', filterStatus);
      if (search) queryParams.append('search', search);

      const res = await fetch(`/api/admin/users?${queryParams.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setStats(data.stats);
        setUsers(data.users);
      }
    } catch (e) {
      console.error('Failed to load admin data', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (status === 'authenticated') {
      const role = (session?.user as unknown as { role?: string })?.role;
      if (role !== 'ADMIN') {
        router.push('/dashboard');
        return;
      }
      fetchAdminData();
    }
  }, [status, filterStatus, search, session, router]);

  const handleUpdateStatus = async (
    userId: string,
    newStatus: 'APPROVED' | 'DENIED' | 'SUSPENDED',
    reason?: string
  ) => {
    setActionLoading(userId);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, status: newStatus, reason }),
      });
      if (res.ok) {
        await fetchAdminData();
      }
    } finally {
      setActionLoading(null);
      setShowDenyModal(false);
      setSelectedUser(null);
      setDenyReason('');
    }
  };

  const handleToggleAccessMode = async () => {
    if (!stats) return;
    const newMode = stats.accessMode === 'MANUAL' ? 'SUBSCRIPTION' : 'MANUAL';
    try {
      const res = await fetch('/api/admin/access-mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: newMode }),
      });
      if (res.ok) {
        setStats({ ...stats, accessMode: newMode });
      }
    } catch (e) {
      console.error(e);
    }
  };

  if (status === 'loading' || loading) {
    return (
      <div className="p-8 text-center text-xs text-[#C8A56A]">
        Loading Admin Console...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F0E6] dark:bg-[#171719] text-[#171719] dark:text-[#F5F0E6] p-4 sm:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#C8A56A]/20 pb-4">
          <div className="flex items-center space-x-3">
            <Link
              href="/dashboard"
              className="p-2 rounded-lg border border-[#C8A56A]/30 text-[#C8A56A] hover:bg-[#C8A56A]/10 transition"
              title="Return to Owner Dashboard"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <h1 className="text-xl font-bold text-[#C8A56A] flex items-center space-x-2">
                <ShieldAlert className="w-5 h-5" />
                <span>Admin Console: User Approvals &amp; Security</span>
              </h1>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Manage owner onboarding requests, approvals, and platform access policy.
              </p>
            </div>
          </div>

          {/* Access Mode Toggle */}
          <div className="flex items-center space-x-3 bg-white dark:bg-[#242428] border border-[#C8A56A]/30 rounded-xl px-3 py-1.5 shadow-sm">
            <Settings2 className="w-4 h-4 text-[#C8A56A]" />
            <div className="text-xs">
              <span className="text-gray-500 dark:text-gray-400">Access Policy: </span>
              <span className="font-bold text-[#C8A56A]">{stats?.accessMode}</span>
            </div>
            <button
              onClick={handleToggleAccessMode}
              className="text-[11px] underline text-gray-600 dark:text-gray-300 hover:text-[#C8A56A] ml-2"
            >
              Switch to {stats?.accessMode === 'MANUAL' ? 'SUBSCRIPTION' : 'MANUAL'}
            </button>
          </div>
        </div>

        {/* Stats Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-white dark:bg-[#242428] border border-[#C8A56A]/20 shadow-sm">
            <p className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase">Total Accounts</p>
            <p className="text-2xl font-bold mt-1 text-[#171719] dark:text-[#F5F0E6]">{stats?.totalUsers || 0}</p>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-[#242428] border border-amber-500/30 shadow-sm">
            <p className="text-[11px] font-semibold text-amber-500 uppercase">Pending Approval</p>
            <p className="text-2xl font-bold mt-1 text-amber-500">{stats?.pendingUsers || 0}</p>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-[#242428] border border-emerald-500/30 shadow-sm">
            <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 uppercase">Approved Owners</p>
            <p className="text-2xl font-bold mt-1 text-emerald-600 dark:text-emerald-400">{stats?.approvedUsers || 0}</p>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-[#242428] border border-red-500/30 shadow-sm">
            <p className="text-[11px] font-semibold text-red-500 uppercase">Denied / Suspended</p>
            <p className="text-2xl font-bold mt-1 text-red-500">{(stats?.deniedUsers || 0) + (stats?.suspendedUsers || 0)}</p>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
          <div className="flex flex-wrap gap-2 text-xs">
            {['ALL', 'PENDING', 'APPROVED', 'DENIED', 'SUSPENDED'].map((st) => (
              <button
                key={st}
                onClick={() => setFilterStatus(st)}
                className={`px-3 py-1.5 rounded-lg border font-semibold transition ${
                  filterStatus === st
                    ? 'bg-[#C8A56A] text-[#171719] border-[#C8A56A]'
                    : 'border-[#C8A56A]/20 text-gray-600 dark:text-gray-300 hover:bg-[#C8A56A]/10'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-[#C8A56A]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, email..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-[#C8A56A]/30 bg-white dark:bg-[#242428] focus:outline-none focus:border-[#C8A56A]"
            />
          </div>
        </div>

        {/* User Requests Table */}
        <div className="bg-white dark:bg-[#242428] border border-[#C8A56A]/20 rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#C8A56A]/10 border-b border-[#C8A56A]/20 text-[#C8A56A] uppercase tracking-wider font-semibold">
                <tr>
                  <th className="p-3">User Name</th>
                  <th className="p-3">Phone Number</th>
                  <th className="p-3">Email</th>
                  <th className="p-3">Registered Date</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C8A56A]/10">
                {users.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-gray-400">
                      No user accounts found matching this filter.
                    </td>
                  </tr>
                ) : (
                  users.map((u) => {
                    const isPending = u.accessStatus === 'PENDING';
                    const isApproved = u.accessStatus === 'APPROVED';
                    const isDenied = u.accessStatus === 'DENIED';
                    const isSuspended = u.accessStatus === 'SUSPENDED';

                    return (
                      <tr key={u.id} className="hover:bg-[#C8A56A]/5 transition">
                        <td className="p-3 font-semibold text-[#171719] dark:text-[#F5F0E6]">
                          {u.name}
                          {u.role === 'ADMIN' && (
                            <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-500 font-bold">
                              ADMIN
                            </span>
                          )}
                        </td>
                        <td className="p-3 font-mono">{u.phone}</td>
                        <td className="p-3 text-gray-500 dark:text-gray-400">{u.email || '-'}</td>
                        <td className="p-3 text-gray-500 dark:text-gray-400">
                          {new Date(u.createdAt).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </td>
                        <td className="p-3">
                          {isPending && (
                            <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-500/10 text-amber-500 border border-amber-500/30">
                              PENDING
                            </span>
                          )}
                          {isApproved && (
                            <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                              APPROVED
                            </span>
                          )}
                          {isDenied && (
                            <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-red-500/10 text-red-500 border border-red-500/30">
                              DENIED
                            </span>
                          )}
                          {isSuspended && (
                            <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-gray-500/10 text-gray-400 border border-gray-500/30">
                              SUSPENDED
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end space-x-2">
                            {isPending && (
                              <>
                                <button
                                  onClick={() => handleUpdateStatus(u.id, 'APPROVED')}
                                  disabled={actionLoading === u.id}
                                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded text-[11px] shadow-sm transition"
                                >
                                  Approve
                                </button>
                                <button
                                  onClick={() => {
                                    setSelectedUser(u);
                                    setShowDenyModal(true);
                                  }}
                                  disabled={actionLoading === u.id}
                                  className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white font-bold rounded text-[11px] shadow-sm transition"
                                >
                                  Deny
                                </button>
                              </>
                            )}

                            {isApproved && u.role !== 'ADMIN' && (
                              <button
                                onClick={() => handleUpdateStatus(u.id, 'SUSPENDED')}
                                disabled={actionLoading === u.id}
                                className="px-2.5 py-1 border border-red-500/40 text-red-500 hover:bg-red-500/10 rounded text-[11px] transition"
                              >
                                Suspend
                              </button>
                            )}

                            {(isDenied || isSuspended) && (
                              <button
                                onClick={() => handleUpdateStatus(u.id, 'APPROVED')}
                                disabled={actionLoading === u.id}
                                className="px-2.5 py-1 border border-emerald-500/40 text-emerald-500 hover:bg-emerald-500/10 rounded text-[11px] transition"
                              >
                                Reinstate
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Deny Reason Modal */}
      {showDenyModal && selectedUser && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#242428] border border-[#C8A56A]/30 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="text-sm font-bold text-[#171719] dark:text-[#F5F0E6] mb-2">
              Deny Access for {selectedUser.name}
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
              Specify an optional reason to be shown to the user upon attempting login.
            </p>

            <textarea
              rows={3}
              value={denyReason}
              onChange={(e) => setDenyReason(e.target.value)}
              placeholder="e.g. Unverified ownership documentation or duplicate request."
              className="w-full p-2.5 text-xs rounded-xl border border-[#C8A56A]/30 bg-transparent text-[#171719] dark:text-[#F5F0E6] focus:outline-none focus:border-[#C8A56A] mb-4"
            />

            <div className="flex justify-end space-x-2 text-xs">
              <button
                onClick={() => {
                  setShowDenyModal(false);
                  setSelectedUser(null);
                }}
                className="px-3 py-1.5 rounded-lg border border-gray-400 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
              >
                Cancel
              </button>
              <button
                onClick={() => handleUpdateStatus(selectedUser.id, 'DENIED', denyReason)}
                className="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white font-bold rounded-lg transition"
              >
                Confirm Denial
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
