import React, { useState } from 'react';
import { Product, User } from '../types';
import { ListingFreshness, type ListingStatusUpdate } from './ListingFreshness';

interface ProductCardProps {
  product: Product;
  seller?: User | null;
  onMessageSeller?: (product: Product) => void;
  isSaved: boolean;
  onToggleSave: () => void;
  onSelectProduct: (product: Product) => void;
  /** Opens the seller's storefront from this listing */
  onSelectShop?: (seller: User) => void;
  /** Called after the seller renews, marks sold, or marks unavailable. */
  onStatusChanged?: (update: ListingStatusUpdate) => void;
}

const isActiveBoosted = (u?: User | null) =>
  !!u && !!u.isBoosted && (!u.boostedUntil || new Date(u.boostedUntil) > new Date());

/** NairaBulk listing card: framed image, price-first copy and a store link on every item. */
export const ProductCard: React.FC<ProductCardProps> = ({
  product, seller, isSaved, onToggleSave, onSelectProduct, onSelectShop, onStatusChanged,
}) => {
  const [loaded, setLoaded] = useState(false);
  const thumbnail = product.images?.[0] || '';
  const boosted = isActiveBoosted(seller);

  return (
    <div className="group relative bg-white dark:bg-gray-900 rounded-2xl overflow-hidden hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 flex flex-col border border-black/[0.06] dark:border-gray-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      {/* Framed image */}
      <div className="relative p-2 pb-0">
        <button
          onClick={() => onSelectProduct(product)}
          aria-label={product.title}
          className="relative overflow-hidden bg-[#F4F2ED] dark:bg-gray-800 aspect-square block w-full rounded-xl"
        >
          {thumbnail ? (
            <>
              <img
                src={thumbnail}
                alt={product.title}
                loading="lazy"
                decoding="async"
                onLoad={() => setLoaded(true)}
                className={`w-full h-full object-cover group-hover:scale-[1.04] transition-all duration-300 ${loaded ? 'opacity-100' : 'opacity-0'}`}
              />
              {!loaded && <div className="absolute inset-0 bg-slate-200 dark:bg-gray-700 animate-pulse" />}
            </>
          ) : (
            <div className="w-full h-full flex items-center justify-center text-slate-300 dark:text-gray-600 text-4xl">📦</div>
          )}

          {/* Top badge */}
          {(boosted || seller?.isAdmin) && (
            <span className={`absolute top-1.5 left-1.5 text-[9.5px] font-extrabold px-2 py-0.5 rounded-full uppercase tracking-wider shadow-sm ${
              boosted ? 'bg-[#F59E0B] text-[#0F172A]' : 'bg-[#0F172A] text-white'
            }`}>
              {boosted ? 'Featured' : 'Official'}
            </span>
          )}

          {/* Image count */}
          {product.images && product.images.length > 1 && (
            <span className="absolute bottom-1.5 right-1.5 bg-black/60 text-white text-[10px] font-medium px-1.5 py-0.5 rounded-full">
              {product.images.length} 📷
            </span>
          )}
        </button>

        {/* Save button */}
        <button
          onClick={e => { e.stopPropagation(); onToggleSave(); }}
          aria-label={isSaved ? 'Remove from saved' : 'Save listing'}
          className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full flex items-center justify-center transition-all bg-white/95 text-slate-500 hover:text-[#4338CA] shadow-sm"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" strokeWidth={2} fill={isSaved ? '#4338CA' : 'none'} stroke={isSaved ? '#4338CA' : 'currentColor'}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12Z" />
          </svg>
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 flex flex-col p-2.5 pt-2">
        <button onClick={() => onSelectProduct(product)} className="text-left flex-1">
          <p className="text-[15px] font-extrabold text-[#1E1B4B] dark:text-indigo-200 leading-tight tracking-tight">
            ₦ {product.price.toLocaleString()}
          </p>
          <h3 className="mt-1 text-[12.5px] font-medium text-slate-700 dark:text-slate-300 leading-snug line-clamp-2 min-h-[34px]">
            {product.title}
          </h3>
          <p className="mt-1.5 text-[10.5px] text-slate-400 dark:text-slate-500 truncate">
            {product.location}
            {product.date ? ` · ${product.date}` : ''}
          </p>
        </button>

        <ListingFreshness product={product} onStatusChanged={onStatusChanged} />

        {/* Seller / store entry */}
        {seller && onSelectShop && (
          <button
            onClick={() => onSelectShop(seller)}
            aria-label={`Visit ${seller.name}'s store`}
            title={`Visit ${seller.name}'s store`}
            className="mt-2.5 pt-2 border-t border-dashed border-slate-200 dark:border-gray-800 flex items-center gap-1.5 w-full text-left group/store"
          >
            <img src={seller.profilePicture} alt="" className="w-5 h-5 rounded-full object-cover flex-shrink-0 bg-slate-100" />
            <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 truncate flex-1 flex items-center gap-0.5 min-w-0">
              <span className="truncate">{seller.name}</span>
              {seller.isVerified && (
                <svg className="w-3 h-3 text-blue-500 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-label="Verified">
                  <path fillRule="evenodd" d="M8.603 3.799A4.49 4.49 0 0 1 12 2.25c1.357 0 2.573.6 3.397 1.549a4.49 4.49 0 0 1 3.498 1.307 4.491 4.491 0 0 1 1.307 3.497A4.49 4.49 0 0 1 21.75 12a4.49 4.49 0 0 1-1.549 3.397 4.491 4.491 0 0 1-1.307 3.497 4.491 4.491 0 0 1-3.497 1.307A4.49 4.49 0 0 1 12 21.75a4.49 4.49 0 0 1-3.397-1.549 4.491 4.491 0 0 1-3.497-1.307 4.491 4.491 0 0 1-1.307-3.497A4.49 4.49 0 0 1 2.25 12a4.49 4.49 0 0 1 1.549-3.397 4.491 4.491 0 0 1 1.307-3.497 4.49 4.49 0 0 1 3.497-1.307Zm7.007 6.387a.75.75 0 1 0-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.094l3.75-5.25Z" clipRule="evenodd" />
                </svg>
              )}
            </span>
            <span className="text-[10.5px] font-bold text-[#4338CA] dark:text-indigo-300 flex-shrink-0 inline-flex items-center gap-0.5 group-hover/store:underline">
              Store
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" strokeWidth={2.6} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" /></svg>
            </span>
          </button>
        )}
      </div>
    </div>
  );
};
