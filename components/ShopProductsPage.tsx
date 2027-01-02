import React, { useEffect, useMemo, useState } from 'react';
import { User, Product } from '../types';
import { ProductGrid } from './ProductGrid';
import type { ListingStatusUpdate } from './ListingFreshness';
import { ShareButtons } from './ShareButtons';
import { buildShopUrl, buildTelegramShopUrl, shopShareText } from '../utils/share';

const VerifiedBadge = () => (
  <svg className="w-5 h-5 text-blue-500 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor" title="Verified">
    <path fillRule="evenodd" d="M8.603 3.799A4.49 4.49 0 0 1 12 2.25c1.357 0 2.573.6 3.397 1.549a4.49 4.49 0 0 1 3.498 1.307 4.491 4.491 0 0 1 1.307 3.497A4.49 4.49 0 0 1 21.75 12a4.49 4.49 0 0 1-1.549 3.397 4.491 4.491 0 0 1-1.307 3.497 4.491 4.491 0 0 1-3.497 1.307A4.49 4.49 0 0 1 12 21.75a4.49 4.49 0 0 1-3.397-1.549 4.491 4.491 0 0 1-3.497-1.307 4.491 4.491 0 0 1-1.307-3.497A4.49 4.49 0 0 1 2.25 12a4.49 4.49 0 0 1 1.549-3.397 4.491 4.491 0 0 1 1.307-3.497 4.49 4.49 0 0 1 3.497-1.307Zm7.007 6.387a.75.75 0 1 0-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.094l3.75-5.25Z" clipRule="evenodd" />
  </svg>
);
const FeaturedSellerBadge = () => (
  <span className="inline-flex items-center gap-1 bg-[#FEF3C7] text-[#92400E] text-[11px] font-bold px-2.5 py-1 rounded-full">
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path fillRule="evenodd" d="M9 4.5a.75.75 0 0 1 .721.544l.813 2.846a3.75 3.75 0 0 0 2.576 2.576l2.846.813a.75.75 0 0 1 0 1.442l-2.846.813a3.75 3.75 0 0 0-2.576 2.576l-.813 2.846a.75.75 0 0 1-1.442 0l-.813-2.846a3.75 3.75 0 0 0-2.576-2.576l-2.846-.813a.75.75 0 0 1 0-1.442l2.846-.813A3.75 3.75 0 0 0 7.466 7.89l.813-2.846A.75.75 0 0 1 9 4.5Z" clipRule="evenodd" /></svg>
    Featured seller
  </span>
);

const isActiveBoosted = (u: User | null | undefined) =>
  !!u && !!u.isBoosted && (!u.boostedUntil || new Date(u.boostedUntil) > new Date());

interface ShopProductsPageProps {
  seller: User;
  /** Optional category to pre-filter the store; when omitted the whole store is shown */
  category?: string | null;
  products: Product[];
  users: User[];
  savedProductIds: Set<string>;
  onToggleSave: (productId: string) => void;
  onSelectProduct: (product: Product) => void;
  onMessageSeller: (product: Product) => void;
  onSelectShop?: (seller: User) => void;
  onBack: () => void;
  /** Referral code of the viewer, added to shared store links. */
  referralCode?: string;
  onStatusChanged?: (update: ListingStatusUpdate) => void;
}

export const ShopProductsPage: React.FC<ShopProductsPageProps> = ({
  seller, category = null, products, users, savedProductIds, onToggleSave, onSelectProduct,
  onMessageSeller, onSelectShop, onBack, referralCode, onStatusChanged,
}) => {
  const [activeCategory, setActiveCategory] = useState<string | null>(category ?? null);

  // Reset the filter when arriving at a different store or category from navigation
  useEffect(() => {
    setActiveCategory(category ?? null);
  }, [category, seller.id]);

  const allSellerProducts = useMemo(
    () => products.filter(p => p.sellerId === seller.id),
    [products, seller.id],
  );

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    allSellerProducts.forEach(p => counts.set(p.category, (counts.get(p.category) || 0) + 1));
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [allSellerProducts]);

  const validCategory = activeCategory && categoryCounts.some(([cat]) => cat === activeCategory)
    ? activeCategory
    : null;

  const shopProducts = useMemo(
    () => (validCategory ? allSellerProducts.filter(p => p.category === validCategory) : allSellerProducts),
    [allSellerProducts, validCategory],
  );

  const boosted = isActiveBoosted(seller);

  return (
    <div className="min-h-screen bg-[#F4F2ED] dark:bg-gray-950 pb-8">
      {/* Store header */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-4">
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-black/5 dark:border-gray-800 p-4 sm:p-5">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 text-slate-500 hover:text-[#4338CA] dark:hover:text-indigo-300 mb-4 text-[13px] font-semibold transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" /></svg>
            Back
          </button>

          <div className="flex items-start gap-4">
            <div className="relative flex-shrink-0">
              <img
                src={seller.profilePicture}
                alt={seller.name}
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover shadow-md ring-4 ring-[#EEF2FF] dark:ring-indigo-900/30 bg-slate-100"
              />
              <div className="absolute -bottom-1 -right-1 w-5 h-5 bg-emerald-500 rounded-full border-2 border-white dark:border-gray-900" title="Active seller" />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] dark:text-white tracking-tight">{seller.name}</h1>
                {seller.isVerified && <VerifiedBadge />}
              </div>
              <p className="text-[13px] text-slate-400 mt-0.5">@{seller.username}</p>
              {seller.bio && (
                <p className="text-[13px] text-slate-500 dark:text-slate-400 mt-2 leading-relaxed max-w-2xl">{seller.bio}</p>
              )}

              <div className="flex items-center gap-2 mt-3 flex-wrap">
                <span className="inline-flex items-center gap-1.5 bg-[#EEF2FF] dark:bg-indigo-900/30 text-[#4338CA] dark:text-indigo-300 px-3 py-1.5 rounded-full text-xs font-bold">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M13.5 21v-7.5a.75.75 0 0 1 .75-.75h3a.75.75 0 0 1 .75.75V21m-4.5 0H2.36m11.14 0H18m0 0h3.64m-1.39 0V9.349M3.75 21V9.349m0 0a3.001 3.001 0 0 0 3.75-.615A2.993 2.993 0 0 0 9.75 9.75c.896 0 1.7-.393 2.25-1.016a2.993 2.993 0 0 0 2.25 1.016c.896 0 1.7-.393 2.25-1.015a3.001 3.001 0 0 0 3.75.614m-16.5 0a3.004 3.004 0 0 1-.621-4.72l1.189-1.19A1.5 1.5 0 0 1 5.378 3h13.243a1.5 1.5 0 0 1 1.06.44l1.19 1.189a3 3 0 0 1-.621 4.72M6.75 18h3.75a.75.75 0 0 0 .75-.75V13.5a.75.75 0 0 0-.75-.75H6.75a.75.75 0 0 0-.75.75v3.75c0 .414.336.75.75.75Z" /></svg>
                  {shopProducts.length} listing{shopProducts.length === 1 ? '' : 's'}{validCategory ? ` in ${validCategory}` : ''}
                </span>
                <span className="text-xs font-medium text-slate-400">
                  {allSellerProducts.length} total in store
                </span>
                {boosted && <FeaturedSellerBadge />}
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-black/5 dark:border-gray-800">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400 mb-2">Share this store</p>
            <ShareButtons
              url={buildShopUrl(seller.id, referralCode)}
              telegramUrl={buildTelegramShopUrl(seller.id, referralCode)}
              text={shopShareText(seller)}
              title={`${seller.name} — NairaBulk`}
            />
          </div>
        </div>

        {/* Store category filters */}
        {categoryCounts.length > 0 && (
          <div className="mt-4 flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
            <button
              onClick={() => setActiveCategory(null)}
              className={`flex-shrink-0 px-3.5 py-1.5 rounded-full text-[12.5px] font-bold border transition-colors ${
                !validCategory
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-white dark:bg-gray-900 text-slate-600 dark:text-slate-300 border-black/5 dark:border-gray-800 hover:border-[#4338CA]/40 hover:text-[#4338CA]'
              }`}
            >
              All ({allSellerProducts.length})
            </button>
            {categoryCounts.map(([cat, count]) => (
              <button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                className={`flex-shrink-0 px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold border transition-colors ${
                  validCategory === cat
                    ? 'bg-[#0F172A] text-white border-[#0F172A]'
                    : 'bg-white dark:bg-gray-900 text-slate-600 dark:text-slate-300 border-black/5 dark:border-gray-800 hover:border-[#4338CA]/40 hover:text-[#4338CA]'
                }`}
              >
                {cat} ({count})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Listings */}
      <div className="pt-3">
        <ProductGrid
          products={shopProducts}
          users={users}
          savedProductIds={savedProductIds}
          onToggleSave={onToggleSave}
          onSelectProduct={onSelectProduct}
          onMessageSeller={onMessageSeller}
          onSelectShop={onSelectShop}
          onStatusChanged={onStatusChanged}
        />
      </div>
    </div>
  );
};
