import React, { useState, useEffect, useMemo } from 'react';
import { Product, User } from '../types';
import { Icon } from './Icon';
import { PaymentModal, type BuyRequestDetails } from './PaymentModal';
import { ShareButtons } from './ShareButtons';
import { openTelegramLink } from '../services/telegram';
import { buildProductUrl, productShareText } from '../utils/share';
import {
  formatListingExpiryDate,
  getListingCountdownText,
  getListingLifecycleState,
  getListingStatusText,
  isListingExpiringSoon,
} from '../utils/listingLifecycle';
import type { BuyRequest, Order } from '../services/dbService';
import {
  ACTIVE_ORDER_STATUSES,
  BUY_REQUEST_STATUS_LABELS,
  formatBuyRequestTimeLeft,
  hasActiveOrderForProduct,
  isBuyRequestExpired,
  isBuyRequestOpen,
} from '../utils/buyRequest';

const VerifiedBadge = ({ className = 'w-4 h-4' }: { className?: string }) => (
  <svg className={`${className} text-blue-500 flex-shrink-0`} viewBox="0 0 24 24" fill="currentColor" title="Verified">
    <path fillRule="evenodd" d="M8.603 3.799A4.49 4.49 0 0 1 12 2.25c1.357 0 2.573.6 3.397 1.549a4.49 4.49 0 0 1 3.498 1.307 4.491 4.491 0 0 1 1.307 3.497A4.49 4.49 0 0 1 21.75 12a4.49 4.49 0 0 1-1.549 3.397 4.491 4.491 0 0 1-1.307 3.497 4.491 4.491 0 0 1-3.497 1.307A4.49 4.49 0 0 1 12 21.75a4.49 4.49 0 0 1-3.397-1.549 4.491 4.491 0 0 1-3.497-1.307 4.491 4.491 0 0 1-1.307-3.497A4.49 4.49 0 0 1 2.25 12a4.49 4.49 0 0 1 1.549-3.397 4.491 4.491 0 0 1 1.307-3.497 4.49 4.49 0 0 1 3.497-1.307Zm7.007 6.387a.75.75 0 1 0-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.094l3.75-5.25Z" clipRule="evenodd" />
  </svg>
);

const isActiveBoosted = (u: User | null | undefined) =>
  !!u && !!u.isBoosted && (!u.boostedUntil || new Date(u.boostedUntil) > new Date());

const SAFETY_TIPS = [
  'Avoid paying in advance, even for delivery',
  "Meet with the seller at a safe public place",
  "Inspect the item to make sure it's what you really want",
  "Only pay if you're satisfied",
];

interface ProductDetailPageProps {
  product: Product;
  seller: User | null;
  currentUser: User | null;
  onClose: () => void;
  onMessageSeller: (product: Product) => void;
  onLoginClick: () => void;
  isSaved: boolean;
  onToggleSave: () => void;
  onPaymentSuccess?: (reference: string) => void;
  onSaveBuyerDetails?: (email: string, address: string, phone: string, name: string) => void;
  onViewOrders?: () => void;
  /** All Safe Deal buy requests visible to the current user (buyer or seller). */
  buyRequests?: BuyRequest[];
  /** Orders visible to the current user, used to show reserved/sold listings. */
  orders?: Order[];
  onCreateBuyRequest?: (
    product: Product,
    details: BuyRequestDetails
  ) => Promise<{ request: BuyRequest | null; error: string | null }>;
  onCancelBuyRequest?: (requestId: string) => Promise<{ ok: boolean; error?: string | null }>;
  /** Opens the seller's storefront */
  onVisitStore?: (seller: User) => void;
  sellerProductCount?: number;
}

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({
  product,
  seller,
  currentUser,
  onClose,
  onMessageSeller,
  onLoginClick,
  isSaved,
  onToggleSave,
  onPaymentSuccess,
  onSaveBuyerDetails,
  onViewOrders,
  buyRequests = [],
  orders = [],
  onCreateBuyRequest,
  onCancelBuyRequest,
  onVisitStore,
  sellerProductCount = 0,
}) => {
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [payRequest, setPayRequest] = useState<BuyRequest | null>(null);
  const [descExpanded, setDescExpanded] = useState(false);
  const [reported, setReported] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Keep expiry/status notices accurate while the detail page stays open.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Reset local UI when switching between products
  useEffect(() => {
    setSelectedImageIndex(0);
    setIsLightboxOpen(false);
    setIsPaymentModalOpen(false);
    setPayRequest(null);
    setDescExpanded(false);
    setReported(false);
  }, [product.id]);

  const images = product.images && product.images.length > 0 ? product.images : [];

  // Only admins can see phone number, WhatsApp, and Call buttons
  const isAdmin = currentUser?.isAdmin === true;
  const rawPhone = seller?.phone?.trim() ?? '';
  const dialPhone = rawPhone.replace(/[\s\-()]/g, '');
  const waPhone = dialPhone.startsWith('+') ? dialPhone.slice(1) : dialPhone;
  const hasPhone = isAdmin && dialPhone.length >= 7;
  const rawTelegramUsername = seller?.telegramUsername?.trim().replace(/^@/, '') ?? '';
  const telegramUsername = /^[A-Za-z0-9_]{5,32}$/.test(rawTelegramUsername) ? rawTelegramUsername : '';
  const hasTelegram = telegramUsername.length > 0;
  const telegramMessage = encodeURIComponent(`Hi, I'm interested in your "${product.title}" listed on NairaBulk. Is it still available?`);
  const telegramChatUrl = `https://t.me/${telegramUsername}?text=${telegramMessage}`;

  const isOwnListing = currentUser?.id === product.sellerId;
  const boosted = isActiveBoosted(seller);
  const lifecycleState = getListingLifecycleState(product, now);
  const listingStatusText = getListingStatusText(lifecycleState);
  const listingUnavailable = lifecycleState.unavailable;
  const listingExpiryDate = formatListingExpiryDate(product.expiresAt);
  const listingCountdown = getListingCountdownText(product, now);
  const listingExpiringSoon = isListingExpiringSoon(product, now);

  const statusBanner = lifecycleState.expired
    ? {
        tone: 'amber',
        title: 'This listing is no longer available',
        body: isOwnListing
          ? `It expired${listingExpiryDate ? ` on ${listingExpiryDate}` : ''}. Go to Profile → My Listings and tap “Still available” to renew it for 14 more days.`
          : `It expired${listingExpiryDate ? ` on ${listingExpiryDate}` : ''}. The seller can renew it with “Still available”, or you can message them to check.`,
      }
    : lifecycleState.status === 'sold'
      ? {
          tone: 'rose',
          title: 'This item has been sold',
          body: isOwnListing
            ? 'You marked this listing as sold. Tap “Still available” in My Listings if it is available again.'
            : 'The seller marked this item as sold, so it is no longer available to request.',
        }
      : lifecycleState.status === 'unavailable'
        ? {
            tone: 'gray',
            title: 'This listing is unavailable',
            body: isOwnListing
              ? 'You marked this listing as unavailable. Tap “Still available” in My Listings to relist it.'
              : 'The seller marked this item as unavailable. It is hidden from buyers for now.',
          }
        : listingExpiringSoon
          ? {
              tone: 'amber',
              title: `Expiring soon — ${listingCountdown.toLowerCase()}${listingExpiryDate ? ` (${listingExpiryDate})` : ''}`,
              body: isOwnListing
                ? 'Listings expire 14 days after they are posted or renewed. Tap “Still available” in My Listings to renew it.'
                : 'This listing will disappear automatically when it expires. Message the seller if you are still interested.',
            }
          : null;

  const bannerToneClass = statusBanner?.tone === 'rose'
    ? 'bg-rose-50 dark:bg-rose-900/15 border-rose-200 dark:border-rose-800/50 text-rose-800 dark:text-rose-200'
    : statusBanner?.tone === 'gray'
      ? 'bg-gray-100 dark:bg-gray-800/70 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200'
      : 'bg-amber-50 dark:bg-amber-900/15 border-amber-200 dark:border-amber-800/50 text-amber-900 dark:text-amber-200';

  // Turn "Label: value" lines from the description into spec chips
  const specPairs = useMemo(() => {
    const pairs: { label: string; value: string }[] = [];
    for (const line of (product.description || '').split('\n')) {
      const m = line.match(/^\s*([A-Za-z][A-Za-z0-9 /&_-]{1,28}):\s*(.+)$/);
      if (m) {
        const value = m[2].trim();
        if (value && !pairs.some(p => p.label.toLowerCase() === m[1].trim().toLowerCase())) {
          pairs.push({ label: m[1].trim(), value });
        }
      }
      if (pairs.length >= 9) break;
    }
    return pairs;
  }, [product.description]);

  const whatsappMessage = encodeURIComponent(
    `Hi, I'm interested in your "${product.title}" listed on NairaBulk. Is it still available?`
  );

  const handleRequestBuy = () => {
    if (!currentUser) { onLoginClick(); return; }
    if (isOwnListing || listingUnavailable) return;
    setPayRequest(null);
    setIsPaymentModalOpen(true);
  };

  const handleOpenApprovedPayment = (request: BuyRequest) => {
    setPayRequest(request);
    setIsPaymentModalOpen(true);
  };

  const handleCancelRequest = async (requestId: string) => {
    if (!onCancelBuyRequest) return;
    await onCancelBuyRequest(requestId);
  };

  const myRequests = currentUser
    ? buyRequests
        .filter(r => r.buyerId === currentUser.id && r.productId === product.id)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    : [];
  const myOpenRequest = myRequests.find(r => isBuyRequestOpen(r));
  const myApprovedRequest = myOpenRequest?.status === 'approved' ? myOpenRequest : null;
  const myPendingRequest = myOpenRequest?.status === 'pending' ? myOpenRequest : null;
  const lastClosedRequest = myRequests.find(r => !isBuyRequestOpen(r));
  const lastClosedLabel = lastClosedRequest
    ? (isBuyRequestExpired(lastClosedRequest) && (lastClosedRequest.status === 'pending' || lastClosedRequest.status === 'approved'))
      ? 'expired'
      : (BUY_REQUEST_STATUS_LABELS[lastClosedRequest.status] ?? lastClosedRequest.status).toLowerCase()
    : '';
  const myActiveOrder = currentUser
    ? orders.some(o => o.productId === product.id && o.buyerId === currentUser.id && ACTIVE_ORDER_STATUSES.includes(o.status))
    : false;
  const reservedByOther = buyRequests.some(
    r => r.productId === product.id && r.status === 'approved' && isBuyRequestOpen(r)
  );
  const inSafeDealOrder = hasActiveOrderForProduct(orders, product.id);
  const itemUnavailable = !myApprovedRequest && !myActiveOrder && (reservedByOther || inSafeDealOrder);

  useEffect(() => {
    if (!listingUnavailable) return;
    setIsPaymentModalOpen(false);
    setPayRequest(null);
  }, [listingUnavailable]);

  const handleReport = () => {
    if (reported) return;
    setReported(true);
  };

  const longDescription = (product.description || '').length > 260 || (product.description || '').split('\n').length > 7;

  return (
    <div className="min-h-screen bg-[#F4F2ED] dark:bg-gray-950 pb-8" style={{ fontFamily: "'Plus Jakarta Sans', 'Segoe UI', sans-serif" }}>

      {/* ── Top bar: back / save / language ── */}
      <div className="sticky top-0 md:top-12 z-30 bg-white dark:bg-gray-900 border-b border-gray-100 dark:border-gray-800">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 h-12 flex items-center gap-2">
          <button
            onClick={onClose}
            aria-label="Back"
            className="w-9 h-9 -ml-1.5 flex items-center justify-center rounded-full text-[#4338CA] hover:bg-indigo-50 dark:hover:bg-gray-800 transition-colors"
          >
            <svg fill="none" viewBox="0 0 24 24" strokeWidth={2.3} stroke="currentColor" className="w-5 h-5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
            </svg>
          </button>
          <button onClick={onClose} className="text-[15px] font-semibold text-gray-800 dark:text-gray-100 hover:text-[#4338CA] transition-colors">
            Home
          </button>
          <div className="flex-1" />
          <button onClick={onToggleSave} aria-label={isSaved ? 'Remove from saved' : 'Save listing'} className="w-9 h-9 flex items-center justify-center rounded-full text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
            <svg className="w-[19px] h-[19px]" viewBox="0 0 24 24" fill={isSaved ? '#4338CA' : 'none'} stroke={isSaved ? '#4338CA' : 'currentColor'} strokeWidth={1.9}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M17.593 3.322c1.1.128 1.907 1.077 1.907 2.185V21L12 17.25 4.5 21V5.507c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0 1 11.186 0Z" />
            </svg>
          </button>
          <span className="hidden sm:flex items-center gap-1 text-xs font-medium text-gray-500 dark:text-gray-400 pl-1">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9.004 9.004 0 0 0 8.716-6.747M12 21a9.004 9.004 0 0 1-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 0 1 7.843 4.582M12 3a8.997 8.997 0 0 0-7.843 4.582m15.686 0A11.953 11.953 0 0 1 12 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0 1 21 12c0 .778-.099 1.533-.284 2.253m-18.432 0A8.959 8.959 0 0 1 3 12c0-.778.099-1.533.284-2.253" /></svg>
            EN
          </span>
        </div>
      </div>

      <div className="max-w-5xl mx-auto sm:px-6 sm:pt-4">
        {statusBanner && (
          <div role="status" className={`mx-3 sm:mx-0 mt-3 sm:mt-0 mb-2.5 sm:mb-4 rounded-xl border px-3.5 py-3 ${bannerToneClass}`}>
            <p className="text-[13px] font-bold leading-snug">{statusBanner.title}</p>
            <p className="mt-0.5 text-[12px] leading-relaxed opacity-90">{statusBanner.body}</p>
          </div>
        )}

        {/* ── IMAGE ── */}
        <div className="relative bg-white dark:bg-gray-900 overflow-hidden sm:rounded-xl border-b sm:border border-gray-100 dark:border-gray-800">
          <div
            className="relative cursor-zoom-in bg-gray-100 dark:bg-gray-800 overflow-hidden h-[320px] sm:h-[440px]"
            onClick={() => images.length > 0 && setIsLightboxOpen(true)}
          >
            {images.length > 0 ? (
              <img
                src={images[selectedImageIndex]}
                alt={product.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-gray-300 dark:text-gray-600">
                <svg className="w-16 h-16" fill="none" viewBox="0 0 24 24" strokeWidth={1} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="m2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H3.75A1.5 1.5 0 0 0 2.25 6v12a1.5 1.5 0 0 0 1.5 1.5Zm10.5-11.25h.008v.008h-.008V8.25Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z" />
                </svg>
              </div>
            )}

            {/* Badge overlay */}
            {(boosted || seller?.isAdmin) && (
              <span className={`absolute top-2.5 left-2.5 text-[10px] font-extrabold px-2.5 py-1 rounded-full uppercase tracking-wider shadow-sm ${boosted ? 'bg-[#F59E0B] text-[#0F172A]' : 'bg-[#0F172A] text-white'}`}>
                {boosted ? 'Featured' : 'Official'}
              </span>
            )}

            {/* Category chip */}
            <span className="absolute bottom-2.5 left-2.5 bg-black/55 backdrop-blur-sm text-white text-[11px] font-medium px-2.5 py-1 rounded-full">
              {product.category}
            </span>

            {/* Image counter */}
            {images.length > 1 && (
              <span className="absolute bottom-2.5 right-2.5 bg-black/55 text-white text-[11px] font-medium px-2.5 py-1 rounded-full">
                {selectedImageIndex + 1} / {images.length}
              </span>
            )}

            {/* Prev / Next arrows */}
            {images.length > 1 && (
              <>
                <button
                  aria-label="Previous photo"
                  onClick={e => { e.stopPropagation(); setSelectedImageIndex(i => (i === 0 ? images.length - 1 : i - 1)); }}
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 text-gray-700 shadow flex items-center justify-center hover:bg-white"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" /></svg>
                </button>
                <button
                  aria-label="Next photo"
                  onClick={e => { e.stopPropagation(); setSelectedImageIndex(i => (i === images.length - 1 ? 0 : i + 1)); }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 text-gray-700 shadow flex items-center justify-center hover:bg-white"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" /></svg>
                </button>
              </>
            )}
          </div>

          {images.length > 1 && (
            <div className="flex gap-2 p-3 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
              {images.map((img, idx) => (
                <button
                  key={idx}
                  onClick={() => setSelectedImageIndex(idx)}
                  className={`flex-shrink-0 w-14 h-14 rounded-lg overflow-hidden border-2 transition-all ${
                    selectedImageIndex === idx ? 'border-[#4338CA]' : 'border-transparent opacity-60 hover:opacity-100'
                  }`}
                >
                  <img src={img} alt={`View ${idx + 1}`} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 sm:gap-4 mt-2 sm:mt-4">
          {/* ── LEFT COLUMN ── */}
          <div className="md:col-span-2 space-y-2.5 sm:space-y-4">

            {/* Main info card */}
            <div className="bg-white dark:bg-gray-900 sm:rounded-xl px-4 py-3.5 border-b sm:border border-gray-100 dark:border-gray-800">
              <div className="flex items-center justify-between gap-2 text-xs text-gray-500 dark:text-gray-400">
                <span className="flex items-center gap-1 truncate">
                  <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z" />
                  </svg>
                  {product.location}{product.date ? `, ${product.date}` : ''}
                </span>
                {boosted && (
                  <span className="flex-shrink-0 bg-[#FFF4E4] text-[#C77700] text-[11px] font-semibold px-2 py-0.5 rounded">Promoted</span>
                )}
              </div>

              <h1 className="mt-2 text-[19px] sm:text-2xl font-bold text-gray-900 dark:text-white leading-snug">
                {product.title}
              </h1>

              <div className="mt-2.5 flex items-baseline gap-2 flex-wrap">
                <p className="text-[22px] sm:text-[26px] font-extrabold text-[#4338CA] leading-none">
                  ₦ {product.price.toLocaleString()}
                </p>
                <span className="text-xs text-gray-400 dark:text-gray-500">Negotiable</span>
              </div>

              {/* Primary pair of actions */}
              {!isOwnListing ? (
                <>
                  <div className="mt-4 grid grid-cols-2 gap-2.5">
                    <button
                      onClick={() => onMessageSeller(product)}
                      className="h-11 flex items-center justify-center gap-1.5 rounded-lg border border-[#4338CA] bg-white dark:bg-gray-900 text-[#4338CA] font-semibold text-sm hover:bg-indigo-50 dark:hover:bg-indigo-900/20 transition-colors"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.76c0 1.6 1.123 2.994 2.707 3.227 1.087.16 2.185.283 3.293.369V21l4.076-4.076a1.526 1.526 0 0 1 1.037-.443 48.282 48.282 0 0 0 5.68-.494c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z" />
                      </svg>
                      Message seller
                    </button>
                    {myActiveOrder ? (
                      <button
                        onClick={() => onViewOrders?.()}
                        className="h-11 flex items-center justify-center gap-1.5 rounded-lg bg-[#4338CA] hover:bg-[#3730A3] active:bg-[#312E81] text-white font-bold text-sm transition-colors shadow-sm shadow-indigo-200 dark:shadow-none"
                      >
                        View Safe Deal
                      </button>
                    ) : listingUnavailable ? (
                      <button
                        type="button"
                        disabled
                        className="h-11 flex items-center justify-center gap-1.5 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 font-semibold text-sm cursor-not-allowed"
                      >
                        {lifecycleState.status === 'sold' ? 'Sold' : lifecycleState.expired ? 'Listing expired' : 'Unavailable'}
                      </button>
                    ) : myApprovedRequest ? (
                      <button
                        onClick={() => handleOpenApprovedPayment(myApprovedRequest)}
                        className="h-11 flex items-center justify-center gap-1.5 rounded-lg bg-[#4338CA] hover:bg-[#3730A3] active:bg-[#312E81] text-white font-bold text-sm transition-colors shadow-sm shadow-indigo-200 dark:shadow-none"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
                        </svg>
                        Pay ₦{myApprovedRequest.amount.toLocaleString()} now
                      </button>
                    ) : myPendingRequest ? (
                      <button
                        type="button"
                        disabled
                        className="h-11 flex items-center justify-center gap-1.5 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/50 text-amber-700 dark:text-amber-300 font-semibold text-sm cursor-default"
                      >
                        Request pending
                      </button>
                    ) : itemUnavailable ? (
                      <button
                        type="button"
                        disabled
                        className="h-11 flex items-center justify-center gap-1.5 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 font-semibold text-sm cursor-default"
                      >
                        Reserved
                      </button>
                    ) : (
                      <button
                        onClick={handleRequestBuy}
                        className="h-11 flex items-center justify-center gap-1.5 rounded-lg bg-[#4338CA] hover:bg-[#3730A3] active:bg-[#312E81] text-white font-bold text-sm transition-colors shadow-sm shadow-indigo-200 dark:shadow-none"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" />
                        </svg>
                        Request to buy
                      </button>
                    )}
                  </div>

                  {/* Request / reservation status */}
                  {myApprovedRequest && !listingUnavailable && (
                    <div className="mt-2.5 rounded-lg bg-[#EEF2FF] dark:bg-indigo-900/15 border border-indigo-100 dark:border-indigo-800/40 px-3 py-2.5">
                      <p className="text-[12px] text-[#3730A3] dark:text-indigo-300 leading-relaxed">
                        <b>Seller accepted your request.</b> Pay ₦{myApprovedRequest.amount.toLocaleString()} within{' '}
                        <b>{formatBuyRequestTimeLeft(myApprovedRequest)}</b> to start your Safe Deal order.
                      </p>
                    </div>
                  )}
                  {myPendingRequest && !listingUnavailable && (
                    <div className="mt-2.5 rounded-lg bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800/40 px-3 py-2.5 flex items-start justify-between gap-3">
                      <div>
                        <p className="text-[12px] font-semibold text-amber-800 dark:text-amber-300">
                          Request sent — waiting for seller
                        </p>
                        <p className="text-[11px] text-amber-700/80 dark:text-amber-400/80 mt-0.5">
                          Expires in {formatBuyRequestTimeLeft(myPendingRequest)}. You won't be charged until the seller accepts.
                        </p>
                      </div>
                      {onCancelBuyRequest && (
                        <button
                          type="button"
                          onClick={() => handleCancelRequest(myPendingRequest.id)}
                          className="flex-shrink-0 text-[11.5px] font-semibold text-amber-800 dark:text-amber-300 underline underline-offset-2 hover:text-amber-900"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  )}
                  {itemUnavailable && !listingUnavailable && (
                    <div className="mt-2.5 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 px-3 py-2.5">
                      <p className="text-[12px] text-gray-600 dark:text-gray-300 leading-relaxed">
                        {inSafeDealOrder
                          ? 'This item is already in a Safe Deal order.'
                          : 'This item is reserved for another buyer — awaiting payment.'}
                      </p>
                    </div>
                  )}
                  {myActiveOrder && (
                    <div className="mt-2.5 rounded-lg bg-[#EEF2FF] dark:bg-indigo-900/15 border border-indigo-100 dark:border-indigo-800/40 px-3 py-2.5">
                      <p className="text-[12px] text-[#3730A3] dark:text-indigo-300 leading-relaxed">
                        You already have an active Safe Deal order for this item. Track it in Safe Deal.
                      </p>
                    </div>
                  )}
                  {!listingUnavailable && !myOpenRequest && !myActiveOrder && !itemUnavailable && lastClosedRequest && (
                    <p className="mt-2 text-[11.5px] text-gray-500 dark:text-gray-400">
                      Your last request was {lastClosedLabel}. You can send a new request.
                    </p>
                  )}
                </>
              ) : (
                <div className="mt-4 flex items-center gap-2 bg-[#F5F7FF] dark:bg-indigo-900/10 border border-indigo-100 dark:border-indigo-800/40 rounded-lg px-3 py-2.5 text-xs text-gray-600 dark:text-gray-300">
                  <svg className="w-4 h-4 text-[#4338CA] flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z" /></svg>
                  <span>
                    This is your listing.{' '}
                    {!listingUnavailable && product.expiresAt
                      ? `Active — ${listingCountdown.toLowerCase()}${listingExpiryDate ? ` (${listingExpiryDate})` : ''}. `
                      : listingUnavailable && listingStatusText
                        ? `${listingStatusText}. `
                        : ''}
                    Manage it from your profile.
                  </span>
                </div>
              )}

              {/* Share listing */}
              <div className="mt-3 pt-3 border-t border-gray-50 dark:border-gray-800">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400 mb-2">Share this listing</p>
                <ShareButtons
                  url={buildProductUrl(product.id, currentUser?.referralCode)}
                  text={productShareText(product)}
                  title={`${product.title} — NairaBulk`}
                />
              </div>

              {/* Safe Deal trust strip */}
              {!isOwnListing && (
                <button
                  type="button"
                  onClick={() => (onViewOrders ? onViewOrders() : handleRequestBuy())}
                  className="mt-2.5 w-full flex items-center gap-2 text-left text-[11px] text-gray-500 dark:text-gray-400 hover:text-[#4338CA] transition-colors"
                >
                  <svg className="w-3.5 h-3.5 text-[#4338CA] flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" /></svg>
                  <span>Protected by <b className="text-gray-700 dark:text-gray-200">Safe Deal</b> — payment held until delivery. <span className="text-[#4338CA] font-semibold">How it works</span></span>
                </button>
              )}

              {hasTelegram && !isOwnListing && (
                <button
                  type="button"
                  onClick={() => openTelegramLink(telegramChatUrl)}
                  className="mt-3 w-full h-11 flex items-center justify-center gap-2 bg-[#229ED9] hover:bg-[#168AC0] active:bg-[#1179A9] text-white font-bold text-[13px] rounded-lg transition-colors"
                  aria-label={`Message ${seller?.name ?? 'seller'} on Telegram`}
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M21.7 4.35a1.2 1.2 0 0 0-1.28-.2L3.2 10.9c-.82.32-.8 1.48.02 1.78l4.4 1.62 1.68 5.23c.24.75 1.2.97 1.75.4l2.47-2.56 4.42 3.25c.62.45 1.5.12 1.67-.63l3.03-14.4a1.2 1.2 0 0 0-.94-1.24ZM9.1 13.82l8.6-6.02-6.8 7.3-.27 2.45-1.53-3.73Z" />
                  </svg>
                  Message on Telegram
                </button>
              )}

              {/* Admin-only phone contact channels */}
              {hasPhone && (
                <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                  <a
                    href={`https://wa.me/${waPhone}?text=${whatsappMessage}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-10 flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#1ebe5d] text-white font-semibold text-[13px] rounded-lg transition-colors"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
                    </svg>
                    WhatsApp
                  </a>
                  <a
                    href={`tel:${dialPhone}`}
                    className="h-10 flex items-center justify-center gap-2 bg-blue-500 hover:bg-blue-600 text-white font-semibold text-[13px] rounded-lg transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 0 0 2.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 0 1-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 0 0-1.091-.852H4.5A2.25 2.25 0 0 0 2.25 4.5v2.25Z" /></svg>
                    Call seller
                  </a>
                </div>
              )}
            </div>

            {/* Spec chips */}
            {specPairs.length > 0 && (
              <div className="bg-white dark:bg-gray-900 sm:rounded-xl px-4 py-3.5 border-b sm:border border-gray-100 dark:border-gray-800">
                <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-2.5">Details</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {specPairs.map(pair => (
                    <div key={pair.label} className="bg-[#F6F4EF] dark:bg-gray-800/60 rounded-lg px-2.5 py-2 min-w-0">
                      <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide truncate">{pair.label}</p>
                      <p className="text-[13px] font-medium text-gray-800 dark:text-gray-200 mt-0.5 break-words">{pair.value}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Description */}
            <div className="bg-white dark:bg-gray-900 sm:rounded-xl px-4 py-3.5 border-b sm:border border-gray-100 dark:border-gray-800">
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-2">Description</h2>
              <p className={`text-gray-600 dark:text-gray-300 text-[13.5px] leading-relaxed whitespace-pre-wrap ${!descExpanded && longDescription ? 'line-clamp-6' : ''}`}>
                {product.description}
              </p>
              {longDescription && (
                <button
                  onClick={() => setDescExpanded(v => !v)}
                  className="mt-1.5 text-[13px] font-semibold text-[#4338CA] hover:underline"
                >
                  {descExpanded ? 'Show less' : 'Show more'}
                </button>
              )}
              <p className="mt-3 text-[10px] text-gray-400 dark:text-gray-600 font-mono select-all uppercase tracking-wider">
                Ref ID: {product.id.slice(0, 8)}
              </p>
            </div>

            {/* Safety tips */}
            <div className="bg-white dark:bg-gray-900 sm:rounded-xl px-4 py-3.5 border-b sm:border border-gray-100 dark:border-gray-800">
              <h2 className="text-[15px] font-bold text-gray-900 dark:text-white mb-2.5">Safety tips</h2>
              <ul className="space-y-2">
                {SAFETY_TIPS.map(tip => (
                  <li key={tip} className="flex items-start gap-2 text-[13px] text-gray-600 dark:text-gray-300">
                    <svg className="w-4 h-4 text-[#4338CA] flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" strokeWidth={2.4} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                    </svg>
                    {tip}
                  </li>
                ))}
              </ul>
              <div className="mt-3 pt-3 border-t border-gray-50 dark:border-gray-800 flex justify-end">
                <button
                  onClick={handleReport}
                  disabled={reported}
                  className={`text-xs font-semibold ${reported ? 'text-gray-400' : 'text-gray-500 hover:text-red-500'} transition-colors`}
                >
                  {reported ? '✓ Report submitted' : 'Report abuse'}
                </button>
              </div>
            </div>
          </div>

          {/* ── RIGHT COLUMN: seller ── */}
          <div className="space-y-2.5 sm:space-y-4">
            {seller && (
              <div className="bg-white dark:bg-gray-900 md:sticky md:top-24 sm:rounded-xl px-4 py-4 border-b sm:border border-gray-100 dark:border-gray-800">
                <div className="flex items-center gap-3">
                  <img
                    src={seller.profilePicture}
                    alt={seller.name}
                    className="w-14 h-14 rounded-full object-cover ring-2 ring-indigo-50 dark:ring-indigo-900/20 flex-shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <p className="font-bold text-gray-900 dark:text-white text-[15px] truncate">{seller.name}</p>
                      {seller.isVerified && <VerifiedBadge className="w-4 h-4" />}
                    </div>
                    <p className="text-xs text-gray-400 truncate">@{seller.username}</p>
                    <button
                      onClick={onToggleSave}
                      className={`mt-1.5 inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg border transition-colors ${
                        isSaved
                          ? 'bg-indigo-50 dark:bg-indigo-900/20 border-indigo-200 dark:border-indigo-800 text-[#4338CA]'
                          : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-[#4338CA] hover:text-[#4338CA]'
                      }`}
                    >
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" strokeWidth={2} fill={isSaved ? 'currentColor' : 'none'} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12Z" />
                      </svg>
                      {isSaved ? 'Saved' : 'Save item'}
                    </button>
                  </div>
                </div>

                {seller.bio && (
                  <p className="mt-3 text-[13px] text-gray-600 dark:text-gray-300 leading-relaxed">{seller.bio}</p>
                )}

                <div className="mt-3 flex flex-wrap gap-1.5">
                  <span className="inline-flex items-center gap-1 bg-[#F6F4EF] dark:bg-gray-800 text-gray-600 dark:text-gray-300 text-[11px] font-medium px-2 py-1 rounded-md">
                    <svg className="w-3.5 h-3.5 text-gray-400" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M13.5 21v-7.5a.75.75 0 0 1 .75-.75h3a.75.75 0 0 1 .75.75V21m-4.5 0H2.36m11.14 0H18m0 0h3.64m-1.39 0V9.349M3.75 21V9.349m0 0a3.001 3.001 0 0 0 3.75-.615A2.993 2.993 0 0 0 9.75 9.75c.896 0 1.7-.393 2.25-1.016a2.993 2.993 0 0 0 2.25 1.016c.896 0 1.7-.393 2.25-1.015a3.001 3.001 0 0 0 3.75.614m-16.5 0a3.004 3.004 0 0 1-.621-4.72l1.189-1.19A1.5 1.5 0 0 1 5.378 3h13.243a1.5 1.5 0 0 1 1.06.44l1.19 1.189a3 3 0 0 1-.621 4.72M6.75 18h3.75a.75.75 0 0 0 .75-.75V13.5a.75.75 0 0 0-.75-.75H6.75a.75.75 0 0 0-.75.75v3.75c0 .414.336.75.75.75Z" /></svg>
                    {sellerProductCount} listing{sellerProductCount === 1 ? '' : 's'}
                  </span>
                  {seller.isVerified && (
                    <span className="inline-flex items-center gap-1 bg-[#EEF2FF] dark:bg-indigo-900/20 text-[#4338CA] text-[11px] font-semibold px-2 py-1 rounded-md">
                      <VerifiedBadge className="w-3.5 h-3.5" />
                      Verified ID
                    </span>
                  )}
                  {boosted && (
                    <span className="inline-flex items-center gap-1 bg-[#FFF4E4] text-[#C77700] text-[11px] font-semibold px-2 py-1 rounded-md">
                      ★ Featured seller
                    </span>
                  )}
                </div>

                {onVisitStore && (
                  <button
                    onClick={() => onVisitStore(seller)}
                    className="mt-3 w-full h-10 flex items-center justify-center gap-2 rounded-xl bg-[#4338CA] hover:bg-[#3730A3] text-white text-[13px] font-bold transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 21v-7.5a.75.75 0 0 1 .75-.75h3a.75.75 0 0 1 .75.75V21m-4.5 0H2.36m11.14 0H18m0 0h3.64m-1.39 0V9.349M3.75 21V9.349m0 0a3.001 3.001 0 0 0 3.75-.615A2.993 2.993 0 0 0 9.75 9.75c.896 0 1.7-.393 2.25-1.016a2.993 2.993 0 0 0 2.25 1.016c.896 0 1.7-.393 2.25-1.015a3.001 3.001 0 0 0 3.75.614m-16.5 0a3.004 3.004 0 0 1-.621-4.72l1.189-1.19A1.5 1.5 0 0 1 5.378 3h13.243a1.5 1.5 0 0 1 1.06.44l1.19 1.189a3 3 0 0 1-.621 4.72M6.75 18h3.75a.75.75 0 0 0 .75-.75V13.5a.75.75 0 0 0-.75-.75H6.75a.75.75 0 0 0-.75.75v3.75c0 .414.336.75.75.75Z" />
                    </svg>
                    Visit store
                  </button>
                )}

                {hasPhone && (
                  <p className="mt-3 text-xs text-gray-500 flex items-center gap-1.5">
                    <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 0 0 2.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 0 1-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 0 0-1.091-.852H4.5A2.25 2.25 0 0 0 2.25 4.5v2.25Z" /></svg>
                    {rawPhone}
                  </p>
                )}

                {isOwnListing && (
                  <div className="mt-3 pt-3 border-t border-gray-50 dark:border-gray-800 text-[11px] text-gray-400">
                    Posted {product.date || 'recently'} · {product.location}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Lightbox */}
      {isLightboxOpen && images.length > 0 && (
        <div
          className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-4"
          onClick={() => setIsLightboxOpen(false)}
        >
          <button
            className="absolute top-4 right-4 w-10 h-10 bg-white/10 hover:bg-white/20 rounded-full flex items-center justify-center text-white transition-colors"
            onClick={() => setIsLightboxOpen(false)}
          >
            <Icon name="close" className="w-5 h-5" />
          </button>
          <img
            src={images[selectedImageIndex]}
            alt={product.title}
            className="max-w-full max-h-[85vh] object-contain rounded-lg"
            onClick={e => e.stopPropagation()}
          />
          {images.length > 1 && (
            <>
              <button
                className="absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 bg-white/10 hover:bg-white/20 rounded-full flex items-center justify-center text-white transition-colors"
                onClick={e => { e.stopPropagation(); setSelectedImageIndex(i => (i === 0 ? images.length - 1 : i - 1)); }}
              >
                <svg className="w-5 h-5 rotate-180" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
                </svg>
              </button>
              <button
                className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 bg-white/10 hover:bg-white/20 rounded-full flex items-center justify-center text-white transition-colors"
                onClick={e => { e.stopPropagation(); setSelectedImageIndex(i => (i === images.length - 1 ? 0 : i + 1)); }}
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
                </svg>
              </button>
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-1.5">
                {images.map((_, idx) => (
                  <button
                    key={idx}
                    onClick={e => { e.stopPropagation(); setSelectedImageIndex(idx); }}
                    className={`w-2 h-2 rounded-full transition-all ${idx === selectedImageIndex ? 'bg-white scale-125' : 'bg-white/40'}`}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Payment Modal (Safe Deal checkout) */}
      {currentUser && (
        <PaymentModal
          isOpen={isPaymentModalOpen}
          onClose={() => { setIsPaymentModalOpen(false); setPayRequest(null); }}
          product={product}
          currentUser={currentUser}
          mode={payRequest ? 'pay' : 'request'}
          buyRequest={payRequest}
          onCreateRequest={onCreateBuyRequest ? (details) => onCreateBuyRequest(product, details) : undefined}
          onPaymentSuccess={(reference) => {
            setIsPaymentModalOpen(false);
            setPayRequest(null);
            onPaymentSuccess?.(reference);
          }}
          onSaveBuyerDetails={onSaveBuyerDetails}
          onViewOrders={onViewOrders ? () => { setIsPaymentModalOpen(false); setPayRequest(null); onViewOrders(); } : undefined}
        />
      )}
    </div>
  );
};
