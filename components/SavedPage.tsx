import React from 'react';
import { Product, User } from '../types';
import { ProductGrid } from './ProductGrid';
import type { ListingStatusUpdate } from './ListingFreshness';

interface SavedPageProps {
  products: Product[];
  users?: User[];
  onMessageSeller: (product: Product) => void;
  savedProductIds: Set<string>;
  onToggleSave: (productId: string) => void;
  onSelectProduct: (product: Product) => void;
  onSelectShop?: (seller: User) => void;
  onStatusChanged?: (update: ListingStatusUpdate) => void;
}

export const SavedPage: React.FC<SavedPageProps> = ({
  products, users = [], onMessageSeller, savedProductIds, onToggleSave, onSelectProduct, onSelectShop, onStatusChanged,
}) => {
  return (
    <div className="min-h-screen bg-[#F4F2ED] dark:bg-gray-950">
      <div className="max-w-7xl mx-auto">
        {/* Page heading */}
        <div className="bg-white dark:bg-gray-900 sm:mt-3 sm:rounded-2xl border-b sm:border border-black/5 dark:border-gray-800 px-4 py-3.5">
          <h1 className="text-[17px] font-extrabold text-[#0F172A] dark:text-white">Saved items</h1>
          <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-0.5">
            {products.length > 0
              ? `${products.length} saved item${products.length === 1 ? '' : 's'} — pick up where you left off.`
              : 'Tap the heart on any listing to keep it here.'}
            {products.length > 0 ? ' Sold, expired, or unavailable items stay labelled here.' : ''}
          </p>
        </div>

        <div className="pt-2.5">
          {products.length > 0 ? (
            <ProductGrid
              products={products}
              users={users}
              onMessageSeller={onMessageSeller}
              savedProductIds={savedProductIds}
              onToggleSave={onToggleSave}
              onSelectProduct={onSelectProduct}
              onSelectShop={onSelectShop}
              onStatusChanged={onStatusChanged}
            />
          ) : (
            <div className="px-3 sm:px-6 pt-3">
              <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 text-center py-14 px-6">
                <div className="w-14 h-14 mx-auto rounded-full bg-[#EEF2FF] dark:bg-indigo-900/20 flex items-center justify-center mb-3">
                  <svg className="w-7 h-7 text-[#4338CA]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12Z" />
                  </svg>
                </div>
                <h2 className="text-[16px] font-bold text-gray-800 dark:text-gray-100">No saved items yet</h2>
                <p className="text-[13px] text-gray-500 dark:text-gray-400 mt-1.5">Tap the heart icon on any product to save it here.</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
