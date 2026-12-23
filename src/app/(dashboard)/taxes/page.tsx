'use client';

import React, { useState, useEffect } from 'react';
import {
  FileText,
  UploadCloud,
  Download,
  Calendar,
  Search,
  ChevronDown,
  AlertTriangle,
  CheckCircle2,
  Info,
  RefreshCw,
} from 'lucide-react';
import { formatDateIST } from '@/lib/date';

interface TaxReceipt {
  id: string;
  title: string;
  financialYear: string;
  createdAt: string;
  fileId: string;
}

export default function TaxesPage() {
  const [receipts, setReceipts] = useState<TaxReceipt[]>([]);
  const [fy, setFy] = useState(''); // selected FY filter
  const [showUpload, setShowUpload] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchReceipts();
  }, [fy]);

  const fetchReceipts = async () => {
    setLoading(true);
    try {
      const url = fy ? `/api/taxes?fy=${encodeURIComponent(fy)}` : '/api/taxes';
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setReceipts(data);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setSelectedFile(file);
    setUploadError(null);
    setUploadSuccess(false);
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !title) {
      setUploadError('Title and PDF file are required');
      return;
    }
    setUploading(true);
    setUploadError(null);
    try {
      const form = new FormData();
      form.append('file', selectedFile);
      form.append('title', title);
      form.append('financialYear', fy || new Date().getFullYear().toString());
      const res = await fetch('/api/taxes', {
        method: 'POST',
        body: form,
      });
      if (res.ok) {
        setUploadSuccess(true);
        setShowUpload(false);
        setSelectedFile(null);
        setTitle('');
        fetchReceipts();
      } else {
        const err = await res.json();
        setUploadError(err.error || 'Upload failed');
      }
    } catch (e: any) {
      setUploadError(e.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const fiscalYears = Array.from({ length: 5 }, (_, i) => {
    const year = new Date().getFullYear() - i;
    return `${year}-${year + 1}`;
  });

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <FileText className="w-6 h-6 text-[#C8A56A]" />
            Tax Receipts
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Upload, view, and download PDF tax receipts for each financial year.
          </p>
        </div>
        <button
          onClick={() => setShowUpload(!showUpload)}
          className="flex items-center gap-2 px-4 py-2 bg-[#C8A56A] text-[#171719] rounded-md text-sm font-semibold hover:bg-[#E3C994] transition-colors"
        >
          <UploadCloud className="w-4 h-4" />
          {showUpload ? 'Cancel' : 'Upload Receipt'}
        </button>
      </div>

      {/* Upload form */}
      {showUpload && (
        <div className="bg-white dark:bg-[#242428] rounded-lg border border-gray-200 dark:border-[#C8A56A]/20 p-5 space-y-4">
          <h2 className="font-semibold text-gray-900 dark:text-white mb-2">New Tax Receipt</h2>
          <form onSubmit={handleUpload} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Title *</label>
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="e.g. FY 2024‑25 Income Tax"
                className="w-full px-3 py-2.5 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#171719] text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#C8A56A]/40"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">PDF File *</label>
              <input
                type="file"
                accept="application/pdf"
                onChange={handleFileChange}
                className="w-full text-sm text-gray-500 file:mr-4 file:px-4 file:py-2 file:rounded-md file:border-0 file:bg-[#C8A56A] file:text-[#171719] hover:file:bg-[#E3C994]"
                required
              />
            </div>
            {uploadError && (
              <p className="text-sm text-red-600 dark:text-red-400 flex items-center gap-1">
                <AlertTriangle className="w-4 h-4" /> {uploadError}
              </p>
            )}
            {uploadSuccess && (
              <p className="text-sm text-green-600 dark:text-green-400 flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" /> Uploaded successfully!
              </p>
            )}
            <div className="flex gap-3">
              <button
                type="submit"
                disabled={uploading}
                className="flex items-center gap-2 px-5 py-2.5 bg-[#C8A56A] text-[#171719] rounded-md text-sm font-semibold hover:bg-[#E3C994] disabled:opacity-50"
              >
                {uploading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
                {uploading ? 'Uploading...' : 'Upload'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* FY filter */}
      <div className="flex items-center gap-3">
        <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Financial Year:</label>
        <select
          value={fy}
          onChange={e => setFy(e.target.value)}
          className="px-3 py-1.5 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#171719] text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#C8A56A]/40"
        >
          <option value="">All</option>
          {fiscalYears.map(year => (
            <option key={year} value={year}>{year}</option>
          ))}
        </select>
        {loading && <RefreshCw className="w-4 h-4 text-[#C8A56A] animate-spin" />}
      </div>

      {/* Receipts list */}
      {receipts.length === 0 && !loading ? (
        <div className="text-center py-12 text-gray-400 dark:text-gray-500">
          <FileText className="w-12 h-12 mx-auto mb-4 text-gray-300 dark:text-gray-600" />
          <p className="font-medium">No tax receipts found for the selected period.</p>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#242428] rounded-lg border border-gray-200 dark:border-[#C8A56A]/20 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 dark:bg-[#171719]/50 border-b border-gray-200 dark:border-[#C8A56A]/20">
                <th className="px-4 py-2 text-left font-medium text-gray-600 dark:text-gray-400">Title</th>
                <th className="px-4 py-2 text-left font-medium text-gray-600 dark:text-gray-400">Financial Year</th>
                <th className="px-4 py-2 text-left font-medium text-gray-600 dark:text-gray-400">Uploaded</th>
                <th className="px-4 py-2 text-center font-medium text-gray-600 dark:text-gray-400">Actions</th>
              </tr>
            </thead>
            <tbody>
              {receipts.map(rec => (
                <tr key={rec.id} className="border-b border-gray-100 dark:border-[#C8A56A]/10 hover:bg-gray-50 dark:hover:bg-[#171719]/30 transition-colors">
                  <td className="px-4 py-2 text-gray-900 dark:text-white">{rec.title}</td>
                  <td className="px-4 py-2 text-gray-700 dark:text-gray-300">{rec.financialYear}</td>
                  <td className="px-4 py-2 text-gray-600 dark:text-gray-400">{formatDateIST(rec.createdAt)}</td>
                  <td className="px-4 py-2 text-center">
                    <a
                      href={`/api/files/${rec.fileId}`}
                      target="_blank"
                      rel="noopener"
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#C8A56A] text-[#171719] rounded-md text-xs font-medium hover:bg-[#E3C994] transition-colors"
                    >
                      <Download className="w-3 h-3" /> Download
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
