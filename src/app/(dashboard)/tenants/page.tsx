'use client';

import React, { useState, useEffect } from 'react';
import {
  Users,
  UserPlus,
  Eye,
  EyeOff,
  Phone,
  ShieldCheck,
  Calendar,
  Building2,
  Droplets,
  IndianRupee,
  AlertCircle,
  Plus,
  Trash2,
} from 'lucide-react';
import { formatPaise, rupeesToPaise } from '@/lib/currency';
import { formatDateIST } from '@/lib/date';
import { maskAadhaar } from '@/lib/encryption';

export default function TenantsPage() {
  const [viewMode, setViewMode] = useState<'view' | 'onboard'>('view');
  const [properties, setProperties] = useState<any[]>([]);
  const [tenants, setTenants] = useState<any[]>([]);
  const [customFieldsDef, setCustomFieldsDef] = useState<any[]>([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Aadhaar reveal map
  const [revealedAadhaar, setRevealedAadhaar] = useState<Record<string, string>>({});
  const [revealingId, setRevealingId] = useState<string | null>(null);

  // Onboarding Form State
  const [onboardPropertyId, setOnboardPropertyId] = useState('');
  const [onboardUnitId, setOnboardUnitId] = useState('');
  const [onboardIncomeType, setOnboardIncomeType] = useState<'RENT' | 'LEASE'>('RENT');
  const [tenantName, setTenantName] = useState('');
  const [tenantPhone, setTenantPhone] = useState('+91');
  const [tenantAadhaar, setTenantAadhaar] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [moveInDate, setMoveInDate] = useState(new Date().toISOString().slice(0, 10));
  const [agreedRent, setAgreedRent] = useState('');
  const [agreedAdvance, setAgreedAdvance] = useState('');
  const [initialAdvancePaid, setInitialAdvancePaid] = useState('');
  const [advancePaymentMode, setAdvancePaymentMode] = useState('UPI');
  const [openingWaterReading, setOpeningWaterReading] = useState('0');
  const [occupants, setOccupants] = useState<{ name: string; relationship: string }[]>([]);
  const [customFieldValues, setCustomFieldValues] = useState<Record<string, string>>({});

  const [onboardLoading, setOnboardLoading] = useState(false);
  const [onboardError, setOnboardError] = useState<string | null>(null);
  const [onboardSuccess, setOnboardSuccess] = useState(false);

  const fetchData = async () => {
    try {
      const [propsRes, tenantsRes, fieldsRes] = await Promise.all([
        fetch('/api/properties'),
        fetch('/api/tenants'),
        fetch('/api/tenants/fields'),
      ]);

      if (propsRes.ok) {
        const propsData = await propsRes.json();
        setProperties(propsData);
        if (propsData.length > 0 && !selectedPropertyId) {
          setSelectedPropertyId(propsData[0].id);
          setOnboardPropertyId(propsData[0].id);
        }
      }
      if (tenantsRes.ok) setTenants(await tenantsRes.json());
      if (fieldsRes.ok) setCustomFieldsDef(await fieldsRes.json());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleRevealAadhaar = async (tenantId: string) => {
    if (revealedAadhaar[tenantId]) {
      // Toggle off
      const next = { ...revealedAadhaar };
      delete next[tenantId];
      setRevealedAadhaar(next);
      return;
    }

    setRevealingId(tenantId);
    try {
      const res = await fetch('/api/tenants/reveal-aadhaar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenantId }),
      });
      if (res.ok) {
        const json = await res.json();
        setRevealedAadhaar({ ...revealedAadhaar, [tenantId]: json.aadhaar });
      }
    } finally {
      setRevealingId(null);
    }
  };

  const handleOnboardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setOnboardError(null);
    setOnboardLoading(true);

    try {
      const res = await fetch('/api/tenants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          unitId: onboardUnitId,
          name: tenantName,
          phone: tenantPhone,
          aadhaar: tenantAadhaar,
          fatherName,
          emergencyContact: emergencyPhone,
          occupantsCount: occupants.length + 1,
          occupants,
          customFields: customFieldValues,
          incomeType: onboardIncomeType,
          startDate: moveInDate,
          agreedRentPaise: agreedRent ? rupeesToPaise(agreedRent) : undefined,
          agreedAdvancePaise: agreedAdvance ? rupeesToPaise(agreedAdvance) : undefined,
          agreedLeasePaise: agreedAdvance ? rupeesToPaise(agreedAdvance) : undefined,
          openingWaterReading: parseFloat(openingWaterReading || '0'),
          advanceReceivedPaise: initialAdvancePaid ? rupeesToPaise(initialAdvancePaid) : 0,
          advancePaymentMode,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setOnboardError(data.error || 'Failed to onboard tenant');
      } else {
        setOnboardSuccess(true);
        setTimeout(() => {
          setViewMode('view');
          setOnboardSuccess(false);
          // reset form
          setTenantName('');
          setTenantPhone('+91');
          setTenantAadhaar('');
          setFatherName('');
          setEmergencyPhone('');
          setOccupants([]);
        }, 1500);
        await fetchData();
      }
    } catch {
      setOnboardError('Network error during onboarding');
    } finally {
      setOnboardLoading(false);
    }
  };

  const selectedProperty = properties.find((p) => p.id === selectedPropertyId);
  const onboardProperty = properties.find((p) => p.id === onboardPropertyId);
  const vacantUnitsInProp = onboardProperty?.units?.filter((u: any) => u.status === 'VACANT') || [];
  const hasPendingSettlement = (u: any) =>
    Array.isArray(u.tenancies) && u.tenancies.some((t: any) => t.status === 'VACATED');
  const availableVacantUnits = vacantUnitsInProp.filter((u: any) => !hasPendingSettlement(u));
  const selectedOnboardUnit = onboardProperty?.units?.find((u: any) => u.id === onboardUnitId);

  const selectUnitForOnboarding = (unitId: string) => {
    setOnboardUnitId(unitId);
    const unit = onboardProperty?.units?.find((u: any) => u.id === unitId);
    if (unit) {
      const incType = unit.incomeType === 'LEASE' ? 'LEASE' : 'RENT';
      setOnboardIncomeType(incType);
      if (incType === 'RENT') {
        setAgreedRent(unit.fixedRent ? String(unit.fixedRent / 100) : '0');
        setAgreedAdvance(unit.fixedAdvance ? String(unit.fixedAdvance / 100) : '0');
      } else {
        setAgreedRent('');
        setAgreedAdvance(unit.leaseAmount ? String(unit.leaseAmount / 100) : '0');
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header with Dual Mode Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#C8A56A]/20 pb-4">
        <div>
          <h1 className="text-xl font-bold text-[#C8A56A]">Tenants &amp; Onboarding Hub</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Encrypted Aadhaar registry, lease allotment, opening meter readings, and occupants.
          </p>
        </div>

        {/* Dual Mode Switch */}
        <div className="flex space-x-2 bg-white dark:bg-[#242428] border border-[#C8A56A]/30 rounded-xl p-1 text-xs shadow-sm">
          <button
            onClick={() => setViewMode('view')}
            className={`px-4 py-1.5 rounded-lg font-semibold transition flex items-center space-x-1.5 ${
              viewMode === 'view'
                ? 'bg-[#C8A56A] text-[#171719]'
                : 'text-gray-500 hover:text-[#C8A56A]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>View Existing Tenant Information</span>
          </button>
          <button
            onClick={() => setViewMode('onboard')}
            className={`px-4 py-1.5 rounded-lg font-semibold transition flex items-center space-x-1.5 ${
              viewMode === 'onboard'
                ? 'bg-[#C8A56A] text-[#171719]'
                : 'text-gray-500 hover:text-[#C8A56A]'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>New Tenant Onboarding</span>
          </button>
        </div>
      </div>

      {viewMode === 'view' ? (
        <div className="space-y-4">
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
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {selectedProperty.units.length === 0 ? (
                <div className="col-span-full p-8 text-center bg-white dark:bg-[#242428] border border-[#C8A56A]/20 rounded-2xl text-gray-400 text-xs">
                  No units found in this property.
                </div>
              ) : (
                selectedProperty.units.map((unit: any) => {
                  const tenancy = unit.tenancies?.[0];
                  const tenant = tenancy?.tenant;
                  const isRevealed = tenant && revealedAadhaar[tenant.id];

                  return (
                    <div
                      key={unit.id}
                      className="p-4 rounded-xl bg-white dark:bg-[#242428] border border-[#C8A56A]/20 shadow-sm flex flex-col justify-between transition space-y-3"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs font-bold text-[#C8A56A] tracking-wider">
                            {unit.unitId}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              tenant
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-amber-500/15 text-amber-500'
                            }`}
                          >
                            {tenant ? 'OCCUPIED' : 'VACANT'}
                          </span>
                        </div>

                        <h3 className="font-bold text-sm text-[#171719] dark:text-[#F5F0E6] mt-1">
                          {unit.label}
                        </h3>

                        {tenant ? (
                          <div className="mt-3 space-y-2 text-xs">
                            <div className="flex items-center justify-between border-b border-[#C8A56A]/10 pb-1">
                              <span className="text-gray-500 dark:text-gray-400">Tenant Name</span>
                              <span className="font-bold text-[#171719] dark:text-[#F5F0E6]">
                                {tenant.name}
                              </span>
                            </div>

                            <div className="flex items-center justify-between border-b border-[#C8A56A]/10 pb-1">
                              <span className="text-gray-500 dark:text-gray-400">Phone</span>
                              <span className="font-mono text-gray-700 dark:text-gray-300">
                                {tenant.phone}
                              </span>
                            </div>

                            <div className="flex items-center justify-between border-b border-[#C8A56A]/10 pb-1">
                              <span className="text-gray-500 dark:text-gray-400 flex items-center space-x-1">
                                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                                <span>Aadhaar (Encrypted)</span>
                              </span>
                              <div className="flex items-center space-x-2">
                                <span className="font-mono font-medium text-xs">
                                  {isRevealed
                                    ? revealedAadhaar[tenant.id]
                                    : maskAadhaar(tenant.aadhaarLast4)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleRevealAadhaar(tenant.id)}
                                  className="text-gray-400 hover:text-[#C8A56A]"
                                  title={isRevealed ? 'Hide' : 'Reveal Aadhaar (Audit Logged)'}
                                >
                                  {isRevealed ? (
                                    <EyeOff className="w-3.5 h-3.5 text-amber-500" />
                                  ) : (
                                    <Eye className="w-3.5 h-3.5 text-gray-400" />
                                  )}
                                </button>
                              </div>
                            </div>

                            {tenant.fatherName && (
                              <div className="flex items-center justify-between border-b border-[#C8A56A]/10 pb-1">
                                <span className="text-gray-500 dark:text-gray-400">Father&apos;s Name</span>
                                <span className="text-gray-700 dark:text-gray-300">
                                  {tenant.fatherName}
                                </span>
                              </div>
                            )}

                            {tenant.emergencyContact && (
                              <div className="flex items-center justify-between border-b border-[#C8A56A]/10 pb-1">
                                <span className="text-gray-500 dark:text-gray-400">Emergency Phone</span>
                                <span className="font-mono text-gray-700 dark:text-gray-300">
                                  {tenant.emergencyContact}
                                </span>
                              </div>
                            )}

                            <div className="flex items-center justify-between border-b border-[#C8A56A]/10 pb-1">
                              <span className="text-gray-500 dark:text-gray-400">Occupants Count</span>
                              <span className="font-bold text-gray-700 dark:text-gray-300">
                                {tenant.occupantsCount || 1}
                              </span>
                            </div>

                            <div className="flex items-center justify-between pt-1">
                              <span className="text-gray-500 dark:text-gray-400">Agreed Rent</span>
                              <span className="font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                                {formatPaise(tenancy.agreedRentPaise || 0)}
                              </span>
                            </div>

                            <div className="flex items-center justify-between">
                              <span className="text-gray-500 dark:text-gray-400">Fixed Advance</span>
                              <span className="font-bold text-[#C8A56A] font-mono">
                                {formatPaise(tenancy.agreedAdvancePaise || 0)}
                              </span>
                            </div>

                            <div className="flex items-center justify-between">
                              <span className="text-gray-500 dark:text-gray-400">Lease Start</span>
                              <span className="text-gray-700 dark:text-gray-300 font-mono">
                                {formatDateIST(tenancy.startDate)}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <div className="mt-4 p-4 rounded-lg bg-gray-50 dark:bg-[#171719]/40 border border-dashed border-gray-300 dark:border-gray-700 text-center">
                            <p className="text-xs text-gray-400 mb-2">Unit is currently vacant</p>
                            <button
                              type="button"
                              onClick={() => {
                                setOnboardPropertyId(selectedProperty.id);
                                setOnboardUnitId(unit.id);
                                const incType = unit.incomeType === 'LEASE' ? 'LEASE' : 'RENT';
                                setOnboardIncomeType(incType);
                                if (incType === 'RENT') {
                                  setAgreedRent(unit.fixedRent ? String(unit.fixedRent / 100) : '0');
                                  setAgreedAdvance(unit.fixedAdvance ? String(unit.fixedAdvance / 100) : '0');
                                } else {
                                  setAgreedRent('');
                                  setAgreedAdvance(unit.leaseAmount ? String(unit.leaseAmount / 100) : '0');
                                }
                                setViewMode('onboard');
                              }}
                              className="px-3 py-1 bg-[#C8A56A] text-[#171719] font-bold text-xs rounded hover:bg-[#E3C994] transition"
                            >
                              Onboard Tenant
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      ) : (
        /* New Tenant Onboarding Form */
        <div className="max-w-4xl mx-auto bg-white dark:bg-[#242428] border border-[#C8A56A]/20 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center space-x-2 border-b border-[#C8A56A]/20 pb-4 mb-6">
            <UserPlus className="w-5 h-5 text-[#C8A56A]" />
            <div>
              <h2 className="text-base font-bold text-[#171719] dark:text-[#F5F0E6]">
                New Tenant Onboarding &amp; Allotment
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Register tenant, assign unit, record advance payment, and log initial meter reading.
              </p>
            </div>
          </div>

          {onboardError && (
            <div className="mb-4 p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-red-600 dark:text-red-400 text-xs flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{onboardError}</span>
            </div>
          )}

          {onboardSuccess && (
            <div className="mb-4 p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-600 dark:text-emerald-400 text-xs flex items-center space-x-2">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Tenant successfully onboarded! Redirecting to tenant registry...</span>
            </div>
          )}

          <form onSubmit={handleOnboardSubmit} className="space-y-6">
            {/* Step 1: Unit & Allotment */}
            <div>
              <h3 className="text-xs font-bold text-[#C8A56A] uppercase tracking-wider mb-3">
                1. Select Property &amp; Vacant Unit
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Property *
                  </label>
                  <select
                    value={onboardPropertyId}
                    onChange={(e) => {
                      setOnboardPropertyId(e.target.value);
                      setOnboardUnitId('');
                    }}
                    required
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-[#171719] border border-gray-300 dark:border-gray-700 rounded-xl text-xs focus:outline-none focus:border-[#C8A56A]"
                  >
                    <option value="">-- Choose Property --</option>
                    {properties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Vacant Unit *
                  </label>
                  <select
                    value={onboardUnitId}
                    onChange={(e) => selectUnitForOnboarding(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-[#171719] border border-gray-300 dark:border-gray-700 rounded-xl text-xs focus:outline-none focus:border-[#C8A56A]"
                  >
                    <option value="">-- Select Vacant Unit --</option>
                    {vacantUnitsInProp.map((u: any) => {
                      const pending = hasPendingSettlement(u);
                      return (
                        <option key={u.id} value={u.id} disabled={pending}>
                          {u.unitId} - {u.label} ({u.unitType}){pending ? ' — Settlement pending' : ''}
                        </option>
                      );
                    })}
                  </select>
                  {availableVacantUnits.length === 0 && onboardPropertyId && (
                    <p className="text-[11px] text-amber-500 mt-1">
                      No vacant units available in this property.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Step 2: Tenant Profile */}
            <div>
              <h3 className="text-xs font-bold text-[#C8A56A] uppercase tracking-wider mb-3">
                2. Tenant Identification (Encrypted Storage)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Tenant Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={tenantName}
                    onChange={(e) => setTenantName(e.target.value)}
                    placeholder="e.g. Ramesh Kumar"
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-[#171719] border border-gray-300 dark:border-gray-700 rounded-xl text-xs focus:outline-none focus:border-[#C8A56A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Phone Number (+91) *
                  </label>
                  <input
                    type="tel"
                    required
                    value={tenantPhone}
                    onChange={(e) => setTenantPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-[#171719] border border-gray-300 dark:border-gray-700 rounded-xl text-xs font-mono focus:outline-none focus:border-[#C8A56A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Aadhaar Number (12 digits) *
                  </label>
                  <input
                    type="text"
                    maxLength={12}
                    value={tenantAadhaar}
                    onChange={(e) => setTenantAadhaar(e.target.value.replace(/\D/g, ''))}
                    placeholder="12 digit Aadhaar"
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-[#171719] border border-gray-300 dark:border-gray-700 rounded-xl text-xs font-mono focus:outline-none focus:border-[#C8A56A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Father&apos;s Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={fatherName}
                    onChange={(e) => setFatherName(e.target.value)}
                    placeholder="Father / Guardian Name"
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-[#171719] border border-gray-300 dark:border-gray-700 rounded-xl text-xs focus:outline-none focus:border-[#C8A56A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Emergency Contact Phone
                  </label>
                  <input
                    type="tel"
                    value={emergencyPhone}
                    onChange={(e) => setEmergencyPhone(e.target.value)}
                    placeholder="+91 Emergency Phone"
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-[#171719] border border-gray-300 dark:border-gray-700 rounded-xl text-xs font-mono focus:outline-none focus:border-[#C8A56A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Agreement Type *
                  </label>
                  <select
                    value={onboardIncomeType}
                    onChange={(e) => setOnboardIncomeType(e.target.value as 'RENT' | 'LEASE')}
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-[#171719] border border-gray-300 dark:border-gray-700 rounded-xl text-xs focus:outline-none focus:border-[#C8A56A]"
                  >
                    <option value="RENT">Monthly Rental Agreement</option>
                    <option value="LEASE">Long-Term Lease (Lump-Sum)</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Step 3: Financial Allotment & Meters */}
            <div>
              <h3 className="text-xs font-bold text-[#C8A56A] uppercase tracking-wider mb-3">
                3. Financial Allotment &amp; Meter Readings
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Move-In Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={moveInDate}
                    onChange={(e) => setMoveInDate(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-[#171719] border border-gray-300 dark:border-gray-700 rounded-xl text-xs focus:outline-none focus:border-[#C8A56A]"
                  />
                </div>

                {onboardIncomeType === 'RENT' && (
                  <div>
                    <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                      Agreed Monthly Rent (₹) *{' '}
                      {selectedOnboardUnit && (
                        <span className="text-[11px] text-[#C8A56A]">
                          (Min: {formatPaise(selectedOnboardUnit.fixedRent || 0)})
                        </span>
                      )}
                    </label>
                    <input
                      type="number"
                      required
                      min={selectedOnboardUnit ? (selectedOnboardUnit.fixedRent || 0) / 100 : 0}
                      step="any"
                      value={agreedRent}
                      onChange={(e) => setAgreedRent(e.target.value)}
                      placeholder="e.g. 18000"
                      className="w-full px-3 py-2 bg-gray-50 dark:bg-[#171719] border border-gray-300 dark:border-gray-700 rounded-xl text-xs font-mono focus:outline-none focus:border-[#C8A56A]"
                    />
                    <a href="/properties" className="text-[11px] text-[#C8A56A] underline mt-0.5 inline-block">
                      Edit unit defaults in Properties
                    </a>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                    {onboardIncomeType === 'RENT' ? 'Fixed Security Advance (₹) *' : 'Total Lease Amount (₹) *'}{' '}
                    {selectedOnboardUnit && (
                      <span className="text-[11px] text-[#C8A56A]">
                        (Min:{' '}
                        {formatPaise(
                          onboardIncomeType === 'RENT'
                            ? selectedOnboardUnit.fixedAdvance || 0
                            : selectedOnboardUnit.leaseAmount || 0
                        )}
                        )
                      </span>
                    )}
                  </label>
                  <input
                    type="number"
                    required
                    min={
                      selectedOnboardUnit
                        ? (onboardIncomeType === 'RENT'
                            ? selectedOnboardUnit.fixedAdvance || 0
                            : selectedOnboardUnit.leaseAmount || 0) / 100
                        : 0
                    }
                    step="any"
                    value={agreedAdvance}
                    onChange={(e) => setAgreedAdvance(e.target.value)}
                    placeholder="e.g. 100000"
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-[#171719] border border-gray-300 dark:border-gray-700 rounded-xl text-xs font-mono focus:outline-none focus:border-[#C8A56A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Advance Paid at Onboarding (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={initialAdvancePaid}
                    onChange={(e) => setInitialAdvancePaid(e.target.value)}
                    placeholder="0 if not paid yet"
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-[#171719] border border-gray-300 dark:border-gray-700 rounded-xl text-xs font-mono focus:outline-none focus:border-[#C8A56A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Advance Payment Mode
                  </label>
                  <select
                    value={advancePaymentMode}
                    onChange={(e) => setAdvancePaymentMode(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-[#171719] border border-gray-300 dark:border-gray-700 rounded-xl text-xs focus:outline-none focus:border-[#C8A56A]"
                  >
                    <option value="UPI">UPI</option>
                    <option value="BANK_TRANSFER">Bank Transfer (NEFT/IMPS)</option>
                    <option value="CHEQUE">Cheque</option>
                    <option value="CASH">Cash</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Opening Water Meter Reading
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={0.1}
                    value={openingWaterReading}
                    onChange={(e) => setOpeningWaterReading(e.target.value)}
                    placeholder="0.0"
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-[#171719] border border-gray-300 dark:border-gray-700 rounded-xl text-xs font-mono focus:outline-none focus:border-[#C8A56A]"
                  />
                </div>
              </div>
            </div>

            {/* Step 4: Occupants Dynamic List */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-bold text-[#C8A56A] uppercase tracking-wider">
                  4. Additional Occupants ({occupants.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setOccupants([...occupants, { name: '', relationship: 'Spouse' }])}
                  className="px-2.5 py-1 bg-white dark:bg-[#171719] border border-[#C8A56A]/30 text-[#C8A56A] hover:bg-[#C8A56A] hover:text-[#171719] text-xs font-semibold rounded-lg flex items-center space-x-1 transition"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Occupant</span>
                </button>
              </div>

              {occupants.map((occ, idx) => (
                <div key={idx} className="flex items-center space-x-3 mb-2">
                  <input
                    type="text"
                    required
                    placeholder="Occupant Name"
                    value={occ.name}
                    onChange={(e) => {
                      const next = [...occupants];
                      next[idx].name = e.target.value;
                      setOccupants(next);
                    }}
                    className="flex-1 px-3 py-1.5 bg-gray-50 dark:bg-[#171719] border border-gray-300 dark:border-gray-700 rounded-xl text-xs"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Relationship (e.g. Spouse, Child)"
                    value={occ.relationship}
                    onChange={(e) => {
                      const next = [...occupants];
                      next[idx].relationship = e.target.value;
                      setOccupants(next);
                    }}
                    className="w-48 px-3 py-1.5 bg-gray-50 dark:bg-[#171719] border border-gray-300 dark:border-gray-700 rounded-xl text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setOccupants(occupants.filter((_, i) => i !== idx))}
                    className="p-1.5 text-red-500 hover:text-red-700"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            {/* Submit */}
            <div className="flex justify-end space-x-3 pt-4 border-t border-[#C8A56A]/20">
              <button
                type="button"
                onClick={() => setViewMode('view')}
                className="px-4 py-2 border border-gray-300 dark:border-gray-700 rounded-xl text-xs font-semibold hover:bg-gray-100 dark:hover:bg-[#171719] transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={onboardLoading || !onboardUnitId}
                className="px-6 py-2 bg-[#C8A56A] hover:bg-[#E3C994] text-[#171719] font-bold text-xs rounded-xl shadow-sm transition disabled:opacity-50"
              >
                {onboardLoading ? 'Registering...' : 'Complete Onboarding & Allotment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
