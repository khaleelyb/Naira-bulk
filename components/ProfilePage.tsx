import React, { useState, useRef, useEffect } from 'react';
import { Icon } from './Icon';
import { User, Product, Theme, Page } from '../types';
import { ProductGrid } from './ProductGrid';
import type { ListingStatusUpdate } from './ListingFreshness';
import { ShareButtons } from './ShareButtons';
import { buildInviteUrl, buildShopUrl, buildTelegramShopUrl, inviteShareText, shopShareText } from '../utils/share';
import { REFERRAL_REWARD_DAYS } from '../utils/referral';
import { canInstallPwa, promptInstallPwa, subscribePwaInstall } from '../services/pwa';
import { HelpSupportPage } from './HelpSupportPage';
import { ChangePasswordModal } from './ChangePasswordModal';
import { PrivacyPage } from './PrivacyPage';
import { TermsPage } from './TermsPage';
import { MonetizationModal } from './MonetizationModal';
import { CATEGORIES } from '../constants';
import { VERIFICATION_PRICE_NGN, BOOST_PLANS, formatNaira, isActiveBoost } from '../utils/monetization';
import {
  LISTING_LIFETIME_DAYS,
  formatBoostTimeLeft,
  getListingLifecycleState,
  isBoostEndingSoon,
  isListingExpiringSoon,
} from '../utils/listingLifecycle';
import type { PaymentVerifyResult } from '../services/paymentService';


const VerifiedBadge = () => (
  <svg className="w-6 h-6 text-blue-500 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor" title="Verified account">
    <path fillRule="evenodd" d="M8.603 3.799A4.49 4.49 0 0 1 12 2.25c1.357 0 2.573.6 3.397 1.549a4.49 4.49 0 0 1 3.498 1.307 4.491 4.491 0 0 1 1.307 3.497A4.49 4.49 0 0 1 21.75 12a4.49 4.49 0 0 1-1.549 3.397 4.491 4.491 0 0 1-1.307 3.497 4.491 4.491 0 0 1-3.497 1.307A4.49 4.49 0 0 1 12 21.75a4.49 4.49 0 0 1-3.397-1.549 4.491 4.491 0 0 1-3.497-1.307 4.491 4.491 0 0 1-1.307-3.497A4.49 4.49 0 0 1 2.25 12a4.49 4.49 0 0 1 1.549-3.397 4.491 4.491 0 0 1 1.307-3.497 4.491 4.491 0 0 1 3.497-1.307Zm7.007 6.387a.75.75 0 1 0-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.094l3.75-5.25Z" clipRule="evenodd" />
  </svg>
);

interface ProfilePageProps {
  currentUser: User | null;
  onLogout: () => void;
  onUpdateProfilePicture: (newPictureUrl: string) => void;
  setActivePage: (page: Page) => void;
  userProducts: Product[];
  onMessageSeller: (product: Product) => void;
  savedProductIds: Set<string>;
  onToggleSave: (productId: string) => void;
  onSelectProduct: (product: Product) => void;
  onEditProduct: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<boolean>;
  onMonetizationSuccess: (result: PaymentVerifyResult) => void;
  onStatusChanged?: (update: ListingStatusUpdate) => void;
}

const ThemeSelector: React.FC<{ theme: Theme; setTheme: (t: Theme) => void }> = ({ theme, setTheme }) => (
  <div className="px-4 py-3">
    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2.5">Appearance</p>
    <div className="flex gap-2 bg-gray-100 dark:bg-gray-800 p-1 rounded-xl">
      {(['light', 'dark', 'system'] as Theme[]).map(t => (
        <button
          key={t}
          onClick={() => setTheme(t)}
          className={`flex-1 py-1.5 text-xs font-semibold rounded-lg capitalize transition-all ${
            theme === t
              ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm'
              : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
          }`}
        >
          {t}
        </button>
      ))}
    </div>
  </div>
);

export const ProfilePage: React.FC<ProfilePageProps> = ({
  currentUser, onLogout, onUpdateProfilePicture, setActivePage,
  userProducts, onMessageSeller, savedProductIds, onToggleSave,
  onSelectProduct, onEditProduct, onDeleteProduct, theme, setTheme,
  onChangePassword, onMonetizationSuccess, onStatusChanged,
}) => {
  const [newImagePreview, setNewImagePreview] = useState<string | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [listingCategoryFilter, setListingCategoryFilter] = useState('All');
  const [monetizationPurpose, setMonetizationPurpose] = useState<'verification' | 'boost' | null>(null);
  const [installAvailable, setInstallAvailable] = useState(canInstallPwa());
  const [now, setNow] = useState(() => Date.now());
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => subscribePwaInstall(setInstallAvailable), []);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const handleInstallApp = async () => {
    await promptInstallPwa();
    setInstallAvailable(canInstallPwa());
  };

  if (!currentUser) {
    return <div className="text-center py-20"><p>Please log in to see your profile.</p></div>;
  }

  if (showHelp) return <HelpSupportPage onClose={() => setShowHelp(false)} />;
  if (showPrivacy) return <PrivacyPage onClose={() => setShowPrivacy(false)} />;
  if (showTerms) return <TermsPage onClose={() => setShowTerms(false)} />;

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => setNewImagePreview(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const isAdmin = currentUser.isAdmin;
  const isSeller = !isAdmin;
  const boosted = isActiveBoost(currentUser);
  const boostEndingSoon = boosted && isBoostEndingSoon(currentUser, now);
  const boostTimeLeft = currentUser.boostedUntil ? formatBoostTimeLeft(currentUser.boostedUntil, now) : '';
  const boostedUntilLabel = currentUser.boostedUntil
    ? new Date(currentUser.boostedUntil).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })
    : null;
  const expireSoonCount = userProducts.filter(p => isListingExpiringSoon(p, now)).length;
  const expiredCount = userProducts.filter(p => getListingLifecycleState(p, now).expired).length;
  const listingCategories = Array.from(new Set([...CATEGORIES, ...userProducts.map(p => p.category)]));
  const filteredUserProducts = listingCategoryFilter === 'All'
    ? userProducts
    : userProducts.filter(p => p.category === listingCategoryFilter);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">

      {/* Profile Hero */}
      <div className="bg-white dark:bg-gray-900 border-b border-gray-100 dark:border-gray-800">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8">
          <div className="flex flex-col items-center text-center">
            <div className="relative group mb-4">
              <img
                src={newImagePreview || currentUser.profilePicture}
                alt={currentUser.name}
                className="w-24 h-24 rounded-2xl object-cover shadow-lg ring-4 ring-indigo-50 dark:ring-indigo-900/20"
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                className="absolute inset-0 bg-black/0 group-hover:bg-black/40 flex items-center justify-center rounded-2xl transition-all duration-200"
              >
                <Icon name="pencil" className="w-6 h-6 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
              </button>
              <input type="file" ref={fileInputRef} onChange={handleImageSelect} accept="image/*" className="hidden" />
            </div>

            {newImagePreview && (
              <div className="flex items-center gap-2 mb-3">
                <button
                  onClick={() => { onUpdateProfilePicture(newImagePreview); setNewImagePreview(null); }}
                  className="bg-indigo-500 text-white text-sm font-semibold px-4 py-1.5 rounded-xl hover:bg-indigo-600 transition-colors"
                >
                  Save Photo
                </button>
                <button
                  onClick={() => setNewImagePreview(null)}
                  className="bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 text-sm font-semibold px-4 py-1.5 rounded-xl hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                >
                  Cancel
                </button>
              </div>
            )}

            <div className="flex items-center justify-center gap-1.5">
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{currentUser.name}</h1>
              {currentUser.isVerified && <VerifiedBadge />}
            </div>
            <p className="text-gray-400 dark:text-gray-500 text-sm mt-0.5">@{currentUser.username}</p>

            <div className="flex items-center gap-2 mt-2 flex-wrap justify-center">
              {isAdmin && (
                <span className="flex items-center gap-1 bg-gradient-to-r from-red-500 to-indigo-500 text-white text-xs font-bold px-2.5 py-1 rounded-full shadow-sm">
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" />
                  </svg>
                  Admin
                </span>
              )}
              {isSeller && (
                <span className="flex items-center gap-1 bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-400 text-xs font-bold px-2.5 py-1 rounded-full">
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 21v-7.5a.75.75 0 0 1 .75-.75h3a.75.75 0 0 1 .75.75V21m-4.5 0H2.36m11.14 0H18m0 0h3.64m-1.39 0V9.349M3.75 21V9.349m0 0a3.001 3.001 0 0 0 3.75-.615A2.993 2.993 0 0 0 9.75 9.75c.896 0 1.7-.393 2.25-1.016a2.993 2.993 0 0 0 2.25 1.016c.896 0 1.7-.393 2.25-1.015a3.001 3.001 0 0 0 3.75.614m-16.5 0a3.004 3.004 0 0 1-.621-4.72l1.189-1.19A1.5 1.5 0 0 1 5.378 3h13.243a1.5 1.5 0 0 1 1.06.44l1.19 1.189a3 3 0 0 1-.621 4.72M6.75 18h3.75a.75.75 0 0 0 .75-.75V13.5a.75.75 0 0 0-.75-.75H6.75a.75.75 0 0 0-.75.75v3.75c0 .414.336.75.75.75Z" />
                  </svg>
                  Seller
                </span>
              )}
              {isSeller && boosted && (
                <span className="flex items-center gap-1 bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 text-xs font-bold px-2.5 py-1 rounded-full">
                  <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                    <path fillRule="evenodd" d="M9 4.5a.75.75 0 0 1 .721.544l.813 2.846a3.75 3.75 0 0 0 2.576 2.576l2.846.813a.75.75 0 0 1 0 1.442l-2.846.813a3.75 3.75 0 0 0-2.576 2.576l-.813 2.846a.75.75 0 0 1-1.442 0l-.813-2.846a3.75 3.75 0 0 0-2.576-2.576l-2.846-.813a.75.75 0 0 1 0-1.442l2.846-.813A3.75 3.75 0 0 0 7.466 7.89l.813-2.846A.75.75 0 0 1 9 4.5Z" clipRule="evenodd" />
                  </svg>
                  Boosted{boostedUntilLabel ? ` until ${boostedUntilLabel}` : ''}
                </span>
              )}
            </div>

            <div className="flex items-center gap-6 mt-4">
              <div className="text-center">
                <p className="text-xl font-bold text-gray-900 dark:text-white">{userProducts.length}</p>
                <p className="text-xs text-gray-400">Listings</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-6 space-y-4">

        {/* Share my store */}
        {isSeller && (
          <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#EEF2FF] dark:bg-indigo-900/20 flex items-center justify-center flex-shrink-0">
                <svg className="w-5 h-5 text-[#4338CA]" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 0 0 3 8.25v10.5A2.25 2.25 0 0 0 5.25 21h10.5A2.25 2.25 0 0 0 18 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
                </svg>
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-gray-900 dark:text-white">Share my store</p>
                <p className="text-xs text-gray-400 mt-0.5">One link to all your listings — share it with buyers</p>
              </div>
            </div>
            <ShareButtons
              className="mt-3"
              url={buildShopUrl(currentUser.id, currentUser.referralCode)}
              telegramUrl={buildTelegramShopUrl(currentUser.id, currentUser.referralCode)}
              text={shopShareText(currentUser)}
              title={`${currentUser.name} — NairaBulk`}
            />
          </div>
        )}

        {/* Referral / invite friends */}
        {currentUser.referralCode && (
          <div className="bg-gradient-to-r from-[#EEF2FF] to-amber-50 dark:from-indigo-950/40 dark:to-amber-950/20 rounded-2xl border border-indigo-100 dark:border-indigo-900/40 p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-gray-900 dark:text-white">Invite friends, earn a boost</p>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  When a friend signs up with your link, you both get a free {REFERRAL_REWARD_DAYS}-day listing boost.
                </p>
              </div>
              <span className="flex-shrink-0 text-[9.5px] font-bold uppercase tracking-wide bg-white/80 dark:bg-gray-900/60 text-[#4338CA] dark:text-indigo-300 px-2 py-0.5 rounded-full whitespace-nowrap">
                +{REFERRAL_REWARD_DAYS} days each
              </span>
            </div>
            <div className="mt-3 flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">Your code</span>
              <span className="font-mono text-sm font-extrabold tracking-[0.18em] text-[#4338CA] dark:text-indigo-300 bg-white/80 dark:bg-gray-900/60 px-2.5 py-1 rounded-lg border border-indigo-100 dark:border-indigo-900/40 select-all">
                {currentUser.referralCode}
              </span>
            </div>
            <ShareButtons
              className="mt-3"
              url={buildInviteUrl(currentUser.referralCode)}
              text={inviteShareText(REFERRAL_REWARD_DAYS)}
              title="Join NairaBulk"
            />
          </div>
        )}

        {/* Admin Panel Button */}
        {isAdmin && (
          <button
            onClick={() => setActivePage('admin')}
            className="w-full flex items-center gap-3 p-4 bg-gradient-to-r from-gray-900 to-gray-800 dark:from-gray-800 dark:to-gray-900 text-white rounded-2xl hover:from-gray-800 hover:to-gray-700 transition-all shadow-lg group"
          >
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-red-500 to-indigo-500 flex items-center justify-center flex-shrink-0 shadow-md">
              <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" />
              </svg>
            </div>
            <div className="flex-1 text-left">
              <p className="font-bold text-sm">Admin Dashboard</p>
              <p className="text-xs text-gray-400">Manage users, products & analytics</p>
            </div>
            <svg className="w-4 h-4 text-gray-400 group-hover:text-white transition-colors" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
            </svg>
          </button>
        )}

        {/* Safe Deal (buyer protection) */}
        <button
          onClick={() => setActivePage('orders')}
          className="w-full flex items-center gap-3 p-4 bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 hover:border-indigo-200 dark:hover:border-indigo-800/60 transition-all shadow-sm group text-left"
        >
          <div className="w-10 h-10 rounded-xl bg-[#EEF2FF] dark:bg-indigo-900/20 flex items-center justify-center flex-shrink-0">
            <svg className="w-5 h-5 text-[#4338CA]" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" />
            </svg>
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-bold text-[14px] text-gray-900 dark:text-white flex items-center gap-1.5">
              Safe Deal
              <span className="text-[9.5px] font-bold uppercase tracking-wide bg-[#EEF2FF] dark:bg-indigo-900/20 text-[#4338CA] px-1.5 py-0.5 rounded">Protected</span>
            </p>
            <p className="text-[11.5px] text-gray-400 mt-0.5">Track your orders, payments & confirm delivery</p>
          </div>
          <svg className="w-4 h-4 text-gray-300 dark:text-gray-600 group-hover:text-[#4338CA] transition-colors flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
          </svg>
        </button>

        {/* Seller Orders Button */}
        {(isSeller || isAdmin) && (
          <button
            onClick={() => setActivePage('seller-orders')}
            className="w-full flex items-center gap-3 p-4 bg-gradient-to-r from-[#0F172A] to-[#4338CA] text-white rounded-2xl hover:from-[#1E293B] hover:to-[#3730A3] transition-all shadow-lg shadow-indigo-200 dark:shadow-indigo-900/30 group"
          >
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center flex-shrink-0">
              <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 21v-7.5a.75.75 0 0 1 .75-.75h3a.75.75 0 0 1 .75.75V21m-4.5 0H2.36m11.14 0H18m0 0h3.64m-1.39 0V9.349M3.75 21V9.349m0 0a3.001 3.001 0 0 0 3.75-.615A2.993 2.993 0 0 0 9.75 9.75c.896 0 1.7-.393 2.25-1.016a2.993 2.993 0 0 0 2.25 1.016c.896 0 1.7-.393 2.25-1.015a3.001 3.001 0 0 0 3.75.614m-16.5 0a3.004 3.004 0 0 1-.621-4.72l1.189-1.19A1.5 1.5 0 0 1 5.378 3h13.243a1.5 1.5 0 0 1 1.06.44l1.19 1.189a3 3 0 0 1-.621 4.72M6.75 18h3.75a.75.75 0 0 0 .75-.75V13.5a.75.75 0 0 0-.75-.75H6.75a.75.75 0 0 0-.75.75v3.75c0 .414.336.75.75.75Z" />
              </svg>
            </div>
            <div className="flex-1 text-left">
              <p className="font-bold text-sm">My Store Orders</p>
              <p className="text-xs text-indigo-100">View buyer details, confirm deliveries &amp; more</p>
            </div>
            <svg className="w-4 h-4 text-indigo-200 group-hover:text-white transition-colors" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
            </svg>
          </button>
        )}

        {/* Paid verification & boosts */}
        {isSeller && (
          <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 overflow-hidden shadow-sm">
            <div className="px-4 pt-4 pb-2 flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-gray-900 dark:text-white">Grow your store</p>
                <p className="text-xs text-gray-400">Get verified and boost your listings</p>
              </div>
              <span className="text-[9.5px] font-bold uppercase tracking-wide bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400 px-2 py-0.5 rounded-full whitespace-nowrap">
                Monetization
              </span>
            </div>
            <div className="divide-y divide-gray-50 dark:divide-gray-800">
              <div className="flex items-center gap-3 px-4 py-3.5">
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-900/20 flex items-center justify-center flex-shrink-0">
                  <VerifiedBadge />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-sm text-gray-900 dark:text-white flex items-center gap-1.5">
                    Verified badge
                    {currentUser.isVerified && (
                      <span className="text-[9px] font-bold uppercase tracking-wide bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 px-1.5 py-0.5 rounded">Active</span>
                    )}
                  </p>
                  <p className="text-[11.5px] text-gray-400 mt-0.5">
                    {currentUser.isVerified
                      ? 'Your blue checkmark is live on your profile and listings.'
                      : `Blue check on your profile and listings · ${formatNaira(VERIFICATION_PRICE_NGN)} one-time`}
                  </p>
                </div>
                {!currentUser.isVerified && (
                  <button
                    onClick={() => setMonetizationPurpose('verification')}
                    className="flex-shrink-0 bg-[#4338CA] hover:bg-[#3730A3] text-white text-xs font-bold px-3 py-2 rounded-xl transition-colors"
                  >
                    Get verified
                  </button>
                )}
              </div>
              <div className="flex items-center gap-3 px-4 py-3.5">
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-900/20 flex items-center justify-center flex-shrink-0">
                  <svg className="w-5 h-5 text-amber-500" viewBox="0 0 24 24" fill="currentColor">
                    <path fillRule="evenodd" d="M9 4.5a.75.75 0 0 1 .721.544l.813 2.846a3.75 3.75 0 0 0 2.576 2.576l2.846.813a.75.75 0 0 1 0 1.442l-2.846.813a3.75 3.75 0 0 0-2.576 2.576l-.813 2.846a.75.75 0 0 1-1.442 0l-.813-2.846a3.75 3.75 0 0 0-2.576-2.576l-2.846-.813a.75.75 0 0 1 0-1.442l2.846-.813A3.75 3.75 0 0 0 7.466 7.89l.813-2.846A.75.75 0 0 1 9 4.5Z" clipRule="evenodd" />
                  </svg>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-sm text-gray-900 dark:text-white flex items-center gap-1.5">
                    Boost listings
                    {boosted && (
                      <span className="text-[9px] font-bold uppercase tracking-wide bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400 px-1.5 py-0.5 rounded">Active</span>
                    )}
                  </p>
                  <p className="text-[11.5px] text-gray-400 mt-0.5">
                    {boosted
                      ? `Featured placement${boostedUntilLabel ? ` until ${boostedUntilLabel}` : ''}.`
                      : `Featured ads & higher placement · from ${formatNaira(BOOST_PLANS[0].price)}`}
                  </p>
                  {boostEndingSoon && (
                    <p className="mt-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                      Your boost ends in {boostTimeLeft} — extend to keep featured placement.
                    </p>
                  )}
                </div>
                <button
                  onClick={() => setMonetizationPurpose('boost')}
                  className="flex-shrink-0 bg-amber-400 hover:bg-amber-500 text-[#0F172A] text-xs font-bold px-3 py-2 rounded-xl transition-colors"
                >
                  {boosted ? 'Extend' : 'Boost'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Settings Card */}
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 overflow-hidden divide-y divide-gray-50 dark:divide-gray-800">

          <button
            onClick={() => setActivePage('edit-profile')}
            className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors text-left"
          >
            <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-900/20 flex items-center justify-center flex-shrink-0">
              <Icon name="pencil" className="w-4 h-4 text-blue-500" />
            </div>
            <span className="flex-1 text-sm font-medium text-gray-700 dark:text-gray-300">Edit Profile</span>
            <Icon name="chevron-right" className="w-4 h-4 text-gray-300 dark:text-gray-600" />
          </button>

          <button
            onClick={() => setShowChangePassword(true)}
            className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors text-left"
          >
            <div className="w-8 h-8 rounded-xl bg-purple-50 dark:bg-purple-900/20 flex items-center justify-center flex-shrink-0">
              <svg className="w-4 h-4 text-purple-500" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25a3 3 0 0 1 3 3m3 0a6 6 0 0 1-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 0 1 21.75 8.25Z" />
              </svg>
            </div>
            <div className="flex-1">
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Change Password</span>
              <p className="text-xs text-gray-400 mt-0.5">Update your login password</p>
            </div>
            <Icon name="chevron-right" className="w-4 h-4 text-gray-300 dark:text-gray-600" />
          </button>

          <ThemeSelector theme={theme} setTheme={setTheme} />

          {/* Subtle PWA install row — only appears when the browser offers installation */}
          {installAvailable && (
            <button
              onClick={handleInstallApp}
              className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors text-left"
            >
              <div className="w-8 h-8 rounded-xl bg-gray-50 dark:bg-gray-800 flex items-center justify-center flex-shrink-0">
                <svg className="w-4 h-4 text-gray-500 dark:text-gray-400" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                </svg>
              </div>
              <div className="flex-1">
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Install App</span>
                <p className="text-xs text-gray-400 mt-0.5">Add NairaBulk to your home screen</p>
              </div>
              <Icon name="chevron-right" className="w-4 h-4 text-gray-300 dark:text-gray-600" />
            </button>
          )}

          <button
            onClick={() => setShowHelp(true)}
            className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors text-left"
          >
            <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 flex items-center justify-center flex-shrink-0">
              <svg className="w-4 h-4 text-indigo-500" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.879 7.519c1.171-1.025 3.071-1.025 4.242 0 1.172 1.025 1.172 2.687 0 3.712-.203.179-.43.326-.67.442-.745.361-1.45.999-1.45 1.827v.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 5.25h.008v.008H12v-.008Z" />
              </svg>
            </div>
            <span className="flex-1 text-sm font-medium text-gray-700 dark:text-gray-300">Help & Support</span>
            <Icon name="chevron-right" className="w-4 h-4 text-gray-300 dark:text-gray-600" />
          </button>
        </div>

        {/* Log Out */}
        <button
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 py-3 text-sm font-semibold text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/10 rounded-2xl border border-red-100 dark:border-red-900/30 transition-colors"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6a2.25 2.25 0 0 0-2.25 2.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15M12 9l-3 3m0 0 3 3m-3-3h12.75" />
          </svg>
          Log Out
        </button>

        {/* Privacy & Terms */}
        <div className="flex items-center justify-center gap-4 pt-2 pb-4">
          <button onClick={() => setShowPrivacy(true)} className="text-xs text-gray-400 hover:text-indigo-500 dark:hover:text-indigo-400 transition-colors">
            Privacy Policy
          </button>
          <span className="text-gray-200 dark:text-gray-700">·</span>
          <button onClick={() => setShowTerms(true)} className="text-xs text-gray-400 hover:text-indigo-500 dark:hover:text-indigo-400 transition-colors">
            Terms of Service
          </button>
        </div>
      </div>

      {/* My Listings */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold text-gray-900 dark:text-white">My Listings</h2>
            {expireSoonCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300 px-2.5 py-1 text-[11px] font-bold">
                {expireSoonCount} listing{expireSoonCount === 1 ? ' expires' : 's expire'} soon
              </span>
            )}
            {expiredCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 dark:bg-rose-900/20 text-rose-700 dark:text-rose-300 px-2.5 py-1 text-[11px] font-bold">
                {expiredCount} expired
              </span>
            )}
          </div>
          {isAdmin && (
            <select
              value={listingCategoryFilter}
              onChange={e => setListingCategoryFilter(e.target.value)}
              className="px-3 py-2 text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="All">All Categories</option>
              {listingCategories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
            </select>
          )}
        </div>
        <div className="mb-4 flex items-start gap-3 rounded-2xl border border-indigo-100 dark:border-indigo-900/40 bg-[#EEF2FF] dark:bg-indigo-900/10 px-4 py-3 text-[#3730A3] dark:text-indigo-200">
          <svg className="mt-0.5 h-4 w-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
          </svg>
          <p className="text-[12px] leading-relaxed">
            Listings stay live for <b>{LISTING_LIFETIME_DAYS} days</b> after posting or renewal, then disappear from browse.
            Tap <b>“Still available”</b> on any listing to renew it for another {LISTING_LIFETIME_DAYS} days. Marking an item <b>Sold</b> or <b>Unavailable</b> hides it from buyers until you relist it.
          </p>
        </div>
        {filteredUserProducts.length > 0 ? (
          <ProductGrid
            products={filteredUserProducts}
            onMessageSeller={onMessageSeller}
            savedProductIds={savedProductIds}
            onToggleSave={onToggleSave}
            onSelectProduct={onSelectProduct}
            onStatusChanged={onStatusChanged}
          >
            {({ product }: { product: Product }) => (
              <div className="flex justify-end gap-3 px-3.5 pb-3 -mt-1">
                <button onClick={() => onEditProduct(product)} className="text-xs font-semibold text-blue-500 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-900/20 px-2.5 py-1 rounded-lg transition-colors">Edit</button>
                <button onClick={() => onDeleteProduct(product.id)} className="text-xs font-semibold text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/20 px-2.5 py-1 rounded-lg transition-colors">Delete</button>
              </div>
            )}
          </ProductGrid>
        ) : (
          <div className="text-center py-16 bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800">
            <div className="text-4xl mb-3">📦</div>
            <h3 className="font-bold text-gray-800 dark:text-gray-200">No listings yet</h3>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Post your first ad to get started.</p>
          </div>
        )}
      </div>

      {/* Change Password Modal */}
      <ChangePasswordModal
        isOpen={showChangePassword}
        onClose={() => setShowChangePassword(false)}
        onChangePassword={onChangePassword}
      />

      {/* Verification / Boost checkout */}
      {monetizationPurpose && (
        <MonetizationModal
          isOpen={!!monetizationPurpose}
          onClose={() => setMonetizationPurpose(null)}
          currentUser={currentUser}
          purpose={monetizationPurpose}
          onPaymentSuccess={onMonetizationSuccess}
        />
      )}
    </div>
  );
};
