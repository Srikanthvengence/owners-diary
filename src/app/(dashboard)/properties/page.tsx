'use client';

import React, { useState, useEffect } from 'react';
import {
  Building2,
  Plus,
  Edit2,
  Trash2,
  History,
  CheckSquare,
  Droplets,
  Zap,
  Users,
  AlertCircle,
  X,
  Sliders,
  Settings,
} from 'lucide-react';
import { formatPaise, rupeesToPaise } from '@/lib/currency';

export default function PropertiesPage() {
  const [properties, setProperties] = useState<any[]>([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Modals
  const [showAddPropertyModal, setShowAddPropertyModal] = useState(false);
  const [showEditPropertyModal, setShowEditPropertyModal] = useState(false);
  const [showDeletePropertyModal, setShowDeletePropertyModal] = useState(false);
  const [showAddUnitModal, setShowAddUnitModal] = useState(false);
  const [showFieldBuilderModal, setShowFieldBuilderModal] = useState(false);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [editingUnit, setEditingUnit] = useState<any | null>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Form states
  const [propName, setPropName] = useState('');
  const [propCode, setPropCode] = useState('');
  const [propAddress, setPropAddress] = useState('');
  const [propNotes, setPropNotes] = useState('');

  // Unit form state
  const [unitLabel, setUnitLabel] = useState('');
  const [unitType, setUnitType] = useState<'RESIDENTIAL' | 'COMMERCIAL'>('RESIDENTIAL');
  const [unitSqft, setUnitSqft] = useState('');
  const [unitIncomeType, setUnitIncomeType] = useState<'RENT' | 'LEASE' | 'SELF_OCCUPIED'>('RENT');
  const [unitRent, setUnitRent] = useState('');
  const [unitAdvance, setUnitAdvance] = useState('');
  const [unitLeaseAmount, setUnitLeaseAmount] = useState('');
  const [unitWaterApplicable, setUnitWaterApplicable] = useState(true);
  const [unitWaterRate, setUnitWaterRate] = useState('25');
  const [unitDueDay, setUnitDueDay] = useState('5');
  const [unitElecDueDay, setUnitElecDueDay] = useState('10');
  const [unitElecMethod, setUnitElecMethod] = useState<'MANUAL' | 'METER_READING'>('MANUAL');
  const [unitElecRateRupees, setUnitElecRateRupees] = useState('8.00');
  const [unitElecCustomRate, setUnitElecCustomRate] = useState(false);

  // Tenant Field Builder state
  const [tenantFields, setTenantFields] = useState<any[]>([]);
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldType, setNewFieldType] = useState('TEXT');
  const [newFieldRequired, setNewFieldRequired] = useState(false);

  const fetchProperties = async () => {
    try {
      const res = await fetch('/api/properties');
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

  const fetchTenantFields = async () => {
    try {
      const res = await fetch('/api/tenants/fields');
      if (res.ok) {
        setTenantFields(await res.json());
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    fetchProperties();
    fetchTenantFields();
  }, []);

  const handleCreateProperty = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/properties', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: propName,
          code: propCode,
          address: propAddress,
          notes: propNotes,
        }),
      });
      if (res.ok) {
        setShowAddPropertyModal(false);
        setPropName('');
        setPropCode('');
        setPropAddress('');
        setPropNotes('');
        await fetchProperties();
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleCreateUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPropertyId) return;
    setActionError(null);

    const payload = {
      propertyId: selectedPropertyId,
      label: unitLabel,
      unitType,
      sqft: unitSqft ? parseInt(unitSqft, 10) : undefined,
      incomeType: unitIncomeType,
      fixedRent: rupeesToPaise(unitRent || '0'),
      fixedAdvance: rupeesToPaise(unitAdvance || '0'),
      leaseAmount: rupeesToPaise(unitLeaseAmount || '0'),
      waterApplicable: unitWaterApplicable,
      waterRatePaise: parseInt(unitWaterRate, 10),
      dueDay: parseInt(unitDueDay, 10),
      electricityDueDay: parseInt(unitElecDueDay, 10),
      electricityBillingMethod: unitElecMethod,
      electricityRatePaise: rupeesToPaise(unitElecRateRupees || '8'),
    };

    try {
      const res = await fetch('/api/units', {
        method: editingUnit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingUnit ? { unitId: editingUnit.id, ...payload } : payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setActionError(data.error || 'Failed to save unit');
        return;
      }

      setShowAddUnitModal(false);
      setEditingUnit(null);
      setUnitLabel('');
      setUnitRent('');
      setUnitAdvance('');
      setUnitLeaseAmount('');
      setActionSuccess(editingUnit ? 'Unit updated (applies from next bill).' : 'Unit created.');
      setTimeout(() => setActionSuccess(null), 3500);
      await fetchProperties();
    } catch (e) {
      console.error(e);
    }
  };

  const openEditProperty = (prop: any) => {
    setPropName(prop.name);
    setPropCode(prop.code);
    setPropAddress(prop.address);
    setPropNotes(prop.notes || '');
    setActionError(null);
    setShowEditPropertyModal(true);
  };

  const handleUpdateProperty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPropertyId) return;
    setActionError(null);
    const res = await fetch('/api/properties', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        propertyId: selectedPropertyId,
        name: propName,
        code: propCode,
        address: propAddress,
        notes: propNotes,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setActionError(data.error || 'Failed to update property');
      return;
    }
    setShowEditPropertyModal(false);
    setActionSuccess('Property updated. Existing Unit IDs remain unchanged.');
    setTimeout(() => setActionSuccess(null), 3500);
    await fetchProperties();
  };

  const handleDeleteOrArchiveProperty = async (mode: 'archive' | 'delete') => {
    if (!selectedPropertyId) return;
    setActionError(null);
    const res = await fetch(`/api/properties?id=${selectedPropertyId}&mode=${mode}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (!res.ok) {
      setActionError(data.error || `Failed to ${mode} property`);
      return;
    }
    setShowDeletePropertyModal(false);
    setSelectedPropertyId(null);
    setActionSuccess(`Property ${mode}d successfully.`);
    setTimeout(() => setActionSuccess(null), 3500);
    await fetchProperties();
  };

  const openEditUnit = (unit: any) => {
    setEditingUnit(unit);
    setUnitLabel(unit.label);
    setUnitType(unit.unitType);
    setUnitSqft(unit.sqft ? String(unit.sqft) : '');
    setUnitIncomeType(unit.incomeType);
    setUnitRent(String((unit.fixedRent || 0) / 100));
    setUnitAdvance(String((unit.fixedAdvance || 0) / 100));
    setUnitLeaseAmount(String((unit.leaseAmount || 0) / 100));
    setUnitWaterApplicable(unit.waterApplicable);
    setUnitWaterRate(String(unit.waterRatePaise || 25));
    setUnitDueDay(String(unit.dueDay || 5));
    setUnitElecDueDay(String(unit.electricityDueDay || 10));
    setUnitElecMethod(unit.electricityBillingMethod || 'MANUAL');
    const rateRs = ((unit.electricityRatePaise || 800) / 100).toFixed(2);
    setUnitElecRateRupees(rateRs);
    setUnitElecCustomRate(false);
    setActionError(null);
    setShowAddUnitModal(true);
  };

  const openAuditHistory = async () => {
    setShowAuditModal(true);
    const res = await fetch('/api/properties?audit=true');
    if (res.ok) {
      setAuditLogs(await res.json());
    }
  };

  const handleCreateTenantField = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFieldLabel.trim()) return;

    try {
      const res = await fetch('/api/tenants/fields', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: newFieldLabel,
          type: newFieldType,
          required: newFieldRequired,
        }),
      });
      if (res.ok) {
        setNewFieldLabel('');
        await fetchTenantFields();
      }
    } catch (e) {
      console.error(e);
    }
  };

  const selectedProperty = properties.find((p) => p.id === selectedPropertyId);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#C8A56A]/20 pb-4">
        <div>
          <h1 className="text-xl font-bold text-[#C8A56A]">Properties &amp; Units Master</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Define properties, residential &amp; commercial units, billing terms, and custom tenant fields.
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          <button
            onClick={openAuditHistory}
            className="px-3 py-1.5 border border-[#C8A56A]/30 text-[#C8A56A] hover:bg-[#C8A56A]/10 rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition"
          >
            <History className="w-3.5 h-3.5" />
            <span>Edit History</span>
          </button>
          <button
            onClick={() => setShowFieldBuilderModal(true)}
            className="px-3 py-1.5 border border-[#C8A56A]/30 text-[#C8A56A] hover:bg-[#C8A56A]/10 rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Tenant Fields Builder</span>
          </button>
          <button
            onClick={() => {
              setPropName('');
              setPropCode('');
              setPropAddress('');
              setPropNotes('');
              setActionError(null);
              setShowAddPropertyModal(true);
            }}
            className="px-3 py-1.5 bg-[#C8A56A] text-[#171719] font-bold text-xs rounded-lg hover:bg-[#E3C994] transition shadow-sm flex items-center space-x-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Property</span>
          </button>
        </div>
      </div>

      {actionError && (
        <div className="p-3 rounded-xl bg-[#C74646]/10 border border-[#C74646]/30 text-[#C74646] text-xs flex items-center justify-between">
          <span>{actionError}</span>
          <button onClick={() => setActionError(null)} className="font-bold ml-2">×</button>
        </div>
      )}
      {actionSuccess && (
        <div className="p-3 rounded-xl bg-[#21865B]/10 border border-[#21865B]/30 text-[#21865B] text-xs flex items-center justify-between">
          <span>{actionSuccess}</span>
          <button onClick={() => setActionSuccess(null)} className="font-bold ml-2">×</button>
        </div>
      )}

      {/* Property Selector Tabs */}
      <div className="flex space-x-2 overflow-x-auto pb-2 border-b border-[#C8A56A]/10">
        {properties.map((prop) => (
          <button
            key={prop.id}
            onClick={() => setSelectedPropertyId(prop.id)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition shrink-0 flex items-center space-x-2 ${
              selectedPropertyId === prop.id
                ? 'bg-[#C8A56A] text-[#171719] shadow-sm'
                : 'bg-white dark:bg-[#242428] text-gray-600 dark:text-gray-300 border border-[#C8A56A]/20 hover:border-[#C8A56A]'
            }`}
          >
            <span>{prop.name}</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-black/10">
              {prop.units.length}
            </span>
          </button>
        ))}
      </div>

      {selectedProperty && (
        <div className="space-y-4">
          {/* Property Info Bar & Action */}
          <div className="p-4 rounded-xl bg-white dark:bg-[#242428] border border-[#C8A56A]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center space-x-2">
                <span className="font-bold text-sm text-[#171719] dark:text-[#F5F0E6]">
                  {selectedProperty.name}
                </span>
                <span className="px-2 py-0.5 rounded font-mono text-[10px] font-bold bg-[#C8A56A]/20 text-[#C8A56A]">
                  CODE: {selectedProperty.code}
                </span>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{selectedProperty.address}</p>
            </div>

            <div className="flex items-center flex-wrap gap-2">
              <button
                onClick={() => openEditProperty(selectedProperty)}
                className="px-3 py-1.5 border border-[#C8A56A]/40 text-[#C8A56A] hover:bg-[#C8A56A]/10 font-semibold text-xs rounded-lg transition flex items-center space-x-1"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>Edit Property</span>
              </button>
              <button
                onClick={() => {
                  setActionError(null);
                  setShowDeletePropertyModal(true);
                }}
                className="px-3 py-1.5 border border-[#C74646]/40 text-[#C74646] hover:bg-[#C74646]/10 font-semibold text-xs rounded-lg transition flex items-center space-x-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Archive / Delete</span>
              </button>
              <button
                onClick={() => {
                  setEditingUnit(null);
                  setUnitLabel('');
                  setUnitRent('');
                  setUnitAdvance('');
                  setUnitLeaseAmount('');
                  setUnitElecMethod('MANUAL');
                  setUnitElecRateRupees('8.00');
                  setActionError(null);
                  setShowAddUnitModal(true);
                }}
                className="px-3 py-1.5 bg-[#C8A56A] text-[#171719] font-bold text-xs rounded-lg hover:bg-[#E3C994] transition shadow-sm flex items-center space-x-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Unit to Property</span>
              </button>
            </div>
          </div>

          {/* One Card Per Unit Grid (Strict Rule 2) */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {selectedProperty.units.length === 0 ? (
              <div className="col-span-full p-8 text-center bg-white dark:bg-[#242428] border border-[#C8A56A]/20 rounded-2xl text-gray-400 text-xs">
                No units created in this property yet. Click &quot;Add Unit to Property&quot; to begin.
              </div>
            ) : (
              selectedProperty.units.map((unit: any) => {
                const activeTenant = unit.tenancies.find((t: any) => t.status === 'ACTIVE')?.tenant;
                const isVacant = unit.status === 'VACANT';
                const isSelfOccupied = unit.status === 'SELF_OCCUPIED';

                return (
                  <div
                    key={unit.id}
                    className="p-4 rounded-xl bg-white dark:bg-[#242428] border border-[#C8A56A]/20 shadow-sm flex flex-col justify-between hover:border-[#C8A56A] transition space-y-3"
                  >
                    <div>
                      {/* Unit Header */}
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-[#C8A56A] tracking-wider">
                          {unit.unitId}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            isVacant
                              ? 'bg-amber-500/15 text-amber-500'
                              : isSelfOccupied
                              ? 'bg-gray-500/15 text-gray-400'
                              : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {unit.status}
                        </span>
                      </div>

                      <h3 className="font-bold text-sm text-[#171719] dark:text-[#F5F0E6] mt-1">
                        {unit.label}
                      </h3>
                      <p className="text-[11px] text-gray-500 dark:text-gray-400">
                        {unit.unitType} • {unit.incomeType}
                        {unit.sqft ? ` • ${unit.sqft} sq ft` : ''}
                      </p>
                    </div>

                    {/* Financial & Utility Terms */}
                    <div className="p-2.5 rounded-lg bg-gray-50 dark:bg-[#171719] border border-[#C8A56A]/10 text-xs space-y-1">
                      {unit.incomeType === 'RENT' && (
                        <>
                          <div className="flex justify-between">
                            <span className="text-gray-500 dark:text-gray-400">Fixed Rent:</span>
                            <span className="font-bold tabular-nums">{formatPaise(unit.fixedRent)}/mo</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-gray-500 dark:text-gray-400">Security Advance:</span>
                            <span className="font-semibold tabular-nums">{formatPaise(unit.fixedAdvance)}</span>
                          </div>
                        </>
                      )}

                      {unit.incomeType === 'LEASE' && (
                        <div className="flex justify-between">
                          <span className="text-gray-500 dark:text-gray-400">Lease Deposit:</span>
                          <span className="font-bold tabular-nums">{formatPaise(unit.leaseAmount)}</span>
                        </div>
                      )}

                      <div className="flex justify-between pt-1 border-t border-[#C8A56A]/10 text-[11px]">
                        <span className="text-gray-500 dark:text-gray-400">Water Rate:</span>
                        <span className="font-mono text-[#C8A56A]">
                          {unit.waterApplicable ? `${unit.waterRatePaise} paise per meter unit` : 'Not Applicable'}
                        </span>
                      </div>
                      <div className="flex justify-between text-[11px]">
                        <span className="text-gray-500 dark:text-gray-400">Billing Due Day:</span>
                        <span>{unit.dueDay}th of month</span>
                      </div>
                    </div>

                    {/* Active Tenant summary + Edit Unit */}
                    <div className="flex items-center justify-between pt-2 border-t border-[#C8A56A]/10 text-[11px]">
                      <div>
                        {activeTenant ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            Tenant: {activeTenant.name}
                          </span>
                        ) : (
                          <span className="text-amber-500 italic">No tenant allotted</span>
                        )}
                      </div>
                      <button
                        onClick={() => openEditUnit(unit)}
                        className="px-2.5 py-1 rounded-md border border-[#C8A56A]/40 text-[#C8A56A] hover:bg-[#C8A56A]/10 font-semibold flex items-center space-x-1"
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Add Property Modal */}
      {showAddPropertyModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#242428] border border-[#C8A56A]/30 rounded-2xl max-w-md w-full p-6 shadow-2xl text-xs">
            <h2 className="text-base font-bold text-[#C8A56A] mb-3">Create New Property</h2>
            <form onSubmit={handleCreateProperty} className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Property Name</label>
                <input
                  type="text"
                  required
                  value={propName}
                  onChange={(e) => {
                    setPropName(e.target.value);
                    if (!propCode) {
                      setPropCode(e.target.value.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase());
                    }
                  }}
                  placeholder="e.g. Royal Palms Apartment"
                  className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Property Code (3-4 Letters)</label>
                <input
                  type="text"
                  required
                  maxLength={4}
                  value={propCode}
                  onChange={(e) => setPropCode(e.target.value.toUpperCase())}
                  placeholder="e.g. RPA"
                  className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent font-mono uppercase focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Address in Bengaluru</label>
                <textarea
                  rows={2}
                  required
                  value={propAddress}
                  onChange={(e) => setPropAddress(e.target.value)}
                  placeholder="Street, Cross, Layout, Area, Pincode"
                  className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Notes (Optional)</label>
                <input
                  type="text"
                  value={propNotes}
                  onChange={(e) => setPropNotes(e.target.value)}
                  placeholder="e.g. Borewell water, Cauvery connection, 24/7 power backup"
                  className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent focus:outline-none"
                />
              </div>

              <div className="pt-2 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowAddPropertyModal(false)}
                  className="px-3 py-1.5 border border-gray-400 text-gray-500 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#C8A56A] text-[#171719] font-bold rounded-lg hover:bg-[#E3C994]"
                >
                  Create Property
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Unit Modal */}
      {showAddUnitModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#242428] border border-[#C8A56A]/30 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl text-xs">
            <h2 className="text-base font-bold text-[#C8A56A] mb-3">
              {editingUnit ? `Edit Unit ${editingUnit.unitId}` : `Add Unit to ${selectedProperty?.name}`}
            </h2>
            {editingUnit && (
              <div className="mb-3 p-2.5 rounded-lg bg-[#D99A27]/15 border border-[#D99A27]/40 text-amber-800 dark:text-amber-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Editing unit terms will <strong>never alter bills that are already generated</strong>. Changes apply from the next generated bill. Unit ID ({editingUnit.unitId}) is immutable.
                </span>
              </div>
            )}
            <form onSubmit={handleCreateUnit} className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Unit Label / Number</label>
                <input
                  type="text"
                  required
                  value={unitLabel}
                  onChange={(e) => setUnitLabel(e.target.value)}
                  placeholder="e.g. Flat 101, Shop G-02"
                  className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Unit Type</label>
                  <select
                    value={unitType}
                    onChange={(e) => setUnitType(e.target.value as any)}
                    className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-white dark:bg-[#171719]"
                  >
                    <option value="RESIDENTIAL">Residential</option>
                    <option value="COMMERCIAL">Commercial</option>
                  </select>
                </div>
                {unitType === 'COMMERCIAL' && (
                  <div>
                    <label className="block font-semibold mb-1">Square Feet (Sq Ft) *</label>
                    <input
                      type="number"
                      required
                      value={unitSqft}
                      onChange={(e) => setUnitSqft(e.target.value)}
                      placeholder="e.g. 750"
                      className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block font-semibold mb-1">Income Model</label>
                <div className="flex space-x-2">
                  {(['RENT', 'LEASE', 'SELF_OCCUPIED'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setUnitIncomeType(t)}
                      className={`flex-1 py-1.5 rounded-lg border font-semibold ${
                        unitIncomeType === t
                          ? 'bg-[#C8A56A] text-[#171719] border-[#C8A56A]'
                          : 'border-[#C8A56A]/20 text-gray-500'
                      }`}
                    >
                      {t.replace('_', ' ')}
                    </button>
                  ))}
                </div>
              </div>

              {unitIncomeType === 'RENT' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Fixed Monthly Rent (₹)</label>
                    <input
                      type="number"
                      required
                      value={unitRent}
                      onChange={(e) => setUnitRent(e.target.value)}
                      placeholder="25000"
                      className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Security Advance (₹)</label>
                    <input
                      type="number"
                      required
                      value={unitAdvance}
                      onChange={(e) => setUnitAdvance(e.target.value)}
                      placeholder="125000"
                      className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent"
                    />
                  </div>
                </div>
              )}

              {unitIncomeType === 'LEASE' && (
                <div>
                  <label className="block font-semibold mb-1">Lease Lump-Sum Deposit (₹)</label>
                  <input
                    type="number"
                    required
                    value={unitLeaseAmount}
                    onChange={(e) => setUnitLeaseAmount(e.target.value)}
                    placeholder="500000"
                    className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent"
                  />
                </div>
              )}

              {/* Water Meter settings */}
              {unitIncomeType !== 'SELF_OCCUPIED' && (
                <div className="p-3 rounded-xl bg-gray-50 dark:bg-[#171719] border border-[#C8A56A]/20 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">Sub-metered Water Applicable?</span>
                    <input
                      type="checkbox"
                      checked={unitWaterApplicable}
                      onChange={(e) => setUnitWaterApplicable(e.target.checked)}
                      className="w-4 h-4 accent-[#C8A56A]"
                    />
                  </div>

                  {unitWaterApplicable && (
                    <div>
                      <label className="block font-semibold mb-1">Water Rate (Paise per meter unit)</label>
                      <select
                        value={unitWaterRate}
                        onChange={(e) => setUnitWaterRate(e.target.value)}
                        className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-white dark:bg-[#242428]"
                      >
                        {[12, 15, 20, 25, 30, 35, 40, 45, 50].map((r) => (
                          <option key={r} value={r}>
                            {r} paise per meter unit
                          </option>
                        ))}
                      </select>
                      <p className="text-[11px] text-gray-500 mt-1">
                        Note: 25 paise = ₹0.25 per meter unit (e.g. 150 units × 30 paise = ₹45.00).
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Electricity Billing settings */}
              {unitIncomeType !== 'SELF_OCCUPIED' && (
                <div className="p-3 rounded-xl bg-gray-50 dark:bg-[#171719] border border-[#C8A56A]/20 space-y-2">
                  <div>
                    <label className="block font-semibold mb-1">Electricity Billing Method</label>
                    <select
                      value={unitElecMethod}
                      onChange={(e) => setUnitElecMethod(e.target.value as 'MANUAL' | 'METER_READING')}
                      className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-white dark:bg-[#242428]"
                    >
                      <option value="MANUAL">Manual Amount Entry</option>
                      <option value="METER_READING">Meter Reading (Units × Rate)</option>
                    </select>
                  </div>

                  {unitElecMethod === 'METER_READING' && (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold">Electricity Rate (₹ per unit)</label>
                        <button
                          type="button"
                          onClick={() => setUnitElecCustomRate(!unitElecCustomRate)}
                          className="text-[11px] text-[#C8A56A] underline"
                        >
                          {unitElecCustomRate ? 'Choose from list' : 'Custom rate'}
                        </button>
                      </div>
                      {unitElecCustomRate ? (
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={unitElecRateRupees}
                          onChange={(e) => setUnitElecRateRupees(e.target.value)}
                          className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent"
                        />
                      ) : (
                        <select
                          value={unitElecRateRupees}
                          onChange={(e) => setUnitElecRateRupees(e.target.value)}
                          className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-white dark:bg-[#242428]"
                        >
                          {Array.from({ length: 23 }, (_, idx) => (4 + idx * 0.5).toFixed(2)).map((r) => (
                            <option key={r} value={r}>
                              ₹{r} per unit
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Rent &amp; Water Due Day</label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={unitDueDay}
                    onChange={(e) => setUnitDueDay(e.target.value)}
                    className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Electricity Due Day</label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={unitElecDueDay}
                    onChange={(e) => setUnitElecDueDay(e.target.value)}
                    className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowAddUnitModal(false)}
                  className="px-3 py-1.5 border border-gray-400 text-gray-500 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#C8A56A] text-[#171719] font-bold rounded-lg hover:bg-[#E3C994]"
                >
                  {editingUnit ? 'Save Unit Changes' : 'Add Unit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Property Modal */}
      {showEditPropertyModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#242428] border border-[#C8A56A]/30 rounded-2xl max-w-md w-full p-6 shadow-2xl text-xs">
            <h2 className="text-base font-bold text-[#C8A56A] mb-3">Edit Property</h2>
            <p className="text-[11px] text-gray-500 dark:text-gray-400 mb-3">
              Existing Unit IDs (e.g. OD-GRN-001) remain immutable even if you rename the property or change its code.
            </p>
            <form onSubmit={handleUpdateProperty} className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Property Name</label>
                <input
                  type="text"
                  required
                  value={propName}
                  onChange={(e) => setPropName(e.target.value)}
                  className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Property Code (2-5 chars)</label>
                <input
                  type="text"
                  required
                  maxLength={5}
                  value={propCode}
                  onChange={(e) => setPropCode(e.target.value.toUpperCase())}
                  className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent font-mono uppercase"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Address</label>
                <textarea
                  required
                  rows={2}
                  value={propAddress}
                  onChange={(e) => setPropAddress(e.target.value)}
                  className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Notes</label>
                <input
                  type="text"
                  value={propNotes}
                  onChange={(e) => setPropNotes(e.target.value)}
                  className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent"
                />
              </div>
              <div className="pt-2 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowEditPropertyModal(false)}
                  className="px-3 py-1.5 border border-gray-400 text-gray-500 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#C8A56A] text-[#171719] font-bold rounded-lg hover:bg-[#E3C994]"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Archive / Delete Property Confirmation Modal */}
      {showDeletePropertyModal && selectedProperty && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#242428] border border-[#C74646]/40 rounded-2xl max-w-md w-full p-6 shadow-2xl text-xs space-y-4">
            <h2 className="text-base font-bold text-[#C74646]">Archive or Delete {selectedProperty.name}?</h2>
            <p className="text-gray-600 dark:text-gray-300">
              Properties with active tenancies cannot be deleted or archived until tenants are discharged. Properties with historical units/bills can be archived safely.
            </p>
            {actionError && (
              <div className="p-2.5 rounded-lg bg-[#C74646]/10 border border-[#C74646]/30 text-[#C74646]">
                {actionError}
              </div>
            )}
            <div className="flex justify-end space-x-2 pt-2">
              <button
                type="button"
                onClick={() => setShowDeletePropertyModal(false)}
                className="px-3 py-1.5 border border-gray-400 text-gray-500 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDeleteOrArchiveProperty('archive')}
                className="px-3 py-1.5 bg-[#D99A27] text-[#171719] font-bold rounded-lg"
              >
                Archive Property
              </button>
              <button
                type="button"
                onClick={() => handleDeleteOrArchiveProperty('delete')}
                className="px-3 py-1.5 bg-[#C74646] text-white font-bold rounded-lg"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Property & Unit Edit History Modal */}
      {showAuditModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#242428] border border-[#C8A56A]/30 rounded-2xl max-w-lg w-full max-h-[85vh] overflow-y-auto p-6 shadow-2xl text-xs">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-bold text-[#C8A56A]">Property &amp; Unit Edit History</h2>
              <button onClick={() => setShowAuditModal(false)} className="text-gray-400 hover:text-[#C8A56A]">
                <X className="w-5 h-5" />
              </button>
            </div>
            {auditLogs.length === 0 ? (
              <p className="text-gray-400 py-6 text-center">No edit history recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {auditLogs.map((log) => (
                  <div key={log.id} className="p-2.5 rounded-lg border border-[#C8A56A]/15 bg-gray-50 dark:bg-[#171719]">
                    <div className="flex items-center justify-between font-semibold">
                      <span className="text-[#C8A56A]">{log.action} ({log.entity})</span>
                      <span className="text-[10px] text-gray-400">
                        {new Date(log.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                      </span>
                    </div>
                    {log.after && (
                      <pre className="text-[10px] text-gray-500 mt-1 overflow-x-auto">
                        {JSON.stringify(log.after)}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tenant Field Builder Modal */}
      {showFieldBuilderModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#242428] border border-[#C8A56A]/30 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl text-xs">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-bold text-[#C8A56A]">Custom Tenant Fields Builder</h2>
              <button onClick={() => setShowFieldBuilderModal(false)} className="text-gray-400 hover:text-[#C8A56A]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-gray-500 dark:text-gray-400 mb-4">
              Fields added here automatically appear in the Tenant Onboarding &amp; Profile forms.
            </p>

            {/* List of current fields */}
            <div className="space-y-2 mb-6">
              {tenantFields.map((f, idx) => (
                <div
                  key={f.id}
                  className="p-2.5 rounded-lg border border-[#C8A56A]/20 bg-gray-50 dark:bg-[#171719] flex items-center justify-between"
                >
                  <div>
                    <span className="font-semibold text-[#171719] dark:text-[#F5F0E6]">{f.label}</span>
                    <span className="ml-2 font-mono text-[10px] text-gray-400 uppercase">({f.type})</span>
                    {f.isDefault && <span className="ml-2 text-[9px] text-[#C8A56A]">Default</span>}
                  </div>
                  <span className={`text-[10px] font-bold ${f.required ? 'text-red-500' : 'text-gray-400'}`}>
                    {f.required ? 'Mandatory' : 'Optional'}
                  </span>
                </div>
              ))}
            </div>

            {/* Add new field form */}
            <form onSubmit={handleCreateTenantField} className="p-3 rounded-xl border border-[#C8A56A]/30 space-y-3">
              <h3 className="font-bold text-[#C8A56A]">Add Custom Field</h3>
              <div>
                <label className="block font-semibold mb-1">Field Name / Label</label>
                <input
                  type="text"
                  required
                  value={newFieldLabel}
                  onChange={(e) => setNewFieldLabel(e.target.value)}
                  placeholder="e.g. Vehicle Registration Number, Pet Details"
                  className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Field Type</label>
                  <select
                    value={newFieldType}
                    onChange={(e) => setNewFieldType(e.target.value)}
                    className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-white dark:bg-[#171719]"
                  >
                    <option value="TEXT">Text</option>
                    <option value="NUMBER">Number</option>
                    <option value="DATE">Date</option>
                    <option value="PHONE">Phone Number</option>
                  </select>
                </div>
                <div className="flex items-center pt-5">
                  <label className="flex items-center space-x-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newFieldRequired}
                      onChange={(e) => setNewFieldRequired(e.target.checked)}
                      className="accent-[#C8A56A]"
                    />
                    <span className="font-semibold">Required Field</span>
                  </label>
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2 bg-[#C8A56A] text-[#171719] font-bold rounded-lg hover:bg-[#E3C994]"
              >
                Save New Tenant Field
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
