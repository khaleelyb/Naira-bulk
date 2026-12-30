import React, { useState, useMemo } from 'react';
import { User, Product } from '../types';
import type { Order } from '../services/dbService';
import { ORDER_STATUS_STYLES, ORDER_STATUS_LABELS, formatOrderDateTime } from '../utils/orderStatus';

interface SellerOrdersPageProps {
  currentUser: User;
  orders: Order[];
  products: Product[];
  onBack: () => void;
  onUpdateOrderStatus: (orderId: string, status: Order['status']) => void;
}

type FilterKey = 'all' | 'success' | 'shipped' | 'delivered' | 'completed' | 'disputed';

const StatusBadge: React.FC<{ status: string }> = ({ status }) => (
  <span className={`inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-full border ${ORDER_STATUS_STYLES[status] || ORDER_STATUS_STYLES.pending}`}>
    {ORDER_STATUS_LABELS[status] || status}
  </span>
);

export const SellerOrdersPage: React.FC<SellerOrdersPageProps> = ({
  currentUser, orders, products, onBack, onUpdateOrderStatus,
}) => {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const myOrders = useMemo(() =>
    orders.filter(o => o.sellerId === currentUser.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [orders, currentUser.id]
  );

  const filtered = useMemo(() =>
    filter === 'all' ? myOrders : myOrders.filter(o => o.status === filter),
    [myOrders, filter]
  );

  const stats = useMemo(() => ({
    total: myOrders.length,
    toShip: myOrders.filter(o => o.status === 'success').length,
    delivered: myOrders.filter(o => o.status === 'delivered').length,
    revenue: myOrders
      .filter(o => ['success', 'shipped', 'delivered', 'completed'].includes(o.status))
      .reduce((s, o) => s + o.amount, 0),
  }), [myOrders]);

  const FILTER_TABS: { key: FilterKey; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'success', label: 'To ship' },
    { key: 'shipped', label: 'Shipped' },
    { key: 'delivered', label: 'Delivered' },
    { key: 'completed', label: 'Completed' },
    { key: 'disputed', label: 'Disputed' },
  ];

  return (
    <div className="min-h-screen bg-[#F4F2ED] dark:bg-gray-950 pb-6" style={{ fontFamily: "'Plus Jakarta Sans', 'Segoe UI', sans-serif" }}>
      {/* Green header */}
      <div className="bg-[#4338CA] sticky top-0 md:top-12 z-30">
        <div className="max-w-3xl mx-auto h-14 px-2 flex items-center gap-1.5">
          <button
            onClick={onBack}
            aria-label="Back"
            className="w-9 h-9 flex items-center justify-center rounded-full text-white hover:bg-white/10 transition-colors flex-shrink-0"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={2.3} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" /></svg>
          </button>
          <div className="min-w-0">
            <h1 className="text-white font-bold text-[16px] leading-tight">Safe Deal orders</h1>
            <p className="text-indigo-100 text-[10.5px] leading-tight">Manage your sales & deliveries</p>
          </div>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-3 sm:px-6 pt-3 space-y-3">

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            { label: 'Total orders', value: stats.total, color: 'text-gray-900 dark:text-white' },
            { label: 'To ship', value: stats.toShip, color: 'text-[#4338CA]' },
            { label: 'Delivered', value: stats.delivered, color: 'text-teal-600 dark:text-teal-400' },
            { label: 'Sales', value: `₦${stats.revenue.toLocaleString()}`, color: 'text-[#4338CA]' },
          ].map(s => (
            <div key={s.label} className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 p-3.5">
              <p className={`text-[19px] font-bold leading-tight ${s.color}`}>{s.value}</p>
              <p className="text-[11px] text-gray-400 mt-0.5">{s.label}</p>
            </div>
          ))}
        </div>

        {/* Filter tabs */}
        <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 overflow-hidden">
          <div className="flex overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
            {FILTER_TABS.map(t => {
              const active = filter === t.key;
              return (
                <button
                  key={t.key}
                  onClick={() => setFilter(t.key)}
                  className={`relative flex-shrink-0 px-3.5 py-2.5 text-[12.5px] transition-colors ${
                    active ? 'text-[#4338CA] font-bold' : 'text-gray-500 dark:text-gray-400 font-medium hover:text-gray-700'
                  }`}
                >
                  {t.label}
                  {t.key !== 'all' && myOrders.filter(o => o.status === t.key).length > 0 && (
                    <span className={`ml-1 text-[11px] ${active ? 'text-[#4338CA]' : 'text-gray-400'}`}>
                      ({myOrders.filter(o => o.status === t.key).length})
                    </span>
                  )}
                  {active && <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-1/2 h-[2.5px] bg-[#4338CA] rounded-t" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Orders list */}
        {filtered.length === 0 ? (
          <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 text-center py-14 px-6">
            <div className="w-14 h-14 mx-auto rounded-full bg-[#EEF2FF] dark:bg-indigo-900/20 flex items-center justify-center mb-3">
              <svg className="w-7 h-7 text-[#4338CA]" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M13.5 21v-7.5a.75.75 0 0 1 .75-.75h3a.75.75 0 0 1 .75.75V21m-4.5 0H2.36m11.14 0H18m0 0h3.64m-1.39 0V9.349M3.75 21V9.349m0 0a3.001 3.001 0 0 0 3.75-.615A2.993 2.993 0 0 0 9.75 9.75c.896 0 1.7-.393 2.25-1.016a2.993 2.993 0 0 0 2.25 1.016c.896 0 1.7-.393 2.25-1.015a3.001 3.001 0 0 0 3.75.614m-16.5 0a3.004 3.004 0 0 1-.621-4.72l1.189-1.19A1.5 1.5 0 0 1 5.378 3h13.243a1.5 1.5 0 0 1 1.06.44l1.19 1.189a3 3 0 0 1-.621 4.72M6.75 18h3.75a.75.75 0 0 0 .75-.75V13.5a.75.75 0 0 0-.75-.75H6.75a.75.75 0 0 0-.75.75v3.75c0 .414.336.75.75.75Z" /></svg>
            </div>
            <h3 className="font-bold text-[16px] text-gray-800 dark:text-gray-100">No orders here</h3>
            <p className="text-[13px] text-gray-500 dark:text-gray-400 mt-1.5">
              {filter === 'all'
                ? 'Your orders will appear here once buyers purchase your products.'
                : `No ${ORDER_STATUS_LABELS[filter]?.toLowerCase() || filter} orders.`}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filtered.map(order => {
              const product = products.find(p => p.id === order.productId);
              const isExpanded = expandedId === order.id;

              return (
                <div key={order.id} className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 overflow-hidden">
                  <div className="p-3.5">
                    <div className="flex items-start gap-3">
                      <div className="w-14 h-14 rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800 flex-shrink-0 flex items-center justify-center">
                        {product?.images?.[0]
                          ? <img src={product.images[0]} alt="" className="w-full h-full object-cover" />
                          : <svg className="w-6 h-6 text-gray-300 dark:text-gray-600" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="m2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H3.75A1.5 1.5 0 0 0 2.25 6v12a1.5 1.5 0 0 0 1.5 1.5Z" /></svg>}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-bold text-gray-900 dark:text-white text-[13.5px] leading-snug line-clamp-2">
                            {order.productTitle}
                          </p>
                          <p className="font-bold text-[#4338CA] text-[14px] flex-shrink-0">₦ {order.amount.toLocaleString()}</p>
                        </div>
                        <p className="text-[11.5px] text-gray-400 mt-0.5">{formatOrderDateTime(order.createdAt)}</p>
                        <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                          <StatusBadge status={order.status} />
                          {order.buyerName && (
                            <span className="inline-flex items-center gap-1 text-[11.5px] text-gray-500 dark:text-gray-400">
                              <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" /></svg>
                              {order.buyerName}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Status guidance */}
                    {order.status === 'delivered' && (
                      <div className="mt-2.5 rounded-lg bg-[#FFF8EC] dark:bg-amber-900/10 border border-amber-100 dark:border-amber-800/40 px-3 py-2 text-[12px] text-amber-800 dark:text-amber-300 leading-relaxed">
                        Marked delivered. The buyer has <b>24 hours</b> to confirm or report a problem. After that, the order completes automatically.
                      </div>
                    )}
                    {order.status === 'completed' && (
                      <div className="mt-2.5 rounded-lg bg-[#EEF2FF] dark:bg-indigo-900/15 border border-indigo-100 dark:border-indigo-800/40 px-3 py-2 text-[12px] text-[#3730A3] dark:text-indigo-300 font-medium">
                        ✓ Order completed — buyer confirmed delivery of ₦{order.amount.toLocaleString()} order.
                      </div>
                    )}
                    {order.status === 'disputed' && (
                      <div className="mt-2.5 rounded-lg bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800/50 px-3 py-2 text-[12px] text-amber-800 dark:text-amber-300 leading-relaxed">
                        ⚠ Buyer reported a problem — funds are on hold while support reviews. Please keep evidence of delivery.
                      </div>
                    )}

                    {/* Actions */}
                    <div className="flex items-center gap-2 mt-3 pt-3 border-t border-gray-50 dark:border-gray-800 flex-wrap">
                      {order.status === 'success' && (
                        <button
                          onClick={() => onUpdateOrderStatus(order.id, 'shipped')}
                          className="flex items-center gap-1.5 text-[12px] font-bold bg-[#4338CA] hover:bg-[#3730A3] text-white px-3 py-1.5 rounded-lg transition-colors"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 18.75a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m3 0h6m-9 0H3.375a1.125 1.125 0 0 1-1.125-1.125V14.25m17.25 4.5a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m3 0h1.125c.621 0 1.129-.504 1.09-1.124a17.902 17.902 0 0 0-3.213-9.193 2.056 2.056 0 0 0-1.58-.86H14.25M16.5 18.75h-2.25m0-11.177v-.958c0-.568-.422-1.048-.987-1.106a48.554 48.554 0 0 0-10.026 0 1.106 1.106 0 0 0-.987 1.106v7.635m12-6.677v6.677m0 4.5v-4.5m0 0h-12" /></svg>
                          Mark shipped
                        </button>
                      )}

                      {order.status === 'shipped' && (
                        <button
                          onClick={() => onUpdateOrderStatus(order.id, 'delivered')}
                          className="flex items-center gap-1.5 text-[12px] font-bold bg-[#4338CA] hover:bg-[#3730A3] text-white px-3 py-1.5 rounded-lg transition-colors"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2.2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" /></svg>
                          Mark delivered
                        </button>
                      )}

                      {order.buyerPhone && (
                        <>
                          <a
                            href={`tel:${order.buyerPhone}`}
                            className="flex items-center gap-1.5 text-[12px] font-semibold text-[#4338CA] border border-[#4338CA]/30 px-3 py-1.5 rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-900/20 transition-colors"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 0 0 2.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 0 1-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 0 0-1.091-.852H4.5A2.25 2.25 0 0 0 2.25 4.5v2.25Z" /></svg>
                            Call buyer
                          </a>
                          <a
                            href={`https://wa.me/${order.buyerPhone.replace(/^0/, '234').replace(/\D/g, '')}?text=${encodeURIComponent(`Hi ${order.buyerName ?? 'there'}, about your order "${order.productTitle}" on NairaBulk...`)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1.5 text-[12px] font-semibold text-[#25D366] border border-[#25D366]/30 px-3 py-1.5 rounded-lg hover:bg-[#25D366] hover:text-white transition-colors"
                          >
                            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" /></svg>
                            WhatsApp
                          </a>
                        </>
                      )}

                      <button
                        onClick={() => setExpandedId(isExpanded ? null : order.id)}
                        className="ml-auto text-[11.5px] font-semibold text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 transition-colors"
                      >
                        {isExpanded ? 'Hide' : 'Details'}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="bg-gray-50 dark:bg-gray-800/50 px-3.5 py-3 border-t border-gray-100 dark:border-gray-800 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11.5px]">
                      {order.buyerPhone && (
                        <div>
                          <p className="text-gray-400 font-semibold uppercase tracking-wide text-[10px] mb-0.5">Buyer phone</p>
                          <p className="text-gray-600 dark:text-gray-300">{order.buyerPhone}</p>
                        </div>
                      )}
                      {order.buyerEmail && (
                        <div>
                          <p className="text-gray-400 font-semibold uppercase tracking-wide text-[10px] mb-0.5">Buyer email</p>
                          <p className="text-gray-600 dark:text-gray-300 break-all">{order.buyerEmail}</p>
                        </div>
                      )}
                      {order.buyerAddress && (
                        <div className="sm:col-span-2">
                          <p className="text-gray-400 font-semibold uppercase tracking-wide text-[10px] mb-0.5">Delivery address</p>
                          <p className="text-gray-600 dark:text-gray-300">{order.buyerAddress}</p>
                        </div>
                      )}
                      {order.korapayReference && (
                        <div>
                          <p className="text-gray-400 font-semibold uppercase tracking-wide text-[10px] mb-0.5">Payment ref</p>
                          <p className="font-mono text-gray-600 dark:text-gray-300 break-all">{order.korapayReference}</p>
                        </div>
                      )}
                      <div>
                        <p className="text-gray-400 font-semibold uppercase tracking-wide text-[10px] mb-0.5">Order ID</p>
                        <p className="font-mono text-gray-600 dark:text-gray-300 break-all">{order.id}</p>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
