'use client';

import React, { useState, useEffect } from 'react';
import { Undo2 } from 'lucide-react';
import { formatPaise } from '@/lib/currency';
import { formatMonthYear } from '@/lib/date';

export default function VacancyRegisterPage() {
  const [claims, setClaims] = useState<any[]>([]);
  const [properties, setProperties] = useState<any[]>([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchClaims = async (propId = selectedPropertyId) => {
    try {
      const url = propId ? `/api/vacancies?propertyId=${encodeURIComponent(propId)}` : '/api/vacancies';
      const res = await fetch(url);
      if (res.ok) {
        setClaims(await res.json());
      }
    } finally {
      setLoading(false);
    }
  };

  const fetchProperties = async () => {
    const res = await fetch('/api/properties');
    if (res.ok) setProperties(await res.json());
  };

  useEffect(() => {
    fetchProperties();
    fetchClaims('');
  }, []);

  useEffect(() => {
    fetchClaims(selectedPropertyId);
  }, [selectedPropertyId]);

  const handleRevoke = async (claimId: string) => {
    if (!confirm('Are you sure you want to revoke this vacancy claim? Billing will be reinstated for this month.')) {
      return;
    }

    setRevokingId(claimId);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/vacancies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'revoke', claimId }),
      });
      if (res.ok) {
        await fetchClaims(selectedPropertyId);
      } else {
        const err = await res.json();
        setErrorMsg(err.error || 'Failed to revoke vacancy claim');
      }
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#C8A56A]/20 pb-4">
        <div>
          <h1 className="text-xl font-bold text-[#C8A56A]">Vacancy Register</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Audit log of vacancy claims, waived rent, and utility billing exemptions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-gray-500 dark:text-gray-400">Property:</label>
          <select
            value={selectedPropertyId}
            onChange={(e) => setSelectedPropertyId(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-[#C8A56A]/30 bg-white dark:bg-[#242428] text-xs font-semibold"
          >
            <option value="">All Properties</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-[#C74646]/10 border border-[#C74646]/30 text-[#C74646] text-xs">
          {errorMsg}
        </div>
      )}

      <div className="bg-white dark:bg-[#242428] border border-[#C8A56A]/20 rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#C8A56A]/10 text-[#C8A56A] uppercase font-semibold text-[10px] tracking-wider border-b border-[#C8A56A]/20">
              <tr>
                <th className="p-3">Property Name</th>
                <th className="p-3">Unit ID</th>
                <th className="p-3">Effective Month</th>
                <th className="p-3">Source</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Rent Amount</th>
                <th className="p-3 text-right">Amount Receivable</th>
                <th className="p-3">Reason / Notes</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#C8A56A]/10">
              {loading ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-gray-400">
                    Loading vacancy claims...
                  </td>
                </tr>
              ) : claims.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-gray-400">
                    No vacancy claims recorded.
                  </td>
                </tr>
              ) : (
                claims.map((c) => {
                  const hasVacatedTenancy =
                    Array.isArray(c.unit?.tenancies) &&
                    c.unit.tenancies.some((t: any) => t.status === 'VACATED');
                  const canRevoke = c.status === 'ACTIVE' && !c.settledAt && hasVacatedTenancy;
                  return (
                  <tr key={c.id} className="hover:bg-gray-50 dark:hover:bg-[#171719]/50">
                    <td className="p-3 font-semibold">{c.unit?.property?.name}</td>
                    <td className="p-3 font-mono font-bold text-[#C8A56A]">{c.unit?.unitId}</td>
                    <td className="p-3">{formatMonthYear(c.effectiveMonth || c.month)}</td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded bg-[#C8A56A]/10 text-[#C8A56A] text-[10px] font-bold">
                        {c.source || 'RENT'}
                      </span>
                    </td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase inline-flex items-center gap-1 ${
                          c.status === 'ACTIVE'
                            ? 'bg-[#D99A27]/15 text-[#D99A27]'
                            : 'bg-gray-500/15 text-gray-400'
                        }`}
                      >
                        {c.status === 'ACTIVE' && <span className="w-1.5 h-1.5 rounded-full bg-[#D99A27]" />}
                        {c.status}{c.settledAt ? ' (SETTLED)' : ''}
                      </span>
                    </td>
                    <td className="p-3 text-right tabular-nums">{formatPaise(c.rentAmountThatMonth)}</td>
                    <td className="p-3 text-right tabular-nums font-bold">{formatPaise(c.receivableThatMonth)}</td>
                    <td className="p-3 text-gray-500">{c.reason || '—'}</td>
                    <td className="p-3 text-right">
                      {canRevoke ? (
                        <button
                          onClick={() => handleRevoke(c.id)}
                          disabled={revokingId === c.id}
                          className="px-2.5 py-1 rounded border border-[#C74646]/40 text-[#C74646] hover:bg-[#C74646]/10 text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Undo2 className="w-3 h-3" />
                          <span>Revoke</span>
                        </button>
                      ) : c.status === 'ACTIVE' ? (
                        <span className="text-[11px] text-gray-400">
                          {c.settledAt ? 'Settled' : 'Re-allotted'}
                        </span>
                      ) : null}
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
  );
}
