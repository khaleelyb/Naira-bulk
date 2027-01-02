import React, { useMemo, useState } from 'react';
import { Product, User, Announcement } from '../types';
import { CATEGORIES, CATEGORY_ICONS } from '../constants';
import { ProductGrid } from './ProductGrid';
import { ProductCard } from './ProductCard';
import type { ListingStatusUpdate } from './ListingFreshness';
import { interleaveBySeller } from '../utils/feed';

const isActiveBoosted = (u: User) =>
  !!u.isBoosted && (!u.boostedUntil || new Date(u.boostedUntil) > new Date());

/** Featured ads carousel caps: enough to show variety without letting one boosted seller fill the top of home. */
const FEATURED_MAX_ITEMS = 10;
const FEATURED_MAX_PER_SELLER = 2;

const ANNOUNCEMENT_STYLES: Record<string, { bg: string; emoji: string }> = {
  info: { bg: 'bg-[#EEF2FF] border-indigo-200 text-indigo-900 dark:bg-indigo-900/20 dark:border-indigo-800/50 dark:text-indigo-200', emoji: '📣' },
  promo: { bg: 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-900/15 dark:border-amber-800/50 dark:text-amber-200', emoji: '🔥' },
  update: { bg: 'bg-teal-50 border-teal-200 text-teal-900 dark:bg-teal-900/15 dark:border-teal-800/50 dark:text-teal-200', emoji: '🛠️' },
};

interface HomePageProps {
  products: Product[];
  users: User[];
  announcements?: Announcement[];
  currentUser: User | null;
  savedProductIds: Set<string>;
  onToggleSave: (productId: string) => void;
  onSelectProduct: (product: Product) => void;
  onSelectCategory: (category: string) => void;
  onSelectShop: (seller: User, category?: string) => void;
  onMessageSeller: (product: Product) => void;
  onStatusChanged?: (update: ListingStatusUpdate) => void;
  onPostAdClick: () => void;
  onOpenOrders: () => void;
  onOpenProfile: () => void;
  onLoginClick: () => void;
  locationLabel?: string;
}

const QUICK_ACTIONS = [
  {
    key: 'sell',
    title: 'List an item',
    sub: 'Reach buyers nationwide',
    iconBg: 'bg-[#EEF2FF] text-[#4338CA]',
    icon: (
      <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" strokeWidth={2.2} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
      </svg>
    ),
  },
  {
    key: 'safe',
    title: 'Safe Deal orders',
    sub: 'Track protected purchases',
    iconBg: 'bg-[#FEF3C7] text-[#B45309]',
    icon: (
      <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" strokeWidth={2.2} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" />
      </svg>
    ),
  },
  {
    key: 'browse',
    title: 'Browse the feed',
    sub: "See what's new today",
    iconBg: 'bg-[#FFE4E6] text-[#BE123C]',
    icon: (
      <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" strokeWidth={2.2} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z" />
      </svg>
    ),
  },
  {
    key: 'listings',
    title: 'My listings',
    sub: 'Manage what you sell',
    iconBg: 'bg-[#E2E8F0] text-[#0F172A]',
    icon: (
      <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" strokeWidth={2.2} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25Z" />
      </svg>
    ),
  },
] as const;

export const HomePage: React.FC<HomePageProps> = ({
  products, users, announcements = [], currentUser, savedProductIds, onToggleSave, onSelectProduct,
  onSelectCategory, onSelectShop, onMessageSeller, onPostAdClick, onOpenOrders,
  onOpenProfile, onLoginClick, locationLabel, onStatusChanged,
}) => {
  const categories = CATEGORIES.slice(0, 10);

  // Sellers running an active boost get promoted placement across the home feed
  const boostedSellerIds = useMemo(
    () => new Set(users.filter(isActiveBoosted).map(u => u.id)),
    [users],
  );

  // Interleave sellers so a single seller uploading many items cannot flood the feed.
  const sortedProducts = useMemo(
    () => interleaveBySeller(products, boostedSellerIds),
    [products, boostedSellerIds],
  );

  // Featured ads = admin-picked listings + products from boosted sellers. Admin
  // picks come first so promoted listings are always visible.
  const featuredProducts = useMemo(() => {
    const adminPicked = products.filter(p => p.isFeatured);
    const adminPickedIds = new Set(adminPicked.map(p => p.id));
    const boosted = products.filter(p => boostedSellerIds.has(p.sellerId) && !adminPickedIds.has(p.id));
    return [...adminPicked, ...boosted];
  }, [products, boostedSellerIds]);

  // Preview takes at most two listings per boosted seller, taking turns, and
  // caps the total so the featured section stays a showcase rather than a dump.
  const featuredPreview = useMemo(() => {
    const bySeller = new Map<string, Product[]>();
    for (const product of featuredProducts) {
      const list = bySeller.get(product.sellerId);
      if (list) list.push(product);
      else bySeller.set(product.sellerId, [product]);
    }
    const perSeller = [...bySeller.values()].map(list => list.slice(0, FEATURED_MAX_PER_SELLER));
    const picked: Product[] = [];
    for (let round = 0; round < FEATURED_MAX_PER_SELLER; round += 1) {
      for (const list of perSeller) {
        if (list[round]) picked.push(list[round]);
      }
    }
    return picked.slice(0, FEATURED_MAX_ITEMS);
  }, [featuredProducts]);

  const [showAllFeatured, setShowAllFeatured] = useState(false);
  const visibleFeatured = showAllFeatured ? featuredProducts : featuredPreview;

  // Announcement banner: newest active, non-expired announcement the visitor has not dismissed.
  const [dismissedAnnouncements, setDismissedAnnouncements] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem('nairabulk-dismissed-announcements');
      const ids = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(ids) ? ids : []);
    } catch { return new Set(); }
  });

  const activeAnnouncement = useMemo(() => {
    const now = Date.now();
    return announcements.find(a =>
      a.active && (!a.expiresAt || new Date(a.expiresAt).getTime() > now)
    ) ?? null;
  }, [announcements]);

  const dismissAnnouncement = (id: string) => {
    setDismissedAnnouncements(prev => {
      const next = new Set(prev);
      next.add(id);
      try { localStorage.setItem('nairabulk-dismissed-announcements', JSON.stringify([...next])); } catch { /* ignore */ }
      return next;
    });
  };

  const handleQuickAction = (key: typeof QUICK_ACTIONS[number]['key']) => {
    if (key === 'sell') {
      onPostAdClick();
    } else if (key === 'safe') {
      onOpenOrders();
    } else if (key === 'listings') {
      if (currentUser) onOpenProfile(); else onLoginClick();
    } else {
      document.getElementById('market-feed')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="bg-[#F4F2ED] dark:bg-gray-950 min-h-screen pb-6">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-4 space-y-4">

        {/* Announcement banner */}
        {activeAnnouncement && !dismissedAnnouncements.has(activeAnnouncement.id) && (() => {
          const style = ANNOUNCEMENT_STYLES[activeAnnouncement.kind] || ANNOUNCEMENT_STYLES.info;
          return (
            <div role="status" className={`flex items-start gap-3 rounded-2xl border px-4 py-3 ${style.bg}`}>
              <span className="text-lg leading-none mt-0.5 flex-shrink-0">{style.emoji}</span>
              <div className="flex-1 min-w-0">
                <p className="text-[13.5px] font-bold leading-snug">{activeAnnouncement.title}</p>
                <p className="text-[12.5px] mt-0.5 leading-relaxed opacity-90 whitespace-pre-line">{activeAnnouncement.body}</p>
              </div>
              <button
                type="button"
                onClick={() => dismissAnnouncement(activeAnnouncement.id)}
                aria-label="Dismiss announcement"
                className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 transition-colors flex-shrink-0"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
              </button>
            </div>
          );
        })()}

        {/* Quick actions */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {QUICK_ACTIONS.map(action => (
            <button
              key={action.key}
              onClick={() => handleQuickAction(action.key)}
              className="flex items-center gap-3 p-3 rounded-2xl bg-white dark:bg-gray-900 border border-black/5 dark:border-gray-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:shadow-md hover:-translate-y-0.5 transition-all text-left"
            >
              <span className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${action.iconBg}`}>
                {action.icon}
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-bold text-[#0F172A] dark:text-white leading-tight truncate">{action.title}</span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5 truncate">{action.sub}</span>
              </span>
            </button>
          ))}
        </div>

        {/* Browse categories */}
        <section className="bg-white dark:bg-gray-900 rounded-2xl border border-black/5 dark:border-gray-800 p-4">
          <div className="flex items-baseline justify-between gap-3 mb-3">
            <h2 className="text-[16px] font-extrabold text-[#0F172A] dark:text-white">Browse by category</h2>
            <span className="text-[11px] font-medium text-slate-400">Popular departments</span>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
            {categories.map(cat => (
              <button
                key={cat}
                onClick={() => onSelectCategory(cat)}
                className="w-[82px] flex-shrink-0 flex flex-col items-center gap-1.5 group"
              >
                <span className="w-[62px] h-[62px] rounded-2xl bg-[#F4F2ED] dark:bg-gray-800 border border-black/5 dark:border-gray-700 flex items-center justify-center text-[28px] group-hover:bg-[#EEF2FF] dark:group-hover:bg-indigo-900/30 group-hover:-translate-y-0.5 transition-all">
                  {CATEGORY_ICONS[cat] || '🏷️'}
                </span>
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 leading-tight line-clamp-2 text-center min-h-[28px] group-hover:text-[#4338CA] dark:group-hover:text-indigo-300 transition-colors">
                  {cat}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Featured ads — boosted sellers' products, each links into the seller's store */}
        {featuredProducts.length > 0 && (
          <section id="featured-ads" className="relative overflow-hidden bg-[#0F172A] rounded-2xl p-4 sm:p-5">
            <div className="pointer-events-none absolute -top-20 -right-16 w-56 h-56 rounded-full bg-[#4338CA]/40 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 left-1/4 w-48 h-48 rounded-full bg-[#F59E0B]/10 blur-3xl" />

            <div className="relative flex items-start justify-between gap-3 mb-4">
              <div>
                <span className="inline-flex items-center gap-1.5 bg-[#F59E0B] text-[#0F172A] text-[10.5px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full">
                  <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor"><path fillRule="evenodd" d="M9 4.5a.75.75 0 0 1 .721.544l.813 2.846a3.75 3.75 0 0 0 2.576 2.576l2.846.813a.75.75 0 0 1 0 1.442l-2.846.813a3.75 3.75 0 0 0-2.576 2.576l-.813 2.846a.75.75 0 0 1-1.442 0l-.813-2.846a3.75 3.75 0 0 0-2.576-2.576l-2.846-.813a.75.75 0 0 1 0-1.442l2.846-.813A3.75 3.75 0 0 0 7.466 7.89l.813-2.846A.75.75 0 0 1 9 4.5Z" clipRule="evenodd" /></svg>
                  Featured
                </span>
                <h2 className="mt-2 text-[19px] font-extrabold text-white tracking-tight">Featured ads</h2>
                <p className="text-[12.5px] text-slate-400 mt-0.5">Promoted listings from boosted sellers. Tap a store to see everything they sell.</p>
              </div>
              <span className="hidden sm:inline-flex text-[11px] font-semibold text-[#FBBF24] bg-white/5 border border-white/10 px-2.5 py-1 rounded-full whitespace-nowrap flex-shrink-0">
                {featuredProducts.length} promoted
              </span>
            </div>

            <div className="relative grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3">
              {visibleFeatured.map(product => (
                <ProductCard
                  key={product.id}
                  product={product}
                  seller={users.find(u => u.id === product.sellerId) ?? null}
                  onMessageSeller={onMessageSeller}
                  isSaved={savedProductIds.has(product.id)}
                  onToggleSave={() => onToggleSave(product.id)}
                  onSelectProduct={onSelectProduct}
                  onSelectShop={onSelectShop}
                  onStatusChanged={onStatusChanged}
                />
              ))}
            </div>

            {featuredProducts.length > featuredPreview.length && (
              <div className="relative mt-4 flex flex-col items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowAllFeatured(open => !open)}
                  className="px-4 py-2 rounded-xl bg-white/10 border border-white/15 text-white text-xs font-semibold hover:bg-white/15 transition-colors"
                >
                  {showAllFeatured
                    ? 'Show fewer featured ads'
                    : `Show all ${featuredProducts.length} featured ads`}
                </button>
                {!showAllFeatured && (
                  <span className="text-[11px] text-slate-400">
                    Showing {visibleFeatured.length} of {featuredProducts.length} promoted listings
                  </span>
                )}
              </div>
            )}
          </section>
        )}

        {/* Fresh listings feed */}
        <section id="market-feed" className="bg-white dark:bg-gray-900 rounded-2xl border border-black/5 dark:border-gray-800 pt-4 pb-1 scroll-mt-24">
          <div className="px-4 flex gap-2 overflow-x-auto pb-3.5" style={{ scrollbarWidth: 'none' }}>
            <button
              onClick={() => document.getElementById('market-feed')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className="flex-shrink-0 px-3.5 py-1.5 rounded-full text-[12.5px] font-bold bg-[#4338CA] text-white shadow-sm shadow-indigo-200 dark:shadow-none"
            >
              All listings
            </button>
            {featuredProducts.length > 0 && (
              <button
                onClick={() => document.getElementById('featured-ads')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="flex-shrink-0 inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-[12.5px] font-bold bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]"
              >
                ★ Featured
              </button>
            )}
            {CATEGORIES.map(cat => (
              <button
                key={cat}
                onClick={() => onSelectCategory(cat)}
                className="flex-shrink-0 px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold text-slate-600 dark:text-slate-300 bg-[#F6F4EF] dark:bg-gray-800 border border-transparent hover:border-[#4338CA]/40 hover:text-[#4338CA] dark:hover:text-indigo-300 transition-colors"
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="px-4 flex items-center justify-between gap-3 mb-2">
            <h2 className="text-[18px] font-extrabold text-[#0F172A] dark:text-white tracking-tight">Fresh listings</h2>
            <span className="text-[11.5px] font-medium text-slate-400 whitespace-nowrap">
              {locationLabel && locationLabel !== 'All Nigeria' ? `in ${locationLabel} · ` : ''}
              {products.length} listing{products.length === 1 ? '' : 's'}
            </span>
          </div>

          {products.length === 0 ? (
            <div className="px-4 pb-8">
              <div className="text-center py-12 bg-[#FAF9F6] dark:bg-gray-900 rounded-2xl border border-dashed border-slate-200 dark:border-gray-700">
                <div className="text-4xl mb-3">🛍️</div>
                <h3 className="font-bold text-slate-800 dark:text-slate-200">Nothing here yet</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">No listings in this area yet. Be the first to list something.</p>
                <button
                  onClick={onPostAdClick}
                  className="mt-4 bg-[#4338CA] hover:bg-[#3730A3] text-white font-bold text-sm px-6 py-2.5 rounded-xl transition-colors"
                >
                  List an item
                </button>
              </div>
            </div>
          ) : (
            <ProductGrid
              products={sortedProducts}
              users={users}
              onMessageSeller={onMessageSeller}
              savedProductIds={savedProductIds}
              onToggleSave={onToggleSave}
              onSelectProduct={onSelectProduct}
              onSelectShop={onSelectShop}
              onStatusChanged={onStatusChanged}
            />
          )}
        </section>
      </div>
    </div>
  );
};
