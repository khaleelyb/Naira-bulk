import React, { useEffect, useState } from 'react';
import { supabase } from '../services/supabase_client';

interface Row { status: string; confirmed_at: string | null; expires_at: string }

// Cards mounting together share one query.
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

const ago = (iso: string) => {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return days < 1 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
};

export const ListingFreshness: React.FC<{ productId: string; sellerId: string }> = ({ productId, sellerId }) => {
  const [row, setRow] = useState<Row | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    load(productId).then(setRow);
    supabase.auth.getSession().then(({ data }: any) => setIsOwner(data.session?.user?.id === sellerId));
  }, [productId, sellerId]);

  if (!row) return null;

  const expired = new Date(row.expires_at).getTime() <= Date.now();
  const label = row.status === 'sold' ? 'Sold'
    : row.status === 'unavailable' ? 'Unavailable'
    : expired ? 'Expired'
    : row.confirmed_at ? `Confirmed ${ago(row.confirmed_at)}` : '';

  const update = async (status: string) => {
    const { data, error } = await supabase.from('products')
      .update({ status, confirmed_at: new Date().toISOString() })
      .eq('id', productId)
      .select('status, confirmed_at, expires_at')
      .single();
    setFailed(!!error);
    if (data) setRow(data);
  };

  return (
    <div className="mt-1 text-[10.5px]">
      {label && (
        <p className={row.status === 'active' && !expired ? 'text-emerald-600' : 'text-amber-600'}>{label}</p>
      )}
      {isOwner && (
        <div className="mt-1 flex flex-wrap gap-2 font-bold text-[#4338CA] dark:text-indigo-300">
          <button onClick={() => update('active')}>Still available</button>
          <button onClick={() => update('sold')}>Sold</button>
          <button onClick={() => update('unavailable')}>Unavailable</button>
        </div>
      )}
      {failed && <p className="text-red-500">Could not update. Try again.</p>}
    </div>
  );
};
