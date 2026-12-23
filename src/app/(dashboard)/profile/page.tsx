'use client';

import React, { useState, useEffect } from 'react';
import { signOut } from 'next-auth/react';
import {
  User,
  Mail,
  Key,
  Lock,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Sun,
  Moon,
  Info,
  LogOut,
  Camera,
} from 'lucide-react';
import { formatDateIST } from '@/lib/date';

export default function ProfilePage() {
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [changingPwd, setChangingPwd] = useState(false);
  const [pwdLoading, setPwdLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [theme, setTheme] = useState('system');

  const [currPwd, setCurrPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/profile');
      if (res.ok) {
        const data = await res.json();
        setProfile(data);
        setName(data.name || '');
        setPhone(data.phone || '');
        setEmail(data.email || '');
        setPhotoUrl(data.photoUrl || '');
        setTheme(data.themePreference || 'system');
      }
    } finally {
      setLoading(false);
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Please select a JPG, PNG, or WebP image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Image must be under 5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const canvas = document.createElement('canvas');
        const size = 256;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
        const resizedDataUrl = canvas.toDataURL('image/jpeg', 0.85);
        setPhotoUrl(resizedDataUrl);
        const res = await fetch('/api/profile', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ photoUrl: resizedDataUrl }),
        });
        if (res.ok) {
          setSuccess('Profile picture updated.');
          setTimeout(() => setSuccess(null), 3000);
        }
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    setUpdating(true);
    setError(null);
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, phone, email, themePreference: theme }),
      });
      if (res.ok) {
        const data = await res.json();
        setProfile(data);
        setSuccess('Profile updated successfully');
        setEditing(false);
        setTimeout(() => setSuccess(null), 3000);
      } else {
        const err = await res.json();
        setError(err.error || 'Failed to update profile');
      }
    } finally {
      setUpdating(false);
    }
  };

  const handleChangePassword = async () => {
    if (newPwd !== confirmPwd) {
      setError('New password does not match confirmation');
      return;
    }
    setPwdLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'change_password', currentPassword: currPwd, newPassword: newPwd }),
      });
      if (res.ok) {
        setSuccess('Password changed successfully');
        setCurrPwd('');
        setNewPwd('');
        setConfirmPwd('');
        setChangingPwd(false);
        setTimeout(() => setSuccess(null), 3000);
      } else {
        const err = await res.json();
        setError(err.error || 'Failed to change password');
      }
    } finally {
      setPwdLoading(false);
    }
  };

  const toggleTheme = (mode: string) => {
    setTheme(mode);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <RefreshCw className="w-6 h-6 text-[#C8A56A] animate-spin mr-2" />
        <span className="text-gray-500 dark:text-gray-400">Loading profile…</span>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <User className="w-6 h-6 text-[#C8A56A]" /> My Account
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">View and edit your personal details, password, and UI preferences.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setEditing(!editing)}
            className="px-4 py-2 bg-[#C8A56A] text-[#171719] rounded-md text-sm font-semibold hover:bg-[#E3C994] transition-colors"
          >
            {editing ? 'Cancel' : 'Edit'}
          </button>
          <button
            onClick={() => signOut({ callbackUrl: '/login' })}
            className="px-3 py-2 border border-[#C74646]/40 text-[#C74646] rounded-md text-sm font-semibold hover:bg-[#C74646]/10 flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
        </div>
      </div>

      {/* Success / error messages */}
      {error && (
        <div className="flex items-center gap-2 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700 rounded-md p-3 text-sm text-red-700 dark:text-red-400">
          <AlertTriangle className="w-4 h-4" /> {error}
        </div>
      )}
      {success && (
        <div className="flex items-center gap-2 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700 rounded-md p-3 text-sm text-green-700 dark:text-green-400">
          <CheckCircle2 className="w-4 h-4" /> {success}
        </div>
      )}

      {/* Profile details */}
      <div className="bg-white dark:bg-[#242428] rounded-lg border border-gray-200 dark:border-[#C8A56A]/20 p-6 space-y-5">
        <div className="flex items-center gap-4 pb-4 border-b border-gray-100 dark:border-[#C8A56A]/10">
          <div className="w-16 h-16 rounded-full bg-[#C8A56A]/20 border border-[#C8A56A] overflow-hidden flex items-center justify-center shrink-0">
            {photoUrl ? (
              <img src={photoUrl} alt="Profile" className="w-full h-full object-cover" />
            ) : (
              <User className="w-7 h-7 text-[#C8A56A]" />
            )}
          </div>
          <div>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#C8A56A]/40 text-xs font-semibold text-[#C8A56A] hover:bg-[#C8A56A]/10 cursor-pointer">
              <Camera className="w-3.5 h-3.5" />
              <span>Upload Photo</span>
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhotoUpload} className="hidden" />
            </label>
            <p className="text-[11px] text-gray-400 mt-1">JPG, PNG, or WebP. Automatically resized to 256×256.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Name</label>
            {editing ? (
              <input
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                className="w-full px-3 py-2.5 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#171719] text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#C8A56A]/40"
              />
            ) : (
              <p className="text-gray-800 dark:text-gray-200">{profile?.name || '—'}</p>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Email</label>
            {editing ? (
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="w-full px-3 py-2.5 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#171719] text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#C8A56A]/40"
              />
            ) : (
              <p className="text-gray-800 dark:text-gray-200">{profile?.email || '—'}</p>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Phone</label>
            {editing ? (
              <input
                type="tel"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                className="w-full px-3 py-2.5 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#171719] text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#C8A56A]/40"
              />
            ) : (
              <p className="text-gray-800 dark:text-gray-200">{profile?.phone || '—'}</p>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Joined</label>
            <p className="text-gray-800 dark:text-gray-200">{profile?.createdAt ? formatDateIST(profile.createdAt) : '—'}</p>
          </div>
        </div>

        {/* Theme selector */}
        <div className="mt-4">
          <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-2">Theme Preference</label>
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                checked={theme === 'system'}
                onChange={() => toggleTheme('system')}
                className="accent-[#C8A56A]"
              />
              <Sun className="w-4 h-4" /> System
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                checked={theme === 'light'}
                onChange={() => toggleTheme('light')}
                className="accent-[#C8A56A]"
              />
              <Sun className="w-4 h-4" /> Light
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                checked={theme === 'dark'}
                onChange={() => toggleTheme('dark')}
                className="accent-[#C8A56A]"
              />
              <Moon className="w-4 h-4" /> Dark
            </label>
          </div>
        </div>

        {/* Save button */}
        {editing && (
          <div className="flex gap-3 mt-4">
            <button
              onClick={handleSave}
              disabled={updating}
              className="px-4 py-2 bg-[#C8A56A] text-[#171719] rounded-md font-semibold hover:bg-[#E3C994] disabled:opacity-50"
            >
              {updating ? <RefreshCw className="w-4 h-4 animate-spin" /> : 'Save'}
            </button>
          </div>
        )}
      </div>

      {/* Password change */}
      <div className="bg-white dark:bg-[#242428] rounded-lg border border-gray-200 dark:border-[#C8A56A]/20 p-6">
        <h2 className="font-semibold text-gray-900 dark:text-white flex items-center gap-2 mb-3">
          <Key className="w-5 h-5 text-[#C8A56A]" /> Change Password
        </h2>
        {changingPwd ? (
          <form onSubmit={e => { e.preventDefault(); handleChangePassword(); }} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Current Password</label>
              <input
                type="password"
                value={currPwd}
                onChange={e => setCurrPwd(e.target.value)}
                className="w-full px-3 py-2.5 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#171719] text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#C8A56A]/40"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">New Password</label>
              <input
                type="password"
                value={newPwd}
                onChange={e => setNewPwd(e.target.value)}
                className="w-full px-3 py-2.5 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#171719] text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#C8A56A]/40"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Confirm New Password</label>
              <input
                type="password"
                value={confirmPwd}
                onChange={e => setConfirmPwd(e.target.value)}
                className="w-full px-3 py-2.5 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md bg-white dark:bg-[#171719] text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#C8A56A]/40"
              />
            </div>
            <div className="flex gap-3">
              <button
                type="submit"
                disabled={pwdLoading}
                className="px-4 py-2 bg-[#C8A56A] text-[#171719] rounded-md font-semibold hover:bg-[#E3C994] disabled:opacity-50"
              >
                {pwdLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : 'Change Password'}
              </button>
              <button
                type="button"
                onClick={() => setChangingPwd(false)}
                className="px-4 py-2 border border-gray-300 dark:border-[#C8A56A]/30 rounded-md text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-[#171719]"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button
            onClick={() => setChangingPwd(true)}
            className="flex items-center gap-2 px-4 py-2 bg-[#C8A56A] text-[#171719] rounded-md text-sm font-semibold hover:bg-[#E3C994]"
          >
            <Lock className="w-4 h-4" /> Change Password
          </button>
        )}
      </div>

      {/* Danger zone */}
      <div className="bg-white dark:bg-[#242428] rounded-lg border border-gray-200 dark:border-[#C8A56A]/20 p-6">
        <h2 className="font-semibold text-gray-900 dark:text-white flex items-center gap-2 mb-3">
          <AlertTriangle className="w-5 h-5 text-red-600" /> Danger Zone
        </h2>
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
          Deleting your account is permanent and cannot be undone. All your property data will be retained for audit purposes.
        </p>
        <button
          className="px-4 py-2 border border-red-600 text-red-600 rounded-md text-sm hover:bg-red-50 dark:hover:bg-red-900/20"
          // The actual deletion endpoint is not implemented yet; add confirmation later.
        >
          Delete Account…
        </button>
      </div>
    </div>
  );
}
