'use client';

import React, { useState, useEffect } from 'react';
import {
  Zap,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Clock,
  IndianRupee,
  Plus,
  Edit2,
  Home,
} from 'lucide-react';
import { formatPaise, rupeesToPaise } from '@/lib/currency';
import { formatDateIST } from '@/lib/date';
import { AmountReceivedModal } from '@/components/shared/AmountReceivedModal';
import { TwelveMonthTracker } from '@/components/shared/TwelveMonthTracker';

const RATE_OPTIONS = Array.from({ length: 23 }, (_, i) => (4 + i * 0.5).toFixed(2));

export default function ElectricityPage() {
  const [properties, setProperties] = useState<any[]>([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string>(new Date().toISOString().slice(0, 7));
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Entry Modal (Manual or Meter Reading)
  const [activeUnit, setActiveUnit] = useState<any | null>(null);
  const [billingMethod, setBillingMethod] = useState<'MANUAL' | 'METER_READING'>('MANUAL');
  const [billAmountRupees, setBillAmountRupees] = useState('');
  const [openingReadingInput, setOpeningReadingInput] = useState('');
  const [currentReadingInput, setCurrentReadingInput] = useState('');
  const [rateRupeesInput, setRateRupeesInput] = useState('8.00');
  const [customRateMode, setCustomRateMode] = useState(false);
  const [customDueDay, setCustomDueDay] = useState('');
  const [showEntryModal, setShowEntryModal] = useState(false);
  const [saving, setSaving] = useState(false);

  // Amount Received Payment Modal
  const [activePaymentUnit, setActivePaymentUnit] = useState<any | null>(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);

  const fetchElectricityData = async () => {
    try {
      const queryParams = new URLSearchParams();
      if (selectedMonth) queryParams.append('month', `${selectedMonth}-01`);

      const res = await fetch(`/api/electricity?${queryParams.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setProperties(data);
        if (data.length > 0 && !selectedPropertyId) {
          setSelectedPropertyId(data[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchElectricityData();
  }, [selectedMonth]);

  const openEntryModal = (unit: any) => {
    setActiveUnit(unit);
    setErrorMsg(null);
    setBillingMethod(unit.electricityBillingMethod || 'MANUAL');
    setBillAmountRupees(
      unit.ledger?.currentBill?.amountPaise ? String(unit.ledger.currentBill.amountPaise / 100) : ''
    );
    setOpeningReadingInput('');
    setCurrentReadingInput(
      unit.currentReadingRecord?.currentReading !== undefined
        ? String(unit.currentReadingRecord.currentReading)
        : ''
    );
    const unitRate = (unit.electricityRatePaise || 800) / 100;
    const rateStr = unitRate.toFixed(2);
    setRateRupeesInput(rateStr);
    setCustomRateMode(!RATE_OPTIONS.includes(rateStr));
    setCustomDueDay(String(unit.electricityDueDay || 10));
    setShowEntryModal(true);
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeUnit) return;
    setSaving(true);
    setErrorMsg(null);

    try {
      // Update unit billing method & rate if changed
      const ratePaise = rupeesToPaise(rateRupeesInput || '8');
      await fetch('/api/electricity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_unit_settings',
          unitId: activeUnit.id,
          electricityBillingMethod: billingMethod,
          electricityRatePaise: ratePaise,
          electricityDueDay: customDueDay ? parseInt(customDueDay, 10) : undefined,
        }),
      });

      const payload =
        billingMethod === 'METER_READING'
          ? {
              action: 'record_reading',
              unitId: activeUnit.id,
              month: `${selectedMonth}-01`,
              currentReading: parseInt(currentReadingInput, 10),
              ...(activeUnit.previousReading === null && openingReadingInput !== ''
                ? { openingReading: parseInt(openingReadingInput, 10) }
                : {}),
              ratePaiseOverride: ratePaise,
              dueDay: customDueDay ? parseInt(customDueDay, 10) : undefined,
            }
          : {
              action: 'record_bill',
              unitId: activeUnit.id,
              month: `${selectedMonth}-01`,
              amountPaise: rupeesToPaise(billAmountRupees || '0'),
              dueDay: customDueDay ? parseInt(customDueDay, 10) : undefined,
            };

      const res = await fetch('/api/electricity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to save electricity bill');
        return;
      }

      setShowEntryModal(false);
      setActiveUnit(null);
      setSuccessMsg('Electricity bill saved.');
      setTimeout(() => setSuccessMsg(null), 3000);
      await fetchElectricityData();
    } finally {
      setSaving(false);
    }
  };

  const handleClaimVacancy = async (unit: any) => {
    if (!confirm(`Claim vacancy for ${unit.unitId} for ${selectedMonth}? This waives rent, water, electricity, and other charges for this month.`)) {
      return;
    }
    setErrorMsg(null);
    const res = await fetch('/api/vacancies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'claim',
        unitId: unit.id,
        month: `${selectedMonth}-01`,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data.error || 'Failed to claim vacancy');
      return;
    }
    setSuccessMsg(`Vacancy claimed for ${unit.unitId}.`);
    setTimeout(() => setSuccessMsg(null), 3000);
    await fetchElectricityData();
  };

  const selectedProperty = properties.find((p) => p.id === selectedPropertyId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#C8A56A]/20 pb-4">
        <div>
          <h1 className="text-xl font-bold text-[#C8A56A]">Electricity &amp; Utility Charges</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Manual amount or meter-reading billing per unit, with independent due dates and 6-month edit window.
          </p>
        </div>

        <div className="flex items-center space-x-1.5 bg-white dark:bg-[#242428] border border-[#C8A56A]/30 rounded-xl px-3 py-1.5 shadow-sm text-xs">
          <Calendar className="w-3.5 h-3.5 text-[#C8A56A]" />
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="bg-transparent font-bold text-[#C8A56A] focus:outline-none"
          />
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-[#C74646]/10 border border-[#C74646]/30 text-[#C74646] text-xs">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="p-3 rounded-xl bg-[#21865B]/10 border border-[#21865B]/30 text-[#21865B] text-xs">
          {successMsg}
        </div>
      )}

      {/* Property Tabs */}
      <div className="flex space-x-2 overflow-x-auto pb-2 border-b border-[#C8A56A]/10">
        {properties.map((prop) => (
          <button
            key={prop.id}
            onClick={() => setSelectedPropertyId(prop.id)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition shrink-0 ${
              selectedPropertyId === prop.id
                ? 'bg-[#C8A56A] text-[#171719] shadow-sm'
                : 'bg-white dark:bg-[#242428] text-gray-600 dark:text-gray-300 border border-[#C8A56A]/20 hover:border-[#C8A56A]'
            }`}
          >
            {prop.name}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-gray-400">Loading electricity billing...</div>
      ) : selectedProperty ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {selectedProperty.units.length === 0 ? (
            <div className="col-span-full p-8 text-center bg-white dark:bg-[#242428] border border-[#C8A56A]/20 rounded-2xl text-gray-400 text-xs">
              No occupied units in this property.
            </div>
          ) : (
            selectedProperty.units.map((unit: any) => {
              const ledger = unit.ledger;
              const isPartial = ledger.status === 'PARTIAL';
              const isOverdue = ledger.isOverdue;
              const isPaid = ledger.status === 'PAID';
              const isVacant = ledger.status === 'VACANT_WAIVED';

              const cardTheme = isPartial
                ? 'bg-red-50/80 dark:bg-red-950/30 border-red-500/50'
                : isPaid
                ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-500/30'
                : isOverdue
                ? 'bg-white dark:bg-[#242428] border-red-500/40'
                : 'bg-white dark:bg-[#242428] border-[#C8A56A]/20';

              return (
                <div
                  key={unit.id}
                  className={`p-4 rounded-xl border shadow-sm flex flex-col justify-between space-y-3 transition ${cardTheme}`}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-[#C8A56A]">
                        {unit.unitId} • {unit.label}
                      </span>
                      {isPaid ? (
                        <span className="px-2 py-0.5 rounded bg-[#21865B]/15 text-[#21865B] text-[10px] font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Paid
                        </span>
                      ) : isPartial ? (
                        <span className="px-2 py-0.5 rounded bg-[#C74646]/15 text-[#C74646] text-[10px] font-bold">
                          Partial
                        </span>
                      ) : isOverdue ? (
                        <span className="px-2 py-0.5 rounded bg-[#C74646]/15 text-[#C74646] text-[10px] font-bold flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" /> Overdue
                        </span>
                      ) : isVacant ? (
                        <span className="px-2 py-0.5 rounded bg-[#D99A27]/15 text-[#D99A27] text-[10px] font-bold flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-[#D99A27]" /> Vacant
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-gray-100 dark:bg-[#171719] text-gray-500 text-[10px] font-bold flex items-center gap-1">
                          <Clock className="w-3 h-3" /> Due
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-1 flex items-center justify-between">
                      <span>{unit.tenancies[0]?.tenant?.name || 'No active tenant'}</span>
                      <span className="font-mono text-[10px] text-[#C8A56A]">
                        {unit.electricityBillingMethod === 'METER_READING'
                          ? `Meter (${formatPaise(unit.electricityRatePaise || 800)}/u)`
                          : 'Manual'}
                      </span>
                    </div>
                  </div>

                  {unit.currentReadingRecord && (
                    <div className="p-2 rounded-lg bg-[#C8A56A]/10 text-[11px] flex justify-between">
                      <span>
                        {unit.currentReadingRecord.previousReading} → {unit.currentReadingRecord.currentReading} ({unit.currentReadingRecord.unitsConsumed} u)
                      </span>
                      <span className="font-semibold">
                        @ {formatPaise(unit.currentReadingRecord.ratePaiseUsed)}/u
                      </span>
                    </div>
                  )}

                  <div className="p-2.5 rounded-lg bg-gray-50/80 dark:bg-[#171719]/80 border border-[#C8A56A]/10 text-xs space-y-1">
                    {ledger.previousDuesPaise > 0 && (
                      <div className="flex justify-between text-[#C74646] font-semibold">
                        <span>Previous Dues:</span>
                        <span className="tabular-nums">{formatPaise(ledger.previousDuesPaise)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-gray-500 dark:text-gray-400">Receivable:</span>
                      <span className="font-bold tabular-nums">{formatPaise(ledger.totalReceivablePaise)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500 dark:text-gray-400">Received:</span>
                      <span className="font-semibold text-[#21865B] tabular-nums">{formatPaise(ledger.totalPaidPaise)}</span>
                    </div>
                    <div className="flex justify-between pt-1 border-t border-[#C8A56A]/10 font-bold">
                      <span>Balance:</span>
                      <span className={`tabular-nums ${ledger.balancePaise > 0 ? 'text-[#C74646]' : 'text-[#21865B]'}`}>
                        {formatPaise(ledger.balancePaise)}
                      </span>
                    </div>
                    {ledger.currentBill?.dueDate && (
                      <div className="flex justify-between text-[11px] text-gray-400">
                        <span>Due Date:</span>
                        <span>{formatDateIST(ledger.currentBill.dueDate)}</span>
                      </div>
                    )}
                    {isPartial && ledger.currentBill?.promisedDate && (
                      <div className="flex justify-between text-[11px] text-[#C74646] font-semibold">
                        <span>Next Promised Date:</span>
                        <span>{formatDateIST(ledger.currentBill.promisedDate)}</span>
                      </div>
                    )}
                  </div>

                  <TwelveMonthTracker items={unit.tracker || []} />

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      onClick={() => openEntryModal(unit)}
                      className="flex-1 py-1.5 px-2 rounded-lg border border-[#C8A56A]/40 text-[#C8A56A] hover:bg-[#C8A56A]/10 text-xs font-semibold flex items-center justify-center gap-1"
                    >
                      {ledger.currentBill ? <Edit2 className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                      <span>{ledger.currentBill ? 'Edit Bill' : 'Enter Bill'}</span>
                    </button>

                    {ledger.currentBill && ledger.balancePaise > 0 && !isVacant && (
                      <button
                        onClick={() => {
                          setActivePaymentUnit(unit);
                          setShowPaymentModal(true);
                        }}
                        className="flex-1 py-1.5 px-2 rounded-lg bg-[#C8A56A] hover:bg-[#E3C994] text-[#171719] text-xs font-bold flex items-center justify-center gap-1"
                      >
                        <IndianRupee className="w-3 h-3" />
                        <span>Amount Received</span>
                      </button>
                    )}

                    {!isVacant && ledger.totalPaidPaise === 0 && (
                      <button
                        onClick={() => handleClaimVacancy(unit)}
                        title="Claim Vacancy"
                        className="p-1.5 rounded-lg border border-[#D99A27]/40 text-[#D99A27] hover:bg-[#D99A27]/10"
                      >
                        <Home className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : null}

      {/* Enter / Edit Electricity Bill Modal */}
      {showEntryModal && activeUnit && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#242428] border border-[#C8A56A]/30 rounded-2xl max-w-md w-full p-6 shadow-2xl text-xs">
            <h2 className="text-base font-bold text-[#C8A56A] mb-1">
              Electricity Bill — {activeUnit.unitId} ({selectedMonth})
            </h2>
            <p className="text-gray-500 dark:text-gray-400 mb-4">
              Choose manual amount or meter reading calculation. Editable within 6 months.
            </p>

            {errorMsg && (
              <div className="mb-3 p-2.5 rounded-lg bg-[#C74646]/10 border border-[#C74646]/30 text-[#C74646]">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSaveEntry} className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Electricity Billing Method</label>
                <select
                  value={billingMethod}
                  onChange={(e) => setBillingMethod(e.target.value as 'MANUAL' | 'METER_READING')}
                  className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-white dark:bg-[#171719]"
                >
                  <option value="MANUAL">Manual Amount</option>
                  <option value="METER_READING">Meter Reading (Units × Rate)</option>
                </select>
              </div>

              {billingMethod === 'MANUAL' ? (
                <div>
                  <label className="block font-semibold mb-1">Bill Amount (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={billAmountRupees}
                    onChange={(e) => setBillAmountRupees(e.target.value)}
                    placeholder="e.g. 1450"
                    className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent"
                  />
                </div>
              ) : (
                <>
                  {activeUnit.previousReading === null || activeUnit.previousReading === undefined ? (
                    <div>
                      <label className="block font-semibold mb-1 text-amber-500">
                        Opening Meter Reading *
                      </label>
                      <input
                        type="number"
                        min="0"
                        required
                        value={openingReadingInput}
                        onChange={(e) => setOpeningReadingInput(e.target.value)}
                        placeholder="Enter opening meter reading first"
                        className="w-full p-2 rounded-lg border border-amber-500/40 bg-transparent font-mono"
                      />
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-lg bg-gray-50 dark:bg-[#171719] border border-[#C8A56A]/20 flex justify-between">
                      <span className="text-gray-500">Previous Meter Reading:</span>
                      <span className="font-mono font-bold">{activeUnit.previousReading}</span>
                    </div>
                  )}

                  <div>
                    <label className="block font-semibold mb-1">Current Meter Reading</label>
                    <input
                      type="number"
                      min={
                        activeUnit.previousReading !== null && activeUnit.previousReading !== undefined
                          ? activeUnit.previousReading
                          : 0
                      }
                      required
                      value={currentReadingInput}
                      onChange={(e) => setCurrentReadingInput(e.target.value)}
                      placeholder="e.g. 4250"
                      className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent font-mono"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold">Rate per Unit (₹)</label>
                      <button
                        type="button"
                        onClick={() => setCustomRateMode(!customRateMode)}
                        className="text-[11px] text-[#C8A56A] underline"
                      >
                        {customRateMode ? 'Select from dropdown' : 'Custom rate'}
                      </button>
                    </div>
                    {customRateMode ? (
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={rateRupeesInput}
                        onChange={(e) => setRateRupeesInput(e.target.value)}
                        className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent"
                      />
                    ) : (
                      <select
                        value={rateRupeesInput}
                        onChange={(e) => setRateRupeesInput(e.target.value)}
                        className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-white dark:bg-[#171719]"
                      >
                        {RATE_OPTIONS.map((r) => (
                          <option key={r} value={r}>
                            ₹{r} / unit
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {currentReadingInput && !isNaN(parseInt(currentReadingInput, 10)) && (
                    <div className="p-2.5 rounded-lg bg-[#C8A56A]/10 border border-[#C8A56A]/30 flex justify-between font-bold">
                      <span>
                        Consumption: {Math.max(0, parseInt(currentReadingInput, 10) - (activeUnit.previousReading ?? 0))} units
                      </span>
                      <span className="text-[#C8A56A]">
                        {formatPaise(
                          Math.max(0, parseInt(currentReadingInput, 10) - (activeUnit.previousReading ?? 0)) *
                            rupeesToPaise(rateRupeesInput || '8')
                        )}
                      </span>
                    </div>
                  )}
                </>
              )}

              <div>
                <label className="block font-semibold mb-1">Electricity Due Day (1-31)</label>
                <input
                  type="number"
                  min="1"
                  max="31"
                  value={customDueDay}
                  onChange={(e) => setCustomDueDay(e.target.value)}
                  className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEntryModal(false)}
                  className="px-3 py-1.5 border border-gray-400 text-gray-500 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 bg-[#C8A56A] text-[#171719] font-bold rounded-lg hover:bg-[#E3C994] disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Bill'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showPaymentModal && activePaymentUnit?.ledger?.currentBill && (
        <AmountReceivedModal
          isOpen={showPaymentModal}
          onClose={() => {
            setShowPaymentModal(false);
            setActivePaymentUnit(null);
          }}
          onSuccess={fetchElectricityData}
          title="Record Electricity Payment"
          unitCode={activePaymentUnit.unitId}
          tenantName={activePaymentUnit.tenancies?.[0]?.tenant?.name}
          totalReceivablePaise={activePaymentUnit.ledger.balancePaise}
          billId={activePaymentUnit.ledger.currentBill.id}
        />
      )}
    </div>
  );
}
