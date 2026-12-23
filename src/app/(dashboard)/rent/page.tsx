'use client';

import React, { useState, useEffect } from 'react';
import {
  IndianRupee,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Ban,
  RefreshCw,
  Plus,
} from 'lucide-react';
import { formatPaise } from '@/lib/currency';
import { formatDateIST, formatMonthYear } from '@/lib/date';
import { AmountReceivedModal } from '@/components/shared/AmountReceivedModal';
import { TwelveMonthTracker } from '@/components/shared/TwelveMonthTracker';

export default function RentPage() {
  const [properties, setProperties] = useState<any[]>([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string>(new Date().toISOString().slice(0, 7)); // YYYY-MM
  const [loading, setLoading] = useState(true);

  // Amount Received modal state
  const [activePaymentUnit, setActivePaymentUnit] = useState<any | null>(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);

  // Vacancy Claim modal state
  const [claimUnit, setClaimUnit] = useState<any | null>(null);
  const [claimReason, setClaimReason] = useState('');
  const [showClaimModal, setShowClaimModal] = useState(false);
  const [claimLoading, setClaimLoading] = useState(false);

  const fetchRentData = async () => {
    try {
      const queryParams = new URLSearchParams();
      if (selectedMonth) queryParams.append('month', `${selectedMonth}-01`);

      const res = await fetch(`/api/rent?${queryParams.toString()}`);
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
    fetchRentData();
  }, [selectedMonth]);

  const handleClaimVacancy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimUnit) return;
    setClaimLoading(true);

    try {
      const res = await fetch('/api/vacancies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          unitId: claimUnit.id,
          month: `${selectedMonth}-01`,
          reason: claimReason,
        }),
      });

      if (res.ok) {
        setShowClaimModal(false);
        setClaimUnit(null);
        setClaimReason('');
        await fetchRentData();
      }
    } finally {
      setClaimLoading(false);
    }
  };

  const handleGenerateBills = async () => {
    setLoading(true);
    try {
      await fetch('/api/rent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate_bills', month: `${selectedMonth}-01` }),
      });
      await fetchRentData();
    } finally {
      setLoading(false);
    }
  };

  const selectedProperty = properties.find((p) => p.id === selectedPropertyId);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#C8A56A]/20 pb-4">
        <div>
          <h1 className="text-xl font-bold text-[#C8A56A]">Rent Collection &amp; Ledger</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Monthly rent generation, carry-forward arrears, vacancy waivers, and 12-month trackers.
          </p>
        </div>

        <div className="flex items-center space-x-2">
          {/* Month Picker */}
          <div className="flex items-center space-x-1.5 bg-white dark:bg-[#242428] border border-[#C8A56A]/30 rounded-xl px-3 py-1.5 shadow-sm text-xs">
            <Calendar className="w-3.5 h-3.5 text-[#C8A56A]" />
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="bg-transparent font-bold text-[#C8A56A] focus:outline-none"
            />
          </div>

          <button
            onClick={handleGenerateBills}
            className="px-3 py-1.5 bg-[#C8A56A] text-[#171719] font-bold text-xs rounded-lg hover:bg-[#E3C994] transition shadow-sm flex items-center space-x-1"
            title="Generate monthly rent bills for all active tenancies"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Generate Bills</span>
          </button>
        </div>
      </div>

      {/* Property Selector Tabs */}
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
                No rental units configured for this property.
              </div>
            ) : (
              selectedProperty.units.map((unit: any) => {
                const tenancy = unit.tenancies[0];
                const activeTenant = tenancy?.tenant;
                const ledger = unit.ledger;
                const tracker = unit.tracker || [];

                const bill = ledger.currentBill;
                const isPaid = bill?.status === 'PAID';
                const isPartial = bill?.status === 'PARTIAL';
                const isVacantWaived = bill?.status === 'VACANT_WAIVED';
                const isOverdue = ledger.isOverdue && ledger.balancePaise > 0;

                // Status Card Color Language (Section 2)
                let cardClass = 'bg-white dark:bg-[#242428]';
                let statusBadge = (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-gray-500/10 text-gray-400">
                    PENDING BILL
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
                      <span>Rent Received</span>
                    </span>
                  );
                } else if (isPartial) {
                  cardClass = 'card-partial-payment';
                  statusBadge = (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-500/20 text-red-600 dark:text-red-400">
                      PARTIAL PAYMENT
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
                } else if (bill) {
                  statusBadge = (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-500">
                      Unpaid (Due Soon)
                    </span>
                  );
                }

                return (
                  <div
                    key={unit.id}
                    className={`p-4 rounded-xl border border-[#C8A56A]/20 shadow-sm flex flex-col justify-between transition space-y-3 ${cardClass}`}
                  >
                    <div>
                      {/* Unit Header */}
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
                        {activeTenant ? `Tenant: ${activeTenant.name}` : 'Vacant Unit'}
                      </p>
                    </div>

                    {/* Ledger Breakdown (Previous dues + This month + Total payable) */}
                    <div className="p-2.5 rounded-lg bg-gray-50 dark:bg-[#171719] border border-[#C8A56A]/10 text-xs space-y-1">
                      <div className="flex justify-between">
                        <span className="text-gray-500 dark:text-gray-400">Agreed Rent:</span>
                        <span className="font-semibold tabular-nums">{formatPaise(unit.fixedRent)}</span>
                      </div>
                      {ledger.previousDuesPaise > 0 && (
                        <div className="flex justify-between text-red-500 font-semibold">
                          <span>Previous Carried Dues:</span>
                          <span className="tabular-nums">+ {formatPaise(ledger.previousDuesPaise)}</span>
                        </div>
                      )}
                      <div className="flex justify-between">
                        <span className="text-gray-500 dark:text-gray-400">This Month Receivable:</span>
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
                        <span className="text-gray-500 dark:text-gray-400">Current Balance:</span>
                        <span className={`tabular-nums ${ledger.balancePaise > 0 ? 'text-red-500' : 'text-gray-400'}`}>
                          {formatPaise(ledger.balancePaise)}
                        </span>
                      </div>

                      {bill?.promisedDate && (
                        <div className="pt-1 text-[10px] text-red-500 font-semibold flex items-center space-x-1">
                          <Clock className="w-3 h-3" />
                          <span>Promised Balance: {formatDateIST(bill.promisedDate)}</span>
                        </div>
                      )}
                    </div>

                    {/* 12-Month Tracker */}
                    <TwelveMonthTracker items={tracker} />

                    {/* Action Buttons: Amount Received & Claim Vacancy */}
                    <div className="flex space-x-2 pt-1">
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

                      {!isVacantWaived && (
                        <button
                          onClick={() => {
                            setClaimUnit(unit);
                            setShowClaimModal(true);
                          }}
                          className="px-2.5 py-1.5 border border-[#C8A56A]/30 text-gray-500 dark:text-gray-400 hover:text-[#C8A56A] rounded-lg text-xs font-semibold transition"
                          title="Claim vacancy for this month (waives rent & water)"
                        >
                          Claim Vacancy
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

      {/* Amount Received Modal */}
      {showPaymentModal && activePaymentUnit && (
        <AmountReceivedModal
          isOpen={showPaymentModal}
          onClose={() => {
            setShowPaymentModal(false);
            setActivePaymentUnit(null);
          }}
          title="Record Monthly Rent Payment"
          unitCode={activePaymentUnit.unitCode}
          tenantName={activePaymentUnit.tenantName}
          totalReceivablePaise={activePaymentUnit.totalReceivablePaise}
          billId={activePaymentUnit.billId}
          onSuccess={fetchRentData}
        />
      )}

      {/* Claim Vacancy Confirmation Modal */}
      {showClaimModal && claimUnit && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#242428] border border-[#C8A56A]/30 rounded-2xl max-w-md w-full p-6 shadow-2xl text-xs">
            <h2 className="text-base font-bold text-[#C8A56A] mb-2">
              Claim Vacancy for Unit {claimUnit.unitId}
            </h2>
            <p className="text-gray-500 dark:text-gray-400 mb-4 leading-relaxed">
              Claiming vacancy for <strong>{selectedMonth}</strong> will record ₹0 receivable for rent
              and automatically waive the water bill for this month.
            </p>

            <form onSubmit={handleClaimVacancy} className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Reason for Vacancy (Optional)</label>
                <textarea
                  rows={2}
                  value={claimReason}
                  onChange={(e) => setClaimReason(e.target.value)}
                  placeholder="e.g. Tenant vacated end of previous month, flat undergoing painting."
                  className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent focus:outline-none"
                />
              </div>

              <div className="pt-2 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowClaimModal(false)}
                  className="px-3 py-1.5 border border-gray-400 text-gray-500 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={claimLoading}
                  className="px-4 py-1.5 bg-yellow-500 text-[#171719] font-bold rounded-lg hover:bg-yellow-400 transition"
                >
                  {claimLoading ? 'Claiming...' : 'Confirm Vacancy Claim'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
