import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Product, User } from '../types';
import { ProductCard } from './ProductCard';
import type { ListingStatusUpdate } from './ListingFreshness';

// Number of products to reveal per batch
const BATCH_SIZE = 10;

interface ProductGridProps {
  products: Product[];
  users?: User[];
  onMessageSeller: (product: Product) => void;
  savedProductIds: Set<string>;
  onToggleSave: (productId: string) => void;
  onSelectProduct: (product: Product) => void;
  /** Opens a seller's storefront from a product card */
  onSelectShop?: (seller: User) => void;
  /** Called after a seller renews, marks sold, or marks a listing unavailable. */
  onStatusChanged?: (update: ListingStatusUpdate) => void;
  children?: (props: { product: Product }) => React.ReactNode;
}

export const ProductGrid: React.FC<ProductGridProps> = ({
  products, users = [], onMessageSeller, savedProductIds, onToggleSave, onSelectProduct, onSelectShop, onStatusChanged, children,
}) => {
  const listKey = useMemo(() => products.map(p => p.id).join('|'), [products]);
  const [visibleCount, setVisibleCount] = useState(BATCH_SIZE);
  const loaderRef = useRef<HTMLDivElement | null>(null);

  // Start each new product list (filter, search, store, etc.) from the first batch.
  useEffect(() => {
    setVisibleCount(BATCH_SIZE);
  }, [listKey]);

  const shownCount = Math.min(visibleCount, products.length);
  const remainingCount = Math.max(products.length - shownCount, 0);
  const hasMore = remainingCount > 0;

  const loadMore = () => {
    setVisibleCount(count => Math.min(count + BATCH_SIZE, products.length));
  };

  // Auto-load the next batch as the sentinel approaches the viewport.
  // A manual "Show more" button is also rendered as a fallback for browsers without IntersectionObserver.
  useEffect(() => {
    if (!hasMore) return;
    const loader = loaderRef.current;
    if (!loader || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          setVisibleCount(count => Math.min(count + BATCH_SIZE, products.length));
        }
      },
      { rootMargin: '400px' }
    );
    observer.observe(loader);
    return () => observer.disconnect();
  }, [hasMore, products.length, listKey]);

  const displayedProducts = products.slice(0, shownCount);

  return (
    <section className="pb-8">
      <div className="max-w-7xl mx-auto px-3 sm:px-6">
        {products.length > 0 ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3">
              {displayedProducts.map(product => (
                <div key={product.id}>
                  <ProductCard
                    product={product}
                    seller={users.find(u => u.id === product.sellerId) ?? null}
                    onMessageSeller={onMessageSeller}
                    isSaved={savedProductIds.has(product.id)}
                    onToggleSave={() => onToggleSave(product.id)}
                    onSelectProduct={onSelectProduct}
                    onSelectShop={onSelectShop}
                    onStatusChanged={onStatusChanged}
                  />
                  {children && children({ product })}
                </div>
              ))}
            </div>
            {hasMore && (
              <div ref={loaderRef} className="pt-5 flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={loadMore}
                  className="px-4 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-gray-900 text-[#4338CA] dark:text-indigo-300 text-sm font-semibold hover:bg-indigo-50 dark:hover:bg-indigo-900/20 transition-colors"
                >
                  Show more listings
                </button>
                <span className="text-[11.5px] text-slate-400 dark:text-gray-500">
                  Showing {shownCount} of {products.length}
                </span>
              </div>
            )}
          </>
        ) : (
          <div className="text-center py-12 bg-white dark:bg-gray-900 rounded-2xl border border-dashed border-slate-200 dark:border-gray-700">
            <h3 className="text-lg font-bold text-slate-700 dark:text-slate-300">No listings found</h3>
            <p className="text-slate-500 dark:text-slate-400 mt-1 text-sm">Try adjusting your search or category filters.</p>
          </div>
        )}
      </div>
    </section>
  );
};
