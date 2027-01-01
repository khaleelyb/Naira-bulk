import React, { useEffect, useRef, useState } from 'react';
import { User } from '../types';
import { Icon } from './Icon';
import {
  BOOST_PLANS,
  VERIFICATION_PRICE_NGN,
  formatNaira,
  getBoostPlan,
  type MonetizationPurpose,
} from '../utils/monetization';
import {
  addPendingPayment,
  initiateMonetizationPayment,
  verifyPayment,
  type PaymentVerifyResult,
} from '../services/paymentService';
import { isTelegramMiniApp, openExternalLink } from '../services/telegram';

const PAYSTACK_PUBLIC_KEY = import.meta.env.VITE_PAYSTACK_PUBLIC_KEY ?? '';

type Step = 'form' | 'processing' | 'pending' | 'success' | 'failed';

interface MonetizationModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User;
  purpose: MonetizationPurpose;
  onPaymentSuccess: (result: PaymentVerifyResult) => void;
}

const loadPaystackScript = (): Promise<void> => {
  return new Promise((resolve) => {
    if ((window as any).PaystackPop) { resolve(); return; }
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

const initialEmailFor = (user: User): string => {
  const email = (user.email ?? '').trim();
  // Telegram accounts get a synthetic auth email; ask for a real receipt email instead.
  return /@telegram\.nairabulk\.app$/i.test(email) ? '' : email;
};

export const MonetizationModal: React.FC<MonetizationModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  purpose,
  onPaymentSuccess,
}) => {
  const [step, setStep] = useState<Step>('form');
  const [selectedDays, setSelectedDays] = useState(7);
  const [email, setEmail] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successRef, setSuccessRef] = useState('');
  const externalPaymentRef = useRef('');
  const onSuccessRef = useRef(onPaymentSuccess);

  useEffect(() => { onSuccessRef.current = onPaymentSuccess; }, [onPaymentSuccess]);

  useEffect(() => {
    if (!isOpen) {
      const timer = window.setTimeout(() => {
        setStep('form');
        setErrorMsg('');
        setSuccessRef('');
        externalPaymentRef.current = '';
      }, 250);
      return () => window.clearTimeout(timer);
    }

    setStep('form');
    setErrorMsg('');
    setSuccessRef('');
    setSelectedDays(7);
    setEmail(initialEmailFor(currentUser));
    externalPaymentRef.current = '';
  }, [isOpen, purpose]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePaymentConfirmed = (event: Event) => {
      const detail = (event as CustomEvent<{ references?: string[] }>).detail;
      const ref = externalPaymentRef.current;
      if (!ref || !detail?.references?.includes(ref)) return;
      setSuccessRef(ref);
      setErrorMsg('');
      setStep('success');
    };
    window.addEventListener('nairabulk:payment-confirmed', handlePaymentConfirmed);
    return () => window.removeEventListener('nairabulk:payment-confirmed', handlePaymentConfirmed);
  }, [isOpen]);

  if (!isOpen) return null;

  const plan = purpose === 'boost' ? getBoostPlan(selectedDays) : null;
  const amount = purpose === 'verification' ? VERIFICATION_PRICE_NGN : (plan?.price ?? 0);
  const isVerification = purpose === 'verification';

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg('Please enter a valid email address for your receipt.');
      return;
    }
    if (purpose === 'boost' && !plan) {
      setErrorMsg('Please choose a boost duration.');
      return;
    }

    setStep('processing');
    setErrorMsg('');

    const { data: result, error } = await initiateMonetizationPayment({
      purpose,
      boostDays: plan?.days,
      email: trimmedEmail,
      name: currentUser.name,
      returnTo: isTelegramMiniApp() ? 'telegram' : undefined,
    });

    if (!result) {
      setErrorMsg(error ?? 'Could not initialize payment. Please try again.');
      setStep('form');
      return;
    }

    const authorizationUrl = result.authorizationUrl ?? result.authorization_url;

    // Telegram Mini Apps: open Paystack's hosted page externally and reconcile on return.
    if (isTelegramMiniApp()) {
      if (!authorizationUrl) {
        setErrorMsg('Payment link could not be created. Please try again.');
        setStep('form');
        return;
      }
      addPendingPayment(result.reference, '', currentUser.id, { kind: 'monetization', purpose });
      externalPaymentRef.current = result.reference;
      window.dispatchEvent(new Event('nairabulk:pending-payment'));
      openExternalLink(authorizationUrl);
      setStep('pending');
      return;
    }

    await loadPaystackScript();
    const PaystackPop = (window as any).PaystackPop;
    if (!PaystackPop) {
      setErrorMsg('Payment script failed to load. Please refresh and try again.');
      setStep('form');
      return;
    }

    const handler = PaystackPop.setup({
      key: PAYSTACK_PUBLIC_KEY,
      email: trimmedEmail,
      amount: result.amount * 100,
      currency: result.currency || 'NGN',
      ref: result.reference,
      metadata: {
        purpose,
        boost_days: plan?.days,
        custom_fields: [
          {
            display_name: 'Purchase',
            variable_name: 'purchase',
            value: isVerification ? 'Verified badge' : `Boost — ${plan?.days} day${plan?.days === 1 ? '' : 's'}`,
          },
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
            onSuccessRef.current(verification);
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
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-gray-100 dark:border-gray-800 flex-shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${isVerification ? 'bg-blue-50 dark:bg-blue-900/20' : 'bg-amber-50 dark:bg-amber-900/20'}`}>
              {isVerification ? (
                <svg className="w-5 h-5 text-blue-500" viewBox="0 0 24 24" fill="currentColor">
                  <path fillRule="evenodd" d="M8.603 3.799A4.49 4.49 0 0 1 12 2.25c1.357 0 2.573.6 3.397 1.549a4.49 4.49 0 0 1 3.498 1.307 4.491 4.491 0 0 1 1.307 3.497A4.49 4.49 0 0 1 21.75 12a4.49 4.49 0 0 1-1.549 3.397 4.491 4.491 0 0 1-1.307 3.497 4.491 4.491 0 0 1-3.497 1.307A4.49 4.49 0 0 1 12 21.75a4.49 4.49 0 0 1-3.397-1.549 4.491 4.491 0 0 1-3.497-1.307 4.491 4.491 0 0 1-1.307-3.497A4.49 4.49 0 0 1 2.25 12a4.49 4.49 0 0 1 1.549-3.397 4.491 4.491 0 0 1 1.307-3.497 4.491 4.491 0 0 1 3.497-1.307Zm7.007 6.387a.75.75 0 1 0-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.094l3.75-5.25Z" clipRule="evenodd" />
                </svg>
              ) : (
                <svg className="w-5 h-5 text-amber-500" viewBox="0 0 24 24" fill="currentColor">
                  <path fillRule="evenodd" d="M9 4.5a.75.75 0 0 1 .721.544l.813 2.846a3.75 3.75 0 0 0 2.576 2.576l2.846.813a.75.75 0 0 1 0 1.442l-2.846.813a3.75 3.75 0 0 0-2.576 2.576l-.813 2.846a.75.75 0 0 1-1.442 0l-.813-2.846a3.75 3.75 0 0 0-2.576-2.576l-2.846-.813a.75.75 0 0 1 0-1.442l2.846-.813A3.75 3.75 0 0 0 7.466 7.89l.813-2.846A.75.75 0 0 1 9 4.5Z" clipRule="evenodd" />
                </svg>
              )}
            </span>
            <div className="min-w-0">
              <h2 className="text-[17px] font-bold text-gray-900 dark:text-white leading-tight">
                {isVerification ? 'Get verified' : 'Boost your listings'}
              </h2>
              <p className="text-[11px] text-gray-400 truncate">
                {isVerification ? 'Build buyer trust with a blue check' : 'Featured placement across NairaBulk'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={step === 'processing'}
            className="w-8 h-8 flex items-center justify-center rounded-full text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-all disabled:opacity-30"
            aria-label="Close"
          >
            <Icon name="close" className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-4 overflow-y-auto">
          {step === 'form' && (
            <form onSubmit={handlePay} className="space-y-3.5">
              {isVerification ? (
                <div className="rounded-xl border border-blue-100 dark:border-blue-900/40 bg-blue-50/70 dark:bg-blue-900/10 p-3.5">
                  <p className="text-sm font-bold text-gray-900 dark:text-white">Verified badge</p>
                  <ul className="mt-2 space-y-1.5 text-xs text-gray-600 dark:text-gray-300">
                    <li>• Blue checkmark on your profile and all listings</li>
                    <li>• Stand out to buyers as a trusted seller</li>
                    <li>• One-time payment — stays active on your account</li>
                  </ul>
                </div>
              ) : (
                <div>
                  <p className="text-xs font-semibold text-gray-600 dark:text-gray-300 mb-2">Choose boost duration</p>
                  <div className="grid grid-cols-2 gap-2">
                    {BOOST_PLANS.map(option => {
                      const selected = option.days === selectedDays;
                      return (
                        <button
                          key={option.days}
                          type="button"
                          onClick={() => { setSelectedDays(option.days); setErrorMsg(''); }}
                          className={`relative rounded-xl border p-3 text-left transition-all ${
                            selected
                              ? 'border-[#4338CA] bg-[#EEF2FF] dark:bg-indigo-900/20 ring-1 ring-[#4338CA]'
                              : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:border-indigo-300'
                          }`}
                        >
                          {option.badge && (
                            <span className="absolute -top-2 right-2 bg-amber-400 text-[#0F172A] text-[9px] font-extrabold uppercase tracking-wide px-1.5 py-0.5 rounded-full">
                              {option.badge}
                            </span>
                          )}
                          <p className="text-sm font-bold text-gray-900 dark:text-white">{option.label}</p>
                          <p className="text-sm font-extrabold text-[#4338CA] dark:text-indigo-300 mt-0.5">{formatNaira(option.price)}</p>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-gray-400 mt-2">
                    Your listings appear in Featured ads and rank above regular listings while active. Buying again extends your current boost.
                  </p>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">
                  Email for receipt
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={e => { setEmail(e.target.value); setErrorMsg(''); }}
                  placeholder="you@example.com"
                  className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-gray-900 dark:text-gray-100 text-sm placeholder-gray-400 focus:outline-none focus:border-[#4338CA] focus:ring-1 focus:ring-[#4338CA] transition-all"
                  required
                />
              </div>

              <div className="bg-gray-50 dark:bg-gray-800/60 rounded-xl p-3.5 space-y-1.5 text-sm">
                <div className="flex justify-between text-gray-500 dark:text-gray-400">
                  <span>{isVerification ? 'Verified badge' : `Boost — ${plan?.label}`}</span>
                  <span className="text-gray-800 dark:text-gray-200 font-medium">{formatNaira(amount)}</span>
                </div>
                <div className="border-t border-gray-200 dark:border-gray-700 pt-2 flex justify-between font-bold text-gray-900 dark:text-white">
                  <span>Total</span>
                  <span>{formatNaira(amount)}</span>
                </div>
              </div>

              {errorMsg && <p className="text-sm text-red-500">{errorMsg}</p>}

              <button
                type="submit"
                className="w-full bg-[#4338CA] hover:bg-[#3730A3] active:bg-[#312E81] text-white font-bold py-3.5 rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
                </svg>
                Pay {formatNaira(amount)} securely
              </button>
              <p className="text-center text-[11px] text-gray-400">
                Secured by <span className="font-semibold text-gray-600 dark:text-gray-300">Paystack</span> · Activated automatically after payment
              </p>
            </form>
          )}

          {step === 'processing' && (
            <div className="flex flex-col items-center py-10 gap-4">
              <div className="w-12 h-12 rounded-2xl bg-indigo-100 dark:bg-indigo-900/20 flex items-center justify-center">
                <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-[#4338CA]" />
              </div>
              <div className="text-center">
                <p className="font-semibold text-gray-800 dark:text-gray-200">Opening payment window…</p>
                <p className="text-sm text-gray-400 mt-1">Preparing your secure Paystack checkout</p>
              </div>
            </div>
          )}

          {step === 'pending' && (
            <div className="flex flex-col items-center py-8 gap-3">
              <div className="w-16 h-16 rounded-2xl bg-amber-50 dark:bg-amber-900/20 flex items-center justify-center">
                <svg className="w-8 h-8 text-amber-500" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                </svg>
              </div>
              <div className="text-center">
                <p className="font-bold text-gray-900 dark:text-white text-lg">Complete payment in your browser</p>
                <p className="text-sm text-gray-500 mt-1 max-w-xs">
                  After paying, return to NairaBulk. We'll activate your {isVerification ? 'verified badge' : 'boost'} automatically.
                </p>
                {externalPaymentRef.current && (
                  <p className="text-xs text-gray-300 dark:text-gray-600 mt-2 font-mono break-all">{externalPaymentRef.current}</p>
                )}
              </div>
              <button
                onClick={onClose}
                className="w-full mt-3 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
              >
                Back to profile
              </button>
            </div>
          )}

          {step === 'success' && (
            <div className="flex flex-col items-center py-8 gap-3">
              <div className="w-16 h-16 rounded-2xl bg-indigo-100 dark:bg-indigo-900/20 flex items-center justify-center">
                <svg className="w-8 h-8 text-[#4338CA]" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                </svg>
              </div>
              <div className="text-center">
                <p className="font-bold text-gray-900 dark:text-white text-lg">
                  {isVerification ? "You're verified!" : 'Boost activated!'}
                </p>
                <p className="text-sm text-gray-500 mt-1 max-w-xs">
                  {isVerification
                    ? 'Your blue checkmark is now live on your profile and listings.'
                    : `Your listings are now featured for ${plan?.label.toLowerCase() ?? 'the selected period'}.`}
                </p>
                {successRef && <p className="text-xs text-gray-300 dark:text-gray-600 mt-2 font-mono break-all">{successRef}</p>}
              </div>
              <button
                onClick={onClose}
                className="w-full mt-3 bg-[#4338CA] hover:bg-[#3730A3] text-white font-bold py-3 rounded-lg transition-colors"
              >
                Done
              </button>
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
