import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Bell,
  ClipboardList,
  Inbox,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Package,
  Plus,
  Settings,
  ShoppingBag,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, formatCurrency, formatTimestamp, uploadImages } from '../lib/api';
import type {
  AdminOverviewData,
  AvailabilityStatus,
  Product,
  PurchaseRequest,
  PurchaseRequestStatus,
  SellerSubmission,
  Transaction,
  User,
} from '../types';
import { ChatWorkspace } from './ChatWorkspace';
import { NotificationsPanel } from './NotificationsPanel';
import { ProfileSettingsPanel } from './ProfileSettingsPanel';
import { ResilientImage } from './ResilientImage';

export type AdminTab =
  | 'dashboard'
  | 'products'
  | 'submissions'
  | 'buyers'
  | 'sellers'
  | 'messages'
  | 'requests'
  | 'transactions'
  | 'notifications'
  | 'settings';

const CATEGORIES = [
  'Watches & Horology',
  'Architectural Furniture',
  'Precision Optics',
  'Audiophile Hi-Fi',
  'Culinary & Appliances',
  'Fine Art & Objects',
];

export function AdminDashboard() {
  const { user, logout, unreadNotificationCount, subscribeWs } = useAuth();
  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [submissions, setSubmissions] = useState<SellerSubmission[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [requests, setRequests] = useState<PurchaseRequest[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [activeConvId, setActiveConvId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [bannerError, setBannerError] = useState('');

  // Product Create/Edit Modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [convertingSubmission, setConvertingSubmission] =
    useState<SellerSubmission | null>(null);
  const [prodSellerId, setProdSellerId] = useState<string>('');
  const [prodTitle, setProdTitle] = useState('');
  const [prodShortDesc, setProdShortDesc] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodCategory, setProdCategory] = useState(CATEGORIES[0]);
  const [prodPrice, setProdPrice] = useState('');
  const [prodCondition, setProdCondition] = useState('Mint');
  const [prodProvenance, setProdProvenance] = useState('');
  const [prodAvailability, setProdAvailability] =
    useState<AvailabilityStatus>('AVAILABLE');
  const [prodPublished, setProdPublished] = useState(true);
  const [prodFeatured, setProdFeatured] = useState(false);
  const [prodImages, setProdImages] = useState<string[]>([]);
  const [uploadingImgs, setUploadingImgs] = useState(false);

  // Submission negotiation modal
  const [negotiateSub, setNegotiateSub] = useState<SellerSubmission | null>(null);
  const [negStatus, setNegStatus] = useState<SellerSubmission['status']>('IN_NEGOTIATION');
  const [negAgreedPrice, setNegAgreedPrice] = useState('');
  const [negCommission, setNegCommission] = useState('12');
  const [negNotes, setNegNotes] = useState('');

  // Purchase request edit modal
  const [editingReq, setEditingReq] = useState<PurchaseRequest | null>(null);
  const [reqStatus, setReqStatus] = useState<PurchaseRequestStatus>('NEGOTIATING');
  const [reqFinalPrice, setReqFinalPrice] = useState('');
  const [reqNotes, setReqNotes] = useState('');

  // Broadcast notification form
  const [broadcastRole, setBroadcastRole] = useState<'ALL' | 'SELLER' | 'BUYER'>('ALL');
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastBody, setBroadcastBody] = useState('');
  const [broadcastSuccess, setBroadcastSuccess] = useState('');

  const loadAll = useCallback(async () => {
    setBannerError('');
    try {
      const [ovRes, prodRes, subRes, usrRes, reqRes, txRes] = await Promise.all([
        apiRequest<AdminOverviewData>('/api/admin/overview'),
        apiRequest<{ products: Product[] }>('/api/admin/products'),
        apiRequest<{ submissions: SellerSubmission[] }>('/api/admin/submissions'),
        apiRequest<{ users: User[] }>('/api/admin/users'),
        apiRequest<{ requests: PurchaseRequest[] }>('/api/admin/requests'),
        apiRequest<{ transactions: Transaction[] }>('/api/admin/transactions'),
      ]);
      setOverview(ovRes);
      setProducts(prodRes.products);
      setSubmissions(subRes.submissions);
      setUsers(usrRes.users);
      setRequests(reqRes.requests);
      setTransactions(txRes.transactions);
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : 'Unable to load brokerage records'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    return subscribeWs((evt) => {
      if (
        evt.type === 'submission:new' ||
        evt.type === 'request:new' ||
        evt.type === 'message:new'
      ) {
        void loadAll();
      }
    });
  }, [subscribeWs, loadAll]);

  const sellers = users.filter((u) => u.role === 'SELLER');
  const buyers = users.filter((u) => u.role === 'BUYER');

  const openChatWithUser = async (
    participantId: number,
    subject: string,
    opts?: { productId?: number; submissionId?: number }
  ) => {
    try {
      const res = await apiRequest<{ conversation: { id: number } }>(
        '/api/conversations',
        {
          method: 'POST',
          body: JSON.stringify({
            participantId,
            subject,
            productId: opts?.productId ?? null,
            submissionId: opts?.submissionId ?? null,
          }),
        }
      );
      setActiveConvId(res.conversation.id);
      setTab('messages');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to open thread');
    }
  };

  const openCreateProductModal = () => {
    setEditingProduct(null);
    setConvertingSubmission(null);
    setProdSellerId(sellers[0] ? String(sellers[0].id) : '');
    setProdTitle('');
    setProdShortDesc('');
    setProdDesc('');
    setProdCategory(CATEGORIES[0]);
    setProdPrice('');
    setProdCondition('Mint');
    setProdProvenance('Consigned and authenticated by Mercer & Vale');
    setProdAvailability('AVAILABLE');
    setProdPublished(true);
    setProdFeatured(false);
    setProdImages([]);
    setProductModalOpen(true);
  };

  const openEditProductModal = (p: Product) => {
    setEditingProduct(p);
    setConvertingSubmission(null);
    setProdSellerId(String(p.seller_id || ''));
    setProdTitle(p.title);
    setProdShortDesc(p.short_description);
    setProdDesc(p.description);
    setProdCategory(p.category);
    setProdPrice(String(p.price));
    setProdCondition(p.condition_grade);
    setProdProvenance(p.provenance_notes);
    setProdAvailability(p.availability);
    setProdPublished(Boolean(p.is_published));
    setProdFeatured(Boolean(p.is_featured));
    setProdImages(p.images.map((i) => i.image_url));
    setProductModalOpen(true);
  };

  const openConvertSubmissionModal = (sub: SellerSubmission) => {
    setEditingProduct(null);
    setConvertingSubmission(sub);
    setProdSellerId(String(sub.seller_id));
    setProdTitle(sub.product_name);
    setProdShortDesc(
      sub.description.length > 110
        ? `${sub.description.slice(0, 107)}...`
        : sub.description
    );
    setProdDesc(sub.description);
    setProdCategory(sub.category);
    setProdPrice(String(sub.agreed_price || sub.expected_price));
    setProdCondition('Broker Authenticated');
    setProdProvenance(sub.additional_info || 'Verified private consignment');
    setProdAvailability('AVAILABLE');
    setProdPublished(true);
    setProdFeatured(false);
    setProdImages(sub.photos);
    setProductModalOpen(true);
  };

  const handleProductImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploadingImgs(true);
    try {
      const urls = await uploadImages(files);
      setProdImages((prev) => [...prev, ...urls].slice(0, 8));
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setUploadingImgs(false);
      e.target.value = '';
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setBannerError('');
    try {
      if (convertingSubmission) {
        await apiRequest(
          `/api/admin/submissions/${convertingSubmission.id}/create-listing`,
          {
            method: 'POST',
            body: JSON.stringify({
              title: prodTitle,
              shortDescription: prodShortDesc,
              description: prodDesc,
              category: prodCategory,
              price: Number(prodPrice),
              conditionGrade: prodCondition,
              provenanceNotes: prodProvenance,
              isPublished: prodPublished,
              isFeatured: prodFeatured,
              images: prodImages,
            }),
          }
        );
      } else if (editingProduct) {
        await apiRequest(`/api/admin/products/${editingProduct.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: prodTitle,
            shortDescription: prodShortDesc,
            description: prodDesc,
            category: prodCategory,
            price: Number(prodPrice),
            conditionGrade: prodCondition,
            provenanceNotes: prodProvenance,
            availability: prodAvailability,
            isPublished: prodPublished,
            isFeatured: prodFeatured,
            images: prodImages,
          }),
        });
      } else {
        await apiRequest('/api/admin/products', {
          method: 'POST',
          body: JSON.stringify({
            sellerId: Number(prodSellerId),
            title: prodTitle,
            shortDescription: prodShortDesc,
            description: prodDesc,
            category: prodCategory,
            price: Number(prodPrice),
            conditionGrade: prodCondition,
            provenanceNotes: prodProvenance,
            availability: prodAvailability,
            isPublished: prodPublished,
            isFeatured: prodFeatured,
            images: prodImages,
          }),
        });
      }
      setProductModalOpen(false);
      await loadAll();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to save listing');
    }
  };

  const handleTogglePublish = async (p: Product) => {
    await apiRequest(`/api/admin/products/${p.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isPublished: !p.is_published }),
    });
    await loadAll();
  };

  const handleDeleteProduct = async (p: Product) => {
    try {
      await apiRequest(`/api/admin/products/${p.id}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to delete product');
    }
  };

  const handleSaveSubmissionReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!negotiateSub) return;
    await apiRequest(`/api/admin/submissions/${negotiateSub.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: negStatus,
        agreedPrice: negAgreedPrice ? Number(negAgreedPrice) : null,
        commissionRate: Number(negCommission),
        adminNotes: negNotes,
      }),
    });
    setNegotiateSub(null);
    await loadAll();
  };

  const handleSaveRequestUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReq) return;
    await apiRequest(`/api/admin/requests/${editingReq.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: reqStatus,
        finalPrice: reqFinalPrice ? Number(reqFinalPrice) : editingReq.offered_price,
        adminNotes: reqNotes,
      }),
    });
    setEditingReq(null);
    await loadAll();
  };

  const handleToggleUserActive = async (u: User) => {
    await apiRequest(`/api/admin/users/${u.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !u.is_active }),
    });
    await loadAll();
  };

  const handleUpdateTransactionStatus = async (
    txId: number,
    status: Transaction['status']
  ) => {
    await apiRequest(`/api/admin/transactions/${txId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadAll();
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setBroadcastSuccess('');
    const res = await apiRequest<{ sentCount: number }>(
      '/api/admin/notifications/broadcast',
      {
        method: 'POST',
        body: JSON.stringify({
          targetRole: broadcastRole,
          title: broadcastTitle,
          body: broadcastBody,
        }),
      }
    );
    setBroadcastTitle('');
    setBroadcastBody('');
    setBroadcastSuccess(`Notice delivered to ${res.sentCount} user(s).`);
  };

  const navItems: Array<{
    id: AdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'products', label: 'Products', icon: Package },
    {
      id: 'submissions',
      label: 'Seller Submissions',
      icon: Inbox,
      badge: overview?.metrics.pendingSubmissions,
    },
    { id: 'buyers', label: 'Buyers', icon: Users },
    { id: 'sellers', label: 'Sellers', icon: UserCheck },
    { id: 'messages', label: 'Messages', icon: MessageSquare },
    {
      id: 'requests',
      label: 'Purchase Requests',
      icon: ShoppingBag,
      badge: overview?.metrics.pendingPurchaseRequests,
    },
    { id: 'transactions', label: 'Transactions', icon: ArrowLeftRight },
    {
      id: 'notifications',
      label: 'Notifications',
      icon: Bell,
      badge: unreadNotificationCount,
    },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="max-w-7xl mx-auto px-6 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Sidebar */}
        <aside className="lg:col-span-3 space-y-4">
          <div className="bg-white border border-[#E6E2DA] rounded-xl p-5">
            <div className="text-xs text-[#5D6168]">Principal Broker Console</div>
            <div className="text-base font-semibold text-[#17191C] mt-0.5 truncate">
              {user?.name}
            </div>
            <div className="text-xs text-[#5D6168] truncate">{user?.email}</div>
          </div>

          <nav
            aria-label="Admin brokerage navigation"
            className="bg-white border border-[#E6E2DA] rounded-xl p-2 space-y-0.5"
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

        {/* Main Panel */}
        <main className="lg:col-span-9 space-y-6">
          {bannerError && (
            <div className="p-3.5 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-xs text-[#991B1B] flex items-center justify-between">
              <span>{bannerError}</span>
              <button
                type="button"
                onClick={() => setBannerError('')}
                className="p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* 1. Dashboard Overview */}
          {tab === 'dashboard' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="font-editorial text-3xl font-semibold text-[#17191C]">
                    Brokerage Control Overview
                  </h1>
                  <p className="text-sm text-[#5D6168] mt-1">
                    Full oversight of consigned submissions, published inventory,
                    client inquiries, and escrow settlements.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openCreateProductModal}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-[#1B3B32] hover:bg-[#132B24] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>New Product Listing</span>
                </button>
              </div>

              {loading || !overview ? (
                <div className="h-40 bg-white border border-[#E6E2DA] rounded-xl animate-pulse" />
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    {[
                      {
                        label: 'Total Products',
                        val: overview.metrics.totalProducts,
                        action: () => setTab('products'),
                      },
                      {
                        label: 'Published Products',
                        val: overview.metrics.publishedProducts,
                        action: () => setTab('products'),
                      },
                      {
                        label: 'Pending Submissions',
                        val: overview.metrics.pendingSubmissions,
                        action: () => setTab('submissions'),
                      },
                      {
                        label: 'Pending Requests',
                        val: overview.metrics.pendingPurchaseRequests,
                        action: () => setTab('requests'),
                      },
                      {
                        label: 'Total Buyers',
                        val: overview.metrics.totalBuyers,
                        action: () => setTab('buyers'),
                      },
                      {
                        label: 'Total Sellers',
                        val: overview.metrics.totalSellers,
                        action: () => setTab('sellers'),
                      },
                      {
                        label: 'Completed Transactions',
                        val: overview.metrics.completedTransactions,
                        action: () => setTab('transactions'),
                      },
                      {
                        label: 'Settled Volume',
                        val: formatCurrency(overview.metrics.grossVolume),
                        action: () => setTab('transactions'),
                      },
                    ].map((card) => (
                      <button
                        key={card.label}
                        type="button"
                        onClick={card.action}
                        className="text-left bg-white border border-[#E6E2DA] hover:border-[#1B3B32]/40 rounded-xl p-4 transition-colors cursor-pointer"
                      >
                        <div className="text-xs text-[#5D6168]">{card.label}</div>
                        <div className="text-2xl font-semibold text-[#17191C] tabular-nums mt-1.5">
                          {card.val}
                        </div>
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Recent Messages */}
                    <div className="bg-white border border-[#E6E2DA] rounded-xl overflow-hidden">
                      <div className="px-5 py-4 border-b border-[#E6E2DA] flex items-center justify-between">
                        <h2 className="text-sm font-semibold text-[#17191C]">
                          Recent Client Messages
                        </h2>
                        <button
                          type="button"
                          onClick={() => setTab('messages')}
                          className="text-xs font-medium text-[#1B3B32] hover:underline cursor-pointer"
                        >
                          Open Desk
                        </button>
                      </div>
                      <div className="divide-y divide-[#E6E2DA]">
                        {overview.recentMessages.length === 0 ? (
                          <div className="p-6 text-xs text-[#5D6168]">
                            No recent incoming messages.
                          </div>
                        ) : (
                          overview.recentMessages.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => {
                                setActiveConvId(m.conversation_id);
                                setTab('messages');
                              }}
                              className="w-full text-left px-5 py-3.5 hover:bg-[#FAF9F7] transition-colors cursor-pointer"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs text-[#5D6168]">
                                <span className="font-semibold text-[#17191C]">
                                  {m.sender_name} ({m.participant_role})
                                </span>
                                <span className="tabular-nums">
                                  {formatTimestamp(m.created_at)}
                                </span>
                              </div>
                              <p className="text-xs text-[#5D6168] truncate mt-1">
                                {m.body}
                              </p>
                            </button>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Recent Activities */}
                    <div className="bg-white border border-[#E6E2DA] rounded-xl overflow-hidden">
                      <div className="px-5 py-4 border-b border-[#E6E2DA] flex items-center justify-between">
                        <h2 className="text-sm font-semibold text-[#17191C]">
                          Recent Brokerage Activity
                        </h2>
                        <ClipboardList className="w-4 h-4 text-[#5D6168]" />
                      </div>
                      <div className="divide-y divide-[#E6E2DA]">
                        {overview.recentActivities.map((act) => (
                          <div key={act.id} className="px-5 py-3.5 space-y-0.5">
                            <div className="text-xs text-[#17191C]">{act.summary}</div>
                            <div className="text-[11px] text-[#5D6168] tabular-nums">
                              {formatTimestamp(act.created_at)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* 2. Products Management */}
          {tab === 'products' && (
            <div className="bg-white border border-[#E6E2DA] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#E6E2DA] flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-base font-semibold text-[#17191C]">
                    Product Listings ({products.length})
                  </h1>
                  <p className="text-xs text-[#5D6168]">
                    Create, edit, publish, unpublish, and manage multi-photo official
                    listings.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openCreateProductModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1B3B32] hover:bg-[#132B24] rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create Listing</span>
                </button>
              </div>

              <div className="divide-y divide-[#E6E2DA]">
                {products.map((p) => (
                  <div
                    key={p.id}
                    className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-4 min-w-0">
                      <div className="w-24 h-18 rounded-lg overflow-hidden border border-[#E6E2DA] bg-[#F3F1ED] shrink-0">
                        <ResilientImage
                          src={p.images[0]?.image_url}
                          alt={p.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#5D6168]">
                          <span>{p.category}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-medium ${
                              p.is_published ? 'text-[#15803D]' : 'text-[#B45309]'
                            }`}
                          >
                            {p.is_published ? 'Published' : 'Unpublished Draft'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{p.availability}</span>
                          {p.is_featured ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-[#1B3B32]">Featured</span>
                            </>
                          ) : null}
                        </div>
                        <div className="text-sm font-semibold text-[#17191C]">
                          {p.title}
                        </div>
                        <div className="text-xs text-[#5D6168] tabular-nums">
                          {formatCurrency(p.price)} · Consignor: {p.seller_name} ·{' '}
                          {p.images.length} photo(s)
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditProductModal(p)}
                        className="px-3 py-1.5 text-xs font-medium text-[#17191C] border border-[#E6E2DA] hover:bg-[#FAF9F7] rounded-lg cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleTogglePublish(p)}
                        className="px-3 py-1.5 text-xs font-medium text-[#1B3B32] border border-[#1B3B32] hover:bg-[#1B3B32] hover:text-white rounded-lg cursor-pointer"
                      >
                        {p.is_published ? 'Unpublish' : 'Publish'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteProduct(p)}
                        aria-label={`Delete ${p.title}`}
                        className="p-1.5 text-[#991B1B] border border-[#FECACA] hover:bg-[#FEF2F2] rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. Seller Submissions */}
          {tab === 'submissions' && (
            <div className="bg-white border border-[#E6E2DA] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#E6E2DA]">
                <h1 className="text-base font-semibold text-[#17191C]">
                  Seller Submissions ({submissions.length})
                </h1>
                <p className="text-xs text-[#5D6168]">
                  Negotiate pricing and terms with sellers, then convert accepted items
                  into published marketplace listings.
                </p>
              </div>

              <div className="divide-y divide-[#E6E2DA]">
                {submissions.map((sub) => (
                  <div
                    key={sub.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-4 min-w-0">
                      <div className="w-24 h-18 rounded-lg overflow-hidden border border-[#E6E2DA] bg-[#F3F1ED] shrink-0">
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
                          <span className="font-medium text-[#17191C]">
                            {sub.status.replace('_', ' ')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {formatTimestamp(sub.created_at)}
                          </span>
                        </div>
                        <div className="text-sm font-semibold text-[#17191C]">
                          {sub.product_name}
                        </div>
                        <div className="text-xs text-[#5D6168]">
                          Seller: {sub.seller_name} ({sub.seller_email}) · Expected:{' '}
                          <span className="tabular-nums font-medium">
                            {formatCurrency(sub.expected_price)}
                          </span>
                          {sub.agreed_price
                            ? ` · Agreed: ${formatCurrency(sub.agreed_price)}`
                            : ''}
                        </div>
                        <p className="text-xs text-[#5D6168] line-clamp-2">
                          {sub.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void openChatWithUser(
                            sub.seller_id,
                            `Mandate: ${sub.product_name}`,
                            { submissionId: sub.id }
                          )
                        }
                        className="px-3 py-1.5 text-xs font-medium text-[#17191C] border border-[#E6E2DA] hover:bg-[#FAF9F7] rounded-lg cursor-pointer"
                      >
                        Chat Seller
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNegotiateSub(sub);
                          setNegStatus(sub.status);
                          setNegAgreedPrice(
                            String(sub.agreed_price || sub.expected_price)
                          );
                          setNegCommission(String(sub.commission_rate || 12));
                          setNegNotes(sub.admin_notes || '');
                        }}
                        className="px-3 py-1.5 text-xs font-medium text-[#17191C] border border-[#E6E2DA] hover:bg-[#FAF9F7] rounded-lg cursor-pointer"
                      >
                        Review / Negotiate
                      </button>
                      {!sub.published_product_id && sub.status !== 'REJECTED' && (
                        <button
                          type="button"
                          onClick={() => openConvertSubmissionModal(sub)}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-[#1B3B32] hover:bg-[#132B24] rounded-lg cursor-pointer"
                        >
                          Create Listing
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4 & 5. Buyers and Sellers Directory */}
          {(tab === 'buyers' || tab === 'sellers') && (
            <div className="bg-white border border-[#E6E2DA] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#E6E2DA]">
                <h1 className="text-base font-semibold text-[#17191C]">
                  {tab === 'buyers'
                    ? `Registered Buyers (${buyers.length})`
                    : `Registered Sellers (${sellers.length})`}
                </h1>
                <p className="text-xs text-[#5D6168]">
                  Contact information is strictly confidential to the brokerage desk.
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#E6E2DA] bg-[#FAF9F7] text-xs text-[#5D6168]">
                      <th className="py-3 px-4 font-medium">Client</th>
                      <th className="py-3 px-4 font-medium">Company / Location</th>
                      <th className="py-3 px-4 font-medium text-right">
                        {tab === 'buyers' ? 'Requests' : 'Submissions'}
                      </th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E2DA]">
                    {(tab === 'buyers' ? buyers : sellers).map((u) => (
                      <tr key={u.id} className="hover:bg-[#FAF9F7]">
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#17191C]">{u.name}</div>
                          <div className="text-xs text-[#5D6168]">{u.email}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#5D6168]">
                          <div>{u.company || 'Private Client'}</div>
                          <div>{u.location || '—'}</div>
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums text-xs font-medium">
                          {tab === 'buyers'
                            ? u.requests_count ?? 0
                            : u.submissions_count ?? 0}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`text-xs font-medium ${
                              u.is_active ? 'text-[#15803D]' : 'text-[#991B1B]'
                            }`}
                          >
                            {u.is_active ? 'Active' : 'Suspended'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              void openChatWithUser(
                                u.id,
                                `Brokerage Desk · ${u.name}`
                              )
                            }
                            className="px-3 py-1.5 text-xs font-medium text-[#1B3B32] border border-[#1B3B32] rounded-lg cursor-pointer"
                          >
                            Message
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleUserActive(u)}
                            className="px-3 py-1.5 text-xs font-medium text-[#5D6168] border border-[#E6E2DA] rounded-lg cursor-pointer"
                          >
                            {u.is_active ? 'Suspend' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 6. Real-Time Messaging */}
          {tab === 'messages' && <ChatWorkspace initialConversationId={activeConvId} />}

          {/* 7. Purchase Requests Coordination */}
          {tab === 'requests' && (
            <div className="bg-white border border-[#E6E2DA] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#E6E2DA]">
                <h1 className="text-base font-semibold text-[#17191C]">
                  Buyer Purchase Requests ({requests.length})
                </h1>
                <p className="text-xs text-[#5D6168]">
                  Coordinate separately with buyer and seller, update request status,
                  and finalize settlement to mark listings Sold.
                </p>
              </div>

              <div className="divide-y divide-[#E6E2DA]">
                {requests.map((r) => (
                  <div
                    key={r.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#5D6168]">
                        <span className="font-mono tabular-nums">#{r.id}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-[#17191C]">
                          {r.status.replace('_', ' ')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {formatTimestamp(r.created_at)}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-[#17191C]">
                        {r.product_title}
                      </div>
                      <div className="text-xs text-[#5D6168] tabular-nums">
                        Offer: <strong>{formatCurrency(r.offered_price)}</strong> (Listed{' '}
                        {formatCurrency(r.listed_price)}) · Buyer: {r.buyer_name} ·
                        Seller: {r.seller_name}
                      </div>
                      {r.buyer_notes && (
                        <p className="text-xs text-[#5D6168]">
                          Buyer Note: {r.buyer_notes}
                        </p>
                      )}
                      {r.admin_notes && (
                        <p className="text-xs text-[#17191C] bg-[#FAF9F7] px-3 py-1 rounded border border-[#E6E2DA] inline-block">
                          Broker Note: {r.admin_notes}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void openChatWithUser(
                            r.buyer_id,
                            `Request #${r.id}: ${r.product_title}`,
                            { productId: r.product_id }
                          )
                        }
                        className="px-3 py-1.5 text-xs font-medium text-[#17191C] border border-[#E6E2DA] rounded-lg cursor-pointer"
                      >
                        Chat Buyer
                      </button>
                      {r.seller_id && (
                        <button
                          type="button"
                          onClick={() =>
                            void openChatWithUser(
                              r.seller_id!,
                              `Buyer Offer Coordination: ${r.product_title}`,
                              { productId: r.product_id }
                            )
                          }
                          className="px-3 py-1.5 text-xs font-medium text-[#17191C] border border-[#E6E2DA] rounded-lg cursor-pointer"
                        >
                          Chat Seller
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingReq(r);
                          setReqStatus(r.status);
                          setReqFinalPrice(String(r.offered_price));
                          setReqNotes(r.admin_notes || '');
                        }}
                        className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#1B3B32] rounded-lg cursor-pointer"
                      >
                        Manage Status
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 8. Transactions Ledger */}
          {tab === 'transactions' && (
            <div className="bg-white border border-[#E6E2DA] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#E6E2DA] flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-base font-semibold text-[#17191C]">
                    Brokerage Transactions ({transactions.length})
                  </h1>
                  <p className="text-xs text-[#5D6168]">
                    Completed deals, brokerage commissions, and seller net payouts.
                  </p>
                </div>
                {overview && (
                  <div className="text-xs text-[#17191C] tabular-nums">
                    Commission Earned:{' '}
                    <strong>{formatCurrency(overview.metrics.totalCommission)}</strong>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#E6E2DA] bg-[#FAF9F7] text-xs text-[#5D6168]">
                      <th className="py-3 px-4 font-medium">Listing</th>
                      <th className="py-3 px-4 font-medium">Parties (Confidential)</th>
                      <th className="py-3 px-4 font-medium text-right">Deal Price</th>
                      <th className="py-3 px-4 font-medium text-right">Commission</th>
                      <th className="py-3 px-4 font-medium text-right">Seller Payout</th>
                      <th className="py-3 px-4 font-medium">Settlement</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E2DA]">
                    {transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#17191C]">
                            {tx.product_title}
                          </div>
                          <div className="text-xs text-[#5D6168] tabular-nums">
                            Tx #{tx.id} · {formatTimestamp(tx.created_at)}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#5D6168]">
                          <div>Buyer: {tx.buyer_name}</div>
                          <div>Seller: {tx.seller_name}</div>
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums font-medium">
                          {formatCurrency(tx.final_price)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums text-[#1B3B32]">
                          {formatCurrency(tx.broker_commission)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums">
                          {formatCurrency(tx.seller_payout)}
                        </td>
                        <td className="py-3 px-4">
                          <select
                            value={tx.status}
                            onChange={(e) =>
                              void handleUpdateTransactionStatus(
                                tx.id,
                                e.target.value as Transaction['status']
                              )
                            }
                            aria-label={`Settlement status for transaction ${tx.id}`}
                            className="px-2.5 py-1 text-xs bg-white border border-[#E6E2DA] rounded-md"
                          >
                            <option value="PENDING_SETTLEMENT">Pending Settlement</option>
                            <option value="ESCROW_FUNDED">Escrow Funded</option>
                            <option value="COMPLETED">Completed</option>
                            <option value="CANCELLED">Cancelled</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 9. Notifications + Broadcast */}
          {tab === 'notifications' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E6E2DA] rounded-xl p-6">
                <h2 className="text-base font-semibold text-[#17191C]">
                  Send Brokerage Notification
                </h2>
                <p className="text-xs text-[#5D6168] mt-0.5">
                  Dispatch real-time alerts to registered sellers, buyers, or all
                  clients.
                </p>

                <form onSubmit={handleSendBroadcast} className="mt-4 space-y-3">
                  {broadcastSuccess && (
                    <div className="p-3 text-xs bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] rounded-lg">
                      {broadcastSuccess}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <select
                      value={broadcastRole}
                      onChange={(e) =>
                        setBroadcastRole(e.target.value as 'ALL' | 'SELLER' | 'BUYER')
                      }
                      className="px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                    >
                      <option value="ALL">All Sellers &amp; Buyers</option>
                      <option value="SELLER">Sellers Only</option>
                      <option value="BUYER">Buyers Only</option>
                    </select>
                    <input
                      type="text"
                      required
                      value={broadcastTitle}
                      onChange={(e) => setBroadcastTitle(e.target.value)}
                      placeholder="Notice title"
                      className="sm:col-span-2 px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                    />
                  </div>
                  <textarea
                    rows={2}
                    required
                    value={broadcastBody}
                    onChange={(e) => setBroadcastBody(e.target.value)}
                    placeholder="Notification message..."
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-medium text-white bg-[#1B3B32] rounded-lg cursor-pointer"
                  >
                    Dispatch Notification
                  </button>
                </form>
              </div>

              <NotificationsPanel
                onSelectTab={(nextTab) => {
                  if (
                    nextTab === 'submissions' ||
                    nextTab === 'requests' ||
                    nextTab === 'messages'
                  ) {
                    setTab(nextTab);
                  }
                }}
              />
            </div>
          )}

          {/* 10. Settings */}
          {tab === 'settings' && <ProfileSettingsPanel />}
        </main>
      </div>

      {/* Create / Edit Product Listing Modal */}
      {productModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl bg-white border border-[#E6E2DA] rounded-xl shadow-xl p-6 my-8 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E6E2DA]">
              <h2 className="font-editorial text-2xl font-semibold text-[#17191C]">
                {convertingSubmission
                  ? 'Publish Official Listing from Submission'
                  : editingProduct
                    ? 'Edit Product Listing'
                    : 'Create Official Product Listing'}
              </h2>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="p-1.5 text-[#5D6168] hover:text-[#17191C] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-4">
              {!editingProduct && !convertingSubmission && (
                <div>
                  <label className="block text-xs font-medium text-[#17191C] mb-1">
                    Consignor / Seller Owner (Private)
                  </label>
                  <select
                    required
                    value={prodSellerId}
                    onChange={(e) => setProdSellerId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                  >
                    {sellers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.email})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#17191C] mb-1">
                    Listing Title
                  </label>
                  <input
                    type="text"
                    required
                    value={prodTitle}
                    onChange={(e) => setProdTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#17191C] mb-1">
                    Agreed Listing Price ($)
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={prodPrice}
                    onChange={(e) => setProdPrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#17191C] mb-1">
                    Category
                  </label>
                  <select
                    value={prodCategory}
                    onChange={(e) => setProdCategory(e.target.value)}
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
                    Condition Grade
                  </label>
                  <input
                    type="text"
                    value={prodCondition}
                    onChange={(e) => setProdCondition(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#17191C] mb-1">
                    Availability
                  </label>
                  <select
                    value={prodAvailability}
                    onChange={(e) =>
                      setProdAvailability(e.target.value as AvailabilityStatus)
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                  >
                    <option value="AVAILABLE">Available</option>
                    <option value="RESERVED">Reserved</option>
                    <option value="SOLD">Sold</option>
                    <option value="UNAVAILABLE">Unavailable</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#17191C] mb-1">
                  Card Summary (Short Description)
                </label>
                <input
                  type="text"
                  value={prodShortDesc}
                  onChange={(e) => setProdShortDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#17191C] mb-1">
                  Full Dossier Description
                </label>
                <textarea
                  rows={3}
                  required
                  value={prodDesc}
                  onChange={(e) => setProdDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#17191C] mb-1">
                  Provenance Notes (Public, Seller-Anonymous)
                </label>
                <input
                  type="text"
                  value={prodProvenance}
                  onChange={(e) => setProdProvenance(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#17191C] mb-2">
                  Product Photos ({prodImages.length})
                </label>
                <div className="flex items-center gap-3 mb-3">
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#17191C] bg-[#FAF9F7] border border-[#E6E2DA] rounded-lg cursor-pointer">
                    <Upload className="w-4 h-4 text-[#1B3B32]" />
                    <span>{uploadingImgs ? 'Uploading...' : 'Upload Additional Photos'}</span>
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => void handleProductImageUpload(e)}
                      className="hidden"
                    />
                  </label>
                </div>
                {prodImages.length > 0 && (
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-2.5">
                    {prodImages.map((url, idx) => (
                      <div
                        key={url + idx}
                        className="relative aspect-[4/3] rounded-lg overflow-hidden border border-[#E6E2DA]"
                      >
                        <ResilientImage
                          src={url}
                          alt={`Listing photo ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setProdImages((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="absolute top-1 right-1 p-0.5 bg-black/70 text-white rounded-full cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#17191C] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prodPublished}
                    onChange={(e) => setProdPublished(e.target.checked)}
                    className="rounded border-[#E6E2DA]"
                  />
                  <span>Publish to Public Marketplace</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#17191C] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prodFeatured}
                    onChange={(e) => setProdFeatured(e.target.checked)}
                    className="rounded border-[#E6E2DA]"
                  />
                  <span>Feature on Homepage</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E6E2DA]">
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-[#5D6168] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-medium text-white bg-[#1B3B32] hover:bg-[#132B24] rounded-lg cursor-pointer"
                >
                  {convertingSubmission
                    ? 'Create & Publish Listing'
                    : editingProduct
                      ? 'Save Changes'
                      : 'Create Listing'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Submission Negotiation Modal */}
      {negotiateSub && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-[#E6E2DA] rounded-xl shadow-xl p-6 space-y-4">
            <h3 className="font-editorial text-xl font-semibold text-[#17191C]">
              Review Submission: {negotiateSub.product_name}
            </h3>
            <form onSubmit={handleSaveSubmissionReview} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#17191C] mb-1">
                  Submission Status
                </label>
                <select
                  value={negStatus}
                  onChange={(e) =>
                    setNegStatus(e.target.value as SellerSubmission['status'])
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                >
                  <option value="PENDING">Pending Review</option>
                  <option value="IN_NEGOTIATION">In Negotiation</option>
                  <option value="ACCEPTED">Accepted (Ready to List)</option>
                  <option value="REJECTED">Rejected</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#17191C] mb-1">
                    Agreed Price ($)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={negAgreedPrice}
                    onChange={(e) => setNegAgreedPrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#17191C] mb-1">
                    Commission (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step="0.5"
                    value={negCommission}
                    onChange={(e) => setNegCommission(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#17191C] mb-1">
                  Broker Notes to Seller
                </label>
                <textarea
                  rows={3}
                  value={negNotes}
                  onChange={(e) => setNegNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNegotiateSub(null)}
                  className="px-4 py-2 text-xs font-medium text-[#5D6168] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1B3B32] rounded-lg cursor-pointer"
                >
                  Save Decision
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Purchase Request Management Modal */}
      {editingReq && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-[#E6E2DA] rounded-xl shadow-xl p-6 space-y-4">
            <h3 className="font-editorial text-xl font-semibold text-[#17191C]">
              Manage Request #{editingReq.id}
            </h3>
            <p className="text-xs text-[#5D6168]">
              {editingReq.product_title} · Buyer: {editingReq.buyer_name}
            </p>
            <form onSubmit={handleSaveRequestUpdate} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#17191C] mb-1">
                  Workflow Status
                </label>
                <select
                  value={reqStatus}
                  onChange={(e) =>
                    setReqStatus(e.target.value as PurchaseRequestStatus)
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                >
                  <option value="PENDING">Pending</option>
                  <option value="UNDER_REVIEW">Under Review</option>
                  <option value="NEGOTIATING">Negotiating</option>
                  <option value="APPROVED">Approved (Marks Listing Reserved)</option>
                  <option value="COMPLETED">
                    Completed (Settles Transaction &amp; Marks Sold)
                  </option>
                  <option value="REJECTED">Rejected</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#17191C] mb-1">
                  Settlement / Agreed Price ($)
                </label>
                <input
                  type="number"
                  min={1}
                  value={reqFinalPrice}
                  onChange={(e) => setReqFinalPrice(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#17191C] mb-1">
                  Update Note to Buyer
                </label>
                <textarea
                  rows={3}
                  value={reqNotes}
                  onChange={(e) => setReqNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingReq(null)}
                  className="px-4 py-2 text-xs font-medium text-[#5D6168] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1B3B32] rounded-lg cursor-pointer"
                >
                  Update Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
