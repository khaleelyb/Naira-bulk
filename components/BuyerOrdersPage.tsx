import React, { useMemo, useState } from 'react';
import { User, Product } from '../types';
import type { Order, BuyRequest } from '../services/dbService';
import { PaymentModal } from './PaymentModal';
import { ORDER_STATUS_STYLES, ORDER_STATUS_LABELS, formatOrderDateTime } from '../utils/orderStatus';
import {
  BUY_REQUEST_STATUS_LABELS,
  BUY_REQUEST_STATUS_STYLES,
  formatBuyRequestTimeLeft,
  isBuyRequestExpired,
  isBuyRequestOpen,
} from '../utils/buyRequest';

type TabKey = 'all' | 'active' | 'completed' | 'disputed' | 'requests';

interface BuyerOrdersPageProps {
  currentUser: User;
  orders: Order[];
  products: Product[];
  users: User[];
  buyRequests?: BuyRequest[];
  initialTab?: TabKey;
  onBack: () => void;
  onUpdateOrderStatus: (orderId: string, status: Order['status']) => void;
  onOpenProduct?: (product: Product) => void;
  onCancelBuyRequest?: (requestId: string) => Promise<{ ok: boolean; error?: string | null }>;
  onPaymentSuccess?: (reference: string) => void;
}

const STEPS = ['Paid', 'Shipped', 'Delivered', 'Completed'];

const stepIndexFor = (status: Order['status']): number => {
  switch (status) {
    case 'success': return 0;
    case 'shipped': return 1;
    case 'delivered': return 2;
    case 'completed': return 3;
    case 'disputed': return 2;
    case 'processing':
    case 'pending': return -1;
    default: return -1;
  }
};

const StatusBadge: React.FC<{ status: string }> = ({ status }) => (
  <span className={`inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-full border ${ORDER_STATUS_STYLES[status] || ORDER_STATUS_STYLES.pending}`}>
    {ORDER_STATUS_LABELS[status] || status}
  </span>
);

const RequestStatusBadge: React.FC<{ status: string; label: string }> = ({ status, label }) => (
  <span className={`inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-full border ${(BUY_REQUEST_STATUS_STYLES as Record<string, string>)[status] || BUY_REQUEST_STATUS_STYLES.pending}`}>
    {label}
  </span>
);

export const BuyerOrdersPage: React.FC<BuyerOrdersPageProps> = ({
  currentUser, orders, products, users, buyRequests = [], initialTab, onBack, onUpdateOrderStatus,
  onOpenProduct, onCancelBuyRequest, onPaymentSuccess,
}) => {
  const [tab, setTab] = useState<TabKey>(initialTab ?? 'all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [payingRequest, setPayingRequest] = useState<BuyRequest | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const myOrders = useMemo(() =>
    orders
      .filter(o => o.buyerId === currentUser.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [orders, currentUser.id]
  );

  const myRequests = useMemo(() =>
    buyRequests
      .filter(r => r.buyerId === currentUser.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [buyRequests, currentUser.id]
  );

  const isActive = (s: Order['status']) => ['pending', 'processing', 'success', 'shipped', 'delivered'].includes(s);

  const counts = useMemo(() => ({
    all: myOrders.length,
    active: myOrders.filter(o => isActive(o.status)).length,
    completed: myOrders.filter(o => o.status === 'completed').length,
    disputed: myOrders.filter(o => o.status === 'disputed').length,
    requests: myRequests.filter(r => isBuyRequestOpen(r)).length,
  }), [myOrders, myRequests]);

  const filtered = useMemo(() => {
    switch (tab) {
      case 'active': return myOrders.filter(o => isActive(o.status));
      case 'completed': return myOrders.filter(o => o.status === 'completed');
      case 'disputed': return myOrders.filter(o => o.status === 'disputed');
      default: return myOrders;
    }
  }, [myOrders, tab]);

  const TABS: { key: TabKey; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'active', label: 'Active' },
    { key: 'completed', label: 'Completed' },
    { key: 'disputed', label: 'Disputed' },
    { key: 'requests', label: 'Requests' },
  ];

  const handleConfirmDelivery = (order: Order) => {
    onUpdateOrderStatus(order.id, 'completed');
    setConfirmingId(null);
  };

  const handleReportProblem = (order: Order) => {
    if (window.confirm('Report a problem with this order?\n\nYour payment will stay on hold while our support team reviews the issue.')) {
      onUpdateOrderStatus(order.id, 'disputed');
    }
  };

  const handleCancelRequest = async (request: BuyRequest) => {
    if (!onCancelBuyRequest) return;
    setCancellingId(request.id);
    await onCancelBuyRequest(request.id);
    setCancellingId(null);
  };

  const payingProduct = payingRequest ? products.find(p => p.id === payingRequest.productId) ?? null : null;

  return (
    <div className="min-h-screen bg-[#F4F2ED] dark:bg-gray-950 pb-6" style={{ fontFamily: "'Plus Jakarta Sans', 'Segoe UI', sans-serif" }}>
      {/* Top bar */}
      <div className="sticky top-0 md:top-12 z-30 bg-white dark:bg-gray-900 border-b border-gray-100 dark:border-gray-800">
        <div className="max-w-3xl mx-auto px-3 sm:px-6 h-12 flex items-center gap-1.5">
          <button
            onClick={onBack}
            aria-label="Back"
            className="w-9 h-9 -ml-1.5 flex items-center justify-center rounded-full text-[#4338CA] hover:bg-indigo-50 dark:hover:bg-gray-800 transition-colors"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={2.3} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" /></svg>
          </button>
          <h1 className="text-[16px] font-bold text-gray-900 dark:text-white">Safe Deal</h1>
          <span className="ml-1.5 inline-flex items-center gap-1 bg-[#EEF2FF] dark:bg-indigo-900/20 text-[#4338CA] text-[10.5px] font-bold px-2 py-0.5 rounded-full">
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" strokeWidth={2.2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" /></svg>
            Buyer protection
          </span>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-3 sm:px-6 pt-3 space-y-3">
        {/* How Safe Deal works */}
        <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 p-4">
          <div className="flex items-start gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-[#EEF2FF] dark:bg-indigo-900/20 flex items-center justify-center flex-shrink-0">
              <svg className="w-5 h-5 text-[#4338CA]" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" /></svg>
            </span>
            <div className="min-w-0">
              <p className="text-[14px] font-bold text-gray-900 dark:text-white">How Safe Deal works</p>
              <p className="text-[12px] text-gray-500 dark:text-gray-400 leading-relaxed mt-1">
                Send a request and the seller has 24 hours to accept. Once accepted, pay within 24 hours — we hold your payment safely until you get your item. After delivery you have <b className="text-gray-700 dark:text-gray-200">24 hours</b> to confirm or report a problem before the seller is paid.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-1.5 mt-3">
            {['Request', 'Pay', 'Confirm item', 'Seller paid'].map((label, i) => (
              <div key={label} className="bg-[#F6F4EF] dark:bg-gray-800/60 rounded-lg py-2 px-1 text-center">
                <span className="mx-auto w-5 h-5 rounded-full bg-[#4338CA] text-white text-[10px] font-bold flex items-center justify-center">{i + 1}</span>
                <p className="text-[10.5px] font-medium text-gray-600 dark:text-gray-300 mt-1 leading-tight">{label}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Tabs */}
        <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 overflow-hidden">
          <div className="flex overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
            {TABS.map(t => {
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  onClick={() => setTab(t.key)}
                  className={`relative flex-1 flex-shrink-0 px-2.5 py-2.5 text-[12px] sm:text-[12.5px] whitespace-nowrap transition-colors ${active ? 'text-[#4338CA] font-bold' : 'text-gray-500 dark:text-gray-400 font-medium hover:text-gray-700'}`}
                >
                  {t.label}
                  {counts[t.key] > 0 && <span className={`ml-1 text-[11px] ${active ? 'text-[#4338CA]' : 'text-gray-400'}`}>({counts[t.key]})</span>}
                  {active && <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-1/2 h-[2.5px] bg-[#4338CA] rounded-t" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Buy requests */}
        {tab === 'requests' ? (
          myRequests.length === 0 ? (
            <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 text-center py-14 px-6">
              <div className="w-14 h-14 mx-auto rounded-full bg-[#EEF2FF] dark:bg-indigo-900/20 flex items-center justify-center mb-3">
                <svg className="w-7 h-7 text-[#4338CA]" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M6 12 3.269 3.125A59.769 59.769 0 0 1 21.485 12 59.768 59.768 0 0 1 3.27 20.875L5.999 12Zm0 0h7.5" /></svg>
              </div>
              <h2 className="text-[16px] font-bold text-gray-800 dark:text-gray-100">No buy requests yet</h2>
              <p className="text-[13px] text-gray-500 dark:text-gray-400 mt-1.5 max-w-xs mx-auto">
                Request an item from its listing page. The seller accepts first, then you pay through Safe Deal.
              </p>
              <button
                onClick={onBack}
                className="mt-4 bg-[#4338CA] hover:bg-[#3730A3] text-white font-bold text-[13px] px-5 py-2.5 rounded-lg transition-colors"
              >
                Browse listings
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {myRequests.map(request => {
                const product = products.find(p => p.id === request.productId) ?? null;
                const seller = users.find(u => u.id === request.sellerId) ?? null;
                const expired = isBuyRequestExpired(request);
                const open = isBuyRequestOpen(request);
                const displayStatus = expired && (request.status === 'pending' || request.status === 'approved')
                  ? 'expired'
                  : request.status;
                const badgeLabel = displayStatus === 'approved'
                  ? `Accepted · pay within ${formatBuyRequestTimeLeft(request)}`
                  : displayStatus === 'pending'
                    ? `Awaiting seller · ${formatBuyRequestTimeLeft(request)}`
                    : (BUY_REQUEST_STATUS_LABELS as Record<string, string>)[displayStatus] ?? displayStatus;

                return (
                  <div key={request.id} className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 overflow-hidden">
                    <div className="p-3.5">
                      <div className="flex items-start gap-3">
                        <button
                          onClick={() => product && onOpenProduct?.(product)}
                          className="w-14 h-14 rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800 flex-shrink-0"
                        >
                          {product?.images?.[0]
                            ? <img src={product.images[0]} alt="" className="w-full h-full object-cover" />
                            : <div className="w-full h-full flex items-center justify-center text-gray-300 text-xl">📦</div>}
                        </button>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-[13.5px] font-bold text-gray-900 dark:text-white leading-snug line-clamp-2">{request.productTitle}</p>
                            <p className="text-[14px] font-bold text-[#4338CA] flex-shrink-0">₦ {request.amount.toLocaleString()}</p>
                          </div>
                          <p className="text-[11.5px] text-gray-500 dark:text-gray-400 mt-0.5 truncate">
                            {seller ? `Seller: ${seller.name}` : 'Seller'} · {formatOrderDateTime(request.createdAt)}
                          </p>
                          <div className="mt-1.5"><RequestStatusBadge status={displayStatus} label={badgeLabel} /></div>
                        </div>
                      </div>

                      {displayStatus === 'pending' && open && (
                        <div className="mt-3 rounded-lg bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800/40 px-3 py-2.5">
                          <p className="text-[12px] text-amber-800 dark:text-amber-300 leading-relaxed">
                            Waiting for the seller to accept. They have <b>{formatBuyRequestTimeLeft(request)}</b>. You won't be charged until they accept.
                          </p>
                          {onCancelBuyRequest && (
                            <button
                              onClick={() => handleCancelRequest(request)}
                              disabled={cancellingId === request.id}
                              className="mt-2 text-[12px] font-semibold text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 px-3 py-1.5 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/20 transition-colors disabled:opacity-50"
                            >
                              {cancellingId === request.id ? 'Cancelling…' : 'Cancel request'}
                            </button>
                          )}
                        </div>
                      )}

                      {displayStatus === 'approved' && open && (
                        <div className="mt-3 rounded-lg bg-[#EEF2FF] dark:bg-indigo-900/15 border border-indigo-100 dark:border-indigo-800/40 px-3 py-2.5">
                          <p className="text-[12px] text-[#3730A3] dark:text-indigo-300 leading-relaxed">
                            <b>Seller accepted your request!</b> Pay within <b>{formatBuyRequestTimeLeft(request)}</b>. The item is reserved for you until then.
                          </p>
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            <button
                              onClick={() => setPayingRequest(request)}
                              disabled={!product}
                              className="bg-[#4338CA] hover:bg-[#3730A3] text-white text-[12.5px] font-bold px-4 py-2 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              {product ? `Pay ₦${request.amount.toLocaleString()} now` : 'Listing unavailable'}
                            </button>
                            {onCancelBuyRequest && (
                              <button
                                onClick={() => handleCancelRequest(request)}
                                disabled={cancellingId === request.id}
                                className="text-[12px] font-semibold text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 px-3 py-2 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors disabled:opacity-50"
                              >
                                {cancellingId === request.id ? 'Cancelling…' : 'Cancel request'}
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {displayStatus === 'declined' && (
                        <div className="mt-3 rounded-lg bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800/50 px-3 py-2 text-[12px] text-red-600 dark:text-red-400">
                          The seller declined this request. You can send a new request from the listing.
                        </div>
                      )}

                      {displayStatus === 'expired' && (
                        <div className="mt-3 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 px-3 py-2 text-[12px] text-gray-500 dark:text-gray-400">
                          {request.status === 'approved'
                            ? 'The payment window for this accepted request expired. You can send a new request from the listing.'
                            : 'The seller did not respond in time, so this request expired. You can send a new request from the listing.'}
                        </div>
                      )}

                      {displayStatus === 'cancelled' && (
                        <div className="mt-3 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 px-3 py-2 text-[12px] text-gray-500 dark:text-gray-400">
                          You cancelled this request.
                        </div>
                      )}

                      {displayStatus === 'closed' && (
                        <div className="mt-3 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 px-3 py-2 text-[12px] text-gray-500 dark:text-gray-400">
                          This request was closed because another request for the item was accepted first.
                        </div>
                      )}

                      {displayStatus === 'paid' && (
                        <div className="mt-3 rounded-lg bg-emerald-50 dark:bg-emerald-900/10 border border-emerald-200 dark:border-emerald-800/50 px-3 py-2 text-[12px] text-emerald-700 dark:text-emerald-300">
                          Paid — this request became your Safe Deal order. Track it in the All tab.
                        </div>
                      )}

                      {request.buyerAddress && (
                        <p className="mt-2.5 text-[11px] text-gray-400 dark:text-gray-500">
                          Delivery: {request.buyerAddress}
                        </p>
                      )}

                      <div className="mt-2.5 flex items-center justify-between">
                        {product && onOpenProduct ? (
                          <button
                            onClick={() => onOpenProduct(product)}
                            className="text-[12px] font-semibold text-[#4338CA] hover:underline"
                          >
                            View listing
                          </button>
                        ) : <span />}
                        <span className="text-[11px] text-gray-400 dark:text-gray-500 font-mono">
                          Ref: {request.id.slice(0, 8).toUpperCase()}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          /* Orders */
          filtered.length === 0 ? (
            <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 text-center py-14 px-6">
              <div className="w-14 h-14 mx-auto rounded-full bg-[#EEF2FF] dark:bg-indigo-900/20 flex items-center justify-center mb-3">
                <svg className="w-7 h-7 text-[#4338CA]" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 0 0-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.875-7.16a60.077 60.077 0 0 0-16.836-1.84M7.5 14.25 5.106 5.272M6 20.25a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Zm12.75 0a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z" /></svg>
              </div>
              <h2 className="text-[16px] font-bold text-gray-800 dark:text-gray-100">
                {tab === 'all' ? 'No Safe Deal orders yet' : `No ${tab} orders`}
              </h2>
              <p className="text-[13px] text-gray-500 dark:text-gray-400 mt-1.5 max-w-xs mx-auto">
                {tab === 'all'
                  ? 'When you buy an item with Safe Deal, your protected orders will appear here.'
                  : 'Orders in this stage will show up here.'}
              </p>
              {tab === 'all' && (
                <button
                  onClick={onBack}
                  className="mt-4 bg-[#4338CA] hover:bg-[#3730A3] text-white font-bold text-[13px] px-5 py-2.5 rounded-lg transition-colors"
                >
                  Browse listings
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {filtered.map(order => {
                const product = products.find(p => p.id === order.productId) || null;
                const seller = users.find(u => u.id === order.sellerId) || null;
                const stepIdx = stepIndexFor(order.status);
                const isExpanded = expandedId === order.id;

                return (
                  <div key={order.id} className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 overflow-hidden">
                    <div className="p-3.5">
                      {/* Product row */}
                      <div className="flex items-start gap-3">
                        <button
                          onClick={() => product && onOpenProduct?.(product)}
                          className="w-14 h-14 rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800 flex-shrink-0"
                        >
                          {product?.images?.[0]
                            ? <img src={product.images[0]} alt="" className="w-full h-full object-cover" />
                            : <div className="w-full h-full flex items-center justify-center text-gray-300 text-xl">📦</div>}
                        </button>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-[13.5px] font-bold text-gray-900 dark:text-white leading-snug line-clamp-2">{order.productTitle}</p>
                            <p className="text-[14px] font-bold text-[#4338CA] flex-shrink-0">₦ {order.amount.toLocaleString()}</p>
                          </div>
                          <p className="text-[11.5px] text-gray-500 dark:text-gray-400 mt-0.5 truncate">
                            {seller ? `Seller: ${seller.name}` : 'Seller'} · {formatOrderDateTime(order.createdAt)}
                          </p>
                          <div className="mt-1.5"><StatusBadge status={order.status} /></div>
                        </div>
                      </div>

                      {/* Progress timeline */}
                      {stepIdx >= 0 && order.status !== 'disputed' && (
                        <div className="flex items-start gap-1 mt-3.5">
                          {STEPS.map((label, i) => {
                            const done = stepIdx >= i;
                            const current = stepIdx === i;
                            return (
                              <React.Fragment key={label}>
                                <div className="flex flex-col items-center gap-1">
                                  <div className={`w-5 h-5 rounded-full flex items-center justify-center ${
                                    done ? (current && order.status !== 'completed' ? 'bg-[#4338CA] ring-4 ring-indigo-100 dark:ring-indigo-900/40' : 'bg-[#4338CA]') : 'bg-gray-200 dark:bg-gray-700'
                                  }`}>
                                    {done && (
                                      <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" strokeWidth={3} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
                                    )}
                                  </div>
                                  <span className={`text-[10px] leading-tight ${done ? 'text-gray-700 dark:text-gray-200 font-semibold' : 'text-gray-400 dark:text-gray-600'}`}>{label}</span>
                                </div>
                                {i < STEPS.length - 1 && (
                                  <div className={`flex-1 h-[2px] mt-2.5 rounded-full ${stepIdx > i ? 'bg-[#4338CA]' : 'bg-gray-200 dark:bg-gray-700'}`} />
                                )}
                              </React.Fragment>
                            );
                          })}
                        </div>
                      )}

                      {/* Status guidance / actions */}
                      {order.status === 'delivered' && (
                        <div className="mt-3 rounded-lg bg-[#FFF8EC] dark:bg-amber-900/10 border border-amber-100 dark:border-amber-800/40 px-3 py-2.5">
                          <p className="text-[12px] text-amber-800 dark:text-amber-300 leading-relaxed">
                            The seller marked this item as delivered. Inspect it and confirm — or report a problem. After <b>24 hours</b> payment is released automatically.
                          </p>
                          {confirmingId === order.id ? (
                            <div className="mt-2.5 flex flex-wrap items-center gap-2">
                              <span className="text-[12px] font-semibold text-gray-800 dark:text-gray-200">Release payment to the seller?</span>
                              <button
                                onClick={() => handleConfirmDelivery(order)}
                                className="text-[12px] font-bold bg-[#4338CA] hover:bg-[#3730A3] text-white px-3 py-1.5 rounded-lg transition-colors"
                              >
                                Yes, confirm
                              </button>
                              <button
                                onClick={() => setConfirmingId(null)}
                                className="text-[12px] font-semibold text-gray-600 dark:text-gray-300 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="mt-2.5 grid grid-cols-2 gap-2">
                              <button
                                onClick={() => setConfirmingId(order.id)}
                                className="h-9 flex items-center justify-center gap-1.5 bg-[#4338CA] hover:bg-[#3730A3] text-white text-[12.5px] font-bold rounded-lg transition-colors"
                              >
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2.4} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
                                Confirm delivery
                              </button>
                              <button
                                onClick={() => handleReportProblem(order)}
                                className="h-9 flex items-center justify-center gap-1.5 border border-red-200 dark:border-red-800/60 text-red-600 dark:text-red-400 text-[12.5px] font-semibold rounded-lg hover:bg-red-50 dark:hover:bg-red-900/10 transition-colors"
                              >
                                There is a problem
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {order.status === 'success' && (
                        <div className="mt-3 rounded-lg bg-[#F5F7FF] dark:bg-indigo-900/10 border border-indigo-100 dark:border-indigo-800/40 px-3 py-2">
                          <p className="text-[12px] text-gray-600 dark:text-gray-300 leading-snug">
                            Payment is held in Safe Deal. Waiting for the seller to ship your item. Need to cancel? Report a problem once it's delivered, or contact support.
                          </p>
                        </div>
                      )}

                      {order.status === 'shipped' && (
                        <div className="mt-3 rounded-lg bg-[#F3F0FF] dark:bg-purple-900/10 border border-purple-100 dark:border-purple-800/40 px-3 py-2 text-[12px] text-purple-800 dark:text-purple-300">
                          Your item is on the way. You'll be able to confirm delivery once the seller marks it delivered.
                        </div>
                      )}

                      {order.status === 'completed' && (
                        <div className="mt-3 rounded-lg bg-[#EEF2FF] dark:bg-indigo-900/15 border border-indigo-100 dark:border-indigo-800/40 px-3 py-2 text-[12px] text-[#3730A3] dark:text-indigo-300 font-medium">
                          ✓ Delivery confirmed — this order is complete. Thanks for using Safe Deal.
                        </div>
                      )}

                      {order.status === 'disputed' && (
                        <div className="mt-3 rounded-lg bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800/50 px-3 py-2.5">
                          <p className="text-[12px] text-amber-800 dark:text-amber-300 leading-relaxed">
                            <b>Payment on hold.</b> Our support team is reviewing your report and will contact you. The seller won't be paid while this is open.
                          </p>
                        </div>
                      )}

                      {order.status === 'cancelled' && (
                        <div className="mt-3 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 px-3 py-2 text-[12px] text-gray-500 dark:text-gray-400">
                          This order was cancelled. If you were charged, contact support to arrange your refund.
                        </div>
                      )}

                      {(order.status === 'pending' || order.status === 'processing') && (
                        <div className="mt-3 rounded-lg bg-yellow-50 dark:bg-yellow-900/10 border border-yellow-200 dark:border-yellow-800/50 px-3 py-2 text-[12px] text-yellow-700 dark:text-yellow-400">
                          ⏳ Awaiting payment confirmation. Your order will move to Safe Deal once payment is verified.
                        </div>
                      )}

                      {order.status === 'failed' && (
                        <div className="mt-3 rounded-lg bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800/50 px-3 py-2 text-[12px] text-red-600 dark:text-red-400">
                          Payment failed — you were not charged. Please try again from the listing.
                        </div>
                      )}

                      {/* Details toggle */}
                      <div className="mt-2.5 flex items-center justify-between">
                        {product && onOpenProduct ? (
                          <button
                            onClick={() => onOpenProduct(product)}
                            className="text-[12px] font-semibold text-[#4338CA] hover:underline"
                          >
                            View listing
                          </button>
                        ) : <span />}
                        <button
                          onClick={() => setExpandedId(isExpanded ? null : order.id)}
                          className="text-[11.5px] font-semibold text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 px-2 py-1 rounded-lg border border-gray-200 dark:border-gray-700 transition-colors"
                        >
                          {isExpanded ? 'Hide details' : 'View details'}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="bg-gray-50 dark:bg-gray-800/50 px-3.5 py-3 border-t border-gray-100 dark:border-gray-800 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11.5px]">
                        {order.buyerAddress && (
                          <div className="sm:col-span-2">
                            <p className="text-gray-400 font-semibold uppercase tracking-wide text-[10px] mb-0.5">Delivery address</p>
                            <p className="text-gray-700 dark:text-gray-300">{order.buyerAddress}</p>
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
                        <div>
                          <p className="text-gray-400 font-semibold uppercase tracking-wide text-[10px] mb-0.5">Last update</p>
                          <p className="text-gray-600 dark:text-gray-300">{formatOrderDateTime(order.updatedAt)}</p>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>

      {/* Pay an approved buy request */}
      {payingRequest && payingProduct && (
        <PaymentModal
          isOpen={true}
          onClose={() => setPayingRequest(null)}
          product={payingProduct}
          currentUser={currentUser}
          mode="pay"
          buyRequest={payingRequest}
          onPaymentSuccess={(reference) => {
            setPayingRequest(null);
            onPaymentSuccess?.(reference);
          }}
        />
      )}
    </div>
  );
};
