import React, { useState, useMemo } from 'react';
import { User, Product } from '../types';
import type { Order, BuyRequest } from '../services/dbService';
import { ORDER_STATUS_STYLES, ORDER_STATUS_LABELS, formatOrderDateTime } from '../utils/orderStatus';
import {
  BUY_REQUEST_STATUS_LABELS,
  BUY_REQUEST_STATUS_STYLES,
  formatBuyRequestTimeLeft,
  isBuyRequestExpired,
  isBuyRequestOpen,
} from '../utils/buyRequest';

interface SellerOrdersPageProps {
  currentUser: User;
  orders: Order[];
  products: Product[];
  buyRequests?: BuyRequest[];
  initialView?: 'orders' | 'requests';
  onBack: () => void;
  onUpdateOrderStatus: (orderId: string, status: Order['status']) => void;
  onRespondBuyRequest?: (requestId: string, accept: boolean) => Promise<{ ok: boolean; error?: string | null }>;
}

type FilterKey = 'all' | 'success' | 'shipped' | 'delivered' | 'completed' | 'disputed';
type ViewKey = 'orders' | 'requests';

const RequestStatusBadge: React.FC<{ status: string; label: string }> = ({ status, label }) => (
  <span className={`inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-full border ${(BUY_REQUEST_STATUS_STYLES as Record<string, string>)[status] || BUY_REQUEST_STATUS_STYLES.pending}`}>
    {label}
  </span>
);

const StatusBadge: React.FC<{ status: string }> = ({ status }) => (
  <span className={`inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-full border ${ORDER_STATUS_STYLES[status] || ORDER_STATUS_STYLES.pending}`}>
    {ORDER_STATUS_LABELS[status] || status}
  </span>
);

export const SellerOrdersPage: React.FC<SellerOrdersPageProps> = ({
  currentUser, orders, products, buyRequests = [], initialView, onBack, onUpdateOrderStatus, onRespondBuyRequest,
}) => {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [respondError, setRespondError] = useState('');

  const myOrders = useMemo(() =>
    orders.filter(o => o.sellerId === currentUser.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [orders, currentUser.id]
  );

  const myRequests = useMemo(() => {
    const rank = (status: string) => (status === 'pending' ? 0 : status === 'approved' ? 1 : 2);
    return buyRequests
      .filter(r => r.sellerId === currentUser.id)
      .sort((a, b) => {
        const openDiff = Number(isBuyRequestOpen(b)) - Number(isBuyRequestOpen(a));
        if (openDiff !== 0) return openDiff;
        const rankDiff = rank(a.status) - rank(b.status);
        if (rankDiff !== 0) return rankDiff;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [buyRequests, currentUser.id]);

  const pendingRequestsCount = useMemo(
    () => myRequests.filter(r => r.status === 'pending' && !isBuyRequestExpired(r)).length,
    [myRequests]
  );

  // Open on Buy requests whenever the seller has requests waiting for action,
  // or when a notification/deep link explicitly asks for the requests view.
  const [view, setView] = useState<ViewKey>(() =>
    initialView === 'requests' || pendingRequestsCount > 0 ? 'requests' : 'orders'
  );

  const handleRespond = async (request: BuyRequest, accept: boolean) => {
    if (!onRespondBuyRequest) return;
    setRespondingId(request.id);
    setRespondError('');
    const result = await onRespondBuyRequest(request.id, accept);
    if (!result.ok) setRespondError(result.error || 'Could not update this request. Please try again.');
    setRespondingId(null);
  };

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

        {/* View switch: Orders / Buy requests — placed first so buy requests are unmissable */}
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => setView('orders')}
            className={`h-12 rounded-xl text-[13px] font-bold border transition-colors flex items-center justify-center gap-2 ${
              view === 'orders'
                ? 'bg-[#4338CA] border-[#4338CA] text-white shadow-md shadow-indigo-200 dark:shadow-none'
                : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-[#4338CA]/40'
            }`}
          >
            <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 10.5V6a3.75 3.75 0 1 0-7.5 0v4.5m11.356-1.993 1.263 12c.07.665-.45 1.243-1.119 1.243H4.25a1.125 1.125 0 0 1-1.12-1.243l1.264-12A1.125 1.125 0 0 1 5.513 7.5h12.974c.576 0 1.059.435 1.119 1.007ZM8.625 10.5a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm7.5 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z" />
            </svg>
            Orders ({myOrders.length})
          </button>
          <button
            onClick={() => setView('requests')}
            className={`h-12 rounded-xl text-[13px] font-bold border transition-colors flex items-center justify-center gap-2 ${
              view === 'requests'
                ? 'bg-[#4338CA] border-[#4338CA] text-white shadow-md shadow-indigo-200 dark:shadow-none'
                : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-[#4338CA]/40'
            }`}
          >
            <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 12 3.269 3.125A59.769 59.769 0 0 1 21.485 12 59.768 59.768 0 0 1 3.27 20.875L5.999 12Zm0 0h7.5" />
            </svg>
            Buy requests
            {pendingRequestsCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[20px] h-[20px] px-1.5 rounded-full text-[11px] font-bold bg-amber-400 text-amber-950">
                {pendingRequestsCount}
              </span>
            )}
          </button>
        </div>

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

        {view === 'requests' ? (
          <div className="space-y-2.5">
            {respondError && (
              <p className="text-[12px] text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800/50 rounded-lg px-3 py-2">
                {respondError}
              </p>
            )}
            {myRequests.length === 0 ? (
              <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 text-center py-14 px-6">
                <div className="w-14 h-14 mx-auto rounded-full bg-[#EEF2FF] dark:bg-indigo-900/20 flex items-center justify-center mb-3">
                  <svg className="w-7 h-7 text-[#4338CA]" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M6 12 3.269 3.125A59.769 59.769 0 0 1 21.485 12 59.768 59.768 0 0 1 3.27 20.875L5.999 12Zm0 0h7.5" /></svg>
                </div>
                <h3 className="font-bold text-[16px] text-gray-800 dark:text-gray-100">No buy requests yet</h3>
                <p className="text-[13px] text-gray-500 dark:text-gray-400 mt-1.5 max-w-xs mx-auto">
                  When a buyer requests one of your items with Safe Deal, it will appear here for you to accept or decline.
                </p>
              </div>
            ) : (
              myRequests.map(request => {
                const product = products.find(p => p.id === request.productId) ?? null;
                const expired = isBuyRequestExpired(request);
                const open = isBuyRequestOpen(request);
                const displayStatus = expired && (request.status === 'pending' || request.status === 'approved')
                  ? 'expired'
                  : request.status;
                const badgeLabel = displayStatus === 'approved'
                  ? `Accepted · awaiting buyer payment (${formatBuyRequestTimeLeft(request)})`
                  : displayStatus === 'pending'
                    ? `Awaiting your response · ${formatBuyRequestTimeLeft(request)}`
                    : (BUY_REQUEST_STATUS_LABELS as Record<string, string>)[displayStatus] ?? displayStatus;

                return (
                  <div key={request.id} className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 p-3.5">
                    <div className="flex items-start gap-3">
                      <div className="w-14 h-14 rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800 flex-shrink-0 flex items-center justify-center">
                        {product?.images?.[0]
                          ? <img src={product.images[0]} alt="" className="w-full h-full object-cover" />
                          : <div className="w-full h-full flex items-center justify-center text-gray-300 text-xl">📦</div>}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-bold text-gray-900 dark:text-white text-[13.5px] leading-snug line-clamp-2">
                            {request.productTitle}
                          </p>
                          <p className="font-bold text-[#4338CA] text-[14px] flex-shrink-0">₦ {request.amount.toLocaleString()}</p>
                        </div>
                        <p className="text-[11.5px] text-gray-400 mt-0.5 truncate">
                          {request.buyerName} · {formatOrderDateTime(request.createdAt)}
                        </p>
                        <div className="mt-1.5"><RequestStatusBadge status={displayStatus} label={badgeLabel} /></div>
                      </div>
                    </div>

                    {displayStatus === 'pending' && open && (
                      <div className="mt-3 rounded-lg bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800/40 px-3 py-2.5">
                        <p className="text-[12px] text-amber-800 dark:text-amber-300 leading-relaxed">
                          <b>{request.buyerName}</b> wants to buy this item for <b>₦{request.amount.toLocaleString()}</b>.
                          Accepting reserves the item for this buyer for 24 hours to pay. Other pending requests are closed.
                        </p>
                        <div className="mt-2.5 flex flex-wrap gap-2">
                          <button
                            onClick={() => handleRespond(request, true)}
                            disabled={respondingId === request.id || !onRespondBuyRequest}
                            className="bg-[#4338CA] hover:bg-[#3730A3] text-white text-[12.5px] font-bold px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
                          >
                            {respondingId === request.id ? 'Updating…' : 'Accept request'}
                          </button>
                          <button
                            onClick={() => handleRespond(request, false)}
                            disabled={respondingId === request.id || !onRespondBuyRequest}
                            className="text-[12.5px] font-semibold text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800/60 px-4 py-2 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/10 transition-colors disabled:opacity-50"
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    )}

                    {displayStatus === 'approved' && open && (
                      <div className="mt-3 rounded-lg bg-[#EEF2FF] dark:bg-indigo-900/15 border border-indigo-100 dark:border-indigo-800/40 px-3 py-2.5 text-[12px] text-[#3730A3] dark:text-indigo-300 leading-relaxed">
                        You accepted this request. The buyer has <b>{formatBuyRequestTimeLeft(request)}</b> to pay through Safe Deal.
                        The item is reserved for them until then.
                      </div>
                    )}

                    {displayStatus === 'paid' && (
                      <div className="mt-3 rounded-lg bg-emerald-50 dark:bg-emerald-900/10 border border-emerald-200 dark:border-emerald-800/50 px-3 py-2 text-[12px] text-emerald-700 dark:text-emerald-300">
                        Buyer paid — this is now a Safe Deal order. Manage it in the Orders tab.
                      </div>
                    )}

                    {displayStatus === 'declined' && (
                      <div className="mt-3 rounded-lg bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800/50 px-3 py-2 text-[12px] text-red-600 dark:text-red-400">
                        You declined this request.
                      </div>
                    )}

                    {displayStatus === 'expired' && (
                      <div className="mt-3 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 px-3 py-2 text-[12px] text-gray-500 dark:text-gray-400">
                        {request.status === 'approved'
                          ? 'The buyer did not pay within 24 hours. The item is available again.'
                          : request.status === 'pending'
                            ? 'This request expired before it was answered.'
                            : 'Expired.'}
                      </div>
                    )}

                    {displayStatus === 'cancelled' && (
                      <div className="mt-3 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 px-3 py-2 text-[12px] text-gray-500 dark:text-gray-400">
                        The buyer cancelled this request.
                      </div>
                    )}

                    {displayStatus === 'closed' && (
                      <div className="mt-3 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 px-3 py-2 text-[12px] text-gray-500 dark:text-gray-400">
                        Closed — another request for this item was accepted first.
                      </div>
                    )}

                    <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11.5px] text-gray-500 dark:text-gray-400">
                      <p className="truncate"><span className="text-gray-400">Phone:</span> {request.buyerPhone}</p>
                      <p className="truncate"><span className="text-gray-400">Email:</span> {request.buyerEmail}</p>
                      <p className="sm:col-span-2"><span className="text-gray-400">Delivery:</span> {request.buyerAddress}</p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : (
        <>
        {pendingRequestsCount > 0 && (
          <button
            onClick={() => setView('requests')}
            className="w-full flex items-center justify-between gap-3 bg-amber-50 dark:bg-amber-900/15 border border-amber-200 dark:border-amber-800/50 rounded-xl px-3.5 py-3 text-left hover:bg-amber-100/70 dark:hover:bg-amber-900/25 transition-colors"
          >
            <span className="flex items-center gap-2 text-[12.5px] font-semibold text-amber-900 dark:text-amber-200">
              <span className="w-2 h-2 rounded-full bg-amber-500 flex-shrink-0" />
              You have {pendingRequestsCount} pending buy request{pendingRequestsCount === 1 ? '' : 's'} — Review
            </span>
            <svg className="w-4 h-4 text-amber-700 dark:text-amber-300 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" /></svg>
          </button>
        )}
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
        </>
        )}
      </div>
    </div>
  );
};
