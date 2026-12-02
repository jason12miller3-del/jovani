import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  FilePlus2,
  LayoutDashboard,
  ListChecks,
  LogOut,
  MessageSquare,
  Settings,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, formatCurrency, formatTimestamp, uploadImages } from '../lib/api';
import type { SellerOverviewStats, SellerSubmission } from '../types';
import { ChatWorkspace } from './ChatWorkspace';
import { NotificationsPanel } from './NotificationsPanel';
import { ProfileSettingsPanel } from './ProfileSettingsPanel';
import { ResilientImage } from './ResilientImage';

export type SellerTab =
  | 'overview'
  | 'submissions'
  | 'status'
  | 'messages'
  | 'notifications'
  | 'settings';

interface SellerDashboardProps {
  initialTab?: SellerTab;
}

const CATEGORIES = [
  'Watches & Horology',
  'Architectural Furniture',
  'Precision Optics',
  'Audiophile Hi-Fi',
  'Culinary & Appliances',
  'Fine Art & Objects',
];

function SubmissionStatusText({ status }: { status: SellerSubmission['status'] }) {
  if (status === 'PUBLISHED') {
    return <span className="text-xs font-medium text-[#15803D]">Published</span>;
  }
  if (status === 'ACCEPTED') {
    return <span className="text-xs font-medium text-[#15803D]">Accepted</span>;
  }
  if (status === 'IN_NEGOTIATION') {
    return <span className="text-xs font-medium text-[#B45309]">In Negotiation</span>;
  }
  if (status === 'REJECTED') {
    return <span className="text-xs font-medium text-[#991B1B]">Rejected</span>;
  }
  return <span className="text-xs font-medium text-[#5D6168]">Pending Review</span>;
}

export function SellerDashboard({ initialTab = 'overview' }: SellerDashboardProps) {
  const { user, logout, unreadNotificationCount, subscribeWs } = useAuth();
  const [tab, setTab] = useState<SellerTab>(initialTab);
  const [stats, setStats] = useState<SellerOverviewStats | null>(null);
  const [submissions, setSubmissions] = useState<SellerSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeConvId, setActiveConvId] = useState<number | null>(null);

  // New submission form
  const [productName, setProductName] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [expectedPrice, setExpectedPrice] = useState('');
  const [description, setDescription] = useState('');
  const [additionalInfo, setAdditionalInfo] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const loadData = useCallback(async () => {
    try {
      const [ovRes, subRes] = await Promise.all([
        apiRequest<{ stats: SellerOverviewStats }>('/api/seller/overview'),
        apiRequest<{ submissions: SellerSubmission[] }>('/api/seller/submissions'),
      ]);
      setStats(ovRes.stats);
      setSubmissions(subRes.submissions);
    } catch {
      // handled per section
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    return subscribeWs((evt) => {
      if (evt.type === 'notification:new' || evt.type === 'message:new') {
        void loadData();
      }
    });
  }, [subscribeWs, loadData]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploading(true);
    setFormMsg(null);
    try {
      const urls = await uploadImages(files);
      setPhotos((prev) => [...prev, ...urls].slice(0, 8));
    } catch (err) {
      setFormMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Image upload failed',
      });
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleCreateSubmission = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormMsg(null);
    try {
      await apiRequest('/api/seller/submissions', {
        method: 'POST',
        body: JSON.stringify({
          productName,
          category,
          expectedPrice: Number(expectedPrice),
          description,
          additionalInfo,
          photos,
        }),
      });
      setProductName('');
      setExpectedPrice('');
      setDescription('');
      setAdditionalInfo('');
      setPhotos([]);
      setFormMsg({
        type: 'ok',
        text: 'Submission received by the Principal Broker. Only the broker can approve and publish listings to the marketplace.',
      });
      await loadData();
    } catch (err) {
      setFormMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to submit item',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleChatAboutSubmission = async (sub: SellerSubmission) => {
    try {
      const res = await apiRequest<{ conversation: { id: number } }>(
        '/api/conversations',
        {
          method: 'POST',
          body: JSON.stringify({
            subject: `Mandate: ${sub.product_name}`,
            submissionId: sub.id,
          }),
        }
      );
      setActiveConvId(res.conversation.id);
      setTab('messages');
    } catch {
      setTab('messages');
    }
  };

  const navItems: Array<{
    id: SellerTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'submissions', label: 'My Submissions', icon: FilePlus2 },
    { id: 'status', label: 'Submission Status', icon: ListChecks },
    {
      id: 'messages',
      label: 'Messages with Admin',
      icon: MessageSquare,
      badge: stats?.unreadMessages,
    },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      badge: unreadNotificationCount,
    },
    { id: 'settings', label: 'Profile Settings', icon: Settings },
  ];

  return (
    <div className="max-w-7xl mx-auto px-6 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Sidebar */}
        <aside className="lg:col-span-3 space-y-4">
          <div className="bg-white border border-[#E6E2DA] rounded-xl p-5">
            <div className="text-xs text-[#5D6168]">Seller Consignor Desk</div>
            <div className="text-base font-semibold text-[#17191C] mt-0.5 truncate">
              {user?.name}
            </div>
            <div className="text-xs text-[#5D6168] truncate">{user?.email}</div>
          </div>

          <nav
            aria-label="Seller workspace navigation"
            className="bg-white border border-[#E6E2DA] rounded-xl p-2 space-y-1"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#1B3B32] text-white'
                      : 'text-[#5D6168] hover:text-[#17191C] hover:bg-[#FAF9F7]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge && item.badge > 0 ? (
                    <span
                      className={`text-xs tabular-nums font-semibold ${
                        active ? 'text-white' : 'text-[#1B3B32]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}

            <div className="pt-2 mt-2 border-t border-[#E6E2DA]">
              <button
                type="button"
                onClick={logout}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium text-[#991B1B] hover:bg-[#FEF2F2] rounded-lg transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Sign Out</span>
              </button>
            </div>
          </nav>
        </aside>

        {/* Main Content */}
        <main className="lg:col-span-9 space-y-6">
          {tab === 'overview' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-editorial text-3xl font-semibold text-[#17191C]">
                  Consignor Overview
                </h1>
                <p className="text-sm text-[#5D6168] mt-1">
                  Submit assets for valuation, negotiate privately with the Principal
                  Broker, and track publication status.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {[
                  { label: 'Total Submissions', val: stats?.totalSubmissions ?? 0 },
                  {
                    label: 'In Negotiation',
                    val:
                      (stats?.pendingSubmissions ?? 0) +
                      (stats?.negotiatingSubmissions ?? 0),
                  },
                  { label: 'Published Listings', val: stats?.publishedSubmissions ?? 0 },
                  {
                    label: 'Settled Payout',
                    val: formatCurrency(stats?.totalPayout ?? 0),
                  },
                ].map((metric) => (
                  <div
                    key={metric.label}
                    className="bg-white border border-[#E6E2DA] rounded-xl p-5"
                  >
                    <div className="text-xs text-[#5D6168]">{metric.label}</div>
                    <div className="text-2xl font-semibold text-[#17191C] tabular-nums mt-1.5">
                      {metric.val}
                    </div>
                  </div>
                ))}
              </div>

              <div className="bg-white border border-[#E6E2DA] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-[#17191C]">
                    Consignment Publishing Policy
                  </h2>
                  <p className="text-sm text-[#5D6168] mt-1">
                    Sellers submit items for evaluation only. After agreeing on price and
                    terms with you, the Principal Broker creates and publishes the
                    official public listing.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('submissions')}
                  className="px-4 py-2.5 text-xs font-medium text-white bg-[#1B3B32] hover:bg-[#132B24] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  New Submission
                </button>
              </div>
            </div>
          )}

          {tab === 'submissions' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E6E2DA] rounded-xl p-6">
                <h1 className="font-editorial text-2xl font-semibold text-[#17191C]">
                  Submit Product for Brokerage Consideration
                </h1>
                <p className="text-xs text-[#5D6168] mt-1">
                  Provide complete specifications, expected price, and photographs for
                  the administrator.
                </p>

                <form onSubmit={handleCreateSubmission} className="mt-5 space-y-4">
                  {formMsg && (
                    <div
                      className={`p-3 rounded-lg text-xs border ${
                        formMsg.type === 'ok'
                          ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]'
                          : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                      }`}
                    >
                      {formMsg.text}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-[#17191C] mb-1">
                        Product Name
                      </label>
                      <input
                        type="text"
                        required
                        value={productName}
                        onChange={(e) => setProductName(e.target.value)}
                        placeholder="e.g. 1969 Precision Brass Chronometer"
                        className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#17191C] mb-1">
                        Expected Price (USD)
                      </label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={expectedPrice}
                        onChange={(e) => setExpectedPrice(e.target.value)}
                        placeholder="8500"
                        className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#17191C] mb-1">
                      Category
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#17191C] mb-1">
                      Detailed Description
                    </label>
                    <textarea
                      required
                      rows={3}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Describe provenance, age, materials, dimensions, and condition..."
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#17191C] mb-1">
                      Additional Information (Serials, Box/Papers, Location)
                    </label>
                    <input
                      type="text"
                      value={additionalInfo}
                      onChange={(e) => setAdditionalInfo(e.target.value)}
                      placeholder="Optional supporting provenance notes"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#17191C] mb-2">
                      Product Photos (JPEG, PNG, WebP · Multiple allowed)
                    </label>
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#17191C] bg-[#FAF9F7] border border-[#E6E2DA] hover:bg-[#F3F1ED] rounded-lg cursor-pointer">
                        <Upload className="w-4 h-4 text-[#1B3B32]" />
                        <span>{uploading ? 'Uploading...' : 'Upload Photos'}</span>
                        <input
                          type="file"
                          multiple
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => void handlePhotoUpload(e)}
                          className="hidden"
                        />
                      </label>
                      <span className="text-xs text-[#5D6168]">
                        {photos.length} photo(s) attached
                      </span>
                    </div>

                    {photos.length > 0 && (
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-3 mt-3">
                        {photos.map((url, idx) => (
                          <div
                            key={url + idx}
                            className="relative aspect-[4/3] rounded-lg overflow-hidden border border-[#E6E2DA]"
                          >
                            <ResilientImage
                              src={url}
                              alt={`Submission photo ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setPhotos((prev) => prev.filter((_, i) => i !== idx))
                              }
                              aria-label="Remove photo"
                              className="absolute top-1 right-1 p-1 bg-black/70 text-white rounded-full cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || uploading}
                    className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B3B32] hover:bg-[#132B24] disabled:opacity-60 rounded-lg cursor-pointer"
                  >
                    {submitting ? 'Submitting...' : 'Submit to Principal Broker'}
                  </button>
                </form>
              </div>
            </div>
          )}

          {(tab === 'submissions' || tab === 'status') && (
            <div className="bg-white border border-[#E6E2DA] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#E6E2DA]">
                <h2 className="text-base font-semibold text-[#17191C]">
                  {tab === 'status'
                    ? 'Submission Status & Valuation Tracker'
                    : 'Your Submitted Consignments'}
                </h2>
              </div>

              {loading ? (
                <div className="p-6 text-xs text-[#5D6168]">Loading submissions...</div>
              ) : submissions.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#5D6168]">
                  You have not submitted any products yet.
                </div>
              ) : (
                <div className="divide-y divide-[#E6E2DA]">
                  {submissions.map((sub) => (
                    <div
                      key={sub.id}
                      className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-4 min-w-0">
                        <div className="w-20 h-16 rounded-lg overflow-hidden border border-[#E6E2DA] bg-[#F3F1ED] shrink-0">
                          <ResilientImage
                            src={sub.photos[0]}
                            alt={sub.product_name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#5D6168]">
                            <span>{sub.category}</span>
                            <span aria-hidden="true">·</span>
                            <SubmissionStatusText status={sub.status} />
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {formatTimestamp(sub.created_at)}
                            </span>
                          </div>
                          <div className="text-sm font-semibold text-[#17191C]">
                            {sub.product_name}
                          </div>
                          <div className="text-xs text-[#5D6168] tabular-nums">
                            Expected: {formatCurrency(sub.expected_price)}
                            {sub.agreed_price
                              ? ` · Agreed Listing Price: ${formatCurrency(sub.agreed_price)}`
                              : ''}
                            {sub.product_availability
                              ? ` · Marketplace Status: ${sub.product_availability}`
                              : ''}
                          </div>
                          {sub.admin_notes && (
                            <p className="text-xs text-[#17191C] bg-[#FAF9F7] px-3 py-1.5 rounded border border-[#E6E2DA] mt-1">
                              Broker Note: {sub.admin_notes}
                            </p>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleChatAboutSubmission(sub)}
                        className="px-3.5 py-2 text-xs font-medium text-[#1B3B32] border border-[#1B3B32] hover:bg-[#1B3B32] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Discuss with Broker
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'messages' && <ChatWorkspace initialConversationId={activeConvId} />}
          {tab === 'notifications' && (
            <NotificationsPanel
              onSelectTab={(nextTab) => {
                if (nextTab === 'submissions' || nextTab === 'messages') {
                  setTab(nextTab);
                }
              }}
            />
          )}
          {tab === 'settings' && <ProfileSettingsPanel />}
        </main>
      </div>
    </div>
  );
}
