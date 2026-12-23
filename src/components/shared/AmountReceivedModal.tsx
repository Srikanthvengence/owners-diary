'use client';

import React, { useState } from 'react';
import { formatPaise, safeRupeesToPaise } from '@/lib/currency';
import { X, CheckCircle2, AlertCircle, ArrowRight } from 'lucide-react';

interface AmountReceivedModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  unitCode: string;
  tenantName?: string;
  totalReceivablePaise: number;
  billId?: string;
  advanceRecordId?: string;
  isWaterBill?: boolean;
  onSuccess: () => void;
}

export const AmountReceivedModal: React.FC<AmountReceivedModalProps> = ({
  isOpen,
  onClose,
  title,
  unitCode,
  tenantName,
  totalReceivablePaise,
  billId,
  advanceRecordId,
  isWaterBill = false,
  onSuccess,
}) => {
  const [rupeesInput, setRupeesInput] = useState<string>((totalReceivablePaise / 100).toString());
  const [paymentDate, setPaymentDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [paymentMode, setPaymentMode] = useState<string>('UPI');
  const [notes, setNotes] = useState<string>('');
  const [promisedDate, setPromisedDate] = useState<string>('');
  const [shortfallOption, setShortfallOption] = useState<'balance' | 'discount'>('balance');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const enteredPaise = safeRupeesToPaise(rupeesInput || '0');
  const isOverpayment = enteredPaise > totalReceivablePaise;
  const isPartial = enteredPaise < totalReceivablePaise;
  const remainingBalancePaise = Math.max(0, totalReceivablePaise - enteredPaise);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (enteredPaise <= 0) {
      setError('Amount received must be greater than ₹0');
      return;
    }

    if (isOverpayment) {
      setError(
        `Amount entered (${formatPaise(enteredPaise)}) exceeds total receivable (${formatPaise(totalReceivablePaise)}). Overpayment is not allowed.`
      );
      return;
    }

    if (isPartial && shortfallOption === 'balance' && !promisedDate) {
      setError('Next promised due date is required for balance amounts');
      return;
    }

    setLoading(true);

    try {
      let endpoint = '/api/rent';
      const payload: Record<string, unknown> = {
        amountPaise: enteredPaise,
        date: paymentDate,
        mode: paymentMode,
        note: notes,
      };

      if (billId) {
        endpoint = isWaterBill ? '/api/water' : '/api/rent';
        payload.billId = billId;
        payload.promisedDate = isPartial && shortfallOption === 'balance' ? promisedDate : undefined;
        payload.isDiscount = isPartial && shortfallOption === 'discount';
      } else if (advanceRecordId) {
        endpoint = '/api/advances';
        payload.advanceRecordId = advanceRecordId;
        payload.nextDueDate = isPartial ? promisedDate : undefined;
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to record payment');
      } else {
        onSuccess();
        onClose();
      }
    } catch {
      setError('Network error recording payment');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#242428] border border-[#C8A56A]/30 rounded-2xl max-w-md w-full p-6 shadow-2xl text-xs relative">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-gray-400 hover:text-[#C8A56A] transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="mb-4">
          <span className="text-[10px] uppercase font-bold tracking-wider text-[#C8A56A]">
            Financial Ledger Entry
          </span>
          <h2 className="text-base font-bold text-[#171719] dark:text-[#F5F0E6] mt-0.5">
            {title}
          </h2>
          <p className="text-gray-500 dark:text-gray-400 mt-0.5">
            Unit: <span className="font-semibold text-[#C8A56A]">{unitCode}</span>
            {tenantName && ` • Tenant: ${tenantName}`}
          </p>
        </div>

        {error && (
          <div className="mb-4 p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="p-3 rounded-xl bg-[#C8A56A]/10 border border-[#C8A56A]/20 flex justify-between items-center">
            <span className="font-semibold text-gray-700 dark:text-gray-300">Total Receivable:</span>
            <span className="text-sm font-bold text-[#C8A56A] tabular-nums">
              {formatPaise(totalReceivablePaise)}
            </span>
          </div>

          <div>
            <label className="block font-semibold text-gray-700 dark:text-gray-300 mb-1">
              Amount Received (in Rupees ₹)
            </label>
            <input
              type="number"
              step="0.01"
              required
              value={rupeesInput}
              onChange={(e) => setRupeesInput(e.target.value)}
              className="w-full p-2.5 rounded-lg border border-[#C8A56A]/30 bg-transparent text-sm font-bold tabular-nums focus:outline-none focus:border-[#C8A56A]"
            />
          </div>

          {/* Partial Payment warning and next due date */}
          {isPartial && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
              <div className="flex items-center space-x-1.5 text-amber-600 dark:text-amber-400 font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Partial Payment: Remaining Balance {formatPaise(remainingBalancePaise)}</span>
              </div>

              {isWaterBill && (
                <div className="flex gap-2 pt-1">
                  <label className="flex items-center space-x-1.5 text-[11px] cursor-pointer">
                    <input
                      type="radio"
                      name="shortfall"
                      checked={shortfallOption === 'balance'}
                      onChange={() => setShortfallOption('balance')}
                    />
                    <span>Carry Forward Balance</span>
                  </label>
                  <label className="flex items-center space-x-1.5 text-[11px] cursor-pointer">
                    <input
                      type="radio"
                      name="shortfall"
                      checked={shortfallOption === 'discount'}
                      onChange={() => setShortfallOption('discount')}
                    />
                    <span>Write Off as Discount</span>
                  </label>
                </div>
              )}

              {shortfallOption === 'balance' && (
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Promised Next Due Date for Balance *
                  </label>
                  <input
                    type="date"
                    required
                    value={promisedDate}
                    onChange={(e) => setPromisedDate(e.target.value)}
                    className="w-full p-1.5 rounded-lg border border-amber-500/40 bg-transparent text-xs focus:outline-none"
                  />
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Receipt Date
              </label>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent text-xs focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Payment Mode
              </label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value)}
                className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-white dark:bg-[#171719] text-xs focus:outline-none"
              >
                <option value="UPI">UPI / GPay / PhonePe</option>
                <option value="BANK_TRANSFER">Bank Transfer (NEFT/IMPS)</option>
                <option value="CASH">Cash</option>
                <option value="CHEQUE">Cheque</option>
                <option value="CARD">Credit/Debit Card</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-gray-700 dark:text-gray-300 mb-1">
              Receipt Note / Reference (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. UPI Ref 412093849102"
              className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent text-xs focus:outline-none"
            />
          </div>

          <div className="pt-2 flex justify-end space-x-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-lg border border-gray-400/40 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || isOverpayment}
              className="px-4 py-2 bg-[#C8A56A] text-[#171719] font-bold rounded-lg hover:bg-[#E3C994] transition shadow-md disabled:opacity-50 flex items-center space-x-1.5"
            >
              {loading ? (
                <span>Recording...</span>
              ) : (
                <>
                  <span>Save Receipt</span>
                  <CheckCircle2 className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
