import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Bookmark,
  Compass,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Settings,
  ShoppingBag,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, formatCurrency, formatTimestamp } from '../lib/api';
import type { BuyerOverviewStats, Product, PurchaseRequest } from '../types';
import { ChatWorkspace } from './ChatWorkspace';
import { NotificationsPanel } from './NotificationsPanel';
import { ProfileSettingsPanel } from './ProfileSettingsPanel';
import { ResilientImage } from './ResilientImage';

export type BuyerTab =
  | 'overview'
  | 'browse'
  | 'wishlist'
  | 'requests'
  | 'messages'
  | 'notifications'
  | 'settings';

interface BuyerDashboardProps {
  initialTab?: BuyerTab;
  initialConversationId?: number | null;
  onSelectProduct: (productId: number) => void;
}

function RequestStatusText({ status }: { status: PurchaseRequest['status'] }) {
  if (status === 'COMPLETED' || status === 'APPROVED') {
    return (
      <span className="text-xs font-medium text-[#15803D]">
        {status.replace('_', ' ')}
      </span>
    );
  }
  if (status === 'NEGOTIATING' || status === 'UNDER_REVIEW') {
    return (
      <span className="text-xs font-medium text-[#B45309]">
        {status.replace('_', ' ')}
      </span>
    );
  }
  if (status === 'REJECTED' || status === 'CANCELLED') {
    return <span className="text-xs font-medium text-[#991B1B]">{status}</span>;
  }
  return <span className="text-xs font-medium text-[#5D6168]">PENDING</span>;
}

export function BuyerDashboard({
  initialTab = 'overview',
  initialConversationId = null,
  onSelectProduct,
}: BuyerDashboardProps) {
  const { user, logout, unreadNotificationCount, subscribeWs } = useAuth();
  const [tab, setTab] = useState<BuyerTab>(initialTab);
  const [stats, setStats] = useState<BuyerOverviewStats | null>(null);
  const [wishlist, setWishlist] = useState<Product[]>([]);
  const [requests, setRequests] = useState<PurchaseRequest[]>([]);
  const [browseProducts, setBrowseProducts] = useState<Product[]>([]);
  const [browseSearch, setBrowseSearch] = useState('');
  const [activeConvId, setActiveConvId] = useState<number | null>(
    initialConversationId
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (initialConversationId) {
      setActiveConvId(initialConversationId);
    }
  }, [initialConversationId]);

  const loadData = useCallback(async () => {
    try {
      const [ovRes, wishRes, reqRes, prodRes] = await Promise.all([
        apiRequest<{ stats: BuyerOverviewStats }>('/api/buyer/overview'),
        apiRequest<{ wishlist: Product[] }>('/api/buyer/wishlist'),
        apiRequest<{ requests: PurchaseRequest[] }>('/api/buyer/requests'),
        apiRequest<{ products: Product[] }>('/api/marketplace/products'),
      ]);
      setStats(ovRes.stats);
      setWishlist(wishRes.wishlist);
      setRequests(reqRes.requests);
      setBrowseProducts(prodRes.products);
    } catch {
      // ignore transient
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

  const handleRemoveWishlist = async (productId: number) => {
    await apiRequest(`/api/buyer/wishlist/${productId}`, { method: 'DELETE' });
    await loadData();
  };

  const handleCancelRequest = async (reqId: number) => {
    await apiRequest(`/api/buyer/requests/${reqId}/cancel`, { method: 'PATCH' });
    await loadData();
  };

  const handleMessageBrokerAboutProduct = async (
    productId: number,
    title: string
  ) => {
    const res = await apiRequest<{ conversation: { id: number } }>(
      '/api/conversations',
      {
        method: 'POST',
        body: JSON.stringify({
          subject: `Inquiry: ${title}`,
          productId,
        }),
      }
    );
    setActiveConvId(res.conversation.id);
    setTab('messages');
  };

  const filteredBrowse = browseProducts.filter((p) => {
    if (!browseSearch.trim()) return true;
    const q = browseSearch.toLowerCase();
    return (
      p.title.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.short_description.toLowerCase().includes(q)
    );
  });

  const navItems: Array<{
    id: BuyerTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'browse', label: 'Browse Products', icon: Compass },
    { id: 'wishlist', label: 'My Wishlist', icon: Bookmark },
    { id: 'requests', label: 'My Purchase Requests', icon: ShoppingBag },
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
            <div className="text-xs text-[#5D6168]">Private Buyer Account</div>
            <div className="text-base font-semibold text-[#17191C] mt-0.5 truncate">
              {user?.name}
            </div>
            <div className="text-xs text-[#5D6168] truncate">{user?.email}</div>
          </div>

          <nav
            aria-label="Buyer workspace navigation"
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
                  Buyer Portfolio Overview
                </h1>
                <p className="text-sm text-[#5D6168] mt-1">
                  Track your saved offerings, purchase requests, and private messages
                  with your Principal Broker.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {[
                  { label: 'Saved Wishlist', val: stats?.wishlistCount ?? 0 },
                  { label: 'Active Requests', val: stats?.activeRequests ?? 0 },
                  { label: 'Completed Deals', val: stats?.completedPurchases ?? 0 },
                  { label: 'Unread Messages', val: stats?.unreadMessages ?? 0 },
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
                    Confidential Broker Representation
                  </h2>
                  <p className="text-sm text-[#5D6168] mt-1">
                    All negotiations, provenance checks, and payments are coordinated
                    through our Principal Broker desk. Seller identities remain private.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('browse')}
                  className="px-4 py-2.5 text-xs font-medium text-white bg-[#1B3B32] hover:bg-[#132B24] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Browse Catalog
                </button>
              </div>
            </div>
          )}

          {tab === 'browse' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h1 className="font-editorial text-2xl font-semibold text-[#17191C]">
                  Published Offerings
                </h1>
                <input
                  type="text"
                  value={browseSearch}
                  onChange={(e) => setBrowseSearch(e.target.value)}
                  placeholder="Search listings..."
                  className="px-3.5 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg w-full sm:w-64"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {filteredBrowse.map((product) => (
                  <div
                    key={product.id}
                    className="bg-white border border-[#E6E2DA] rounded-xl overflow-hidden flex flex-col"
                  >
                    <div className="aspect-[4/3] bg-[#F3F1ED] border-b border-[#E6E2DA]">
                      <ResilientImage
                        src={product.images[0]?.image_url}
                        alt={product.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <div className="text-xs text-[#5D6168]">
                          {product.category} · {product.availability}
                        </div>
                        <div className="text-base font-semibold text-[#17191C] mt-1">
                          {product.title}
                        </div>
                        <div className="text-sm font-semibold text-[#17191C] tabular-nums mt-1">
                          {formatCurrency(product.price)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 pt-2 border-t border-[#E6E2DA]">
                        <button
                          type="button"
                          onClick={() => onSelectProduct(product.id)}
                          className="flex-1 py-2 text-xs font-medium text-white bg-[#1B3B32] rounded-lg cursor-pointer"
                        >
                          View Details
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleMessageBrokerAboutProduct(
                              product.id,
                              product.title
                            )
                          }
                          className="px-3 py-2 text-xs font-medium text-[#17191C] border border-[#E6E2DA] rounded-lg cursor-pointer"
                        >
                          Ask Broker
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'wishlist' && (
            <div className="bg-white border border-[#E6E2DA] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#E6E2DA]">
                <h1 className="text-base font-semibold text-[#17191C]">
                  My Wishlist ({wishlist.length})
                </h1>
              </div>
              {loading ? (
                <div className="p-6 text-xs text-[#5D6168]">Loading wishlist...</div>
              ) : wishlist.length === 0 ? (
                <div className="p-10 text-center space-y-3">
                  <p className="text-sm text-[#5D6168]">Your wishlist is empty.</p>
                  <button
                    type="button"
                    onClick={() => setTab('browse')}
                    className="px-4 py-2 text-xs font-medium text-white bg-[#1B3B32] rounded-lg cursor-pointer"
                  >
                    Browse Catalog
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#E6E2DA]">
                  {wishlist.map((item) => (
                    <div
                      key={item.id}
                      className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-20 h-16 rounded-lg overflow-hidden border border-[#E6E2DA] bg-[#F3F1ED] shrink-0">
                          <ResilientImage
                            src={item.images[0]?.image_url}
                            alt={item.title}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div>
                          <div className="text-xs text-[#5D6168]">
                            {item.category} · {item.availability}
                          </div>
                          <div className="text-sm font-semibold text-[#17191C]">
                            {item.title}
                          </div>
                          <div className="text-sm font-medium text-[#17191C] tabular-nums">
                            {formatCurrency(item.price)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectProduct(item.id)}
                          className="px-3.5 py-2 text-xs font-medium text-white bg-[#1B3B32] rounded-lg cursor-pointer"
                        >
                          View Details
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRemoveWishlist(item.id)}
                          className="px-3 py-2 text-xs font-medium text-[#991B1B] border border-[#FECACA] rounded-lg cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'requests' && (
            <div className="bg-white border border-[#E6E2DA] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#E6E2DA]">
                <h1 className="text-base font-semibold text-[#17191C]">
                  My Purchase Requests
                </h1>
                <p className="text-xs text-[#5D6168]">
                  Track broker negotiations and status updates on your submitted offers.
                </p>
              </div>
              {loading ? (
                <div className="p-6 text-xs text-[#5D6168]">Loading requests...</div>
              ) : requests.length === 0 ? (
                <div className="p-10 text-center space-y-3">
                  <p className="text-sm text-[#5D6168]">
                    You have not submitted any purchase requests yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('browse')}
                    className="px-4 py-2 text-xs font-medium text-white bg-[#1B3B32] rounded-lg cursor-pointer"
                  >
                    Explore Offerings
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#E6E2DA]">
                  {requests.map((req) => (
                    <div
                      key={req.id}
                      className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#5D6168]">
                          <span className="font-mono tabular-nums">#{req.id}</span>
                          <span aria-hidden="true">·</span>
                          <RequestStatusText status={req.status} />
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {formatTimestamp(req.created_at)}
                          </span>
                        </div>
                        <div className="text-sm font-semibold text-[#17191C]">
                          {req.product_title}
                        </div>
                        <div className="text-xs text-[#5D6168] tabular-nums">
                          Your Offer: {formatCurrency(req.offered_price)} · Listed:{' '}
                          {formatCurrency(req.listed_price)}
                        </div>
                        {req.admin_notes && (
                          <p className="text-xs text-[#17191C] bg-[#FAF9F7] px-3 py-1.5 rounded border border-[#E6E2DA] mt-1">
                            Broker Update: {req.admin_notes}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            void handleMessageBrokerAboutProduct(
                              req.product_id,
                              req.product_title
                            )
                          }
                          className="px-3.5 py-2 text-xs font-medium text-[#1B3B32] border border-[#1B3B32] rounded-lg cursor-pointer"
                        >
                          Message Broker
                        </button>
                        {['PENDING', 'UNDER_REVIEW', 'NEGOTIATING'].includes(
                          req.status
                        ) && (
                          <button
                            type="button"
                            onClick={() => void handleCancelRequest(req.id)}
                            className="px-3 py-2 text-xs font-medium text-[#991B1B] border border-[#FECACA] rounded-lg cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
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
                if (nextTab === 'requests' || nextTab === 'messages') {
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
