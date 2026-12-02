import React, { useState } from 'react';
import { getRoleLabel, useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import type { User } from '../types';

export function ProfileSettingsPanel() {
  const { user, updateUserLocal } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [company, setCompany] = useState(user?.company || '');
  const [location, setLocation] = useState(user?.location || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(
    null
  );

  if (!user) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    try {
      const res = await apiRequest<{ user: User }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          phone,
          company,
          location,
          bio,
          newPassword: newPassword || undefined,
        }),
      });
      updateUserLocal(res.user);
      setNewPassword('');
      setStatus({ type: 'ok', msg: 'Profile settings saved.' });
    } catch (err) {
      setStatus({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Unable to save profile',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white border border-[#E6E2DA] rounded-xl p-6 max-w-2xl">
      <div className="pb-4 mb-5 border-b border-[#E6E2DA]">
        <h2 className="text-base font-semibold text-[#17191C]">
          Profile &amp; Account Settings
        </h2>
        <p className="text-xs text-[#5D6168] mt-1">
          Role: {getRoleLabel(user.role)} · Email: {user.email}
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        {status && (
          <div
            className={`p-3 rounded-lg text-xs border ${
              status.type === 'ok'
                ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
            }`}
          >
            {status.msg}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#17191C] mb-1">
              Full Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#17191C] mb-1">
              Phone Number
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#17191C] mb-1">
              Company / Studio
            </label>
            <input
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#17191C] mb-1">
              Location
            </label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#17191C] mb-1">
            Brokerage Profile Bio
          </label>
          <textarea
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#17191C] mb-1">
            Update Password (leave blank to keep current)
          </label>
          <input
            type="password"
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Minimum 8 characters"
            className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
          />
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B3B32] hover:bg-[#132B24] rounded-lg cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
