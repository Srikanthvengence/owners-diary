'use client';

import React, { useState, useEffect } from 'react';
import { ShieldCheck, IndianRupee, AlertCircle, Calendar, Plus } from 'lucide-react';
import { formatPaise } from '@/lib/currency';
import { formatDateIST } from '@/lib/date';
import { AmountReceivedModal } from '@/components/shared/AmountReceivedModal';

export default function AdvancesPage() {
  const [properties, setProperties] = useState<any[]>([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Amount Received Modal state
  const [activeUnit, setActiveUnit] = useState<any | null>(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);

  const fetchAdvances = async () => {
    try {
      const res = await fetch('/api/advances');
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
    fetchAdvances();
  }, []);

  const selectedProperty = properties.find((p) => p.id === selectedPropertyId);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#C8A56A]/20 pb-4">
        <div>
          <h1 className="text-xl font-bold text-[#C8A56A]">Advance &amp; Security Deposits Ledger</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Refundable tenant security deposits and lease lump sums held in trust (Liabilities).
          </p>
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
                No units found for this property.
              </div>
            ) : (
              selectedProperty.units.map((unit: any) => {
                const tenancy = unit.tenancies[0];
                const advanceRecord = tenancy?.advanceRecords[0];
                const fixedAdvance = advanceRecord?.fixedAmount || unit.fixedAdvance || unit.leaseAmount || 0;
                const receivedAmount = advanceRecord?.receivedAmount || 0;
                const balance = Math.max(0, fixedAdvance - receivedAmount);
                const isPartial = balance > 0 && receivedAmount > 0;
                const isPaidFull = receivedAmount >= fixedAdvance && fixedAdvance > 0;
                const isUnpaid = receivedAmount === 0 && fixedAdvance > 0;

                // Reddish card styling if partial payment
                const cardClass = isPartial
                  ? 'card-partial-payment'
                  : 'bg-white dark:bg-[#242428]';

                return (
                  <div
                    key={unit.id}
                    className={`p-4 rounded-xl border border-[#C8A56A]/20 shadow-sm flex flex-col justify-between transition space-y-3 ${cardClass}`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-[#C8A56A] tracking-wider">
                          {unit.unitId}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            isPaidFull
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : isPartial
                              ? 'bg-red-500/15 text-red-600 dark:text-red-400 font-bold'
                              : 'bg-amber-500/15 text-amber-500'
                          }`}
                        >
                          {isPaidFull ? 'Deposit Paid' : isPartial ? 'Partial Balance' : 'Pending Advance'}
                        </span>
                      </div>

                      <h3 className="font-bold text-sm text-[#171719] dark:text-[#F5F0E6] mt-1">
                        {unit.label}
                      </h3>
                      <p className="text-[11px] text-gray-500 dark:text-gray-400">
                        {tenancy?.tenant ? `Tenant: ${tenancy.tenant.name}` : 'Vacant Unit'}
                      </p>
                    </div>

                    {/* Deposit Financial Breakdown */}
                    <div className="p-2.5 rounded-lg bg-gray-50 dark:bg-[#171719] border border-[#C8A56A]/10 text-xs space-y-1.5">
                      <div className="flex justify-between">
                        <span className="text-gray-500 dark:text-gray-400">Fixed Advance Required:</span>
                        <span className="font-bold tabular-nums">{formatPaise(fixedAdvance)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-500 dark:text-gray-400">Amount Received:</span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                          {formatPaise(receivedAmount)}
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-[#C8A56A]/10 pt-1">
                        <span className="text-gray-500 dark:text-gray-400">Remaining Balance:</span>
                        <span className={`font-bold tabular-nums ${balance > 0 ? 'text-red-500' : 'text-gray-400'}`}>
                          {formatPaise(balance)}
                        </span>
                      </div>

                      {isPartial && advanceRecord?.nextDueDate && (
                        <div className="pt-1 text-[10px] text-red-500 font-semibold flex items-center space-x-1">
                          <Calendar className="w-3.5 h-3.5" />
                          <span>Promised Balance Date: {formatDateIST(advanceRecord.nextDueDate)}</span>
                        </div>
                      )}
                    </div>

                    {/* Amount Received Action Button */}
                    {tenancy && balance > 0 && (
                      <button
                        onClick={() => {
                          setActiveUnit({
                            unitCode: unit.unitId,
                            tenantName: tenancy.tenant.name,
                            totalReceivablePaise: balance,
                            advanceRecordId: advanceRecord?.id,
                          });
                          setShowPaymentModal(true);
                        }}
                        className="w-full py-2 bg-[#C8A56A] text-[#171719] font-bold text-xs rounded-lg hover:bg-[#E3C994] transition shadow-sm flex items-center justify-center space-x-1"
                      >
                        <IndianRupee className="w-3.5 h-3.5" />
                        <span>Amount Received</span>
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Amount Received Modal */}
      {showPaymentModal && activeUnit && (
        <AmountReceivedModal
          isOpen={showPaymentModal}
          onClose={() => {
            setShowPaymentModal(false);
            setActiveUnit(null);
          }}
          title="Record Security Deposit Receipt"
          unitCode={activeUnit.unitCode}
          tenantName={activeUnit.tenantName}
          totalReceivablePaise={activeUnit.totalReceivablePaise}
          advanceRecordId={activeUnit.advanceRecordId}
          onSuccess={fetchAdvances}
        />
      )}
    </div>
  );
}
