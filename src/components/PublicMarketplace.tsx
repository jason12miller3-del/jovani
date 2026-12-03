import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Mail, MapPin, Phone, Search, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, formatCurrency } from '../lib/api';
import type { AvailabilityStatus, Product } from '../types';
import { ResilientImage } from './ResilientImage';

interface PublicMarketplaceProps {
  onSelectProduct: (productId: number) => void;
  onOpenAuth: (mode?: 'login' | 'register', role?: 'SELLER' | 'BUYER') => void;
  onNavigateDashboard: (tab?: string) => void;
}

function AvailabilityText({ status }: { status: AvailabilityStatus }) {
  if (status === 'AVAILABLE') {
    return <span className="text-xs font-medium text-[#15803D]">Available</span>;
  }
  if (status === 'RESERVED') {
    return <span className="text-xs font-medium text-[#B45309]">Reserved</span>;
  }
  if (status === 'SOLD') {
    return <span className="text-xs font-medium text-[#5D6168]">Sold</span>;
  }
  return <span className="text-xs font-medium text-[#991B1B]">Unavailable</span>;
}

export function PublicMarketplace({
  onSelectProduct,
  onOpenAuth,
  onNavigateDashboard,
}: PublicMarketplaceProps) {
  const { user } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [featuredProducts, setFeaturedProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Array<{ category: string; count: number }>>(
    []
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [heroSearch, setHeroSearch] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [availabilityFilter, setAvailabilityFilter] = useState('ALL');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [sortOrder, setSortOrder] = useState('newest');

  const fetchCatalog = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (selectedCategory !== 'ALL') params.set('category', selectedCategory);
      if (availabilityFilter !== 'ALL') params.set('availability', availabilityFilter);
      if (minPrice.trim()) params.set('minPrice', minPrice.trim());
      if (maxPrice.trim()) params.set('maxPrice', maxPrice.trim());
      params.set('sort', sortOrder);

      const [catalogRes, featuredRes, catsRes] = await Promise.all([
        apiRequest<{ products: Product[] }>(
          `/api/marketplace/products?${params.toString()}`
        ),
        apiRequest<{ products: Product[] }>(
          `/api/marketplace/products?featured=true`
        ),
        apiRequest<{ categories: Array<{ category: string; count: number }> }>(
          '/api/marketplace/categories'
        ),
      ]);

      setProducts(catalogRes.products);
      setFeaturedProducts(featuredRes.products);
      setCategories(catsRes.categories);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load catalog');
    } finally {
      setLoading(false);
    }
  }, [
    searchQuery,
    selectedCategory,
    availabilityFilter,
    minPrice,
    maxPrice,
    sortOrder,
  ]);

  useEffect(() => {
    void fetchCatalog();
  }, [fetchCatalog]);

  const handleHeroSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchQuery(heroSearch);
    const el = document.getElementById('catalog');
    el?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="bg-[#FAF9F7] text-[#17191C]">
      {/* Hero Section */}
      <section className="border-b border-[#E6E2DA] bg-white">
        <div className="max-w-7xl mx-auto px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-xs font-medium tracking-wide text-[#5D6168]">
              Private Asset Brokerage · London &amp; Geneva
            </p>
            <h1
              className="font-editorial text-4xl sm:text-5xl lg:text-[3.5rem] font-semibold leading-[1.08] tracking-tight text-[#17191C]"
              style={{ textWrap: 'balance' }}
            >
              Qabeenya filatamoo birookarii olaanaatiin qofa dhiyaatan.
            </h1>
            <p className="text-base text-[#5D6168] leading-relaxed max-w-xl">
              JoJovaniko ragaa abbummaa fi qulqullina manneen ammayyaa akkasumas
              konkolaattota qananiisaa mirkaneessuun, gatii isaanii gurguraa waliin
              mari&apos;atee kaffaltii nageenyaa fi iccitiin eegame bitootaaf raawwata.
            </p>

            {/* Hero Search Bar */}
            <form
              onSubmit={handleHeroSearchSubmit}
              className="flex flex-col sm:flex-row gap-2.5 pt-2 max-w-xl"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#5D6168] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={heroSearch}
                  onChange={(e) => setHeroSearch(e.target.value)}
                  placeholder="Manneen, viillaa, konkolaattota SUV, sedan barbaadi..."
                  aria-label="Search marketplace listings"
                  className="w-full pl-10 pr-4 py-3 text-sm bg-[#FAF9F7] border border-[#E6E2DA] rounded-lg focus:outline-none focus:border-[#1B3B32]"
                />
              </div>
              <button
                type="submit"
                className="px-6 py-3 text-sm font-medium text-white bg-[#1B3B32] hover:bg-[#132B24] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Search Catalog
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-6 pt-2 text-xs text-[#5D6168]">
              <button
                type="button"
                onClick={() =>
                  user
                    ? onNavigateDashboard()
                    : onOpenAuth('register', 'SELLER')
                }
                className="inline-flex items-center gap-1.5 font-medium text-[#1B3B32] hover:underline cursor-pointer"
              >
                <span>Submit an item for consignment</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <span aria-hidden="true">·</span>
              <span>100% Broker-Verified Provenance &amp; Escrow</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[300px] lg:min-h-[420px] rounded-xl overflow-hidden border border-[#E6E2DA] bg-[#F3F1ED]">
              <ResilientImage
                src="/src/assets/images/hero_houses_cars.jpg"
                alt="Viillaa ammayyaa fi konkolaataa SUV elektirikii agarsiisa JoJovaniko"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Featured Offerings */}
      {featuredProducts.length > 0 && (
        <section className="max-w-7xl mx-auto px-6 py-14 border-b border-[#E6E2DA]">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="font-editorial text-3xl font-semibold text-[#17191C]">
                Featured Mandate Offerings
              </h2>
              <p className="text-sm text-[#5D6168] mt-1">
                Manneen fi konkolaattota filatamoo ogeessota keenyaan qoratamanii gabaaf dhiyaatan.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('ALL');
                setAvailabilityFilter('ALL');
                setSearchQuery('');
                document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="text-sm font-medium text-[#1B3B32] hover:underline whitespace-nowrap cursor-pointer"
            >
              Browse All Listings
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {featuredProducts.slice(0, 3).map((product) => {
              const primaryImg = product.images[0]?.image_url;
              return (
                <article
                  key={product.id}
                  className="bg-white border border-[#E6E2DA] rounded-xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <div className="aspect-[4/3] bg-[#F3F1ED] overflow-hidden border-b border-[#E6E2DA]">
                    <ResilientImage
                      src={primaryImg}
                      alt={product.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-xs text-[#5D6168]">
                        <span>{product.category}</span>
                        <span aria-hidden="true">·</span>
                        <AvailabilityText status={product.availability} />
                      </div>
                      <h3 className="text-base font-semibold text-[#17191C] leading-snug">
                        {product.title}
                      </h3>
                      <p className="text-sm text-[#5D6168] line-clamp-2">
                        {product.short_description}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-[#E6E2DA] flex items-center justify-between gap-3">
                      <span className="text-base font-semibold text-[#17191C] tabular-nums">
                        {formatCurrency(product.price)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onSelectProduct(product.id)}
                        className="px-4 py-2 text-xs font-medium text-white bg-[#1B3B32] hover:bg-[#132B24] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        View Details
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Searchable & Filterable Public Catalog (Recently Published Products) */}
      <section id="catalog" className="max-w-7xl mx-auto px-6 py-14 border-b border-[#E6E2DA]">
        <div className="space-y-6 mb-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h2 className="font-editorial text-3xl font-semibold text-[#17191C]">
                Published Brokerage Catalog
              </h2>
              <p className="text-sm text-[#5D6168] mt-1">
                Manneen fi konkolaattota dhiyeenya birookarii keenyaan mirkanaa&apos;anii gabaaf bahan. Gosa, gatii fi haala argama isaaniitiin calali.
              </p>
            </div>
            <div className="text-xs text-[#5D6168] tabular-nums">
              {products.length} {products.length === 1 ? 'listing' : 'listings'} shown
            </div>
          </div>

          {/* Interactive Category Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#EFECE6] rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setSelectedCategory('ALL')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                selectedCategory === 'ALL'
                  ? 'bg-white text-[#17191C] shadow-sm'
                  : 'text-[#5D6168] hover:text-[#17191C]'
              }`}
            >
              All Categories
            </button>
            {categories.map((cat) => (
              <button
                key={cat.category}
                type="button"
                onClick={() => setSelectedCategory(cat.category)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  selectedCategory === cat.category
                    ? 'bg-white text-[#17191C] shadow-sm'
                    : 'text-[#5D6168] hover:text-[#17191C]'
                }`}
              >
                {cat.category} ({cat.count})
              </button>
            ))}
          </div>

          {/* Filter Toolbar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-white p-4 border border-[#E6E2DA] rounded-xl">
            <div className="lg:col-span-2 relative">
              <Search className="w-4 h-4 text-[#5D6168] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by keyword..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-[#FAF9F7] border border-[#E6E2DA] rounded-lg focus:outline-none focus:border-[#1B3B32]"
              />
            </div>

            <select
              value={availabilityFilter}
              onChange={(e) => setAvailabilityFilter(e.target.value)}
              aria-label="Filter by availability"
              className="px-3 py-2 text-sm bg-[#FAF9F7] border border-[#E6E2DA] rounded-lg focus:outline-none focus:border-[#1B3B32]"
            >
              <option value="ALL">All Availability</option>
              <option value="AVAILABLE">Available Only</option>
              <option value="RESERVED">Reserved</option>
              <option value="SOLD">Sold Archive</option>
            </select>

            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                placeholder="Min $"
                aria-label="Minimum price"
                className="w-full px-3 py-2 text-sm bg-[#FAF9F7] border border-[#E6E2DA] rounded-lg tabular-nums focus:outline-none focus:border-[#1B3B32]"
              />
              <input
                type="number"
                min={0}
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="Max $"
                aria-label="Maximum price"
                className="w-full px-3 py-2 text-sm bg-[#FAF9F7] border border-[#E6E2DA] rounded-lg tabular-nums focus:outline-none focus:border-[#1B3B32]"
              />
            </div>

            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              aria-label="Sort listings"
              className="px-3 py-2 text-sm bg-[#FAF9F7] border border-[#E6E2DA] rounded-lg focus:outline-none focus:border-[#1B3B32]"
            >
              <option value="newest">Recently Published</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="p-4 mb-6 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-sm text-[#991B1B]">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="bg-white border border-[#E6E2DA] rounded-xl h-80 animate-pulse"
              />
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="bg-white border border-[#E6E2DA] rounded-xl p-12 text-center space-y-3">
            <p className="text-base font-semibold text-[#17191C]">
              No matching published listings
            </p>
            <p className="text-sm text-[#5D6168]">
              Adjust your search terms or clear active price and availability filters.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setHeroSearch('');
                setSelectedCategory('ALL');
                setAvailabilityFilter('ALL');
                setMinPrice('');
                setMaxPrice('');
              }}
              className="px-4 py-2 text-xs font-medium text-white bg-[#1B3B32] rounded-lg cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {products.map((product) => {
              const primaryImg = product.images[0]?.image_url;
              return (
                <article
                  key={product.id}
                  className="bg-white border border-[#E6E2DA] rounded-xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <div className="aspect-[4/3] bg-[#F3F1ED] overflow-hidden border-b border-[#E6E2DA]">
                    <ResilientImage
                      src={primaryImg}
                      alt={product.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 text-xs text-[#5D6168]">
                        <span>{product.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{product.condition_grade}</span>
                      </div>
                      <h3 className="text-base font-semibold text-[#17191C] leading-snug">
                        {product.title}
                      </h3>
                      <p className="text-sm text-[#5D6168] line-clamp-2">
                        {product.short_description}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-[#E6E2DA] flex items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="text-base font-semibold text-[#17191C] tabular-nums">
                          {formatCurrency(product.price)}
                        </div>
                        <AvailabilityText status={product.availability} />
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectProduct(product.id)}
                        className="px-4 py-2 text-xs font-medium text-[#1B3B32] border border-[#1B3B32] hover:bg-[#1B3B32] hover:text-white rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        View Details
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* How the Brokerage Service Works */}
      <section
        id="how-it-works"
        className="max-w-7xl mx-auto px-6 py-16 border-b border-[#E6E2DA]"
      >
        <div className="max-w-2xl mb-10">
          <h2 className="font-editorial text-3xl font-semibold text-[#17191C]">
            How the Brokerage Service Works
          </h2>
          <p className="text-sm text-[#5D6168] mt-2 leading-relaxed">
            Gabaalee biroo irraa adda ta&apos;uun, dhiyeessiin manneenii fi konkolaattotaa,
            mariin gatii fi waliigalteen hunduu qulqullinaa fi iccitii maamiltootaa eeguuf
            to&apos;annoo birookarii olaanaa keenyaan raawwatama.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            {
              num: '01. Dhiyeessii Gurguraa',
              desc: "Abbaan manaa ykn konkolaataa galmaa'ee ibsa guutuu, gatii yaadame fi suuraa qulqullina olaanaa qabu Birookarii Olaanaaf erga.",
            },
            {
              num: '02. Tilmaamaa fi Waliigaltee',
              desc: "Birookariin keenya gurguraa waliin haala gurgurtaa fi gatii irratti iccitiin erga mari'atee booda gabaaf akka bahu mirkaneessa.",
            },
            {
              num: '03. Maxxansa Qulqulluu',
              desc: "Birookarii qofatu manneenii fi konkolaattota mirkanaa'an gabaaf maxxansa; eenyummaan gurguraa iccitiin eegama.",
            },
            {
              num: '04. Xumura Bittaa Amansiisaa',
              desc: "Bitoonni birookarii waliin haasa'anii gaaffii bittaa dhiyeessu. Birookariin gama lachuu qindeessee kaffaltii fi dabarsa abbummaa raawwata.",
            },
          ].map((step) => (
            <div
              key={step.num}
              className="bg-white border border-[#E6E2DA] rounded-xl p-6 space-y-2.5"
            >
              <h3 className="text-base font-semibold text-[#17191C]">{step.num}</h3>
              <p className="text-sm text-[#5D6168] leading-relaxed">{step.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* About & Contact Information */}
      <section
        id="about"
        className="max-w-7xl mx-auto px-6 py-16 grid grid-cols-1 lg:grid-cols-12 gap-10"
      >
        <div className="lg:col-span-7 space-y-4">
          <h2 className="font-editorial text-3xl font-semibold text-[#17191C]">
            About JoJovaniko Brokerage
          </h2>
          <p className="text-sm text-[#5D6168] leading-relaxed max-w-2xl">
            Dhaabbata birookarii dhuunfaa amanamaa ta&apos;uun kan hundeeffame JoJovaniko,
            gurgurtaa fi bittaa manneen jireenyaa ammayyaa, viillaalee qananiisaa, akkasumas
            konkolaattota elektirikii, SUV fi isportii irratti xiyyeeffata. Qabeenyi hundi
            qulqullinaa fi ragaa abbummaa isaa mirkaneessuun bitaa fi gurguraa amanamoo walitti fida.
          </p>
          <div className="pt-2 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() =>
                user ? onNavigateDashboard() : onOpenAuth('register', 'BUYER')
              }
              className="px-4 py-2.5 text-xs font-medium text-white bg-[#1B3B32] hover:bg-[#132B24] rounded-lg cursor-pointer"
            >
              {user ? 'Go to Client Workspace' : 'Register as Buyer'}
            </button>
            <button
              type="button"
              onClick={() =>
                user ? onNavigateDashboard() : onOpenAuth('register', 'SELLER')
              }
              className="px-4 py-2.5 text-xs font-medium text-[#17191C] border border-[#E6E2DA] bg-white hover:bg-[#F3F1ED] rounded-lg cursor-pointer"
            >
              {user ? 'Submit Consignment' : 'Register as Seller'}
            </button>
          </div>
        </div>

        <div
          id="contact"
          className="lg:col-span-5 bg-white border border-[#E6E2DA] rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-[#17191C]">
            <ShieldCheck className="w-4 h-4 text-[#1B3B32]" />
            <span>Principal Brokerage Desk</span>
          </div>
          <div className="space-y-3 text-sm text-[#5D6168]">
            <div className="flex items-start gap-3">
              <MapPin className="w-4 h-4 text-[#1B3B32] mt-0.5 shrink-0" />
              <span>18 Mount Street, Mayfair, London W1K 2RN · Rue du Rhône 42, Geneva</span>
            </div>
            <div className="flex items-center gap-3">
              <Phone className="w-4 h-4 text-[#1B3B32] shrink-0" />
              <span className="tabular-nums">+44 20 7946 0182</span>
            </div>
            <div className="flex items-center gap-3">
              <Mail className="w-4 h-4 text-[#1B3B32] shrink-0" />
              <span>desk@mercervale.com</span>
            </div>
          </div>
          <div className="pt-2 border-t border-[#E6E2DA]">
            <button
              type="button"
              onClick={() =>
                user ? onNavigateDashboard('messages') : onOpenAuth('login')
              }
              className="w-full py-2.5 text-xs font-medium text-[#1B3B32] border border-[#1B3B32] hover:bg-[#1B3B32] hover:text-white rounded-lg transition-colors cursor-pointer"
            >
              {user ? 'Open Broker Messaging' : 'Sign In to Message Broker'}
            </button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[#E6E2DA] bg-white">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#5D6168]">
          <span>&copy; 2026 JoJovaniko Brokerage Ltd. All rights reserved.</span>
          <div className="flex items-center gap-6">
            <a href="#catalog" className="hover:text-[#17191C]">
              Catalog
            </a>
            <a href="#how-it-works" className="hover:text-[#17191C]">
              Brokerage Process
            </a>
            <a href="#contact" className="hover:text-[#17191C]">
              Contact Desk
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
