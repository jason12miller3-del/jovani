import React, { useEffect, useState } from 'react';
import { ArrowLeft, Bookmark, Check, Lock, MessageSquare } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, formatCurrency } from '../lib/api';
import type { Product } from '../types';
import { ResilientImage } from './ResilientImage';

interface ProductDetailViewProps {
  productId: number;
  onBack: () => void;
  onOpenAuth: (mode?: 'login' | 'register', role?: 'SELLER' | 'BUYER') => void;
  onOpenBrokerChat: (conversationId: number) => void;
}

export function ProductDetailView({
  productId,
  onBack,
  onOpenAuth,
  onOpenBrokerChat,
}: ProductDetailViewProps) {
  const { user } = useAuth();
  const [product, setProduct] = useState<Product | null>(null);
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Buyer interactions
  const [inWishlist, setInWishlist] = useState(false);
  const [offeredPrice, setOfferedPrice] = useState('');
  const [buyerNotes, setBuyerNotes] = useState('');
  const [requestSubmitting, setRequestSubmitting] = useState(false);
  const [requestSuccess, setRequestSuccess] = useState('');
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    setSelectedImageIdx(0);
    setRequestSuccess('');
    setActionError('');

    apiRequest<{ product: Product }>(`/api/marketplace/products/${productId}`)
      .then((res) => {
        setProduct(res.product);
        setOfferedPrice(String(res.product.price));
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Listing not found');
      })
      .finally(() => setLoading(false));
  }, [productId]);

  useEffect(() => {
    if (user?.role === 'BUYER') {
      apiRequest<{ wishlist: Product[] }>('/api/buyer/wishlist')
        .then((res) => {
          setInWishlist(res.wishlist.some((item) => item.id === productId));
        })
        .catch(() => {});
    } else {
      setInWishlist(false);
    }
  }, [user, productId]);

  const handleToggleWishlist = async () => {
    if (!user) {
      onOpenAuth('register', 'BUYER');
      return;
    }
    if (user.role !== 'BUYER') {
      setActionError('Wishlist saving is available on Buyer accounts.');
      return;
    }
    setActionError('');
    try {
      if (inWishlist) {
        await apiRequest(`/api/buyer/wishlist/${productId}`, { method: 'DELETE' });
        setInWishlist(false);
      } else {
        await apiRequest(`/api/buyer/wishlist/${productId}`, { method: 'POST' });
        setInWishlist(true);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update wishlist');
    }
  };

  const handlePurchaseRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth('register', 'BUYER');
      return;
    }
    if (user.role !== 'BUYER') {
      setActionError('Only Buyer accounts can submit purchase requests.');
      return;
    }
    setRequestSubmitting(true);
    setActionError('');
    setRequestSuccess('');
    try {
      await apiRequest('/api/buyer/requests', {
        method: 'POST',
        body: JSON.stringify({
          productId,
          offeredPrice: Number(offeredPrice),
          buyerNotes,
        }),
      });
      setRequestSuccess(
        'Purchase request submitted to the Principal Broker. Track status in your Buyer Dashboard.'
      );
      setBuyerNotes('');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to submit purchase request'
      );
    } finally {
      setRequestSubmitting(false);
    }
  };

  const handleMessageBroker = async () => {
    if (!user) {
      onOpenAuth('login');
      return;
    }
    if (user.role !== 'BUYER') {
      setActionError(
        'Please sign in with a Buyer account to send a buyer inquiry on this listing.'
      );
      return;
    }
    if (!product) return;
    setActionError('');
    try {
      const res = await apiRequest<{ conversation: { id: number } }>(
        '/api/conversations',
        {
          method: 'POST',
          body: JSON.stringify({
            subject: `Inquiry: ${product.title}`,
            productId: product.id,
          }),
        }
      );
      onOpenBrokerChat(res.conversation.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to open chat');
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-6 py-12">
        <div className="h-96 bg-white border border-[#E6E2DA] rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-16 text-center space-y-4">
        <p className="text-lg font-semibold text-[#17191C]">
          {error || 'Listing unavailable'}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 text-sm font-medium text-white bg-[#1B3B32] rounded-lg cursor-pointer"
        >
          Return to Catalog
        </button>
      </div>
    );
  }

  const images = product.images;
  const currentImg = images[selectedImageIdx]?.image_url || images[0]?.image_url;
  const isAvailableForOffer =
    product.availability === 'AVAILABLE' || product.availability === 'RESERVED';

  return (
    <div className="max-w-7xl mx-auto px-6 py-10">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-[#5D6168] hover:text-[#17191C] mb-8 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Published Catalog</span>
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Left: Multi-photo gallery */}
        <div className="lg:col-span-7 space-y-4">
          <div className="aspect-[4/3] bg-white border border-[#E6E2DA] rounded-xl overflow-hidden">
            <ResilientImage
              src={currentImg}
              alt={product.title}
              className="w-full h-full object-cover"
            />
          </div>

          {images.length > 1 && (
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-3">
              {images.map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setSelectedImageIdx(idx)}
                  className={`aspect-[4/3] rounded-lg overflow-hidden border transition-all cursor-pointer ${
                    idx === selectedImageIdx
                      ? 'border-[#1B3B32] ring-2 ring-[#1B3B32]/20'
                      : 'border-[#E6E2DA] opacity-80 hover:opacity-100'
                  }`}
                >
                  <ResilientImage
                    src={img.image_url}
                    alt={`${product.title} view ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}

          <div className="bg-white border border-[#E6E2DA] rounded-xl p-6 space-y-4">
            <h2 className="font-editorial text-2xl font-semibold text-[#17191C]">
              Provenance &amp; Condition Dossier
            </h2>
            <p className="text-sm text-[#5D6168] leading-relaxed">
              {product.description}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#E6E2DA] text-sm">
              <div>
                <div className="text-xs text-[#5D6168]">Condition Grade</div>
                <div className="font-medium text-[#17191C] mt-0.5">
                  {product.condition_grade}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#5D6168]">Provenance Summary</div>
                <div className="font-medium text-[#17191C] mt-0.5">
                  {product.provenance_notes || 'Verified by Mercer & Vale'}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Contiguous Purchase & Broker Module */}
        <div className="lg:col-span-5 lg:sticky lg:top-24 bg-white border border-[#E6E2DA] rounded-xl p-6 space-y-6">
          <div className="space-y-2 pb-5 border-b border-[#E6E2DA]">
            <div className="flex items-center gap-2 text-xs text-[#5D6168]">
              <span>{product.category}</span>
              <span aria-hidden="true">·</span>
              <span
                className={`font-medium ${
                  product.availability === 'AVAILABLE'
                    ? 'text-[#15803D]'
                    : product.availability === 'RESERVED'
                      ? 'text-[#B45309]'
                      : 'text-[#5D6168]'
                }`}
              >
                {product.availability}
              </span>
            </div>
            <h1 className="font-editorial text-3xl font-semibold text-[#17191C] leading-tight">
              {product.title}
            </h1>
            <div className="text-2xl font-semibold text-[#17191C] tabular-nums pt-1">
              {formatCurrency(product.price)}
            </div>
          </div>

          <div className="p-3.5 bg-[#FAF9F7] border border-[#E6E2DA] rounded-lg flex items-start gap-2.5 text-xs text-[#5D6168]">
            <Lock className="w-4 h-4 text-[#1B3B32] shrink-0 mt-0.5" />
            <span>
              Represented exclusively by{' '}
              <strong className="text-[#17191C]">
                {product.broker_name || 'Principal Broker'}
              </strong>{' '}
              ({product.broker_company || 'Mercer & Vale'}). Seller identity remains
              strictly confidential; all negotiations pass through the broker.
            </span>
          </div>

          {actionError && (
            <div className="p-3 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg">
              {actionError}
            </div>
          )}

          {requestSuccess && (
            <div className="p-3 text-xs text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg flex items-start gap-2">
              <Check className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{requestSuccess}</span>
            </div>
          )}

          {isAvailableForOffer ? (
            <form onSubmit={handlePurchaseRequest} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#17191C] mb-1">
                  Proposed Offer Amount (USD)
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={offeredPrice}
                  onChange={(e) => setOfferedPrice(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-white border border-[#E6E2DA] rounded-lg tabular-nums focus:outline-none focus:border-[#1B3B32]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#17191C] mb-1">
                  Acquisition Notes for Broker (Delivery, Inspection, Terms)
                </label>
                <textarea
                  rows={3}
                  value={buyerNotes}
                  onChange={(e) => setBuyerNotes(e.target.value)}
                  placeholder="Specify preferred delivery city or inspection questions..."
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg focus:outline-none focus:border-[#1B3B32]"
                />
              </div>

              <button
                type="submit"
                disabled={requestSubmitting}
                className="w-full py-3 px-4 text-sm font-medium text-white bg-[#1B3B32] hover:bg-[#132B24] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                {requestSubmitting
                  ? 'Submitting Request...'
                  : 'Submit Purchase Request'}
              </button>
            </form>
          ) : (
            <div className="p-4 bg-[#FAF9F7] border border-[#E6E2DA] rounded-lg text-sm text-[#5D6168]">
              This listing is currently marked <strong>{product.availability}</strong> and
              is not accepting new purchase requests.
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => void handleMessageBroker()}
              className="inline-flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-medium text-[#17191C] bg-white border border-[#E6E2DA] hover:bg-[#FAF9F7] rounded-lg cursor-pointer"
            >
              <MessageSquare className="w-4 h-4 text-[#1B3B32]" />
              <span>Chat with Broker</span>
            </button>

            <button
              type="button"
              onClick={() => void handleToggleWishlist()}
              className={`inline-flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-medium border rounded-lg cursor-pointer ${
                inWishlist
                  ? 'bg-[#1B3B32]/10 border-[#1B3B32] text-[#1B3B32]'
                  : 'bg-white border-[#E6E2DA] text-[#17191C] hover:bg-[#FAF9F7]'
              }`}
            >
              <Bookmark className="w-4 h-4" />
              <span>{inWishlist ? 'Saved to Wishlist' : 'Add to Wishlist'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
