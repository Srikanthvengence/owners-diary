'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  FileText,
  Search,
  ChevronDown,
  Plus,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  IndianRupee,
  Download,
  UserX,
  RefreshCw,
  ArrowRight,
  ArrowLeft,
  Info,
} from 'lucide-react';
import { formatPaise, rupeesToPaise } from '@/lib/currency';
import { formatDateIST } from '@/lib/date';

interface Unit {
  id: string;
  unitCode: string;
  label: string;
  property: { name: string };
  currentTenancy?: {
    id: string;
    tenantName: string;
    startDate: string;
    status: string;
  };
}

interface SettlementLineItem {
  id?: string;
  category?: string;
  description: string;
  amountPaise: number;
  isDeduction: boolean;
  billId?: string;
  expenseId?: string;
  included?: boolean;
}

interface SettlementDraft {
  tenancyId: string;
  tenantName: string;
  unitCode: string;
  startDate: string;
  startingAdvancePaise: number;
  pendingRentPaise: number;
  pendingWaterPaise: number;
  pendingElectricityPaise: number;
  otherDeductionsPaise: number;
  netPayablePaise: number;
  lineItems: SettlementLineItem[];
}

export default function SettlementPage() {
  const [units, setUnits] = useState<Unit[]>([]);
  const [selectedUnit, setSelectedUnit] = useState<Unit | null>(null);
  const [unitSearch, setUnitSearch] = useState('');
  const [showUnitDropdown, setShowUnitDropdown] = useState(false);
  const [draft, setDraft] = useState<SettlementDraft | null>(null);
  const [lineItems, setLineItems] = useState<SettlementLineItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [finalized, setFinalized] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmFinalize, setConfirmFinalize] = useState(false);

  // New line item form state
  const [newDesc, setNewDesc] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [newIsDeduction, setNewIsDeduction] = useState(true);

  useEffect(() => {
    fetchOccupiedUnits();
  }, []);

  const fetchOccupiedUnits = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/properties');
      if (res.ok) {
        const props = await res.json();
        const mapped: Unit[] = [];
        for (const p of props) {
          for (const u of p.units || []) {
            const openTenancy = (u.tenancies || []).find(
              (t: any) => t.status === 'ACTIVE' || t.status === 'VACATED'
            );
            if (openTenancy) {
              mapped.push({
                id: u.id,
                unitCode: u.unitId,
                label: u.label,
                property: { name: p.name },
                currentTenancy: {
                  id: openTenancy.id,
                  tenantName: openTenancy.tenant?.name || 'Tenant',
                  startDate: openTenancy.startDate,
                  status: openTenancy.status,
                },
              });
            }
          }
        }
        setUnits(mapped);
      }
    } finally {
      setLoading(false);
    }
  };

  const fetchDraft = useCallback(async (unit: Unit) => {
    if (!unit.currentTenancy) return;
    setDrafting(true);
    setError(null);
    setDraft(null);
    setLineItems([]);
    setFinalized(false);
    try {
      const res = await fetch(`/api/settlements?unitId=${unit.id}`);
      if (res.ok) {
        const data: SettlementDraft = await res.json();
        setDraft(data);
        setLineItems((data.lineItems || []).map((li) => ({ ...li, included: true })));
      } else {
        const err = await res.json();
        setError(err.error || 'Failed to calculate settlement');
      }
    } finally {
      setDrafting(false);
    }
  }, []);

  const handleSelectUnit = (unit: Unit) => {
    setSelectedUnit(unit);
    setShowUnitDropdown(false);
    setUnitSearch(unit.label);
    fetchDraft(unit);
  };

  // Recalculate net payable based on included line items
  const calcNetPayable = (): number => {
    if (!draft) return 0;
    const activeItems = lineItems.filter((li) => li.included !== false);
    const deductions = activeItems
      .filter((li) => li.isDeduction)
      .reduce((sum, li) => sum + li.amountPaise, 0);
    const credits = activeItems
      .filter((li) => !li.isDeduction)
      .reduce((sum, li) => sum + li.amountPaise, 0);
    return credits - deductions;
  };

  const addLineItem = () => {
    let amount = 0;
    try {
      amount = rupeesToPaise(newAmount);
    } catch {
      return;
    }
    if (!newDesc.trim() || amount <= 0) return;
    setLineItems((prev) => [
      ...prev,
      {
        category: newIsDeduction ? 'MISC_DEDUCTION' : 'MISC_ADDITION',
        description: newDesc.trim(),
        amountPaise: amount,
        isDeduction: newIsDeduction,
        included: true,
      },
    ]);
    setNewDesc('');
    setNewAmount('');
    setNewIsDeduction(true);
  };

  const toggleIncludeLineItem = (idx: number) => {
    setLineItems((prev) =>
      prev.map((li, i) => (i === idx ? { ...li, included: li.included === false } : li))
    );
  };

  const removeLineItem = (idx: number) => {
    setLineItems(prev => prev.filter((_, i) => i !== idx));
  };

  const handleFinalize = async () => {
    if (!draft) return;
    const tenancyId = draft.tenancyId || selectedUnit?.currentTenancy?.id;
    if (!tenancyId) {
      setError('Missing tenancy ID for this unit');
      return;
    }
    setFinalizing(true);
    setError(null);
    try {
      const res = await fetch('/api/settlements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenancyId,
          lineItems: lineItems.filter((li) => li.included !== false),
        }),
      });
      if (res.ok) {
        setFinalized(true);
        setConfirmFinalize(false);
        await fetchOccupiedUnits();
      } else {
        const err = await res.json();
        setError(err.error || 'Failed to finalize settlement');
      }
    } finally {
      setFinalizing(false);
    }
  };

  const handleDownloadPdf = () => {
    if (!selectedUnit) return;
    window.open(`/api/export-pdf?type=settlement&unitId=${selectedUnit.id}`, '_blank');
  };

  const netPayable = calcNetPayable();
  const isPayableToTenant = netPayable > 0;

  const filteredUnits = units.filter(u =>
    u.label.toLowerCase().includes(unitSearch.toLowerCase()) ||
    u.unitCode.toLowerCase().includes(unitSearch.toLowerCase()) ||
    u.property.name.toLowerCase().includes(unitSearch.toLowerCase()) ||
    (u.currentTenancy?.tenantName || '').toLowerCase().includes(unitSearch.toLowerCase())
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <UserX className="w-6 h-6 text-[#C8A56A]" />
            Tenant Discharge
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Calculate advance refund, deduct pending dues, finalize exit settlement.
          </p>
        </div>
      </div>

      {/* Unit Selector */}
      <div className="bg-white dark:bg-[#242428] rounded-lg border border-gray-200 dark:border-[#C8A56A]/20 p-5">
        <label className="block text-xs font-semibold uppercase tracking-widest text-[#C8A56A] mb-2">
          Select Unit to Settle
        </label>
        <div className="relative">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              value={unitSearch}
              onChange={e => { setUnitSearch(e.target.value); setShowUnitDropdown(true); }}
              onFocus={() => setShowUnitDropdown(true)}
              onBlur={() => setTimeout(() => setShowUnitDropdown(false), 200)}
              placeholder="Search unit, tenant name, or property..."
              className="w-full pl-9 pr-4 py-2.5 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#171719] text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#C8A56A]/40"
            />
            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          </div>

          {showUnitDropdown && filteredUnits.length > 0 && (
            <div className="absolute z-10 mt-1 w-full bg-white dark:bg-[#242428] border border-gray-200 dark:border-[#C8A56A]/30 rounded-md shadow-lg max-h-48 overflow-auto">
              {filteredUnits.map(unit => (
                <button
                  key={unit.id}
                  onMouseDown={() => handleSelectUnit(unit)}
                  className="w-full text-left px-4 py-2.5 hover:bg-[#C8A56A]/10 text-sm border-b border-gray-100 dark:border-[#C8A56A]/10 last:border-0"
                >
                  <div className="font-medium text-gray-900 dark:text-white flex items-center justify-between">
                    <span>{unit.unitCode} — {unit.label}</span>
                    {unit.currentTenancy?.status === 'VACATED' && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-500 font-bold">
                        Vacated — Settlement Pending
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">
                    {unit.property.name} · Tenant: {unit.currentTenancy?.tenantName || '—'}
                  </div>
                </button>
              ))}
            </div>
          )}

          {showUnitDropdown && filteredUnits.length === 0 && (
            <div className="absolute z-10 mt-1 w-full bg-white dark:bg-[#242428] border border-gray-200 dark:border-[#C8A56A]/30 rounded-md shadow-lg p-4 text-sm text-gray-500 dark:text-gray-400">
              No occupied units found.
            </div>
          )}
        </div>
        {loading && <p className="text-xs text-gray-400 mt-2">Loading units...</p>}
      </div>

      {/* Loading draft */}
      {drafting && (
        <div className="flex items-center justify-center py-12">
          <RefreshCw className="w-6 h-6 text-[#C8A56A] animate-spin mr-2" />
          <span className="text-gray-500 dark:text-gray-400 text-sm">Calculating settlement draft...</span>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="flex items-center gap-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4 text-sm text-red-700 dark:text-red-400">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          {error}
        </div>
      )}

      {/* Success state */}
      {finalized && (
        <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700 rounded-lg p-6 text-center space-y-4">
          <CheckCircle2 className="w-10 h-10 text-green-600 dark:text-green-400 mx-auto" />
          <div>
            <p className="font-semibold text-green-800 dark:text-green-300 text-lg">Settlement Finalized</p>
            <p className="text-sm text-green-600 dark:text-green-400 mt-1">
              Unit has been marked as Vacant. Tenancy is closed.
            </p>
          </div>
          <div className="flex justify-center gap-3">
            <button
              onClick={handleDownloadPdf}
              className="flex items-center gap-2 px-4 py-2 bg-[#C8A56A] text-[#171719] rounded-md text-sm font-semibold hover:bg-[#E3C994] transition-colors"
            >
              <Download className="w-4 h-4" /> Download Settlement PDF
            </button>
            <button
              onClick={() => {
                setFinalized(false);
                setSelectedUnit(null);
                setDraft(null);
                setUnitSearch('');
                fetchOccupiedUnits();
              }}
              className="px-4 py-2 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-[#171719] transition-colors"
            >
              New Settlement
            </button>
          </div>
        </div>
      )}

      {/* Draft Settlement */}
      {draft && !drafting && !finalized && (
        <div className="space-y-4">
          {/* Tenant info banner */}
          <div className="bg-[#C8A56A]/10 border border-[#C8A56A]/30 rounded-lg p-4 flex flex-wrap gap-4 items-center">
            <div>
              <p className="text-xs text-[#C8A56A] font-semibold uppercase tracking-widest">Tenant</p>
              <p className="text-gray-900 dark:text-white font-medium">{draft.tenantName}</p>
            </div>
            <div>
              <p className="text-xs text-[#C8A56A] font-semibold uppercase tracking-widest">Unit</p>
              <p className="text-gray-900 dark:text-white font-medium">{draft.unitCode}</p>
            </div>
            <div>
              <p className="text-xs text-[#C8A56A] font-semibold uppercase tracking-widest">Move-in</p>
              <p className="text-gray-900 dark:text-white font-medium">{formatDateIST(draft.startDate)}</p>
            </div>
          </div>

          {/* Settlement Ledger */}
          <div className="bg-white dark:bg-[#242428] rounded-lg border border-gray-200 dark:border-[#C8A56A]/20 overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 dark:border-[#C8A56A]/10">
              <h2 className="font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#C8A56A]" />
                Settlement Ledger
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Starting advance minus all deductions. Add or remove line items below.
              </p>
            </div>

            <div className="p-5 space-y-2">
              {/* Starting advance row */}
              <div className="flex items-center justify-between py-2 border-b border-dashed border-gray-200 dark:border-[#C8A56A]/10">
                <span className="text-sm font-medium text-gray-900 dark:text-white flex items-center gap-2">
                  <ArrowLeft className="w-3.5 h-3.5 text-green-600" />
                  Starting Advance
                </span>
                <span className="text-sm font-semibold text-green-600 dark:text-green-400 tabular-nums">
                  + {formatPaise(draft.startingAdvancePaise)}
                </span>
              </div>

              {/* Auto-generated line items (excluding STARTING_ADVANCE which is shown above) */}
              {lineItems.map((li, idx) => {
                if (li.category === 'STARTING_ADVANCE') return null;
                const isRepair = li.category === 'REPAIR_RECOVERY';
                const isIncluded = li.included !== false;
                return (
                  <div
                    key={idx}
                    className={`flex items-center justify-between py-2 border-b border-gray-100 dark:border-[#C8A56A]/10 last:border-0 group ${
                      !isIncluded ? 'opacity-45' : ''
                    }`}
                  >
                    <span className={`text-sm flex items-center gap-2 ${li.isDeduction ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'}`}>
                      {isRepair ? (
                        <input
                          type="checkbox"
                          checked={isIncluded}
                          onChange={() => toggleIncludeLineItem(idx)}
                          className="accent-[#C8A56A] w-4 h-4"
                          title="Include repair recovery in settlement"
                        />
                      ) : li.isDeduction ? (
                        <ArrowRight className="w-3.5 h-3.5" />
                      ) : (
                        <ArrowLeft className="w-3.5 h-3.5" />
                      )}
                      {li.description}
                    </span>
                    <div className="flex items-center gap-3">
                      <span className={`text-sm font-semibold tabular-nums ${li.isDeduction ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'}`}>
                        {li.isDeduction ? '− ' : '+ '}{formatPaise(li.amountPaise)}
                      </span>
                      <button
                        onClick={() => removeLineItem(idx)}
                        className="opacity-0 group-hover:opacity-100 p-1 text-red-500 hover:text-red-700 transition-opacity"
                        title="Remove"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}

              {lineItems.length === 0 && (
                <p className="text-sm text-gray-400 py-2 text-center">No deductions yet. Add line items below.</p>
              )}
            </div>

            {/* Add line item form */}
            <div className="border-t border-gray-100 dark:border-[#C8A56A]/10 p-4 bg-gray-50 dark:bg-[#171719]/50">
              <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-widest mb-3">
                Add Line Item
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={newDesc}
                  onChange={e => setNewDesc(e.target.value)}
                  placeholder="Description (e.g. Paint damage, Pending water)"
                  className="flex-1 px-3 py-2 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#242428] text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#C8A56A]/40"
                />
                <input
                  type="number"
                  value={newAmount}
                  onChange={e => setNewAmount(e.target.value)}
                  placeholder="₹ Amount"
                  min="0"
                  step="0.50"
                  className="w-32 px-3 py-2 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#242428] text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#C8A56A]/40"
                />
                <select
                  value={newIsDeduction ? 'deduction' : 'credit'}
                  onChange={e => setNewIsDeduction(e.target.value === 'deduction')}
                  className="px-3 py-2 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#242428] text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#C8A56A]/40"
                >
                  <option value="deduction">Deduction</option>
                  <option value="credit">Credit</option>
                </select>
                <button
                  onClick={addLineItem}
                  className="flex items-center gap-1.5 px-4 py-2 bg-[#C8A56A] text-[#171719] rounded-md text-sm font-semibold hover:bg-[#E3C994] transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" /> Add
                </button>
              </div>
            </div>

            {/* Net total row */}
            <div className={`p-5 border-t-2 ${isPayableToTenant ? 'border-green-500' : 'border-red-500'}`}>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-gray-500 dark:text-gray-400">
                    Net Settlement Amount
                  </p>
                  <p className={`text-xs mt-0.5 ${isPayableToTenant ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                    {isPayableToTenant ? '→ Refund to tenant' : '← Tenant owes you'}
                  </p>
                </div>
                <div className={`text-2xl font-bold tabular-nums ${isPayableToTenant ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                  {isPayableToTenant ? '' : '−'}{formatPaise(Math.abs(netPayable))}
                </div>
              </div>
            </div>
          </div>

          {/* Info notice */}
          <div className="flex items-start gap-2 text-xs text-gray-500 dark:text-gray-400">
            <Info className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-[#C8A56A]" />
            Finalizing settlement will permanently close this tenancy and mark the unit as Vacant. This action cannot be undone.
          </div>

          {/* Action buttons */}
          {!confirmFinalize ? (
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => setConfirmFinalize(true)}
                className="flex items-center gap-2 px-5 py-2.5 bg-[#171719] dark:bg-[#C8A56A] text-white dark:text-[#171719] rounded-md text-sm font-semibold hover:opacity-90 transition-opacity"
              >
                <CheckCircle2 className="w-4 h-4" />
                Finalize &amp; End Tenancy
              </button>
              <button
                onClick={handleDownloadPdf}
                className="flex items-center gap-2 px-4 py-2.5 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-[#171719] transition-colors"
              >
                <Download className="w-4 h-4" />
                Download PDF
              </button>
              <button
                onClick={() => window.print()}
                className="flex items-center gap-2 px-4 py-2.5 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-[#171719] transition-colors"
              >
                <FileText className="w-4 h-4" />
                Print
              </button>
            </div>
          ) : (
            <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700 rounded-lg p-4">
              <p className="text-sm font-semibold text-red-800 dark:text-red-300 mb-3">
                ⚠ Confirm: This will permanently end {draft.tenantName}&apos;s tenancy in {draft.unitCode}.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={handleFinalize}
                  disabled={finalizing}
                  className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-md text-sm font-semibold hover:bg-red-700 disabled:opacity-50 transition-colors"
                >
                  {finalizing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  {finalizing ? 'Finalizing...' : 'Yes, Finalize'}
                </button>
                <button
                  onClick={() => setConfirmFinalize(false)}
                  className="px-4 py-2 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-[#171719] transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Empty state */}
      {!selectedUnit && !loading && !drafting && (
        <div className="text-center py-16 text-gray-400 dark:text-gray-500">
          <UserX className="w-12 h-12 mx-auto mb-4 text-gray-300 dark:text-gray-600" />
          <p className="font-medium">Select an occupied unit to begin discharge settlement.</p>
          <p className="text-sm mt-1">Only units with active tenancies are listed.</p>
        </div>
      )}
    </div>
  );
}
