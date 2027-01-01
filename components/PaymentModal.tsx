import React, { useState, useEffect, useRef } from 'react';
import { Product, User } from '../types';
import type { BuyRequest } from '../services/dbService';
import { initiatePayment, verifyPayment, addPendingPayment } from '../services/paymentService';
import { Icon } from './Icon';
import { NIGERIA_STATES } from '../constants';
import { isTelegramMiniApp, openExternalLink, getTelegramMiniAppUrl } from '../services/telegram';
import { isBuyRequestExpired } from '../utils/buyRequest';

const PAYSTACK_PUBLIC_KEY = import.meta.env.VITE_PAYSTACK_PUBLIC_KEY ?? '';

declare global {
  interface Window {
    PaystackPop?: {
      setup: (config: object) => { openIframe: () => void };
    };
  }
}

export interface BuyRequestDetails {
  name: string;
  phone: string;
  email: string;
  address: string;
}

interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: Product;
  currentUser: User;
  /** 'request' sends a buy request (no payment); 'pay' pays an approved request. */
  mode?: 'request' | 'pay';
  /** Required in 'pay' mode: the seller-approved buy request. */
  buyRequest?: BuyRequest | null;
  onCreateRequest?: (details: BuyRequestDetails) => Promise<{ request: BuyRequest | null; error: string | null }>;
  onRequestCreated?: (request: BuyRequest) => void;
  onPaymentSuccess: (reference: string) => void;
  onSaveBuyerDetails?: (email: string, address: string, phone: string, name: string) => void;
  onViewOrders?: () => void;
}

type Step = 'form' | 'processing' | 'success' | 'failed';

// Load Paystack script once globally
const loadPaystackScript = (): Promise<void> => {
  return new Promise((resolve) => {
    if (window.PaystackPop) { resolve(); return; }
    const existing = document.querySelector('script[src*="paystack"]');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://js.paystack.co/v1/inline.js';
    script.async = true;
    script.onload = () => resolve();
    document.body.appendChild(script);
  });
};

export const PaymentModal: React.FC<PaymentModalProps> = ({
  isOpen, onClose, product, currentUser, mode = 'request', buyRequest = null,
  onCreateRequest, onRequestCreated, onPaymentSuccess, onSaveBuyerDetails, onViewOrders,
}) => {
  const [step, setStep] = useState<Step>('form');
  const [name, setName]       = useState(currentUser.name ?? '');
  const [phone, setPhone]     = useState(currentUser.phone ?? '');
  const [email, setEmail]     = useState(currentUser.email ?? '');
  const [state, setState]     = useState('');
  const [address, setAddress] = useState(currentUser.address ?? '');
  const [errorMsg, setErrorMsg] = useState('');
  const [successRef, setSuccessRef] = useState('');

  const isPayMode = mode === 'pay' && !!buyRequest;
  const amount = isPayMode && buyRequest ? Number(buyRequest.amount) : Number(product.price);
  const approvedExpired = isPayMode && buyRequest ? isBuyRequestExpired(buyRequest) : false;

  // Keep latest callbacks in refs so Paystack closure always sees fresh values
  const onSuccessRef = useRef(onPaymentSuccess);
  const onSaveRef    = useRef(onSaveBuyerDetails);
  const onCreateRequestRef = useRef(onCreateRequest);
  const onRequestCreatedRef = useRef(onRequestCreated);
  const externalPaymentRef = useRef('');
  useEffect(() => { onSuccessRef.current = onPaymentSuccess; }, [onPaymentSuccess]);
  useEffect(() => { onSaveRef.current    = onSaveBuyerDetails; }, [onSaveBuyerDetails]);
  useEffect(() => { onCreateRequestRef.current = onCreateRequest; }, [onCreateRequest]);
  useEffect(() => { onRequestCreatedRef.current = onRequestCreated; }, [onRequestCreated]);

  useEffect(() => {
    const handlePaymentConfirmed = (event: Event) => {
      const references = (event as CustomEvent<{ references?: string[] }>).detail?.references ?? [];
      const ref = externalPaymentRef.current;
      if (!ref || !references.includes(ref)) return;
      setSuccessRef(ref);
      setErrorMsg('');
      setStep('success');
    };
    window.addEventListener('nairabulk:payment-confirmed', handlePaymentConfirmed);
    return () => window.removeEventListener('nairabulk:payment-confirmed', handlePaymentConfirmed);
  }, []);

  useEffect(() => {
    loadPaystackScript();
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setTimeout(() => {
        setStep('form');
        setErrorMsg('');
        setEmail(currentUser.email ?? '');
        setState('');
        setAddress(currentUser.address ?? '');
        setName(currentUser.name ?? '');
        setPhone(currentUser.phone ?? '');
        setSuccessRef('');
        externalPaymentRef.current = '';
      }, 300);
    }
  }, [isOpen, currentUser]);

  if (!isOpen) return null;

  const validateForm = (): boolean => {
    if (!name.trim())                         { setErrorMsg('Please enter your full name.'); return false; }
    if (!phone.trim() || phone.trim().length < 7) { setErrorMsg('Please enter a valid phone number.'); return false; }
    if (!email.trim() || !email.includes('@')) { setErrorMsg('Please enter a valid email address.'); return false; }
    if (!state)                               { setErrorMsg('Please select your delivery state.'); return false; }
    if (!address.trim())                      { setErrorMsg('Please enter your delivery address.'); return false; }
    return true;
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setStep('processing');
    setErrorMsg('');
    const fullAddress = `${state} — ${address.trim()}`;
    const capturedEmail = email.trim();
    const capturedName = name.trim();
    const capturedPhone = phone.trim();

    if (!onCreateRequestRef.current) {
      setErrorMsg('Could not send your request right now. Please try again.');
      setStep('form');
      return;
    }

    const result = await onCreateRequestRef.current({
      name: capturedName,
      phone: capturedPhone,
      email: capturedEmail,
      address: fullAddress,
    });

    if (!result || result.error || !result.request) {
      setErrorMsg(result?.error || 'Could not send your request. Please try again.');
      setStep('form');
      return;
    }

    onSaveRef.current?.(capturedEmail, fullAddress, capturedPhone, capturedName);
    onRequestCreatedRef.current?.(result.request);
    setStep('success');
  };

  const handlePayApproved = async () => {
    if (!buyRequest) return;
    if (buyRequest.status !== 'approved' || isBuyRequestExpired(buyRequest)) {
      setErrorMsg('This request is no longer available for payment. Please send a new request.');
      return;
    }

    setStep('processing');
    setErrorMsg('');

    const result = await initiatePayment({
      purpose: 'order',
      returnTo: isTelegramMiniApp() ? 'telegram' : undefined,
      requestId: buyRequest.id,
      productId: product.id,
      productTitle: buyRequest.productTitle || product.title,
      amount: buyRequest.amount,
      buyerId: currentUser.id,
      buyerName: buyRequest.buyerName,
      buyerEmail: buyRequest.buyerEmail,
      buyerPhone: buyRequest.buyerPhone,
      buyerAddress: buyRequest.buyerAddress,
    });

    if (!result.data) {
      setErrorMsg(result.error || 'Could not initialize payment. Please try again.');
      setStep('form');
      return;
    }

    const payment = result.data;
    const capturedEmail = buyRequest.buyerEmail;
    const capturedName = buyRequest.buyerName;
    const capturedPhone = buyRequest.buyerPhone;
    const capturedAddress = buyRequest.buyerAddress;

    // Telegram Mini Apps: never mount Paystack Inline inside the WebView.
    // Open the Paystack-hosted page externally, then use the callback/realtime
    // order updates to bring the buyer back to NairaBulk.
    if (isTelegramMiniApp()) {
      const authorizationUrl = payment.authorizationUrl ?? payment.authorization_url;
      if (!authorizationUrl) {
        setErrorMsg('Payment link could not be created. Please try again.');
        setStep('form');
        return;
      }

      addPendingPayment(payment.reference, payment.orderId ?? '', currentUser.id, { kind: 'order' });
      externalPaymentRef.current = payment.reference;
      window.dispatchEvent(new Event('nairabulk:pending-payment'));

      onSaveRef.current?.(capturedEmail, capturedAddress, capturedPhone, capturedName);
      setStep('processing');
      openExternalLink(authorizationUrl);

      const miniAppUrl = getTelegramMiniAppUrl();
      setErrorMsg(miniAppUrl
        ? 'Payment opened securely in your browser. After paying, you will be brought back to Telegram automatically.'
        : 'Payment opened securely outside Telegram. After payment, reopen NairaBulk to track your order.');
      setStep('form');
      return;
    }

    await loadPaystackScript();

    if (!window.PaystackPop) {
      setErrorMsg('Payment script failed to load. Please refresh and try again.');
      setStep('form');
      return;
    }

    const handler = window.PaystackPop.setup({
      key:      PAYSTACK_PUBLIC_KEY,
      email:    capturedEmail,
      amount:   Math.round(Number(payment.amount) * 100),
      currency: payment.currency || 'NGN',
      ref:      payment.reference,
      metadata: {
        custom_fields: [
          { display_name: 'Product',  variable_name: 'product',  value: payment.productTitle || product.title },
          { display_name: 'Phone',    variable_name: 'phone',    value: capturedPhone },
          { display_name: 'Address',  variable_name: 'address',  value: capturedAddress },
        ],
      },
      onClose: function () {
        setStep('form');
      },
      callback: function (response: { reference: string }) {
        verifyPayment(response.reference).then((verification) => {
          if (verification?.status === 'success') {
            setSuccessRef(response.reference);
            setStep('success');
            onSuccessRef.current(response.reference);
            onSaveRef.current?.(capturedEmail, capturedAddress, capturedPhone, capturedName);
          } else {
            setStep('failed');
          }
        });
      },
    });

    handler.openIframe();
  };

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-white dark:bg-gray-900 sm:rounded-2xl rounded-t-2xl shadow-2xl w-full max-w-md max-h-[92vh] border border-gray-100 dark:border-gray-800 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-gray-100 dark:border-gray-800 flex-shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-[#EEF2FF] flex items-center justify-center flex-shrink-0">
              <svg className="w-5 h-5 text-[#4338CA]" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" />
              </svg>
            </span>
            <div className="min-w-0">
              <h2 className="text-[17px] font-bold text-gray-900 dark:text-white leading-tight">
                {isPayMode ? 'Safe Deal checkout' : 'Safe Deal request'}
              </h2>
              <p className="text-[11px] text-gray-400 truncate">
                {isPayMode ? 'Protected payment · held until delivery' : 'Seller accepts before you pay'}
              </p>
            </div>
          </div>
          <button onClick={onClose} disabled={step === 'processing'}
            className="w-8 h-8 flex items-center justify-center rounded-full text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-all disabled:opacity-30"
            aria-label="Close">
            <Icon name="close" className="w-5 h-5" />
          </button>
        </div>

        {/* Product strip */}
        <div className="flex items-center gap-3 px-5 py-3 bg-[#F5F7FF] dark:bg-indigo-900/10 flex-shrink-0">
          {product.images?.[0] && (
            <img src={product.images[0]} alt="" className="w-12 h-12 rounded-lg object-cover flex-shrink-0" />
          )}
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">
              {isPayMode && buyRequest ? buyRequest.productTitle : product.title}
            </p>
            <p className="text-xs text-gray-500">{product.location}</p>
          </div>
          <p className="text-base font-bold text-[#4338CA] flex-shrink-0">
            ₦{amount.toLocaleString()}
          </p>
        </div>

        <div className="px-5 py-4 overflow-y-auto">
          {step === 'form' && isPayMode && buyRequest && (
            <div className="space-y-3.5">
              <div className="flex gap-2.5 bg-[#EEF2FF] dark:bg-indigo-900/10 border border-indigo-100 dark:border-indigo-800/40 rounded-xl p-3">
                <svg className="w-4 h-4 text-[#4338CA] flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 3 4.5 6v6c0 4.5 3.2 7.5 7.5 9 4.3-1.5 7.5-4.5 7.5-9V6L12 3Z" />
                </svg>
                <p className="text-[11px] text-gray-600 dark:text-gray-300 leading-relaxed">
                  The seller accepted your request. Your payment is held securely during delivery. Once the seller marks the item delivered, you have <b>24 hours</b> to confirm or report a problem before the seller is paid.
                </p>
              </div>

              <div className="bg-gray-50 dark:bg-gray-800/60 rounded-xl p-3.5 space-y-1 text-sm">
                <p className="text-[10.5px] font-semibold uppercase tracking-wide text-gray-400 mb-1.5">Delivery details</p>
                <p className="text-gray-800 dark:text-gray-200 font-medium">{buyRequest.buyerName}</p>
                <p className="text-gray-600 dark:text-gray-300 text-xs">{buyRequest.buyerPhone}</p>
                <p className="text-gray-600 dark:text-gray-300 text-xs">{buyRequest.buyerAddress}</p>
              </div>

              {/* Fee breakdown */}
              <div className="bg-gray-50 dark:bg-gray-800/60 rounded-xl p-3.5 space-y-1.5 text-sm">
                <div className="flex justify-between text-gray-500 dark:text-gray-400">
                  <span>Item price</span>
                  <span className="text-gray-800 dark:text-gray-200 font-medium">₦{amount.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-gray-500 dark:text-gray-400">
                  <span>Delivery</span>
                  <span className="text-gray-700 dark:text-gray-300 font-medium">Arranged with seller</span>
                </div>
                <div className="flex justify-between text-gray-500 dark:text-gray-400">
                  <span>Buyer protection</span>
                  <span className="text-[#4338CA] font-semibold">Free</span>
                </div>
                <div className="border-t border-gray-200 dark:border-gray-700 pt-2 flex justify-between font-bold text-gray-900 dark:text-white">
                  <span>Total</span>
                  <span>₦{amount.toLocaleString()}</span>
                </div>
                <p className="text-[10.5px] text-gray-400 pt-0.5">
                  Delivery cost is agreed with the seller and is not included in this total. This price was locked when the seller accepted your request.
                </p>
              </div>

              {approvedExpired && (
                <p className="text-sm text-amber-600 dark:text-amber-400">
                  This request has expired. Go back to the listing to send a new request.
                </p>
              )}
              {errorMsg && <p className="text-sm text-red-500">{errorMsg}</p>}

              <button
                type="button"
                onClick={handlePayApproved}
                disabled={approvedExpired}
                className="w-full bg-[#4338CA] hover:bg-[#3730A3] active:bg-[#312E81] text-white font-bold py-3.5 rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
                </svg>
                Pay ₦{amount.toLocaleString()} securely
              </button>

              <p className="text-center text-[11px] text-gray-400">
                Secured by <span className="font-semibold text-gray-600 dark:text-gray-300">Paystack</span> · Cards, Bank Transfer, USSD & More
              </p>
            </div>
          )}

          {step === 'form' && !isPayMode && (
            <form onSubmit={handleSubmitRequest} className="space-y-3.5">
              {/* Safe Deal request info */}
              <div className="flex gap-2.5 bg-[#EEF2FF] dark:bg-indigo-900/10 border border-indigo-100 dark:border-indigo-800/40 rounded-xl p-3">
                <svg className="w-4 h-4 text-[#4338CA] flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 3 4.5 6v6c0 4.5 3.2 7.5 7.5 9 4.3-1.5 7.5-4.5 7.5-9V6L12 3Z" />
                </svg>
                <p className="text-[11px] text-gray-600 dark:text-gray-300 leading-relaxed">
                  You won't be charged yet. The seller has <b>24 hours</b> to accept or decline. If accepted, you'll have <b>24 hours</b> to pay through Safe Deal.
                </p>
              </div>

              {[
                { label: 'Full name',  value: name,    set: setName,    type: 'text',  ph: 'Aminu Musa' },
                { label: 'Phone',      value: phone,   set: setPhone,   type: 'tel',   ph: '+234 800 000 0000' },
                { label: 'Email',      value: email,   set: setEmail,   type: 'email', ph: 'you@example.com', note: 'for receipt' },
              ].map(({ label, value, set, type, ph, note }) => (
                <div key={label}>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                    {label}
                    {note && <span className="ml-1.5 font-normal text-gray-400">({note})</span>}
                  </label>
                  <input
                    type={type}
                    value={value}
                    onChange={e => { (set as any)(e.target.value); setErrorMsg(''); }}
                    placeholder={ph}
                    className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-gray-900 dark:text-gray-100 text-sm placeholder-gray-400 focus:outline-none focus:border-[#4338CA] focus:ring-1 focus:ring-[#4338CA] transition-all"
                    required
                  />
                </div>
              ))}

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">Delivery state</label>
                <select
                  value={state}
                  onChange={e => { setState(e.target.value); setErrorMsg(''); }}
                  className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-gray-900 dark:text-gray-100 text-sm focus:outline-none focus:border-[#4338CA] focus:ring-1 focus:ring-[#4338CA] transition-all"
                  required
                >
                  <option value="">Select a state…</option>
                  {NIGERIA_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">Delivery address</label>
                <textarea
                  value={address}
                  onChange={e => { setAddress(e.target.value); setErrorMsg(''); }}
                  placeholder="House number, street, area, city…"
                  rows={2}
                  className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-gray-900 dark:text-gray-100 text-sm placeholder-gray-400 focus:outline-none focus:border-[#4338CA] focus:ring-1 focus:ring-[#4338CA] transition-all resize-none"
                  required
                />
              </div>

              {/* Price summary */}
              <div className="bg-gray-50 dark:bg-gray-800/60 rounded-xl p-3.5 space-y-1.5 text-sm">
                <div className="flex justify-between text-gray-500 dark:text-gray-400">
                  <span>Item price</span>
                  <span className="text-gray-800 dark:text-gray-200 font-medium">₦{amount.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-gray-500 dark:text-gray-400">
                  <span>Delivery</span>
                  <span className="text-gray-700 dark:text-gray-300 font-medium">Arranged with seller</span>
                </div>
                <div className="flex justify-between text-gray-500 dark:text-gray-400">
                  <span>Buyer protection</span>
                  <span className="text-[#4338CA] font-semibold">Free</span>
                </div>
                <div className="border-t border-gray-200 dark:border-gray-700 pt-2 flex justify-between font-bold text-gray-900 dark:text-white">
                  <span>Total after approval</span>
                  <span>₦{amount.toLocaleString()}</span>
                </div>
                <p className="text-[10.5px] text-gray-400 pt-0.5">
                  No payment is taken now. This price is locked when you send the request; delivery is agreed with the seller.
                </p>
              </div>

              {errorMsg && <p className="text-sm text-red-500">{errorMsg}</p>}

              <button
                type="submit"
                className="w-full bg-[#4338CA] hover:bg-[#3730A3] active:bg-[#312E81] text-white font-bold py-3.5 rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" />
                </svg>
                Send request to seller
              </button>

              <p className="text-center text-[11px] text-gray-400">
                You'll pay securely via <span className="font-semibold text-gray-600 dark:text-gray-300">Paystack</span> only after the seller accepts
              </p>
            </form>
          )}

          {step === 'processing' && (
            <div className="flex flex-col items-center py-10 gap-4">
              <div className="w-12 h-12 rounded-2xl bg-indigo-100 dark:bg-indigo-900/20 flex items-center justify-center">
                <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-[#4338CA]" />
              </div>
              <div className="text-center">
                <p className="font-semibold text-gray-800 dark:text-gray-200">
                  {isPayMode ? 'Opening payment window…' : 'Sending your request…'}
                </p>
                <p className="text-sm text-gray-400 mt-1">
                  {isPayMode ? 'Complete your payment in the Paystack window' : 'Confirming with the seller'}
                </p>
              </div>
            </div>
          )}

          {step === 'success' && isPayMode && (
            <div className="flex flex-col items-center py-8 gap-3">
              <div className="w-16 h-16 rounded-2xl bg-indigo-100 dark:bg-indigo-900/20 flex items-center justify-center">
                <svg className="w-8 h-8 text-[#4338CA]" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                </svg>
              </div>
              <div className="text-center">
                <p className="font-bold text-gray-900 dark:text-white text-lg">Payment held in Safe Deal</p>
                <p className="text-sm text-gray-500 mt-1 max-w-xs">
                  We've notified the seller. Your money is held securely until you confirm delivery — track and manage this order in Safe Deal.
                </p>
                {successRef && <p className="text-xs text-gray-300 dark:text-gray-600 mt-2 font-mono break-all">{successRef}</p>}
              </div>
              <div className="flex flex-col w-full gap-2 mt-3">
                {onViewOrders && (
                  <button
                    onClick={onViewOrders}
                    className="w-full bg-[#4338CA] hover:bg-[#3730A3] text-white font-bold py-3 rounded-lg transition-colors"
                  >
                    View Safe Deal order
                  </button>
                )}
                <button
                  onClick={onClose}
                  className="w-full py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {step === 'success' && !isPayMode && (
            <div className="flex flex-col items-center py-8 gap-3">
              <div className="w-16 h-16 rounded-2xl bg-indigo-100 dark:bg-indigo-900/20 flex items-center justify-center">
                <svg className="w-8 h-8 text-[#4338CA]" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 12 3.269 3.125A59.769 59.769 0 0 1 21.485 12 59.768 59.768 0 0 1 3.27 20.875L5.999 12Zm0 0h7.5" />
                </svg>
              </div>
              <div className="text-center">
                <p className="font-bold text-gray-900 dark:text-white text-lg">Request sent to seller</p>
                <p className="text-sm text-gray-500 mt-1 max-w-xs">
                  We've notified the seller. They have <b>24 hours</b> to accept. If they accept, you'll have <b>24 hours</b> to pay — we'll notify you on Telegram if you've connected it.
                </p>
              </div>
              <div className="flex flex-col w-full gap-2 mt-3">
                {onViewOrders && (
                  <button
                    onClick={onViewOrders}
                    className="w-full bg-[#4338CA] hover:bg-[#3730A3] text-white font-bold py-3 rounded-lg transition-colors"
                  >
                    View in Safe Deal
                  </button>
                )}
                <button
                  onClick={onClose}
                  className="w-full py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {step === 'failed' && (
            <div className="flex flex-col items-center py-8 gap-3">
              <div className="w-16 h-16 rounded-2xl bg-red-100 dark:bg-red-900/20 flex items-center justify-center">
                <svg className="w-8 h-8 text-red-500" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
                </svg>
              </div>
              <div className="text-center">
                <p className="font-bold text-gray-900 dark:text-white text-lg">Payment failed</p>
                <p className="text-sm text-gray-500 mt-1">Something went wrong. You have not been charged.</p>
              </div>
              <div className="flex gap-3 mt-2 w-full">
                <button
                  onClick={onClose}
                  className="flex-1 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={() => setStep('form')}
                  className="flex-1 py-2.5 rounded-lg bg-[#4338CA] hover:bg-[#3730A3] text-white text-sm font-semibold transition-colors"
                >
                  Try again
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
