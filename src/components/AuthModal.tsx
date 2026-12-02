import React, { useEffect, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'register' | 'admin-claim';
  initialRole?: 'SELLER' | 'BUYER';
  onClose: () => void;
  onSuccess?: () => void;
}

export function AuthModal({
  open,
  initialMode = 'login',
  initialRole = 'BUYER',
  onClose,
  onSuccess,
}: AuthModalProps) {
  const { login, register, claimAdmin } = useAuth();
  const [mode, setMode] = useState<'login' | 'register' | 'admin-claim'>(initialMode);
  const [role, setRole] = useState<'SELLER' | 'BUYER'>(initialRole);
  const [adminClaimRequired, setAdminClaimRequired] = useState(false);
  const [adminEmailHint, setAdminEmailHint] = useState('broker@mercervale.com');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [location, setLocation] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setRole(initialRole);
    setError('');
    apiRequest<{ adminClaimRequired: boolean; adminEmailHint: string }>(
      '/api/auth/status'
    )
      .then((res) => {
        setAdminClaimRequired(res.adminClaimRequired);
        setAdminEmailHint(res.adminEmailHint);
      })
      .catch(() => {});
  }, [open, initialMode, initialRole]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else if (mode === 'register') {
        await register({
          name,
          email,
          password,
          role,
          phone,
          company,
          location,
        });
      } else {
        await claimAdmin({
          name: name || 'Arthur Mercer',
          email: email || adminEmailHint,
          password,
        });
      }
      onClose();
      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md bg-white border border-[#E6E2DA] rounded-xl shadow-xl overflow-hidden">
        <div className="px-6 py-5 border-b border-[#E6E2DA] flex items-center justify-between">
          <div>
            <h2
              id="auth-modal-title"
              className="font-editorial text-2xl font-semibold text-[#17191C]"
            >
              {mode === 'login'
                ? 'Sign In to Mercer & Vale'
                : mode === 'register'
                  ? 'Open a Brokerage Account'
                  : 'Initialize Principal Broker'}
            </h2>
            <p className="text-xs text-[#5D6168] mt-1">
              All transactions and communications are broker-verified.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="p-2 text-[#5D6168] hover:text-[#17191C] rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 pt-4">
          <div className="flex items-center gap-1 p-1 bg-[#F3F1ED] rounded-lg">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'login'
                  ? 'bg-white text-[#17191C] shadow-sm'
                  : 'text-[#5D6168] hover:text-[#17191C]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'register'
                  ? 'bg-white text-[#17191C] shadow-sm'
                  : 'text-[#5D6168] hover:text-[#17191C]'
              }`}
            >
              Register
            </button>
            {adminClaimRequired && (
              <button
                type="button"
                onClick={() => {
                  setMode('admin-claim');
                  setEmail(adminEmailHint);
                  setName('Arthur Mercer');
                  setError('');
                }}
                className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'admin-claim'
                    ? 'bg-white text-[#1B3B32] shadow-sm'
                    : 'text-[#5D6168] hover:text-[#17191C]'
                }`}
              >
                Broker Setup
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg">
              {error}
            </div>
          )}

          {mode === 'admin-claim' && (
            <div className="p-3 bg-[#F3F1ED] border border-[#E6E2DA] rounded-lg text-xs text-[#17191C] flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#1B3B32] shrink-0 mt-0.5" />
              <span>
                First-run setup: set the Principal Broker (Admin) password below to claim full platform control. This setup locks once claimed.
              </span>
            </div>
          )}

          {mode === 'register' && (
            <div>
              <label className="block text-xs font-medium text-[#17191C] mb-1.5">
                Account Role
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRole('BUYER')}
                  className={`py-2.5 px-3 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                    role === 'BUYER'
                      ? 'border-[#1B3B32] bg-[#1B3B32]/5 text-[#1B3B32]'
                      : 'border-[#E6E2DA] text-[#5D6168] hover:border-[#17191C]/30'
                  }`}
                >
                  Buyer / Collector
                </button>
                <button
                  type="button"
                  onClick={() => setRole('SELLER')}
                  className={`py-2.5 px-3 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                    role === 'SELLER'
                      ? 'border-[#1B3B32] bg-[#1B3B32]/5 text-[#1B3B32]'
                      : 'border-[#E6E2DA] text-[#5D6168] hover:border-[#17191C]/30'
                  }`}
                >
                  Seller / Consignor
                </button>
              </div>
            </div>
          )}

          {(mode === 'register' || mode === 'admin-claim') && (
            <div>
              <label className="block text-xs font-medium text-[#17191C] mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Sophia Laurent"
                className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg focus:outline-none focus:border-[#1B3B32]"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#17191C] mb-1">
              Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg focus:outline-none focus:border-[#1B3B32]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#17191C] mb-1">
              Password
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg focus:outline-none focus:border-[#1B3B32]"
            />
          </div>

          {mode === 'register' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#17191C] mb-1">
                  Company (Optional)
                </label>
                <input
                  type="text"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="Studio / Firm"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg focus:outline-none focus:border-[#1B3B32]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#17191C] mb-1">
                  City / Location
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="London / Zurich"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg focus:outline-none focus:border-[#1B3B32]"
                />
              </div>
            </div>
          )}

          {mode === 'register' && (
            <div>
              <label className="block text-xs font-medium text-[#17191C] mb-1">
                Phone Number (Private to Broker)
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+44 20 7946 0000"
                className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg focus:outline-none focus:border-[#1B3B32]"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 text-sm font-medium text-white bg-[#1B3B32] hover:bg-[#132B24] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            {submitting
              ? 'Authenticating...'
              : mode === 'login'
                ? 'Sign In'
                : mode === 'register'
                  ? `Create ${role === 'SELLER' ? 'Seller' : 'Buyer'} Account`
                  : 'Claim Principal Broker Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
