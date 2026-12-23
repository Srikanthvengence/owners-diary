'use client';

import React, { useState, useEffect } from 'react';
import {
  Droplets,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Clock,
  IndianRupee,
  Plus,
} from 'lucide-react';
import { formatPaise } from '@/lib/currency';
import { formatDateIST } from '@/lib/date';
import { AmountReceivedModal } from '@/components/shared/AmountReceivedModal';
import { TwelveMonthTracker } from '@/components/shared/TwelveMonthTracker';

export default function WaterPage() {
  const [properties, setProperties] = useState<any[]>([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string>(new Date().toISOString().slice(0, 7)); // YYYY-MM
  const [loading, setLoading] = useState(true);

  // Meter Reading Entry Modal
  const [readingUnit, setReadingUnit] = useState<any | null>(null);
  const [openingReadingInput, setOpeningReadingInput] = useState('');
  const [currentReadingInput, setCurrentReadingInput] = useState('');
  const [showReadingModal, setShowReadingModal] = useState(false);
  const [readingLoading, setReadingLoading] = useState(false);
  const [readingError, setReadingError] = useState<string | null>(null);

  // Amount Received Payment Modal
  const [activePaymentUnit, setActivePaymentUnit] = useState<any | null>(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);

  const fetchWaterData = async () => {
    try {
      const queryParams = new URLSearchParams();
      if (selectedMonth) queryParams.append('month', `${selectedMonth}-01`);

      const res = await fetch(`/api/water?${queryParams.toString()}`);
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
    fetchWaterData();
  }, [selectedMonth]);

  const handleRecordReading = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!readingUnit) return;
    setReadingError(null);
    setReadingLoading(true);

    try {
      const res = await fetch('/api/water', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'record_reading',
          unitId: readingUnit.id,
          month: `${selectedMonth}-01`,
          currentReading: currentReadingInput,
          ...(readingUnit.previousReading === null && openingReadingInput !== ''
            ? { openingReading: openingReadingInput }
            : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setReadingError(data.error || 'Failed to record meter reading');
      } else {
        setShowReadingModal(false);
        setReadingUnit(null);
        setOpeningReadingInput('');
        setCurrentReadingInput('');
        await fetchWaterData();
      }
    } catch {
      setReadingError('Network error recording reading');
    } finally {
      setReadingLoading(false);
    }
  };

  const selectedProperty = properties.find((p) => p.id === selectedPropertyId);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#C8A56A]/20 pb-4">
        <div>
          <h1 className="text-xl font-bold text-[#C8A56A]">Water Meter Billing Ledger</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Sub-meter unit tracking, consumption calculation (paise per meter unit), and carry-forward balances.
          </p>
        </div>

        {/* Month Selector */}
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

      {selectedProperty && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {selectedProperty.units.length === 0 ? (
              <div className="col-span-full p-8 text-center bg-white dark:bg-[#242428] border border-[#C8A56A]/20 rounded-2xl text-gray-400 text-xs">
                No units with active water meters in this property.
              </div>
            ) : (
              selectedProperty.units.map((unit: any) => {
                const tenancy = unit.tenancies[0];
                const activeTenant = tenancy?.tenant;
                const readingRecord = unit.currentReadingRecord;
                const ledger = unit.ledger;
                const tracker = unit.tracker || [];

                const bill = ledger.currentBill;
                const isPaid = bill?.status === 'PAID';
                const isPartial = bill?.status === 'PARTIAL';
                const isVacantWaived = bill?.status === 'VACANT_WAIVED';
                const isOverdue = ledger.isOverdue && ledger.balancePaise > 0;

                let cardClass = 'bg-white dark:bg-[#242428]';
                let statusBadge = (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-gray-500/10 text-gray-400">
                    PENDING READING
                  </span>
                );

                if (isVacantWaived) {
                  statusBadge = (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-yellow-400/20 text-yellow-600 dark:text-yellow-400">
                      VACANT WAIVED
                    </span>
                  );
                } else if (isPaid) {
                  cardClass = 'border-emerald-500/40 bg-emerald-500/5 dark:bg-[#242428]';
                  statusBadge = (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center space-x-1">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Water Bill Paid</span>
                    </span>
                  );
                } else if (isPartial) {
                  cardClass = 'card-partial-payment';
                  statusBadge = (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-500/20 text-red-600 dark:text-red-400">
                      PARTIAL BALANCE
                    </span>
                  );
                } else if (isOverdue) {
                  cardClass = 'border-red-500/50 bg-red-500/5 dark:bg-[#242428]';
                  statusBadge = (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-500/20 text-red-500 flex items-center space-x-1">
                      <AlertTriangle className="w-3 h-3" />
                      <span>Overdue</span>
                    </span>
                  );
                }

                return (
                  <div
                    key={unit.id}
                    className={`p-4 rounded-xl border border-[#C8A56A]/20 shadow-sm flex flex-col justify-between transition space-y-3 ${cardClass}`}
                  >
                    <div>
                      {/* Header */}
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-[#C8A56A] tracking-wider">
                          {unit.unitId}
                        </span>
                        {statusBadge}
                      </div>

                      <h3 className="font-bold text-sm text-[#171719] dark:text-[#F5F0E6] mt-1">
                        {unit.label}
                      </h3>
                      <p className="text-[11px] text-gray-500 dark:text-gray-400">
                        {activeTenant ? `Tenant: ${activeTenant.name}` : 'Vacant Unit'} •{' '}
                        <span className="text-[#C8A56A] font-mono">{unit.waterRatePaise} paise per meter unit</span>
                      </p>
                    </div>

                    {/* Meter Readings & Breakdown */}
                    <div className="p-2.5 rounded-lg bg-gray-50 dark:bg-[#171719] border border-[#C8A56A]/10 text-xs space-y-1">
                      <div className="grid grid-cols-2 gap-2 pb-1 border-b border-[#C8A56A]/10">
                        <div>
                          <span className="text-[10px] text-gray-500 dark:text-gray-400 block">Previous:</span>
                          <span className="font-mono font-bold">
                            {unit.previousReading !== null && unit.previousReading !== undefined
                              ? `${unit.previousReading} units`
                              : 'No opening reading'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-gray-500 dark:text-gray-400 block">Current:</span>
                          <span className="font-mono font-bold text-[#C8A56A]">
                            {readingRecord ? `${readingRecord.currentReading} units` : 'Not Entered'}
                          </span>
                        </div>
                      </div>

                      {readingRecord && (
                        <div className="flex justify-between text-[11px]">
                          <span className="text-gray-500 dark:text-gray-400">Working:</span>
                          <span className="font-mono font-semibold">
                            {readingRecord.unitsConsumed} units × {readingRecord.ratePaiseUsed} paise ={' '}
                            {formatPaise(readingRecord.amountPaise, { omitDecimalsIfZero: false })}
                          </span>
                        </div>
                      )}

                      {ledger.previousDuesPaise > 0 && (
                        <div className="flex justify-between text-red-500 font-semibold">
                          <span>Previous Water Dues:</span>
                          <span className="tabular-nums">+ {formatPaise(ledger.previousDuesPaise)}</span>
                        </div>
                      )}

                      <div className="flex justify-between">
                        <span className="text-gray-500 dark:text-gray-400">This Month Bill:</span>
                        <span className="font-semibold tabular-nums">{formatPaise(ledger.thisMonthBillPaise)}</span>
                      </div>

                      <div className="flex justify-between font-bold border-t border-[#C8A56A]/10 pt-1">
                        <span>Total Payable:</span>
                        <span className="tabular-nums text-[#C8A56A]">{formatPaise(ledger.totalPayablePaise)}</span>
                      </div>

                      <div className="flex justify-between text-[11px] text-emerald-600 dark:text-emerald-400">
                        <span>Amount Received:</span>
                        <span className="tabular-nums">{formatPaise(ledger.receivedPaise)}</span>
                      </div>

                      <div className="flex justify-between text-[11px] font-bold border-t border-[#C8A56A]/10 pt-1">
                        <span className="text-gray-500 dark:text-gray-400">Remaining Balance:</span>
                        <span className={`tabular-nums ${ledger.balancePaise > 0 ? 'text-red-500' : 'text-gray-400'}`}>
                          {formatPaise(ledger.balancePaise)}
                        </span>
                      </div>
                    </div>

                    {/* 12-Month Tracker */}
                    <TwelveMonthTracker items={tracker} />

                    {/* Action Buttons: Enter Reading & Amount Received */}
                    <div className="flex space-x-2 pt-1">
                      <button
                        onClick={() => {
                          setReadingUnit(unit);
                          setOpeningReadingInput('');
                          setCurrentReadingInput(readingRecord ? readingRecord.currentReading.toString() : '');
                          setReadingError(null);
                          setShowReadingModal(true);
                        }}
                        className="flex-1 py-1.5 border border-[#C8A56A]/30 text-[#C8A56A] hover:bg-[#C8A56A]/10 rounded-lg text-xs font-semibold flex items-center justify-center space-x-1"
                      >
                        <Droplets className="w-3.5 h-3.5" />
                        <span>{readingRecord ? 'Update Reading' : 'Enter Reading'}</span>
                      </button>

                      {bill && ledger.balancePaise > 0 && (
                        <button
                          onClick={() => {
                            setActivePaymentUnit({
                              unitCode: unit.unitId,
                              tenantName: activeTenant?.name,
                              totalReceivablePaise: ledger.balancePaise,
                              billId: bill.id,
                            });
                            setShowPaymentModal(true);
                          }}
                          className="flex-1 py-1.5 bg-[#C8A56A] text-[#171719] font-bold text-xs rounded-lg hover:bg-[#E3C994] transition shadow-sm flex items-center justify-center space-x-1"
                        >
                          <IndianRupee className="w-3.5 h-3.5" />
                          <span>Amount Received</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Meter Reading Entry Modal */}
      {showReadingModal && readingUnit && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#242428] border border-[#C8A56A]/30 rounded-2xl max-w-sm w-full p-6 shadow-2xl text-xs">
            <h2 className="text-base font-bold text-[#C8A56A] mb-1">
              Water Reading: {readingUnit.unitId}
            </h2>
            <p className="text-gray-500 dark:text-gray-400 mb-4">
              Month: {selectedMonth} • Rate: {readingUnit.waterRatePaise} paise per meter unit
            </p>

            {readingError && (
              <div className="mb-3 p-2 rounded bg-red-500/10 border border-red-500/30 text-red-500">
                {readingError}
              </div>
            )}

            <form onSubmit={handleRecordReading} className="space-y-3">
              {readingUnit.previousReading === null || readingUnit.previousReading === undefined ? (
                <div>
                  <label className="block font-semibold mb-1 text-amber-500">
                    Opening Meter Reading (Units) *
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    required
                    value={openingReadingInput}
                    onChange={(e) => setOpeningReadingInput(e.target.value)}
                    placeholder="Enter opening meter reading first"
                    className="w-full p-2.5 rounded-lg border border-amber-500/40 bg-transparent font-mono font-bold text-sm focus:outline-none"
                  />
                  <p className="text-[11px] text-gray-500 mt-1">
                    No prior reading found. Enter the opening reading to compute consumption accurately.
                  </p>
                </div>
              ) : (
                <div className="p-2.5 rounded-lg bg-gray-50 dark:bg-[#171719] border border-[#C8A56A]/20 flex justify-between">
                  <span>Previous Meter Reading:</span>
                  <span className="font-mono font-bold">{readingUnit.previousReading} units</span>
                </div>
              )}

              <div>
                <label className="block font-semibold mb-1">
                  Current Meter Reading (Units) *
                </label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={currentReadingInput}
                  onChange={(e) => setCurrentReadingInput(e.target.value)}
                  placeholder={
                    readingUnit.previousReading !== null && readingUnit.previousReading !== undefined
                      ? `Min: ${readingUnit.previousReading}`
                      : 'Enter current reading'
                  }
                  className="w-full p-2.5 rounded-lg border border-[#C8A56A]/30 bg-transparent font-mono font-bold text-sm focus:outline-none"
                />
              </div>

              {(() => {
                const prev =
                  readingUnit.previousReading !== null && readingUnit.previousReading !== undefined
                    ? Number(readingUnit.previousReading)
                    : parseFloat(openingReadingInput);
                const curr = parseFloat(currentReadingInput);
                if (!isNaN(prev) && !isNaN(curr) && curr >= prev) {
                  const units = curr - prev;
                  const amt = Math.round(units * readingUnit.waterRatePaise);
                  return (
                    <div className="p-2.5 rounded-lg bg-[#C8A56A]/10 border border-[#C8A56A]/30 text-[11px] font-semibold text-[#C8A56A]">
                      {units} units × {readingUnit.waterRatePaise} paise = {formatPaise(amt, { omitDecimalsIfZero: false })}
                    </div>
                  );
                }
                return null;
              })()}

              <div className="pt-2 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowReadingModal(false)}
                  className="px-3 py-1.5 border border-gray-400 text-gray-500 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={readingLoading}
                  className="px-4 py-1.5 bg-[#C8A56A] text-[#171719] font-bold rounded-lg hover:bg-[#E3C994]"
                >
                  {readingLoading ? 'Saving...' : 'Save Reading & Bill'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Amount Received Payment Modal */}
      {showPaymentModal && activePaymentUnit && (
        <AmountReceivedModal
          isOpen={showPaymentModal}
          onClose={() => {
            setShowPaymentModal(false);
            setActivePaymentUnit(null);
          }}
          title="Record Water Bill Payment"
          unitCode={activePaymentUnit.unitCode}
          tenantName={activePaymentUnit.tenantName}
          totalReceivablePaise={activePaymentUnit.totalReceivablePaise}
          billId={activePaymentUnit.billId}
          isWaterBill={true}
          onSuccess={fetchWaterData}
        />
      )}
    </div>
  );
}
