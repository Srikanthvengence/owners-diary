'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  IndianRupee,
  TrendingUp,
  AlertTriangle,
  Users,
  Building2,
  Calendar,
  ShieldCheck,
  Zap,
  Droplets,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { formatPaise } from '@/lib/currency';
import { getCurrentFinancialYear, formatDateIST } from '@/lib/date';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';

export default function DashboardPage() {
  const [periodType, setPeriodType] = useState<'FY' | 'CY'>('FY');
  const [yearValue, setYearValue] = useState<string>(getCurrentFinancialYear());
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchDashboardData = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/dashboard?periodType=${periodType}&yearValue=${encodeURIComponent(yearValue)}`);
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, [periodType, yearValue]);

  if (loading && !data) {
    return (
      <div className="p-8 text-center text-xs text-[#C8A56A]">
        Loading Landlord Financial Ledger...
      </div>
    );
  }

  const headline = data?.headline || {};
  const liabilities = data?.liabilities || {};
  const overdue = data?.overdue || { list: [], totalOverduePaise: 0 };
  const occupancy = data?.occupancy || {};

  // Occupancy Donut chart data
  const occupancyChartData = [
    { name: 'Residential Rented', value: occupancy.residentialRented || 0, color: '#C8A56A' },
    { name: 'Commercial Rented', value: occupancy.commercialRented || 0, color: '#E3C994' },
    { name: 'Leased Units', value: (occupancy.residentialLeased || 0) + (occupancy.commercialLeased || 0), color: '#303034' },
    { name: 'Vacant Units', value: occupancy.vacantUnits || 0, color: '#D99A27' },
    { name: 'Self Occupied', value: occupancy.selfOccupiedUnits || 0, color: '#888888' },
  ].filter((d) => d.value > 0);

  // Financial Comparison Bar data
  const financialBarData = [
    { name: 'Billed', amount: (headline.totalBilledPaise || 0) / 100 },
    { name: 'Received Income', amount: (headline.totalIncomePaise || 0) / 100 },
    { name: 'Owner Expenses', amount: (headline.totalExpensesPaise || 0) / 100 },
    { name: 'Net Profit', amount: Math.max(0, (headline.profitLossPaise || 0) / 100) },
  ];

  return (
    <div className="space-y-6">
      {/* Top Bar with Period Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#C8A56A]/20 pb-4">
        <div>
          <h1 className="text-xl font-bold text-[#C8A56A]">Executive Property Ledger</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Cash-flow accounting, rent collection audit, and tenancy status.
          </p>
        </div>

        {/* Period Selector (FY / CY) */}
        <div className="flex items-center space-x-2 bg-white dark:bg-[#242428] border border-[#C8A56A]/30 rounded-xl p-1 text-xs shadow-sm">
          <button
            onClick={() => {
              setPeriodType('FY');
              setYearValue(getCurrentFinancialYear());
            }}
            className={`px-3 py-1.5 rounded-lg font-semibold transition ${
              periodType === 'FY'
                ? 'bg-[#C8A56A] text-[#171719]'
                : 'text-gray-500 hover:text-[#C8A56A]'
            }`}
          >
            Financial Year (Apr-Mar)
          </button>
          <button
            onClick={() => {
              setPeriodType('CY');
              setYearValue(new Date().getFullYear().toString());
            }}
            className={`px-3 py-1.5 rounded-lg font-semibold transition ${
              periodType === 'CY'
                ? 'bg-[#C8A56A] text-[#171719]'
                : 'text-gray-500 hover:text-[#C8A56A]'
            }`}
          >
            Calendar Year
          </button>

          <select
            value={yearValue}
            onChange={(e) => setYearValue(e.target.value)}
            className="bg-transparent font-bold text-[#C8A56A] focus:outline-none px-2 py-1"
          >
            {periodType === 'FY' ? (
              <>
                <option value="2026-27">FY 2026-27</option>
                <option value="2025-26">FY 2025-26</option>
                <option value="2024-25">FY 2024-25</option>
              </>
            ) : (
              <>
                <option value="2026">CY 2026</option>
                <option value="2025">CY 2025</option>
                <option value="2024">CY 2024</option>
              </>
            )}
          </select>
        </div>
      </div>

      {/* Two Separate Primary Headline Cards (Rent & Total Income) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Rent Actually Received */}
        <div className="p-4 rounded-xl bg-white dark:bg-[#242428] border border-[#C8A56A]/30 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
              Rent Received (Cash)
            </span>
            <div className="p-1.5 rounded-lg bg-[#C8A56A]/10 text-[#C8A56A]">
              <IndianRupee className="w-4 h-4" />
            </div>
          </div>
          <div className="my-2">
            <h2 className="text-2xl font-bold text-[#C8A56A] tabular-nums">
              {formatPaise(headline.rentReceivedPaise)}
            </h2>
            <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">
              Strictly rent cash collected in {yearValue}
            </p>
          </div>
          <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center">
            <span>Verified against payment receipts</span>
          </div>
        </div>

        {/* Card 2: Total Income (Rent + Water + Electricity + Other) */}
        <div className="p-4 rounded-xl bg-white dark:bg-[#242428] border border-[#C8A56A]/30 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
              Total Realized Income
            </span>
            <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="my-2">
            <h2 className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {formatPaise(headline.totalIncomePaise)}
            </h2>
            <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">
              Rent + Utilities + Fixed Surcharges
            </p>
          </div>
          <div className="text-[11px] text-gray-500 dark:text-gray-400 flex justify-between">
            <span>Billed: {formatPaise(headline.totalBilledPaise)}</span>
            <span className="font-semibold text-[#C8A56A]">
              {headline.totalBilledPaise > 0
                ? `${Math.round((headline.totalIncomePaise / headline.totalBilledPaise) * 100)}% Collected`
                : '100%'}
            </span>
          </div>
        </div>

        {/* Card 3: Net Profit / Loss */}
        <div className="p-4 rounded-xl bg-white dark:bg-[#242428] border border-[#C8A56A]/30 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
              Operating Profit / Loss
            </span>
            <div className="p-1.5 rounded-lg bg-[#C8A56A]/10 text-[#C8A56A]">
              <Building2 className="w-4 h-4" />
            </div>
          </div>
          <div className="my-2">
            <h2
              className={`text-2xl font-bold tabular-nums ${
                headline.profitLossPaise >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-500'
              }`}
            >
              {formatPaise(headline.profitLossPaise)}
            </h2>
            <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">
              Income minus owner expenses ({formatPaise(headline.totalExpensesPaise)})
            </p>
          </div>
          <div className="text-[11px] text-gray-500 dark:text-gray-400">
            Tenant-paid repairs excluded from costs
          </div>
        </div>

        {/* Card 4: Overdue Arrears */}
        <div className="p-4 rounded-xl bg-white dark:bg-[#242428] border border-red-500/30 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-red-500 uppercase tracking-wider">
              Overdue Dues
            </span>
            <div className="p-1.5 rounded-lg bg-red-500/10 text-red-500">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="my-2">
            <h2 className="text-2xl font-bold text-red-500 tabular-nums">
              {formatPaise(overdue.totalOverduePaise)}
            </h2>
            <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">
              {overdue.list.length} units with unpaid expired dues
            </p>
          </div>
          <Link
            href="/rent"
            className="text-[11px] font-semibold text-[#C8A56A] hover:underline flex items-center"
          >
            <span>Review Overdue Units</span>
            <ArrowRight className="w-3.5 h-3.5 ml-1" />
          </Link>
        </div>
      </div>

      {/* Liabilities Row (Advances & Lease Amounts - Kept Strictly Distinct from Income) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-3.5 rounded-xl bg-white dark:bg-[#242428] border border-[#C8A56A]/20 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-semibold text-gray-500 dark:text-gray-400 uppercase">
              Security Deposit Liability
            </p>
            <p className="text-base font-bold text-[#171719] dark:text-[#F5F0E6] tabular-nums mt-0.5">
              {formatPaise(liabilities.totalAdvanceReceivedPaise)}
            </p>
          </div>
          <ShieldCheck className="w-5 h-5 text-[#C8A56A]" />
        </div>

        <div className="p-3.5 rounded-xl bg-white dark:bg-[#242428] border border-[#C8A56A]/20 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-semibold text-gray-500 dark:text-gray-400 uppercase">
              Total Lease Funds Held
            </p>
            <p className="text-base font-bold text-[#171719] dark:text-[#F5F0E6] tabular-nums mt-0.5">
              {formatPaise(liabilities.totalLeaseReceivedPaise)}
            </p>
          </div>
          <Building2 className="w-5 h-5 text-[#C8A56A]" />
        </div>

        <div className="p-3.5 rounded-xl bg-white dark:bg-[#242428] border border-[#C8A56A]/20 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-semibold text-gray-500 dark:text-gray-400 uppercase">
              Active Tenants
            </p>
            <p className="text-base font-bold text-[#171719] dark:text-[#F5F0E6] mt-0.5">
              {occupancy.activeTenantsCount || 0}{' '}
              <span className="text-xs font-normal text-gray-400">
                / {occupancy.totalUnits || 0} Units
              </span>
            </p>
          </div>
          <Users className="w-5 h-5 text-[#C8A56A]" />
        </div>

        <div className="p-3.5 rounded-xl bg-white dark:bg-[#242428] border border-[#C8A56A]/20 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-semibold text-gray-500 dark:text-gray-400 uppercase">
              Vacant Units
            </p>
            <p className="text-base font-bold text-amber-500 mt-0.5">
              {occupancy.vacantUnits || 0}{' '}
              <span className="text-xs font-normal text-gray-400">Available</span>
            </p>
          </div>
          <Calendar className="w-5 h-5 text-amber-500" />
        </div>
      </div>

      {/* Visual Ledger Charts & Occupancy Mix */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Financial Flow Bar Chart */}
        <div className="lg:col-span-2 p-5 rounded-2xl bg-white dark:bg-[#242428] border border-[#C8A56A]/20 shadow-sm">
          <h3 className="font-bold text-xs text-[#C8A56A] uppercase tracking-wider mb-4">
            Cash Collection &amp; Operating Performance (₹ INR)
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={financialBarData}>
                <XAxis dataKey="name" stroke="#888888" fontSize={11} />
                <YAxis
                  stroke="#888888"
                  fontSize={10}
                  tickFormatter={(val) => `₹${(val / 1000).toFixed(0)}k`}
                />
                <Tooltip
                  formatter={(val: number) => [`₹${val.toLocaleString('en-IN')}`, 'Amount']}
                  contentStyle={{
                    backgroundColor: '#171719',
                    borderColor: '#C8A56A',
                    color: '#F5F0E6',
                    fontSize: '11px',
                    borderRadius: '8px',
                  }}
                />
                <Bar dataKey="amount" fill="#C8A56A" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Occupancy Mix Donut Chart */}
        <div className="p-5 rounded-2xl bg-white dark:bg-[#242428] border border-[#C8A56A]/20 shadow-sm flex flex-col justify-between">
          <div>
            <h3 className="font-bold text-xs text-[#C8A56A] uppercase tracking-wider mb-2">
              Unit Occupancy Mix
            </h3>
            <p className="text-[11px] text-gray-500 dark:text-gray-400 mb-4">
              Residential vs Commercial &amp; Tenancy Distribution
            </p>
          </div>

          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={occupancyChartData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={45}
                  outerRadius={70}
                  paddingAngle={3}
                >
                  {occupancyChartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#171719',
                    borderColor: '#C8A56A',
                    fontSize: '11px',
                    borderRadius: '8px',
                  }}
                />
                <Legend iconSize={8} wrapperStyle={{ fontSize: '10px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 pt-3 border-t border-[#C8A56A]/10 text-center text-[11px] text-gray-500 dark:text-gray-400">
            Total Inventory: <span className="font-bold text-[#C8A56A]">{occupancy.totalUnits || 0} Units</span>
          </div>
        </div>
      </div>

      {/* Overdue Arrears Table */}
      {overdue.list.length > 0 && (
        <div className="p-5 rounded-2xl bg-white dark:bg-[#242428] border border-red-500/30 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-xs text-red-500 uppercase tracking-wider flex items-center space-x-1.5">
              <AlertTriangle className="w-4 h-4" />
              <span>Overdue Collection Notice ({overdue.list.length} Records)</span>
            </h3>
            <span className="text-xs font-bold text-red-500 tabular-nums">
              Total Outstanding: {formatPaise(overdue.totalOverduePaise)}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-red-500/10 text-red-600 dark:text-red-400 uppercase text-[10px]">
                <tr>
                  <th className="p-2.5">Property &amp; Unit</th>
                  <th className="p-2.5">Tenant</th>
                  <th className="p-2.5">Bill Type</th>
                  <th className="p-2.5">Month</th>
                  <th className="p-2.5 text-right">Balance Due</th>
                  <th className="p-2.5 text-right">Days Overdue</th>
                  <th className="p-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-red-500/10">
                {overdue.list.slice(0, 5).map((item: any, idx: number) => (
                  <tr key={idx} className="hover:bg-red-500/5 transition">
                    <td className="p-2.5 font-semibold">
                      {item.propertyName} • <span className="text-[#C8A56A]">{item.unitCode}</span>
                    </td>
                    <td className="p-2.5 font-medium">{item.tenantName}</td>
                    <td className="p-2.5 uppercase font-mono text-[10px]">{item.billKind}</td>
                    <td className="p-2.5 text-gray-500 dark:text-gray-400">
                      {new Date(item.month).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}
                    </td>
                    <td className="p-2.5 text-right font-bold text-red-500 tabular-nums">
                      {formatPaise(item.balancePaise)}
                    </td>
                    <td className="p-2.5 text-right text-red-500 font-semibold">
                      {item.daysOverdue} days
                    </td>
                    <td className="p-2.5 text-right">
                      <Link
                        href={`/rent?search=${item.unitCode}`}
                        className="px-2 py-1 bg-[#C8A56A] text-[#171719] font-bold rounded text-[10px] hover:bg-[#E3C994]"
                      >
                        Collect
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
