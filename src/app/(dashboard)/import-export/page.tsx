'use client';

import React, { useState } from 'react';
import {
  FileDown,
  FileUp,
  Download,
  UploadCloud,
  AlertTriangle,
  CheckCircle2,
  FileText,
} from 'lucide-react';

const SAMPLE_MODULES = [
  { key: 'properties', label: 'Properties' },
  { key: 'units', label: 'Units' },
  { key: 'tenants', label: 'Tenants' },
  { key: 'rent_payments', label: 'Rent Payments' },
  { key: 'water_readings', label: 'Water Readings' },
  { key: 'expenses', label: 'Expenses' },
];

const PDF_EXPORT_MODULES = [
  { key: 'rent', label: 'Rent Ledger PDF' },
  { key: 'water', label: 'Water Ledger PDF' },
  { key: 'electricity', label: 'Electricity Ledger PDF' },
  { key: 'expenses', label: 'Repairs & Maintenance PDF' },
  { key: 'advances', label: 'Advances & Deposits PDF' },
];

export default function ImportExportPage() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [moduleName, setModuleName] = useState('properties');
  const [preview, setPreview] = useState<any>(null);
  const [normalizedCsv, setNormalizedCsv] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSelectedFile(e.target.files?.[0] || null);
    setPreview(null);
    setError(null);
    setSuccessMsg(null);
  };

  const handleValidate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !moduleName) {
      setError('Select a module and CSV/XLSX file.');
      return;
    }
    setUploading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const isXlsx = selectedFile.name.toLowerCase().endsWith('.xlsx');
      let payload: any = { moduleName, action: 'validate' };

      if (isXlsx) {
        const buf = await selectedFile.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
        payload.xlsxBase64 = btoa(binary);
      } else {
        payload.csvContent = await selectedFile.text();
      }

      const res = await fetch('/api/import-export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok) {
        setPreview(data);
        setNormalizedCsv(data.normalizedCsv || '');
      } else {
        setError(data.error || 'Validation failed');
      }
    } catch (e: any) {
      setError(e.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleCommit = async () => {
    if (!normalizedCsv || !moduleName) return;
    setCommitting(true);
    setError(null);
    try {
      const res = await fetch('/api/import-export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ moduleName, csvContent: normalizedCsv, action: 'commit' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Import commit failed');
      } else {
        setSuccessMsg(`Imported ${data.imported} of ${data.totalRows} row(s) successfully.`);
        setPreview(null);
        setSelectedFile(null);
      }
    } finally {
      setCommitting(false);
    }
  };

  const handleDownloadSample = async (mod: string) => {
    const res = await fetch(`/api/import-export?sample=${mod}`);
    if (res.ok) {
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${mod}_sample.csv`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="border-b border-[#C8A56A]/20 pb-4">
        <h1 className="text-xl font-bold text-[#C8A56A]">Import / Export Center</h1>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Download sample CSV templates, validate &amp; import CSV or Excel (.xlsx) data, and export module PDFs.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-[#C74646]/10 border border-[#C74646]/30 text-[#C74646] text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-3 rounded-xl bg-[#21865B]/10 border border-[#21865B]/30 text-[#21865B] text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Sample CSV Downloads */}
      <div className="bg-white dark:bg-[#242428] border border-[#C8A56A]/20 rounded-xl p-5 space-y-3">
        <h2 className="text-sm font-bold text-[#C8A56A] flex items-center gap-2">
          <FileDown className="w-4 h-4" /> Sample CSV Templates
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {SAMPLE_MODULES.map((m) => (
            <button
              key={m.key}
              onClick={() => handleDownloadSample(m.key)}
              className="p-2.5 rounded-lg border border-[#C8A56A]/25 hover:border-[#C8A56A] text-xs font-semibold flex items-center justify-between"
            >
              <span>{m.label}</span>
              <Download className="w-3.5 h-3.5 text-[#C8A56A]" />
            </button>
          ))}
        </div>
      </div>

      {/* Upload & Validate CSV/XLSX */}
      <div className="bg-white dark:bg-[#242428] border border-[#C8A56A]/20 rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#C8A56A] flex items-center gap-2">
          <FileUp className="w-4 h-4" /> Upload CSV or Excel (.xlsx)
        </h2>

        <form onSubmit={handleValidate} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold mb-1">Target Module</label>
            <select
              value={moduleName}
              onChange={(e) => setModuleName(e.target.value)}
              className="w-full p-2 rounded-lg border border-[#C8A56A]/30 bg-white dark:bg-[#171719] text-xs"
            >
              {SAMPLE_MODULES.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">File (.csv or .xlsx)</label>
            <input
              type="file"
              accept=".csv,.xlsx"
              onChange={handleFileSelect}
              className="w-full text-xs file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#C8A56A]/20 file:text-[#C8A56A] file:font-semibold"
            />
          </div>
          <button
            type="submit"
            disabled={uploading || !selectedFile}
            className="py-2 px-4 bg-[#C8A56A] text-[#171719] font-bold text-xs rounded-lg hover:bg-[#E3C994] disabled:opacity-50 flex items-center justify-center gap-1.5"
          >
            <UploadCloud className="w-4 h-4" />
            <span>{uploading ? 'Validating...' : 'Validate & Preview'}</span>
          </button>
        </form>

        {preview && (
          <div className="space-y-3 pt-2 border-t border-[#C8A56A]/15">
            <div className="flex items-center justify-between text-xs">
              <span>
                Total Rows: <strong>{preview.totalRows}</strong> • Valid:{' '}
                <strong className="text-[#21865B]">{preview.validCount}</strong> • Errors:{' '}
                <strong className="text-[#C74646]">{preview.errorCount}</strong>
              </span>
              {preview.errorCount === 0 && preview.validCount > 0 && (
                <button
                  onClick={handleCommit}
                  disabled={committing}
                  className="px-4 py-1.5 bg-[#21865B] text-white font-bold rounded-lg text-xs hover:opacity-90 disabled:opacity-50"
                >
                  {committing ? 'Importing...' : `Confirm & Import ${preview.validCount} Row(s)`}
                </button>
              )}
            </div>

            <div className="max-h-60 overflow-y-auto border border-[#C8A56A]/15 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#C8A56A]/10 text-[10px] uppercase">
                  <tr>
                    <th className="p-2">Row</th>
                    <th className="p-2">Status</th>
                    <th className="p-2">Details / Errors</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#C8A56A]/10">
                  {preview.previewRows.map((r: any) => (
                    <tr key={r.rowIndex}>
                      <td className="p-2 font-mono">{r.rowIndex}</td>
                      <td className="p-2">
                        {r.isValid ? (
                          <span className="text-[#21865B] font-bold">Valid</span>
                        ) : (
                          <span className="text-[#C74646] font-bold">Error</span>
                        )}
                      </td>
                      <td className="p-2 text-gray-500">
                        {r.isValid ? JSON.stringify(r.data) : r.errors.join('; ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Export PDF */}
      <div className="bg-white dark:bg-[#242428] border border-[#C8A56A]/20 rounded-xl p-5 space-y-3">
        <h2 className="text-sm font-bold text-[#C8A56A] flex items-center gap-2">
          <FileText className="w-4 h-4" /> Export Module PDFs
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {PDF_EXPORT_MODULES.map((m) => (
            <button
              key={m.key}
              onClick={() => window.open(`/api/export-pdf?type=module&module=${m.key}`, '_blank')}
              className="p-2.5 rounded-lg border border-[#C8A56A]/25 hover:border-[#C8A56A] text-xs font-semibold flex items-center justify-between"
            >
              <span>{m.label}</span>
              <Download className="w-3.5 h-3.5 text-[#C8A56A]" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
