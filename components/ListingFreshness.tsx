import React, { useEffect, useState } from 'react';
import { supabase } from '../services/supabase_client';
import type { ListingStatus, Product } from '../types';
import {
  formatListingExpiryDate,
  getListingCountdownText,
  getListingLifecycleState,
  getListingStatusText,
  isListingExpiringSoon,
} from '../utils/listingLifecycle';

interface Row { status: string; confirmed_at: string | null; expires_at: string | null }

export interface ListingStatusUpdate {
  id: string;
  status: ListingStatus;
  confirmedAt: string | null;
  expiresAt: string | null;
}

// Cards mounting together share one query (used only when a listing arrives
// without lifecycle fields, e.g. from an older cached payload).
let queue: { id: string; done: (row: Row | null) => void }[] = [];
const load = (id: string) => new Promise<Row | null>(done => {
  if (queue.push({ id, done }) > 1) return;
  setTimeout(async () => {
    const batch = queue;
    queue = [];
    const { data } = await supabase.from('products')
      .select('id, status, confirmed_at, expires_at')
      .in('id', batch.map(b => b.id));
    batch.forEach(b => b.done(data?.find((r: any) => r.id === b.id) ?? null));
  }, 0);
});

interface ListingFreshnessProps {
  product: Product;
  onStatusChanged?: (update: ListingStatusUpdate) => void;
}

export const ListingFreshness: React.FC<ListingFreshnessProps> = ({ product, onStatusChanged }) => {
  const [row, setRow] = useState<Row | null>(() =>
    product.expiresAt || product.status
      ? {
          status: product.status ?? 'active',
          confirmed_at: product.confirmedAt ?? null,
          expires_at: product.expiresAt ?? null,
        }
      : null,
  );
  const [isOwner, setIsOwner] = useState(false);
  const [failed, setFailed] = useState(false);
  const [, setTick] = useState(0);

  // Keep countdowns fresh and flip active listings to "Expired" while open.
  useEffect(() => {
    const timer = window.setInterval(() => setTick(t => t + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!product.expiresAt && !product.status) return;
    setRow({
      status: product.status ?? 'active',
      confirmed_at: product.confirmedAt ?? null,
      expires_at: product.expiresAt ?? null,
    });
  }, [product.status, product.confirmedAt, product.expiresAt]);

  useEffect(() => {
    if (product.expiresAt || product.status) return;
    let cancelled = false;
    load(product.id).then(r => { if (!cancelled && r) setRow(r); });
    return () => { cancelled = true; };
  }, [product.id, product.expiresAt, product.status]);

  useEffect(() => {
    let cancelled = false;
    supabase.auth.getSession().then(({ data }: any) => {
      if (!cancelled) setIsOwner(data.session?.user?.id === product.sellerId);
    });
    return () => { cancelled = true; };
  }, [product.sellerId]);

  if (!row) return null;

  const status = (row.status === 'sold' || row.status === 'unavailable' ? row.status : 'active') as ListingStatus;
  const lifecycleProduct = { status, expiresAt: row.expires_at };
  const state = getListingLifecycleState(lifecycleProduct);
  const statusText = getListingStatusText(state);
  const countdown = getListingCountdownText(lifecycleProduct);
  const expiryDate = formatListingExpiryDate(row.expires_at);
  const expiringSoon = isListingExpiringSoon(lifecycleProduct);

  const update = async (nextStatus: ListingStatus) => {
    const updates: Record<string, unknown> = { status: nextStatus };
    // Tapping "Still available" renews the 14-day cycle. Sold/Unavailable keep
    // their existing expiry timestamp so an old listing doesn't silently renew.
    if (nextStatus === 'active') updates.confirmed_at = new Date().toISOString();

    const { data, error } = await supabase.from('products')
      .update(updates)
      .eq('id', product.id)
      .select('status, confirmed_at, expires_at')
      .single();
    setFailed(!!error);
    if (!data) return;

    const nextRow = {
      status: data.status,
      confirmed_at: data.confirmed_at,
      expires_at: data.expires_at,
    };
    setRow(nextRow);
    onStatusChanged?.({
      id: product.id,
      status: data.status as ListingStatus,
      confirmedAt: data.confirmed_at,
      expiresAt: data.expires_at,
    });
  };

  return (
    <div className="mt-1 text-[10.5px]">
      {statusText ? (
        <span className={`inline-flex items-center rounded-full px-1.5 py-0.5 font-bold ${
          status === 'sold'
            ? 'bg-rose-50 text-rose-600 dark:bg-rose-900/20 dark:text-rose-300'
            : state.expired
              ? 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-300'
              : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'
        }`}>
          {statusText}
        </span>
      ) : countdown ? (
        <p
          className={`font-semibold ${expiringSoon ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}`}
          title={expiryDate ? `Expires ${expiryDate}` : undefined}
        >
          {countdown}{expiryDate ? ` · ${expiryDate}` : ''}
        </p>
      ) : null}

      {isOwner && (
        <>
          <div className="mt-1 flex flex-wrap gap-2 font-bold text-[#4338CA] dark:text-indigo-300">
            <button type="button" onClick={() => update('active')}>Still available</button>
            <button type="button" onClick={() => update('sold')}>Sold</button>
            <button type="button" onClick={() => update('unavailable')}>Unavailable</button>
          </div>
          <p className="mt-1 text-[10px] leading-snug text-slate-400 dark:text-slate-500">
            Listings last 14 days. Tap “Still available” to renew.
          </p>
        </>
      )}
      {failed && <p className="text-red-500">Could not update. Try again.</p>}
    </div>
  );
};
