'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Wrench,
  Plus,
  IndianRupee,
  Building2,
  User,
  Tag,
  RefreshCw,
  Trash2,
  Pencil,
  Undo2,
  Lock,
} from 'lucide-react';
import { formatPaise, rupeesToPaise } from '@/lib/currency';
import { formatDateIST } from '@/lib/date';

interface UnitOption {
  id: string;
  label: string;
  unitId: string;
}

interface Property {
  id: string;
  name: string;
  units: UnitOption[];
}

interface Expense {
  id: string;
  propertyId: string;
  unitId?: string | null;
  category: string;
  description: string;
  amountPaise: number;
  date: string;
  paidBy: 'OWNER' | 'TENANT';
  recoveredInSettlementId?: string | null;
  property?: { id: string; name: string };
  unit?: { id: string; label: string; unitId: string } | null;
  notes?: string | null;
}

interface ExpenseTotals {
  totalOwnerExpensePaise: number;
  totalTenantExpensePaise: number;
  financialYearTotalPaise: number;
  calendarYearTotalPaise: number;
  propertyTotals: Record<string, number>;
  unitTotals: Record<string, number>;
}

const MAINTENANCE_CATEGORIES = [
  'Plumbing',
  'Electrical',
  'Painting',
  'Civil Work',
  'Carpentry',
  'Flooring',
  'Cleaning',
  'Pest Control',
  'AC / Appliance Repair',
  'Security / CCTV',
  'Lift Maintenance',
  'Common Area',
  'Other',
];

export default function MaintenancePage() {
  const [properties, setProperties] = useState<Property[]>([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string>('');
  const [filterPeriod, setFilterPeriod] = useState<'ALL' | 'FY' | 'CY'>('ALL');
  const [filterCategory, setFilterCategory] = useState<string>('');
  const [filterPaidBy, setFilterPaidBy] = useState<string>('');
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [totals, setTotals] = useState<ExpenseTotals | null>(null);
  const [categories, setCategories] = useState<string[]>(MAINTENANCE_CATEGORIES);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);

  // Undo soft-delete toast
  const [undoItem, setUndoItem] = useState<{ id: string; description: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Form state
  const [formPropertyId, setFormPropertyId] = useState('');
  const [formUnitId, setFormUnitId] = useState('');
  const [formCategory, setFormCategory] = useState('');
  const [formCategoryInput, setFormCategoryInput] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formDate, setFormDate] = useState(new Date().toISOString().slice(0, 10));
  const [formPaidBy, setFormPaidBy] = useState<'OWNER' | 'TENANT'>('OWNER');
  const [formNotes, setFormNotes] = useState('');
  const [showCatDropdown, setShowCatDropdown] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const fetchProperties = useCallback(async () => {
    const res = await fetch('/api/properties');
    if (res.ok) {
      const data = await res.json();
      setProperties(data);
    }
  }, []);

  const fetchCategories = useCallback(async () => {
    const res = await fetch('/api/expenses?categories=1');
    if (res.ok) {
      const data: { id: string; name: string }[] = await res.json();
      const names = data.map((c) => (typeof c === 'string' ? c : c.name)).filter(Boolean);
      const merged = Array.from(new Set([...MAINTENANCE_CATEGORIES, ...names]));
      setCategories(merged);
    }
  }, []);

  const fetchExpenses = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedPropertyId) params.set('propertyId', selectedPropertyId);
      if (filterPeriod !== 'ALL') params.set('period', filterPeriod);
      if (filterCategory) params.set('category', filterCategory);
      if (filterPaidBy) params.set('paidBy', filterPaidBy);

      const res = await fetch(`/api/expenses?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setExpenses(data.expenses || []);
        setTotals({
          totalOwnerExpensePaise: data.totalOwnerExpensePaise || 0,
          totalTenantExpensePaise: data.totalTenantExpensePaise || 0,
          financialYearTotalPaise: data.financialYearTotalPaise || 0,
          calendarYearTotalPaise: data.calendarYearTotalPaise || 0,
          propertyTotals: data.propertyTotals || {},
          unitTotals: data.unitTotals || {},
        });
      }
    } finally {
      setLoading(false);
    }
  }, [selectedPropertyId, filterPeriod, filterCategory, filterPaidBy]);

  useEffect(() => {
    fetchProperties();
    fetchCategories();
  }, [fetchProperties, fetchCategories]);

  useEffect(() => {
    fetchExpenses();
  }, [fetchExpenses]);

  const selectedProperty = properties.find((p) => p.id === formPropertyId);
  const availableUnits = selectedProperty?.units || [];

  const filteredCategories = categories.filter((c) =>
    c.toLowerCase().includes(formCategoryInput.toLowerCase())
  );

  const resetForm = () => {
    setEditingExpenseId(null);
    setFormPropertyId(selectedPropertyId || '');
    setFormUnitId('');
    setFormCategory('');
    setFormCategoryInput('');
    setFormDesc('');
    setFormAmount('');
    setFormDate(new Date().toISOString().slice(0, 10));
    setFormPaidBy('OWNER');
    setFormNotes('');
    setFormError(null);
  };

  const openEdit = (exp: Expense) => {
    setEditingExpenseId(exp.id);
    setFormPropertyId(exp.propertyId);
    setFormUnitId(exp.unitId || '');
    setFormCategory(exp.category);
    setFormCategoryInput(exp.category);
    setFormDesc(exp.description);
    setFormAmount((exp.amountPaise / 100).toString());
    setFormDate(new Date(exp.date).toISOString().slice(0, 10));
    setFormPaidBy(exp.paidBy);
    setFormNotes(exp.notes || '');
    setFormError(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!formPropertyId) {
      setFormError('Please select a property.');
      return;
    }
    const finalCategory = formCategoryInput.trim() || formCategory;
    if (!finalCategory) {
      setFormError('Please enter a category.');
      return;
    }
    if (!formDesc.trim()) {
      setFormError('Please enter a description.');
      return;
    }

    let amountPaise: number;
    try {
      amountPaise = rupeesToPaise(formAmount);
    } catch (err: any) {
      setFormError(err.message || 'Invalid amount');
      return;
    }
    if (amountPaise <= 0) {
      setFormError('Amount must be greater than zero.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/expenses', {
        method: editingExpenseId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(editingExpenseId ? { id: editingExpenseId } : {}),
          propertyId: formPropertyId,
          unitId: formUnitId || null,
          category: finalCategory,
          description: formDesc.trim(),
          amountPaise,
          date: formDate,
          paidBy: formPaidBy,
          notes: formNotes.trim() || undefined,
        }),
      });
      if (res.ok) {
        setFormSuccess(editingExpenseId ? 'Expense updated.' : 'Expense recorded successfully.');
        setTimeout(() => setFormSuccess(null), 3000);
        resetForm();
        setShowForm(false);
        await fetchExpenses();
        await fetchCategories();
      } else {
        const err = await res.json();
        setFormError(err.error || 'Failed to save expense');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (exp: Expense) => {
    setActionError(null);
    const res = await fetch(`/api/expenses?id=${encodeURIComponent(exp.id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const err = await res.json();
      setActionError(err.error || 'Failed to delete expense');
      return;
    }
    setUndoItem({ id: exp.id, description: exp.description });
    setTimeout(() => {
      setUndoItem((curr) => (curr?.id === exp.id ? null : curr));
    }, 10000);
    await fetchExpenses();
  };

  const handleUndoDelete = async () => {
    if (!undoItem) return;
    const res = await fetch('/api/expenses', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: undoItem.id, action: 'restore' }),
    });
    if (res.ok) {
      setUndoItem(null);
      await fetchExpenses();
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <Wrench className="w-6 h-6 text-[#C8A56A]" />
            Repairs &amp; Maintenance
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Track property and unit expenses. Tenant-paid expenses are recorded for audit and excluded from owner totals.
          </p>
        </div>
        <button
          onClick={() => {
            if (!showForm) resetForm();
            setShowForm(!showForm);
          }}
          className="flex items-center gap-2 px-4 py-2 bg-[#C8A56A] text-[#171719] rounded-md text-sm font-semibold hover:bg-[#E3C994] transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add Expense
        </button>
      </div>

      {actionError && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-500 text-xs">
          {actionError}
        </div>
      )}

      {formSuccess && (
        <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
          {formSuccess}
        </div>
      )}

      {undoItem && (
        <div className="p-3 rounded-lg bg-[#242428] border border-[#C8A56A]/40 text-white text-xs flex items-center justify-between gap-3">
          <span>
            Deleted expense: <strong>{undoItem.description}</strong>
          </span>
          <button
            onClick={handleUndoDelete}
            className="inline-flex items-center gap-1 px-3 py-1 rounded bg-[#C8A56A] text-[#171719] font-bold hover:bg-[#E3C994]"
          >
            <Undo2 className="w-3.5 h-3.5" />
            Undo
          </button>
        </div>
      )}

      {/* Add / Edit Expense Form */}
      {showForm && (
        <div className="bg-white dark:bg-[#242428] rounded-lg border border-gray-200 dark:border-[#C8A56A]/20 p-5">
          <h2 className="font-semibold text-gray-900 dark:text-white mb-4">
            {editingExpenseId ? 'Edit Maintenance Expense' : 'Record Maintenance Expense'}
          </h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1.5">
                  Property *
                </label>
                <select
                  value={formPropertyId}
                  onChange={(e) => {
                    setFormPropertyId(e.target.value);
                    setFormUnitId('');
                  }}
                  className="w-full px-3 py-2.5 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#171719] text-sm text-gray-900 dark:text-white"
                >
                  <option value="">Select property</option>
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1.5">
                  Unit (optional)
                </label>
                <select
                  value={formUnitId}
                  onChange={(e) => setFormUnitId(e.target.value)}
                  disabled={!formPropertyId}
                  className="w-full px-3 py-2.5 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#171719] text-sm text-gray-900 dark:text-white disabled:opacity-50"
                >
                  <option value="">All / Common Property Area</option>
                  {availableUnits.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.unitId} — {u.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="relative">
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1.5">
                  Category *
                </label>
                <input
                  type="text"
                  value={formCategoryInput}
                  onChange={(e) => {
                    setFormCategoryInput(e.target.value);
                    setShowCatDropdown(true);
                  }}
                  onFocus={() => setShowCatDropdown(true)}
                  onBlur={() => setTimeout(() => setShowCatDropdown(false), 150)}
                  placeholder="Choose or type new category"
                  className="w-full px-3 py-2.5 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#171719] text-sm text-gray-900 dark:text-white"
                />
                {showCatDropdown && (
                  <div className="absolute z-10 mt-1 w-full bg-white dark:bg-[#242428] border border-gray-200 dark:border-[#C8A56A]/30 rounded-md shadow-lg max-h-40 overflow-auto">
                    {filteredCategories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onMouseDown={() => {
                          setFormCategoryInput(cat);
                          setFormCategory(cat);
                          setShowCatDropdown(false);
                        }}
                        className="w-full text-left px-3 py-2 text-sm hover:bg-[#C8A56A]/10 text-gray-900 dark:text-white"
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1.5">
                  Date *
                </label>
                <input
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="w-full px-3 py-2.5 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#171719] text-sm text-gray-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1.5">
                  Description *
                </label>
                <input
                  type="text"
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="e.g. Fixed leaking pipe in bathroom"
                  className="w-full px-3 py-2.5 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#171719] text-sm text-gray-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1.5">
                  Amount (₹) *
                </label>
                <div className="relative">
                  <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                  <input
                    type="text"
                    inputMode="decimal"
                    value={formAmount}
                    onChange={(e) => setFormAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full pl-8 pr-3 py-2.5 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#171719] text-sm text-gray-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1.5">
                  Paid By
                </label>
                <div className="flex gap-4 pt-1">
                  {(['OWNER', 'TENANT'] as const).map((opt) => (
                    <label key={opt} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        checked={formPaidBy === opt}
                        onChange={() => setFormPaidBy(opt)}
                        className="accent-[#C8A56A]"
                      />
                      <span className="text-sm text-gray-700 dark:text-gray-300">
                        {opt === 'OWNER' ? 'Owner' : 'Tenant (Excluded from Owner Totals)'}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1.5">
                  Notes (optional)
                </label>
                <textarea
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  rows={2}
                  placeholder="Vendor name, invoice number, etc."
                  className="w-full px-3 py-2.5 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#171719] text-sm text-gray-900 dark:text-white resize-none"
                />
              </div>
            </div>

            {formError && <p className="text-sm text-red-600 dark:text-red-400">{formError}</p>}

            <div className="flex gap-3">
              <button
                type="submit"
                disabled={submitting}
                className="flex items-center gap-2 px-5 py-2.5 bg-[#C8A56A] text-[#171719] rounded-md text-sm font-semibold hover:bg-[#E3C994] disabled:opacity-50 transition-colors"
              >
                {submitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                {submitting ? 'Saving...' : editingExpenseId ? 'Update Expense' : 'Save Expense'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  resetForm();
                }}
                className="px-4 py-2.5 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md text-sm text-gray-700 dark:text-gray-300"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Totals Summary (Owner Paid only + FY/CY + Tenant Paid audit) */}
      {totals && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-[#242428] rounded-lg border border-gray-200 dark:border-[#C8A56A]/20 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-[#C8A56A]">Filtered Owner Total</p>
            <p className="text-xl font-bold tabular-nums mt-1 text-gray-900 dark:text-white">
              {formatPaise(totals.totalOwnerExpensePaise)}
            </p>
          </div>
          <div className="bg-white dark:bg-[#242428] rounded-lg border border-gray-200 dark:border-[#C8A56A]/20 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-[#C8A56A]">Financial Year (Owner)</p>
            <p className="text-xl font-bold tabular-nums mt-1 text-blue-600 dark:text-blue-400">
              {formatPaise(totals.financialYearTotalPaise)}
            </p>
          </div>
          <div className="bg-white dark:bg-[#242428] rounded-lg border border-gray-200 dark:border-[#C8A56A]/20 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-[#C8A56A]">Calendar Year (Owner)</p>
            <p className="text-xl font-bold tabular-nums mt-1 text-amber-600 dark:text-amber-400">
              {formatPaise(totals.calendarYearTotalPaise)}
            </p>
          </div>
          <div className="bg-white dark:bg-[#242428] rounded-lg border border-gray-200 dark:border-[#C8A56A]/20 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-gray-400">Tenant Paid (Excluded)</p>
            <p className="text-xl font-bold tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
              {formatPaise(totals.totalTenantExpensePaise)}
            </p>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="flex-1 min-w-44">
          <select
            value={selectedPropertyId}
            onChange={(e) => setSelectedPropertyId(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#242428] text-sm text-gray-900 dark:text-white"
          >
            <option value="">All Properties</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-36">
          <select
            value={filterPeriod}
            onChange={(e) => setFilterPeriod(e.target.value as 'ALL' | 'FY' | 'CY')}
            className="w-full px-3 py-2 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#242428] text-sm text-gray-900 dark:text-white"
          >
            <option value="ALL">All Periods</option>
            <option value="FY">Current Financial Year</option>
            <option value="CY">Current Calendar Year</option>
          </select>
        </div>
        <div className="min-w-40">
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#242428] text-sm text-gray-900 dark:text-white"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-36">
          <select
            value={filterPaidBy}
            onChange={(e) => setFilterPaidBy(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#242428] text-sm text-gray-900 dark:text-white"
          >
            <option value="">All Payers</option>
            <option value="OWNER">Owner Paid</option>
            <option value="TENANT">Tenant Paid</option>
          </select>
        </div>
        {loading && <RefreshCw className="w-4 h-4 text-[#C8A56A] animate-spin" />}
      </div>

      {/* Expense List */}
      {loading && expenses.length === 0 ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-14 rounded-lg bg-gray-200 dark:bg-[#242428] animate-pulse" />
          ))}
        </div>
      ) : expenses.length === 0 ? (
        <div className="text-center py-16 text-gray-400 dark:text-gray-500">
          <Wrench className="w-12 h-12 mx-auto mb-4 text-gray-300 dark:text-gray-600" />
          <p className="font-medium">No maintenance expenses recorded.</p>
          <p className="text-sm mt-1">Adjust filters or add your first expense above.</p>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#242428] rounded-lg border border-gray-200 dark:border-[#C8A56A]/20 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 dark:border-[#C8A56A]/10 bg-gray-50 dark:bg-[#171719]/50">
                  <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Date</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Property / Unit</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Category</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Description</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Paid By</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Amount</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Actions</th>
                </tr>
              </thead>
              <tbody>
                {expenses.map((exp) => {
                  const isLocked = Boolean(exp.recoveredInSettlementId);
                  return (
                    <tr
                      key={exp.id}
                      className="border-b border-gray-100 dark:border-[#C8A56A]/10 last:border-0 hover:bg-gray-50 dark:hover:bg-[#171719]/30 transition-colors"
                    >
                      <td className="px-4 py-3 text-gray-600 dark:text-gray-400 whitespace-nowrap">
                        {formatDateIST(exp.date)}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-600 dark:text-gray-300">
                        <div className="font-semibold">{exp.property?.name || 'Property'}</div>
                        <div className="text-gray-400">
                          {exp.unit ? `${exp.unit.unitId} — ${exp.unit.label}` : 'Common Area'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#C8A56A]/10 text-[#C8A56A] text-xs font-medium">
                          <Tag className="w-3 h-3" /> {exp.category}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-700 dark:text-gray-300">
                        {exp.description}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full ${
                            exp.paidBy === 'TENANT'
                              ? 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400'
                              : 'bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400'
                          }`}
                        >
                          {exp.paidBy === 'TENANT' ? <User className="w-3 h-3" /> : <Building2 className="w-3 h-3" />}
                          {exp.paidBy === 'TENANT' ? 'Tenant' : 'Owner'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-gray-900 dark:text-white whitespace-nowrap">
                        {formatPaise(exp.amountPaise)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {isLocked ? (
                          <span
                            title="Recovered in Settlement"
                            className="inline-flex items-center gap-1 text-[11px] text-amber-500 font-semibold"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            Settled
                          </span>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <button
                              onClick={() => openEdit(exp)}
                              className="p-1.5 rounded hover:bg-[#C8A56A]/15 text-[#C8A56A]"
                              title="Edit expense"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDelete(exp)}
                              className="p-1.5 rounded hover:bg-red-500/15 text-red-500"
                              title="Delete expense"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
