'use client';

import React, { useState, useEffect } from 'react';
import { Boxes, Plus, Edit2, Trash2, CheckCircle2, X } from 'lucide-react';
import { formatDateIST } from '@/lib/date';

export default function AssetsPage() {
  const [properties, setProperties] = useState<any[]>([]);
  const [catalog, setCatalog] = useState<any[]>([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Issue Asset Modal
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [issueUnitId, setIssueUnitId] = useState('');
  const [assetNameInput, setAssetNameInput] = useState('');
  const [quantityInput, setQuantityInput] = useState('1');
  const [assetNotes, setAssetNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchAssetsData = async () => {
    try {
      const [propsRes, catRes] = await Promise.all([
        fetch('/api/assets'),
        fetch('/api/assets?catalog=true'),
      ]);
      if (propsRes.ok) {
        const data = await propsRes.json();
        setProperties(data);
        if (data.length > 0 && !selectedPropertyId) {
          setSelectedPropertyId(data[0].id);
        }
      }
      if (catRes.ok) setCatalog(await catRes.json());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAssetsData();
  }, []);

  const handleIssueAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issueUnitId || !assetNameInput.trim()) return;
    setSaving(true);

    try {
      const res = await fetch('/api/assets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          unitId: issueUnitId,
          assetName: assetNameInput.trim(),
          quantity: parseInt(quantityInput, 10),
          notes: assetNotes,
        }),
      });

      if (res.ok) {
        setShowIssueModal(false);
        setAssetNameInput('');
        setQuantityInput('1');
        setAssetNotes('');
        await fetchAssetsData();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateQuantity = async (assetId: string, currentQty: number, delta: number) => {
    const nextQty = currentQty + delta;
    try {
      const res = await fetch('/api/assets', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assetId, quantity: nextQty }),
      });
      if (res.ok) {
        await fetchAssetsData();
      }
    } catch (e) {
      console.error(e);
    }
  };

  const selectedProperty = properties.find((p) => p.id === selectedPropertyId);
  const allUnitsOfOwner = properties.flatMap((p) => p.units);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#C8A56A]/20 pb-4">
        <div>
          <h1 className="text-xl font-bold text-[#C8A56A]">Assets &amp; Inventory Audit Register</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Fittings, appliances, geysers, and fixtures issued to units with audit tracking.
          </p>
        </div>

        <button
          onClick={() => {
            if (selectedProperty?.units[0]) {
              setIssueUnitId(selectedProperty.units[0].id);
            }
            setShowIssueModal(true);
          }}
          className="px-3 py-1.5 bg-[#C8A56A] text-[#171719] font-bold text-xs rounded-lg hover:bg-[#E3C994] transition shadow-sm flex items-center space-x-1.5"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Issue Asset</span>
        </button>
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
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {selectedProperty.units.length === 0 ? (
            <div className="col-span-full p-8 text-center bg-white dark:bg-[#242428] border border-[#C8A56A]/20 rounded-2xl text-gray-400 text-xs">
              No units in this property.
            </div>
          ) : (
            selectedProperty.units.map((unit: any) => {
              const activeTenant = unit.tenancies[0]?.tenant;
              const assets = unit.unitAssets || [];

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
                      <span className="text-[10px] text-gray-400 font-semibold">
                        {assets.length} Assets Registered
                      </span>
                    </div>

                    <h3 className="font-bold text-sm text-[#171719] dark:text-[#F5F0E6] mt-1">
                      {unit.label}
                    </h3>
                    <p className="text-[11px] text-gray-500 dark:text-gray-400">
                      {activeTenant ? `Tenant: ${activeTenant.name}` : 'Vacant Unit'}
                    </p>
                  </div>

                  {/* Asset List per unit */}
                  <div className="p-2.5 rounded-lg bg-gray-50 dark:bg-[#171719] border border-[#C8A56A]/10 text-xs space-y-2">
                    {assets.length === 0 ? (
                      <p className="text-gray-400 italic text-[11px]">No assets currently registered.</p>
                    ) : (
                      assets.map((asset: any) => (
                        <div
                          key={asset.id}
                          className="flex items-center justify-between p-1.5 rounded border border-[#C8A56A]/10 bg-white dark:bg-[#242428]"
                        >
                          <div>
                            <span className="font-semibold text-[#171719] dark:text-[#F5F0E6]">
                              {asset.assetName}
                            </span>
                            <span className="text-[10px] text-gray-400 block">
                              Issued: {formatDateIST(asset.issuedDate)}
                            </span>
                          </div>

                          <div className="flex items-center space-x-1.5">
                            <button
                              onClick={() => handleUpdateQuantity(asset.id, asset.quantity, -1)}
                              className="w-5 h-5 rounded border border-gray-400 text-gray-500 flex items-center justify-center font-bold hover:bg-gray-200 dark:hover:bg-gray-700"
                            >
                              -
                            </button>
                            <span className="font-bold font-mono px-1">{asset.quantity}</span>
                            <button
                              onClick={() => handleUpdateQuantity(asset.id, asset.quantity, 1)}
                              className="w-5 h-5 rounded border border-[#C8A56A] text-[#C8A56A] flex items-center justify-center font-bold hover:bg-[#C8A56A]/20"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <button
                    onClick={() => {
                      setIssueUnitId(unit.id);
                      setShowIssueModal(true);
                    }}
                    className="w-full py-1.5 border border-[#C8A56A]/30 text-[#C8A56A] hover:bg-[#C8A56A]/10 rounded-lg text-xs font-semibold flex items-center justify-center space-x-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Asset to Unit</span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Issue Asset Modal with Combobox Autocomplete */}
      {showIssueModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#242428] border border-[#C8A56A]/30 rounded-2xl max-w-md w-full p-6 shadow-2xl text-xs">
            <h2 className="text-base font-bold text-[#C8A56A] mb-3">Issue Asset Record</h2>
            <form onSubmit={handleIssueAsset} className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Select Unit *</label>
                <select
                  value={issueUnitId}
                  onChange={(e) => setIssueUnitId(e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-[#C8A56A]/30 bg-white dark:bg-[#171719]"
                >
                  {allUnitsOfOwner.map((u: any) => (
                    <option key={u.id} value={u.id}>
                      {u.unitId} — {u.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold mb-1">
                  Asset Name (Choose from past catalog or type new) *
                </label>
                <input
                  type="text"
                  list="asset-catalog-list"
                  required
                  value={assetNameInput}
                  onChange={(e) => setAssetNameInput(e.target.value)}
                  placeholder="e.g. Ceiling Fan, Geyser 25L, Wardrobe Key"
                  className="w-full p-2.5 rounded-lg border border-[#C8A56A]/30 bg-transparent focus:outline-none"
                />
                <datalist id="asset-catalog-list">
                  {catalog.map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
                </datalist>
                <p className="text-[10px] text-gray-400 mt-0.5">
                  New typed names are auto-saved to your catalog for future autocomplete.
                </p>
              </div>

              <div>
                <label className="block font-semibold mb-1">Quantity *</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={quantityInput}
                  onChange={(e) => setQuantityInput(e.target.value)}
                  className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Notes / Brand / Condition (Optional)</label>
                <input
                  type="text"
                  value={assetNotes}
                  onChange={(e) => setAssetNotes(e.target.value)}
                  placeholder="e.g. Havells 25L brand new, 2 sets of keys issued"
                  className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-transparent"
                />
              </div>

              <div className="pt-2 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowIssueModal(false)}
                  className="px-3 py-1.5 border border-gray-400 text-gray-500 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 bg-[#C8A56A] text-[#171719] font-bold rounded-lg hover:bg-[#E3C994]"
                >
                  {saving ? 'Saving...' : 'Save Asset Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
