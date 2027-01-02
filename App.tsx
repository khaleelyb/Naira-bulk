import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { Header } from './components/Header';
import { HomePage } from './components/HomePage';
import { BuyerOrdersPage } from './components/BuyerOrdersPage';
import { ProductGrid } from './components/ProductGrid';
import { Footer } from './components/Footer';
import { AddProductModal } from './components/AddProductModal';
import { BottomNav } from './components/BottomNav';
import { SavedPage } from './components/SavedPage';
import { MessagesPage } from './components/MessagesPage';
import { ProfilePage } from './components/ProfilePage';
import { EditProfilePage } from './components/EditProfilePage';
import { AuthModal, AuthData } from './components/AuthModal';
import { AuthPrompt } from './components/AuthPrompt';
import { ProductDetailPage } from './components/ProductDetailPage';
import { ShopProductsPage } from './components/ShopProductsPage';
import { AdminDashboard } from './components/AdminDashboard';
import { Toast } from './components/Toast';
import { Product, User, Theme, Message, MessageThread, Page, Announcement, AnnouncementKind } from './types';
import type { ListingStatusUpdate } from './components/ListingFreshness';
import { isListingActive } from './utils/listingLifecycle';
import { ChatView } from './components/ChatView';
import { MessageModal } from './components/MessageModal';
import * as db from './services/dbService';
import type { Order, UserPurchase, BuyRequest } from './services/dbService'; // ADDED: Order type import
import type { BuyRequestDetails } from './components/PaymentModal';
import { isSupabaseConfigured } from './services/supabase_client';
import { supabase } from './services/supabase_client';
import { changeUserPassword } from './services/dbService';
import {
  addPendingPayment,
  getPendingPayments,
  removePendingPayment,
  verifyPayment,
  type PendingPayment,
  type PaymentVerifyResult,
} from './services/paymentService';
import { SellerOrdersPage } from './components/SellerOrdersPage';
import { ALL_NIGERIA } from './constants';
import { applyAdminGate } from './utils/admin';
import { canTransitionOrder, isAutoReleasableOrder, ORDER_STATUS_LABELS } from './utils/orderStatus';
import { captureAttributionFromUrl, clearStoredAttribution, getStoredReferralCode, getStoredUtm, REFERRAL_REWARD_DAYS, rememberReferralCode } from './utils/referral';
import { parseTelegramPaymentStartParam, parseTelegramRequestsStartParam, parseTelegramStartParam } from './utils/share';
import { interleaveBySeller } from './utils/feed';
import {
  getTelegramStartParam,
  initTelegramWebApp,
  isTelegramMiniApp,
  loginWithTelegram,
  syncTelegramChrome,
  showTelegramBackButton,
  hideTelegramBackButton,
} from './services/telegram';

const isActiveBoosted = (user: User) =>
  user.isBoosted && (!user.boostedUntil || new Date(user.boostedUntil) > new Date());
const App: React.FC = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [orders, setOrders] = useState<Order[]>([]); // ADDED: orders state
  const [buyRequests, setBuyRequests] = useState<BuyRequest[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [, setBuyRequestTick] = useState(0);
  const [purchases, setPurchases] = useState<UserPurchase[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [savedProductIds, setSavedProductIds] = useState<Set<string>>(new Set());
  const [threads, setThreads] = useState<MessageThread[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const sessionCategoryPick = new Map<string, string>();

  // UI State
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedShop, setSelectedShop] = useState<User | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [location, setLocation] = useState<string>(() => {
    try { return localStorage.getItem('nairabulk-location') || ALL_NIGERIA; } catch { return ALL_NIGERIA; }
  });
  const [activePage, setActivePage] = useState<Page>('home');
  const [buyerOrdersInitialTab, setBuyerOrdersInitialTab] = useState<'requests' | null>(null);
  const [sellerOrdersInitialView, setSellerOrdersInitialView] = useState<'requests' | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [listingClock, setListingClock] = useState(() => Date.now());
  const [toast, setToast] = useState<{ message: string; id: number } | null>(null);
  const [theme, setTheme] = useState<Theme>(db.getTheme);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  // threadId -> last message timestamp the user has seen (persisted locally)
  const [readThreads, setReadThreads] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem('nairabulk-read-threads') || '{}'); } catch { return {}; }
  });
  const scrollPosition = useRef(0);
  const shouldRestoreScroll = useRef(false);
  const deepLinkApplied = useRef(false);

  // Modals
  const [isAddProductModalOpen, setIsAddProductModalOpen] = useState(false);
  const [productToEdit, setProductToEdit] = useState<Product | null>(null);
  const [importedProductData, setImportedProductData] = useState<{
    title?: string; price?: number | string; description?: string; images?: string[];
    image?: string; category?: string; url?: string;
  } | null>(null);
  const [authModal, setAuthModal] = useState<{ isOpen: boolean; view: 'login' | 'register' }>({ isOpen: false, view: 'login' });
  const [messageModal, setMessageModal] = useState<{ isOpen: boolean; product: Product | null }>({ isOpen: false, product: null });
  const [pendingPayments, setPendingPayments] = useState<PendingPayment[]>([]);
  const paymentReturnRef = useRef<string | null>(null);

  // Remember ?ref=CODE and UTM parameters from shared/marketing links until signup.
  useEffect(() => {
    captureAttributionFromUrl();
  }, []);

  // Telegram Mini App: initialize once and silently authenticate with signed initData.
  useEffect(() => {
    if (!isTelegramMiniApp()) return;
    initTelegramWebApp();
    let cancelled = false;

    const silentLogin = async () => {
      const telegramUser = await loginWithTelegram();
      if (cancelled || !telegramUser) return;
      setCurrentUser(telegramUser);
      setUsers(prev => {
        const exists = prev.some(u => u.id === telegramUser.id);
        return exists
          ? prev.map(u => u.id === telegramUser.id ? telegramUser : u)
          : [telegramUser, ...prev];
      });
    };

    silentLogin();
    return () => { cancelled = true; };
  }, []);

  const refreshMarketplaceData = useCallback(async () => {
    try {
      if (currentUser?.id) await db.expireBuyRequests();
      const [productsData, usersData, threadsData, ordersData, purchasesData, buyRequestsData, announcementsData] = await Promise.all([
        db.getProducts(), db.getUsers(), db.getThreads(), db.getOrders(),
        currentUser?.id ? db.getPurchases() : Promise.resolve([]),
        currentUser?.id ? db.getBuyRequests() : Promise.resolve([]),
        db.getAnnouncements(),
      ]);
      setProducts(productsData);
      setUsers(usersData);
      setThreads(threadsData);
      setOrders(ordersData);
      setPurchases(purchasesData);
      setBuyRequests(buyRequestsData);
      setAnnouncements(announcementsData);
      if (currentUser?.id) {
        const [savedIds, freshUser] = await Promise.all([
          db.getSavedProductIds(currentUser.id),
          db.getUser(currentUser.id),
        ]);
        setSavedProductIds(savedIds);
        if (freshUser) {
          setCurrentUser(prev => (prev && prev.id === freshUser.id ? freshUser : prev));
        }
      }
    } catch (err) {
      console.error('refreshMarketplaceData:', err);
    }
  }, [currentUser?.id]);

  const reconcilePendingPayments = useCallback(async () => {
    if (!currentUser?.id) return;
    const pending = getPendingPayments(currentUser.id);
    if (!pending.length) {
      setPendingPayments(prev => (prev.length ? [] : prev));
      return;
    }

    const confirmedRefs: string[] = [];
    const confirmedResults: PaymentVerifyResult[] = [];
    let changed = false;
    for (const payment of pending) {
      const result = await verifyPayment(payment.reference);
      if (!result) continue;
      if (result.status === 'success') {
        removePendingPayment(payment.reference);
        confirmedRefs.push(payment.reference);
        confirmedResults.push(result);
        changed = true;
      } else if (['failed', 'abandoned', 'reversed'].includes(result.status)) {
        removePendingPayment(payment.reference);
        changed = true;
      }
    }

    if (!changed) return;
    setPendingPayments(getPendingPayments(currentUser.id));
    await refreshMarketplaceData();
    if (confirmedRefs.length) {
      const single = confirmedResults.length === 1 ? confirmedResults[0] : null;
      const message = single?.kind === 'monetization' || single?.purpose
        ? (single.purpose === 'verification'
            ? '✅ Verification activated — your blue checkmark is live!'
            : '🚀 Boost activated — your listings are now featured!')
        : 'Payment confirmed — your order is now marked as Paid.';
      setToast({ message, id: Date.now() });
      window.dispatchEvent(new CustomEvent('nairabulk:payment-confirmed', {
        detail: { references: confirmedRefs, results: confirmedResults },
      }));
      const targetPage = single?.kind === 'order' || single?.orderId
        ? 'orders'
        : single?.kind === 'monetization'
          ? 'profile'
          : null;
      if (targetPage) {
        window.history.pushState({ page: targetPage }, '', `#${targetPage}`);
        setBuyerOrdersInitialTab(null);
        setSellerOrdersInitialView(null);
        setSelectedProduct(null);
        setActiveThreadId(null);
        setSelectedCategory(null);
        setSelectedShop(null);
        setActivePage(targetPage);
      }
    }
  }, [currentUser?.id, refreshMarketplaceData]);

  useEffect(() => {
    const syncPendingPayments = () => setPendingPayments(getPendingPayments(currentUser?.id));
    syncPendingPayments();
    window.addEventListener('nairabulk:pending-payment', syncPendingPayments);
    return () => window.removeEventListener('nairabulk:pending-payment', syncPendingPayments);
  }, [currentUser?.id]);

  // Paystack hosted checkout returns via ?payment_reference=... (or Paystack's
  // default ?trxref=...&reference=... when using the dashboard callback URL).
  // Telegram Mini App payments return via the Mini App deeplink with
  // startapp=pay_<reference>. Remember the reference and verify once signed in.
  useEffect(() => {
    const url = new URL(window.location.href);
    const queryReference =
      url.searchParams.get('payment_reference') ||
      url.searchParams.get('reference') ||
      url.searchParams.get('trxref');
    if (queryReference) {
      paymentReturnRef.current = queryReference;
      url.searchParams.delete('payment_reference');
      url.searchParams.delete('reference');
      url.searchParams.delete('trxref');
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    }

    const paymentStart = parseTelegramPaymentStartParam(getTelegramStartParam());
    if (paymentStart && !paymentReturnRef.current) {
      let alreadyHandled = false;
      try {
        const handled = JSON.parse(sessionStorage.getItem('nairabulk-tg-pay-handled') || '[]');
        alreadyHandled = Array.isArray(handled) && handled.includes(paymentStart.reference);
        if (!alreadyHandled) {
          handled.push(paymentStart.reference);
          sessionStorage.setItem('nairabulk-tg-pay-handled', JSON.stringify(handled.slice(-20)));
        }
      } catch { /* sessionStorage unavailable */ }
      if (!alreadyHandled) paymentReturnRef.current = paymentStart.reference;
    }
  }, []);

  useEffect(() => {
    const reference = paymentReturnRef.current;
    if (!reference || !currentUser?.id) return;
    paymentReturnRef.current = null;
    addPendingPayment(reference, '', currentUser.id);
    setPendingPayments(getPendingPayments(currentUser.id));
    window.dispatchEvent(new Event('nairabulk:pending-payment'));
  }, [currentUser?.id]);

  // Reconcile after returning from the external Paystack window or reconnecting.
  useEffect(() => {
    let inFlight = false;
    let lastRun = 0;
    const refreshOnReturn = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (inFlight || now - lastRun < 1500) return;
      lastRun = now;
      inFlight = true;
      void Promise.allSettled([refreshMarketplaceData(), reconcilePendingPayments()])
        .finally(() => { inFlight = false; });
    };
    document.addEventListener('visibilitychange', refreshOnReturn);
    window.addEventListener('focus', refreshOnReturn);
    window.addEventListener('pageshow', refreshOnReturn);
    window.addEventListener('online', refreshOnReturn);
    const wa = window.Telegram?.WebApp;
    wa?.onEvent?.('activated', refreshOnReturn);
    return () => {
      document.removeEventListener('visibilitychange', refreshOnReturn);
      window.removeEventListener('focus', refreshOnReturn);
      window.removeEventListener('pageshow', refreshOnReturn);
      window.removeEventListener('online', refreshOnReturn);
      wa?.offEvent?.('activated', refreshOnReturn);
    };
  }, [refreshMarketplaceData, reconcilePendingPayments]);

  // While a hosted payment is pending, poll its status briefly until it settles.
  useEffect(() => {
    if (!currentUser?.id || pendingPayments.length === 0) return;
    const check = () => {
      if (document.visibilityState === 'hidden') return;
      void reconcilePendingPayments();
    };
    check();
    const timer = window.setInterval(check, 5000);
    return () => window.clearInterval(timer);
  }, [currentUser?.id, pendingPayments.length, reconcilePendingPayments]);

  useEffect(() => {
    let active = true;
    const loadAuthenticatedUser = async (userId: string | null) => {
      if (!userId) {
        if (active) setCurrentUser(null);
        return;
      }
      const user = await db.getUser(userId);
      if (active) setCurrentUser(user);
    };

    supabase.auth.getSession().then(({ data, error }) => {
      if (error) console.error('getSession:', error);
      void loadAuthenticatedUser(data.session?.user.id ?? null);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      window.setTimeout(() => {
        void loadAuthenticatedUser(session?.user.id ?? null);
      }, 0);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    syncTelegramChrome(
      theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    );
  }, [theme]);

  useEffect(() => {
    if (!isTelegramMiniApp()) return;
    const backHandler = () => {
      if (window.history.length > 1) window.history.back();
      else window.Telegram?.WebApp?.close();
    };
    showTelegramBackButton(backHandler);
    return () => hideTelegramBackButton();
  }, []);

  // Keep listing expiry/live filtering accurate while the app stays open.
  useEffect(() => {
    const timer = window.setInterval(() => setListingClock(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // --- INITIAL DATA LOAD ---
  useEffect(() => {
  const load = async () => {
    setIsLoading(true);
    try {
      if (currentUser?.id) await db.expireBuyRequests();
      const [productsData, usersData, threadsData, ordersData, purchasesData, buyRequestsData, announcementsData] = await Promise.all([
        db.getProducts(), db.getUsers(), db.getThreads(), db.getOrders(),
        currentUser ? db.getPurchases() : Promise.resolve([]),
        currentUser ? db.getBuyRequests() : Promise.resolve([]),
        db.getAnnouncements(),
      ]);
      setProducts(productsData);
      setUsers(usersData);
      setThreads(threadsData);
      setOrders(ordersData);
      setPurchases(purchasesData);
      setBuyRequests(buyRequestsData);
      setAnnouncements(announcementsData);
      if (currentUser) {
        const [savedIds, freshUser] = await Promise.all([
          db.getSavedProductIds(currentUser.id),
          db.getUser(currentUser.id),
        ]);
        setSavedProductIds(savedIds);
        if (freshUser) setCurrentUser(freshUser);
      }
    } catch (err) {
      console.error(err);
      showToast('Error loading data. Please refresh.');
    } finally {
      setIsLoading(false);
      // After setIsLoading(false), check for import params
const url = new URL(window.location.href);
const importParam = url.searchParams.get('import');
if (importParam) {
  try {
    const decoded = JSON.parse(atob(importParam));
    url.searchParams.delete('import');
    window.history.replaceState({}, '', url.toString());
    if (!currentUser) {
      showToast('Log in to list an item.');
    } else {
      // Pre-fill the listing form with the shared product data
      setImportedProductData(decoded);
      setProductToEdit(null);
      setIsAddProductModalOpen(true);
    }
  } catch {}
}
    }
  };
  load();
}, [currentUser?.id]);

  // Open shared deep links: /?product=<id>, /?shop=<id>, /?category=<name>,
  // old #product= / #shop= / #category= format, and Telegram Mini App
  // `startapp` payloads such as shop_<sellerId>_<REF>.
  useEffect(() => {
    if (isLoading || deepLinkApplied.current) return;
    deepLinkApplied.current = true;

    const url = new URL(window.location.href);
    const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
    const requestTarget = parseTelegramRequestsStartParam(getTelegramStartParam());
    if (requestTarget) {
      const page: Page = requestTarget === 'seller' ? 'seller-orders' : 'orders';
      setSellerOrdersInitialView(requestTarget === 'seller' ? 'requests' : null);
      setBuyerOrdersInitialTab(requestTarget === 'buyer' ? 'requests' : null);
      window.history.replaceState({ page }, '', url.toString());
      setSelectedProduct(null);
      setActiveThreadId(null);
      setSelectedCategory(null);
      setSelectedShop(null);
      setActivePage(page);
      return;
    }
    const startTarget = parseTelegramStartParam(getTelegramStartParam());
    if (startTarget?.referralCode) rememberReferralCode(startTarget.referralCode);
    const productId = url.searchParams.get('product') || hashParams.get('product')
      || (startTarget?.type === 'product' ? startTarget.id : '');
    const shopId = url.searchParams.get('shop') || hashParams.get('shop')
      || (startTarget?.type === 'shop' ? startTarget.id : '');
    const category = url.searchParams.get('category') || hashParams.get('category');
    if (!productId && !shopId && !category) return;

    if (productId) {
      const product = products.find(p => p.id === productId);
      if (product) {
        // Keep an in-app back target: external page → home state → product state.
        window.history.replaceState({ page: 'home' }, '', url.toString());
        window.history.pushState({ view: 'product', productId, page: 'home' }, '', `#product=${productId}`);
        setActivePage('home');
        setSelectedProduct(product);
      }
    } else if (shopId) {
      const seller = users.find(u => u.id === shopId);
      if (seller) {
        window.history.replaceState({ page: 'home' }, '', url.toString());
        window.history.pushState({ view: 'shop', sellerId: shopId, category: null, page: 'home' }, '', `#shop=${shopId}`);
        setActivePage('home');
        setSelectedShop(seller);
      }
    }
    if (category) setSelectedCategory(category);
  }, [isLoading, products, users]);

  // --- HISTORY ---
  useEffect(() => {
    const handlePop = (e: PopStateEvent) => {
      const s = e.state;
      if (!s) { setSelectedProduct(null); setActiveThreadId(null); setSelectedCategory(null); setSelectedShop(null); setActivePage('home'); return; }
      if (s.page) setActivePage(s.page);
      setSelectedProduct(s.view === 'product' && s.productId ? products.find(p => p.id === s.productId) ?? null : null);
      setActiveThreadId(s.view === 'thread' ? s.threadId ?? null : null);
      if (s.view === 'shop' && s.sellerId) { setSelectedShop(users.find(u => u.id === s.sellerId) ?? null); setSelectedCategory(s.category ?? null); }
      else if (s.view === 'category') { setSelectedCategory(s.category ?? null); setSelectedShop(null); }
      else if (!s.view || s.view === 'home') { setSelectedCategory(null); setSelectedShop(null); }
    };
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, [products, users, threads]);

  useEffect(() => {
    if (currentUser) db.getSavedProductIds(currentUser.id).then(setSavedProductIds);
    else setSavedProductIds(new Set());
  }, [currentUser?.id]);

  useEffect(() => {
    db.saveTheme(theme);
    if (theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      document.documentElement.classList.add('dark');
    } else { document.documentElement.classList.remove('dark'); }
  }, [theme]);

  useEffect(() => {
    try { localStorage.setItem('nairabulk-location', location); } catch { /* ignore */ }
  }, [location]);

  useEffect(() => {
    try { localStorage.setItem('nairabulk-read-threads', JSON.stringify(readThreads)); } catch { /* ignore */ }
  }, [readThreads]);

  // Mark the open conversation as read up to its latest message
  const openThread = threads.find(t => t.id === activeThreadId);
  useEffect(() => {
    if (!currentUser || !openThread) return;
    const latest = openThread.messages[openThread.messages.length - 1];
    const seenUntil = Math.max(openThread.lastMessageTimestamp || 0, latest?.timestamp || 0);
    setReadThreads(prev => (prev[openThread.id] === seenUntil ? prev : { ...prev, [openThread.id]: seenUntil }));
  }, [currentUser, openThread?.id, openThread?.lastMessageTimestamp, openThread?.messages.length]);

useEffect(() => {
  if (!('scrollRestoration' in window.history)) return;

  const previousScrollRestoration = window.history.scrollRestoration;
  window.history.scrollRestoration = 'manual';

  return () => {
    window.history.scrollRestoration = previousScrollRestoration;
  };
}, []);

// Start every page at the top — e.g. "My Store Orders" shouldn't inherit the
// scroll position of the long profile page it was opened from.
useEffect(() => {
  window.scrollTo(0, 0);
}, [activePage]);

useEffect(() => {
  if (selectedProduct) {
    shouldRestoreScroll.current = true;
    window.scrollTo(0, 0);
    return;
  }

  if (!shouldRestoreScroll.current || scrollPosition.current <= 0) return;

  const pos = scrollPosition.current;
  const restoreScroll = () => window.scrollTo(0, pos);
  const animationFrameId = window.requestAnimationFrame(restoreScroll);
  const timer = window.setTimeout(restoreScroll, 100);

  shouldRestoreScroll.current = false;

  return () => {
    window.cancelAnimationFrame(animationFrameId);
    window.clearTimeout(timer);
  };
}, [selectedProduct]);

  // Realtime: new products
useEffect(() => {
  const channel = supabase
    .channel('products-realtime')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'products' },
      (payload) => {
        if (payload.eventType === 'INSERT') {
          const newProduct = db.rowToProduct(payload.new as any);
          setProducts(prev =>
            prev.some(x => x.id === newProduct.id) ? prev : [newProduct, ...prev]
          );
        } else if (payload.eventType === 'UPDATE') {
          const updatedProduct = db.rowToProduct(payload.new as any);
          setProducts(prev =>
            prev.some(x => x.id === updatedProduct.id)
              ? prev.map(x => x.id === updatedProduct.id ? updatedProduct : x)
              : [updatedProduct, ...prev]
          );
        } else if (payload.eventType === 'DELETE') {
          setProducts(prev => prev.filter(x => x.id !== payload.old.id));
        }
      }
    )
    .subscribe();

  return () => { supabase.removeChannel(channel); };
}, []);

// Keep the open product detail page in sync with realtime/product state updates.
useEffect(() => {
  if (!selectedProduct) return;
  const fresh = products.find(p => p.id === selectedProduct.id);
  if (fresh && fresh !== selectedProduct) setSelectedProduct(fresh);
}, [products, selectedProduct]);

// Realtime: orders
useEffect(() => {
  const channel = supabase
    .channel('orders-realtime')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'orders' },
      (payload) => {
        if (payload.eventType === 'INSERT') {
          const o = payload.new as any;
          const newOrder: Order = {
            id: o.id,
            buyerId: o.buyer_id ?? null,
            sellerId: o.seller_id ?? null,
            productId: o.product_id ?? null,
            productTitle: o.product_title,
            amount: o.amount,
            currency: o.currency ?? 'NGN',
            status: o.status,
            korapayReference: o.korapay_reference ?? null,
            buyRequestId: o.buy_request_id ?? null,
            buyerEmail: o.buyer_email ?? null,
            buyerName: o.buyer_name ?? null,
            buyerPhone: o.buyer_phone ?? null,
            buyerAddress: o.buyer_address ?? null,
            createdAt: o.created_at,
            updatedAt: o.updated_at,
          };
          setOrders(prev =>
            prev.some(x => x.id === newOrder.id) ? prev : [newOrder, ...prev]
          );
        } else if (payload.eventType === 'UPDATE') {
          const o = payload.new as any;
          setOrders(prev =>
            prev.map(x =>
              x.id === o.id
                ? { 
            ...x, 
            status: o.status, 
            updatedAt: o.updated_at,
          }
        : x
            )
          );
        }
      }
    )
    .subscribe();

  return () => { supabase.removeChannel(channel); };
}, []);

// Realtime: buy requests (Safe Deal request-to-buy flow)
useEffect(() => {
  const channel = supabase
    .channel('buy-requests-realtime')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'buy_requests' },
      (payload) => {
        if (payload.eventType === 'INSERT') {
          const request = db.mapBuyRequestRow(payload.new as any);
          setBuyRequests(prev =>
            prev.some(x => x.id === request.id) ? prev : [request, ...prev]
          );
        } else if (payload.eventType === 'UPDATE') {
          const request = db.mapBuyRequestRow(payload.new as any);
          setBuyRequests(prev =>
            prev.some(x => x.id === request.id)
              ? prev.map(x => x.id === request.id ? request : x)
              : [request, ...prev]
          );
        } else if (payload.eventType === 'DELETE') {
          setBuyRequests(prev => prev.filter(x => x.id !== payload.old?.id));
        }
      }
    )
    .subscribe();

  return () => { supabase.removeChannel(channel); };
}, []);

  // Keep request countdowns fresh and lazily expire stale requests.
  useEffect(() => {
    if (!currentUser?.id) return;
    const timer = window.setInterval(async () => {
      setBuyRequestTick(t => t + 1);
      await db.expireBuyRequests();
      const fresh = await db.getBuyRequests();
      setBuyRequests(fresh);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [currentUser?.id]);

  const showToast = (msg: string) => setToast({ message: msg, id: Date.now() });

  // --- AUTH ---
 const handleLogin = async (data: AuthData) => {
   const identifier = data.email.trim();
   let loginEmail = identifier;

   // Usernames are resolved to the account email only when the password matches
   // the Auth bcrypt hash (the RPC returns null otherwise).
   if (!identifier.includes('@')) {
     const { data: resolvedEmail, error: resolveError } = await supabase.rpc('login_email_for_username', {
       p_username: identifier,
       p_password: data.password,
     });
     if (resolveError || typeof resolvedEmail !== 'string' || !resolvedEmail) {
       showToast('Invalid username or password.');
       return;
     }
     loginEmail = resolvedEmail;
   }

   const { data: authData, error } = await supabase.auth.signInWithPassword({
     email: loginEmail,
     password: data.password,
   });
   if (error || !authData.user) {
     showToast(error?.message ?? 'Could not log in.');
     return;
  }
   const user = await db.getUser(authData.user.id);
   if (!user) {
     showToast('Your profile could not be loaded. Please contact support.');
     return;
   }
   setCurrentUser(user);
   showToast(`Welcome back, ${user.name}!`);
  setAuthModal({ isOpen: false, view: 'login' });
};

const handleRegister = async (data: AuthData) => {
  if (!isSupabaseConfigured) { showToast('Supabase is not configured.'); return; }
   const referralCode = getStoredReferralCode();
   const signupUtm = getStoredUtm();
   const { data: authData, error } = await supabase.auth.signUp({
     email: data.email,
     password: data.password,
     options: {
       data: {
         name: data.name,
         username: data.username,
         profile_picture: data.profilePicture,
         referral_code: referralCode || undefined,
         signup_utm: signupUtm || undefined,
       },
     },
  });
   if (error || !authData.user) {
     showToast(error?.message ?? 'Could not create account.');
     return;
  }
   clearStoredAttribution();
   setAuthModal({ isOpen: false, view: 'login' });
   if (!authData.session) {
     showToast('Check your email to confirm your account, then log in.');
     return;
   }
   const newUser = await db.getUser(authData.user.id);
   if (!newUser) {
     showToast('Account created, but the profile could not be loaded.');
     return;
   }
   setCurrentUser(newUser);
   showToast(
     newUser.referredBy
       ? `Welcome, ${newUser.name}! 🎁 You and your friend each got a free ${REFERRAL_REWARD_DAYS}-day boost.`
       : `Welcome, ${newUser.name}!`
   );
};

   const handleLogout = async () => {
     const { error } = await supabase.auth.signOut();
     if (error) { showToast('Could not log out. Please try again.'); return; }
    window.history.pushState({ page: 'home' }, '', '#home');
    setActivePage('home'); setSelectedProduct(null); setSelectedCategory(null); setSelectedShop(null);
    showToast('You have been logged out.');
  };

  const handleUpdateProfilePicture = async (url: string) => {
    if (!currentUser) return;
    const ok = await db.updateUser(currentUser.id, { profilePicture: url });
    if (ok) {
      const u = { ...currentUser, profilePicture: url };
      setCurrentUser(u); setUsers(prev => prev.map(x => x.id === currentUser.id ? u : x));
      showToast('Profile picture updated!');
    } else showToast('Error updating picture.');
  };

  const handleUpdateProfile = async (name: string, username: string, phone: string, bio: string, telegramUsername: string) => {
    if (!currentUser) return;
    const normalizedUsername = username.trim().toLowerCase();
    const normalizedTelegramUsername = telegramUsername.trim().replace(/^@/, '') || undefined;
    if (normalizedUsername !== currentUser.username && users.some(u => u.username.toLowerCase() === normalizedUsername && u.id !== currentUser.id)) { showToast('Username already taken.'); return; }
    const ok = await db.updateUser(currentUser.id, {
      name,
      username: normalizedUsername,
      phone: phone || undefined,
      bio: bio || undefined,
      telegramUsername: normalizedTelegramUsername,
    });
    if (ok) {
      const u = applyAdminGate({ ...currentUser, name, username: normalizedUsername, phone: phone || undefined, bio: bio || undefined, telegramUsername: normalizedTelegramUsername });
      setCurrentUser(u); setUsers(users.map(x => x.id === currentUser.id ? u : x));
      showToast('Profile updated!');
    } else showToast('Error updating profile.');
  };
const handleSaveBuyerDetails = async (email: string, address: string, phone: string, name: string) => {
  if (!currentUser) return;
  const updates = { email, address, phone, name };
  const ok = await db.updateUser(currentUser.id, updates);
  if (ok) {
    const updated = { ...currentUser, email, address, phone, name };
    setCurrentUser(updated);
    setUsers(prev => prev.map(u => u.id === currentUser.id ? updated : u));
    // localStorage auto-updates via the useEffect watching currentUser
  }
};

  const handleMonetizationSuccess = async (result: PaymentVerifyResult) => {
    await refreshMarketplaceData();
    showToast(
      result.purpose === 'verification'
        ? '✅ Verified badge activated!'
        : '🚀 Boost activated!'
    );
  };
  // --- PRODUCTS ---
  const handleProductStatusChanged = (update: ListingStatusUpdate) => {
    const { id, status, confirmedAt, expiresAt } = update;
    const apply = (p: Product): Product => p.id === id ? { ...p, status, confirmedAt, expiresAt } : p;
    setProducts(prev => prev.map(apply));
    setSelectedProduct(prev => prev && prev.id === id ? apply(prev) : prev);

    if (status === 'active') {
      showToast('Listing renewed — it stays live for 14 more days.');
    } else if (status === 'sold') {
      showToast('Marked as sold. Buyers will not see it in listings.');
    } else {
      showToast('Marked as unavailable. Buyers will not see it until you tap “Still available”.');
    }
  };

  const handleAddProduct = async (data: Omit<Product, 'id' | 'sellerId' | 'date'>) => {
    if (!currentUser) { setAuthModal({ isOpen: true, view: 'login' }); showToast('Please log in to post.'); return; }
    const p = await db.createProduct({ ...data, sellerId: currentUser.id, location: data.location || 'Lagos', date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) });
    if (p) { setProducts(prev => [p, ...prev]); showToast('Listing published! Live for 14 days — tap “Still available” to renew anytime.'); }
    else showToast('Error publishing listing.');
  };

  const handleUpdateProduct = async (updated: Product) => {
    if (!currentUser) { setAuthModal({ isOpen: true, view: 'login' }); showToast('Please log in to post.'); return; }
    const ok = await db.updateProduct(updated.id, updated);
    if (ok) { setProducts(products.map(p => p.id === updated.id ? updated : p)); showToast('Listing updated.'); setProductToEdit(null); }
    else showToast('Error updating listing.');
  };

  const handleDeleteProduct = async (id: string) => {
    if (window.confirm('Delete this listing?')) {
      const ok = await db.deleteProduct(id);
      if (ok) { setProducts(products.filter(p => p.id !== id)); showToast('Listing deleted.'); }
      else showToast('Error deleting listing.');
    }
  };

  // Admin delete (no confirm dialog — admin dashboard has its own)
  const handleAdminDeleteProduct = async (id: string) => {
    const ok = await db.deleteProduct(id);
    if (ok) { setProducts(products.filter(p => p.id !== id)); showToast('Product deleted.'); }
    else showToast('Error deleting product.');
  };
  const handleAdminEditProduct = (product: Product) => {
    setProductToEdit(product);
    setIsAddProductModalOpen(true);
  };
  const handleAdminImportProducts = async (items: Omit<Product, 'id'>[]) => {
    if (!currentUser) { showToast('Please log in to import listings.'); return { created: 0, skipped: items.length }; }
    let created = 0;
    for (const item of items) {
      const createdProduct = await db.createProduct(item);
      if (createdProduct) {
        created += 1;
        setProducts(prev => [createdProduct, ...prev]);
      }
    }
    if (created > 0) showToast(`${created} product${created === 1 ? '' : 's'} imported.`);
    return { created, skipped: items.length - created };
  };
  const handleAdminDeleteUser = async (id: string) => {
    const userProds = products.filter(p => p.sellerId === id);
    await Promise.all(userProds.map(p => db.deleteProduct(p.id)));
    await db.deleteUser(id);
    setProducts(products.filter(p => p.sellerId !== id));
    setUsers(users.filter(u => u.id !== id));
    showToast('User removed.');
  };

  const handleAdminUpdateUser = async (userId: string, updates: Partial<User>) => {
    const ok = await db.updateUser(userId, updates);
    if (ok) {
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, ...updates } : u));
      if (currentUser && currentUser.id === userId) {
        setCurrentUser(prev => prev ? { ...prev, ...updates } : prev);
      }
      if (updates.isVerified !== undefined) showToast(updates.isVerified ? 'Verified badge granted.' : 'Verified badge removed.');
      else if (updates.isBoosted !== undefined) showToast(updates.isBoosted ? 'User boosted!' : 'Boost removed.');
    } else {
      showToast('Error updating user.');
    }
  };

  const handleCreateAnnouncement = async (input: {
    title: string;
    body: string;
    kind: AnnouncementKind;
    sendTelegram: boolean;
    expiresAt: string | null;
  }): Promise<{ ok: boolean; sent?: number; total?: number; error?: string }> => {
    if (!currentUser) return { ok: false, error: 'Please sign in again.' };
    const created = await db.createAnnouncement(input, currentUser.id);
    if (!created) return { ok: false, error: 'Could not save the announcement. Please try again.' };
    setAnnouncements(prev => [created, ...prev]);
    if (input.sendTelegram) {
      try {
        const { data, error } = await supabase.functions.invoke('telegram-notify', {
          body: { type: 'broadcast', announcementId: created.id },
        });
        if (error) throw error;
        const sent = Number((data as { sent?: number } | null)?.sent ?? 0);
        const total = Number((data as { total?: number } | null)?.total ?? 0);
        showToast(`📣 Announcement published — Telegram broadcast sent to ${sent} users.`);
        return { ok: true, sent, total };
      } catch (err) {
        console.error('broadcast:', err);
        showToast('📣 Announcement published, but the Telegram broadcast failed.');
        return { ok: true, sent: 0, total: 0 };
      }
    }
    showToast('📣 Announcement published.');
    return { ok: true };
  };

  const handleToggleAnnouncement = async (id: string, active: boolean) => {
    const ok = await db.updateAnnouncement(id, { active });
    if (ok) {
      setAnnouncements(prev => prev.map(a => a.id === id ? { ...a, active } : a));
      showToast(active ? '📣 Announcement resumed.' : 'Announcement paused.');
    } else {
      showToast('Could not update the announcement.');
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    const ok = await db.deleteAnnouncement(id);
    if (ok) {
      setAnnouncements(prev => prev.filter(a => a.id !== id));
      showToast('Announcement deleted.');
    } else {
      showToast('Could not delete the announcement.');
    }
  };

  const handleToggleFeatured = async (productId: string, featured: boolean) => {
    const ok = await db.updateProduct(productId, { isFeatured: featured });
    if (ok) {
      setProducts(prev => prev.map(p => p.id === productId ? { ...p, isFeatured: featured } : p));
      showToast(featured ? '⭐ Product marked as featured.' : 'Product removed from featured.');
    } else {
      showToast('Could not update the product.');
    }
  };

  // Order status update handler — enforces role-based transitions and guards against races.
  const handleUpdateOrderStatus = async (orderId: string, status: Order['status']) => {
    const order = orders.find(o => o.id === orderId);
    if (!order) { showToast('Order not found.'); return; }
    if (!canTransitionOrder(order, status, currentUser)) {
      showToast('That status change is not allowed for this order.');
      return;
    }
    const ok = await db.updateOrderStatus(orderId, status, order.status);
    if (ok) {
      setOrders(prev => prev.map(o => o.id === orderId ? { ...o, status, updatedAt: new Date().toISOString() } : o));
      showToast(`Order marked as ${ORDER_STATUS_LABELS[status] ?? status}.`);
    } else {
      showToast('Could not update the order. It may have already changed.');
    }
  };

  // --- BUY REQUESTS (Safe Deal request-to-buy) ---
  const handleCreateBuyRequest = async (
    product: Product,
    details: BuyRequestDetails
  ): Promise<{ request: BuyRequest | null; error: string | null }> => {
    if (!currentUser) {
      return { request: null, error: 'Please sign in to request this item.' };
    }
    const result = await db.createBuyRequest({
      productId: product.id,
      buyerName: details.name,
      buyerEmail: details.email,
      buyerPhone: details.phone,
      buyerAddress: details.address,
    });
    if (result.request) {
      setBuyRequests(prev =>
        prev.some(r => r.id === result.request!.id) ? prev : [result.request!, ...prev]
      );
      showToast('Request sent! The seller has 24 hours to accept or decline.');
    }
    return result;
  };

  const handleRespondBuyRequest = async (
    requestId: string,
    accept: boolean
  ): Promise<{ ok: boolean; error?: string | null }> => {
    const result = await db.respondBuyRequest(requestId, accept);
    if (!result.request) {
      return { ok: false, error: result.error };
    }
    // Accepting closes other pending requests for the item, so reload the list.
    const fresh = await db.getBuyRequests();
    setBuyRequests(fresh);
    showToast(
      accept
        ? 'Request accepted — the buyer has 24 hours to pay through Safe Deal.'
        : 'Request declined.'
    );
    return { ok: true, error: null };
  };

  const handleCancelBuyRequest = async (
    requestId: string
  ): Promise<{ ok: boolean; error?: string | null }> => {
    const result = await db.cancelBuyRequest(requestId);
    if (!result.request) {
      if (result.error) showToast(result.error);
      return { ok: false, error: result.error };
    }
    setBuyRequests(prev => prev.map(r => r.id === result.request!.id ? result.request! : r));
    showToast('Request cancelled.');
    return { ok: true, error: null };
  };

  // Auto-complete delivered orders once the 24-hour buyer review window has passed.
  const autoReleaseAttempted = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!orders.length) return;
    let cancelled = false;
    const releaseDueOrders = async () => {
      const due = orders.filter(o => isAutoReleasableOrder(o) && !autoReleaseAttempted.current.has(o.id));
      for (const order of due) {
        autoReleaseAttempted.current.add(order.id);
        const ok = await db.updateOrderStatus(order.id, 'completed', 'delivered');
        if (cancelled) return;
        if (ok) {
          setOrders(prev => prev.map(o =>
            o.id === order.id && o.status === 'delivered'
              ? { ...o, status: 'completed', updatedAt: new Date().toISOString() }
              : o
          ));
          if (currentUser && order.buyerId === currentUser.id) {
            showToast('Order automatically completed after the 24-hour review window.');
          }
        } else {
          autoReleaseAttempted.current.delete(order.id);
        }
      }
    };
    releaseDueOrders();
    const timer = window.setInterval(releaseDueOrders, 60_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [orders, currentUser?.id]);

  // --- SAVE / TOGGLE ---
  const handleToggleSave = async (productId: string) => {
    if (!currentUser) {
      if (isTelegramMiniApp()) showToast('Signing you in automatically…');
      else { setAuthModal({ isOpen: true, view: 'login' }); showToast('Log in to save items.'); }
      return;
    }
    const isSaved = savedProductIds.has(productId);
    if (isSaved) {
      const ok = await db.unsaveProduct(currentUser.id, productId);
      if (ok) { const s = new Set(savedProductIds); s.delete(productId); setSavedProductIds(s); showToast('Removed from saved.'); }
    } else {
      const ok = await db.saveProduct(currentUser.id, productId);
      if (ok) { const s = new Set(savedProductIds); s.add(productId); setSavedProductIds(s); showToast('Saved!'); }
    }
  };

  // --- NAVIGATION ---
  const handlePostAdClick = () => {
  if (!currentUser) {
    if (isTelegramMiniApp()) {
      showToast('Signing you in automatically…');
    } else {
      setAuthModal({ isOpen: true, view: 'login' });
      showToast('Log in to list an item.');
    }
    return;
  }
  setProductToEdit(null); setIsAddProductModalOpen(true);
};

  const handleSelectCategory = (category: string) => {
    scrollPosition.current = window.scrollY;
    window.history.pushState({ view: 'category', category, page: 'home' }, '', `#category=${encodeURIComponent(category)}`);
    setSelectedCategory(category); setSelectedShop(null); setSelectedProduct(null);
  };
  // 2. Add handler function (inside the App component, near other handlers):
const handleChangePassword = async (currentPassword: string, newPassword: string): Promise<boolean> => {
  if (!currentUser) return false;
  const ok = await changeUserPassword(currentUser.id, currentPassword, newPassword);
  if (ok) showToast('Password updated successfully!');
  return ok;
};

  // Enter a seller's storefront. A category is optional — without one the whole store is shown.
  const handleSelectShop = (seller: User, category?: string) => {
    const cat = category ?? null;
    window.history.pushState({ view: 'shop', sellerId: seller.id, category: cat, page: 'home' }, '', `#shop=${seller.id}`);
    setActivePage('home');
    setSelectedCategory(cat);
    setSelectedShop(seller);
    setSelectedProduct(null);
    setActiveThreadId(null);
    setSearchQuery('');
  };

  const handleSelectProduct = (product: Product) => {
    scrollPosition.current = window.scrollY;
    window.history.pushState({ view: 'product', productId: product.id, page: activePage }, '', `#product=${product.id}`);
    setSelectedProduct(product);
  };

  const handleMessageSeller = (product: Product) => {
    if (!currentUser) {
      if (isTelegramMiniApp()) showToast('Signing you in automatically…');
      else setAuthModal({ isOpen: true, view: 'login' });
      return;
    }
    if (currentUser.id === product.sellerId) { showToast("You can't message yourself."); return; }
    setMessageModal({ isOpen: true, product });
  };

  const handleSendMessage = async (text: string) => {
    if (!currentUser || !messageModal.product) return;
    const { product } = messageModal;
    const participants: [string, string] = [currentUser.id, product.sellerId].sort() as [string, string];
    const threadId = `${product.id}-${participants[0]}-${participants[1]}`;
    const msg: Message = { id: Date.now().toString(), senderId: currentUser.id, text, timestamp: Date.now() };
    // Reuse an existing conversation about this product if one exists (even under a legacy id)
    const existing = threads.find(t => t.id === threadId) ||
      threads.find(t => t.productId === product.id && t.participants.includes(currentUser.id) && t.participants.includes(product.sellerId));
    const targetThreadId = existing?.id ?? threadId;
    if (existing) {
      const created = await db.createMessage(msg, existing.id);
      if (created) setThreads(prev => prev.map(t => t.id === existing.id ? { ...t, messages: [...t.messages, created], lastMessageTimestamp: created.timestamp } : t));
    } else {
      const thread = await db.createThread({ id: threadId, productId: product.id, productTitle: product.title, participants, lastMessageTimestamp: msg.timestamp });
      if (thread) { const created = await db.createMessage(msg, threadId); if (created) setThreads(prev => [...prev, { ...thread, messages: [created] }]); }
    }
    setMessageModal({ isOpen: false, product: null });
    setSelectedProduct(null); setSelectedCategory(null); setSelectedShop(null);
    showToast('Message sent!');
    window.history.pushState({ page: 'messages' }, '', '#messages'); setActivePage('messages');
    window.history.pushState({ view: 'thread', threadId: targetThreadId, page: 'messages' }, '', `#thread=${targetThreadId}`); setActiveThreadId(targetThreadId);
  };

  const handleSendMessageInChat = async (text: string, threadId: string) => {
    if (!currentUser) return;
    const msg: Message = { id: Date.now().toString(), senderId: currentUser.id, text, timestamp: Date.now() };
    const created = await db.createMessage(msg, threadId);
    if (created) setThreads(threads.map(t => t.id === threadId ? { ...t, messages: [...t.messages, created], lastMessageTimestamp: created.timestamp } : t));
  };

  const handleThreadSelect = (threadId: string) => {
    window.history.pushState({ view: 'thread', threadId, page: activePage }, '', `#thread=${threadId}`);
    setActiveThreadId(threadId);
  };

  const handlePageChange = (page: Page) => {
    if (activePage === page && !selectedProduct && !activeThreadId && !selectedCategory) return;
    window.history.pushState({ page }, '', `#${page}`);
    setBuyerOrdersInitialTab(null);
    setSellerOrdersInitialView(null);
    setSelectedProduct(null); setActiveThreadId(null); setSelectedCategory(null); setSelectedShop(null); setActivePage(page);
  };

  const handleBack = () => window.history.back();

  const handleSearchChange = (q: string) => {
    setSearchQuery(q);
    if (q && (selectedCategory || selectedShop || selectedProduct)) {
      setSelectedCategory(null); setSelectedShop(null); setSelectedProduct(null); setActivePage('home');
    }
  };

  // --- COMPUTED ---
  // Public browse surfaces only show active, unexpired listings. The full
  // products list is kept for My Listings, Saved items, orders, and admin.
  const liveProducts = useMemo(
    () => products.filter(p => isListingActive(p, listingClock)),
    [products, listingClock],
  );

  const filteredProducts = useMemo(() => {
    if (!searchQuery) return liveProducts;
    return liveProducts.filter(p =>
      p.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.description.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [liveProducts, searchQuery]);

  // Sellers whose name, username, or bio matches the search query
  const filteredSellers = useMemo(() => {
    if (!searchQuery) return [];
    const q = searchQuery.toLowerCase();
    // Only include sellers who have at least one live product
    const sellerIds = new Set(liveProducts.map(p => p.sellerId));
    return users.filter(u =>
      sellerIds.has(u.id) && (
        u.name.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.bio ?? '').toLowerCase().includes(q)
      )
    );
  }, [searchQuery, users, liveProducts]);

  const savedProducts = useMemo(() => products.filter(p => savedProductIds.has(p.id)), [products, savedProductIds]);
  const userProducts = useMemo(() => currentUser ? products.filter(p => p.sellerId === currentUser.id) : [], [products, currentUser]);
  const activeThread = threads.find(t => t.id === activeThreadId);

  // Conversations where the latest message is from the other person and hasn't been read yet
  const unreadThreadIds = useMemo(() => {
    const ids = new Set<string>();
    if (!currentUser) return ids;
    for (const t of threads) {
      if (!t.participants.includes(currentUser.id)) continue;
      const last = t.messages[t.messages.length - 1];
      if (!last || last.senderId === currentUser.id) continue;
      const latest = Math.max(t.lastMessageTimestamp || 0, last.timestamp || 0);
      if (latest > (readThreads[t.id] || 0)) ids.add(t.id);
    }
    return ids;
  }, [threads, currentUser, readThreads]);

  // Homepage listings filtered by the selected location
  const homeProducts = useMemo(() => {
    if (!location || location === ALL_NIGERIA) return liveProducts;
    return liveProducts.filter(p => p.location === location);
  }, [liveProducts, location]);

  const handleOpenProductFromChat = (product: Product) => {
    window.history.pushState({ view: 'product', productId: product.id, page: 'messages' }, '', `#product=${product.id}`);
    setActiveThreadId(null);
    setSelectedProduct(product);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50 dark:bg-gray-950">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-amber-400 animate-pulse shadow-lg shadow-indigo-200 dark:shadow-indigo-900/40" />
          <p className="text-sm text-gray-400 font-medium">Nairabulk…</p>
        </div>
      </div>
    );
  }

  const renderPage = () => {
    // Product detail
    if (selectedProduct) {
      const seller = users.find(u => u.id === selectedProduct.sellerId);
      return (
        <ProductDetailPage
          product={selectedProduct}
          seller={seller ?? null}
          currentUser={currentUser}
          onClose={handleBack}
          onMessageSeller={handleMessageSeller}
          onLoginClick={() => setAuthModal({ isOpen: true, view: 'login' })}
          isSaved={savedProductIds.has(selectedProduct.id)}
          onToggleSave={() => handleToggleSave(selectedProduct.id)}
          onPaymentSuccess={(reference) => {
            showToast('🎉 Payment successful! Funds are held in Safe Deal.');
            void refreshMarketplaceData();
          }}
          onSaveBuyerDetails={handleSaveBuyerDetails}
          onViewOrders={() => handlePageChange('orders')}
          buyRequests={buyRequests}
          orders={orders}
          onCreateBuyRequest={handleCreateBuyRequest}
          onCancelBuyRequest={handleCancelBuyRequest}
          onVisitStore={(seller) => handleSelectShop(seller)}
          sellerProductCount={liveProducts.filter(p => p.sellerId === selectedProduct.sellerId).length}
        />
      );
    }

    // Chat
    if (activeThread) {
      const otherId = activeThread.participants.find(p => p !== currentUser?.id);
      const participant = users.find(u => u.id === otherId);
      if (!currentUser || !participant) return null;
      const chatProduct = products.find(p => p.id === activeThread.productId) ?? null;
      return <ChatView
        thread={activeThread}
        currentUser={currentUser}
        participant={participant}
        product={chatProduct}
        onClose={handleBack}
        onSendMessage={text => handleSendMessageInChat(text, activeThread.id)}
        onOpenProduct={handleOpenProductFromChat}
        onNewMessage={(msg) => {
          setThreads(prev =>
            prev.map(t =>
              t.id === activeThread.id
                ? { ...t, messages: [...t.messages, msg], lastMessageTimestamp: msg.timestamp }
                : t
            )
          );
        }}
      />;
    }

    switch (activePage) {
      case 'admin':
        return currentUser?.isAdmin
          ? <AdminDashboard 
              products={products} 
              users={users} 
              orders={orders}
              purchases={purchases}
              announcements={announcements}
              currentUser={currentUser} 
              onDeleteProduct={handleAdminDeleteProduct}
              onEditProduct={handleAdminEditProduct}
              onDeleteUser={handleAdminDeleteUser} 
              onUpdateUser={handleAdminUpdateUser} 
              onUpdateOrderStatus={handleUpdateOrderStatus}
              onImportProducts={handleAdminImportProducts}
              onCreateAnnouncement={handleCreateAnnouncement}
              onToggleAnnouncement={handleToggleAnnouncement}
              onDeleteAnnouncement={handleDeleteAnnouncement}
              onToggleFeatured={handleToggleFeatured}
              onBack={handleBack} 
            />
          : <AuthPrompt page="home" onLoginClick={() => setAuthModal({ isOpen: true, view: 'login' })} />;

      case 'saved':
        return currentUser
          ? <SavedPage products={savedProducts} users={users} onMessageSeller={handleMessageSeller} savedProductIds={savedProductIds} onToggleSave={handleToggleSave} onSelectProduct={handleSelectProduct} onSelectShop={handleSelectShop} onStatusChanged={handleProductStatusChanged} />
          : <AuthPrompt page="saved" onLoginClick={() => setAuthModal({ isOpen: true, view: 'login' })} />;

      case 'messages':
        return currentUser
          ? <MessagesPage
              threads={threads}
              currentUser={currentUser}
              users={users}
              products={products}
              unreadThreadIds={unreadThreadIds}
              onSelectThread={handleThreadSelect}
              onBack={handleBack}
            />
          : <AuthPrompt page="messages" onLoginClick={() => setAuthModal({ isOpen: true, view: 'login' })} />;

      case 'orders':
        return currentUser
          ? <BuyerOrdersPage
              currentUser={currentUser}
              orders={orders}
              products={products}
              users={users}
              buyRequests={buyRequests}
              initialTab={buyerOrdersInitialTab ?? undefined}
              onBack={handleBack}
              onUpdateOrderStatus={handleUpdateOrderStatus}
              onOpenProduct={handleSelectProduct}
              onCancelBuyRequest={handleCancelBuyRequest}
              onPaymentSuccess={() => {
                showToast('🎉 Payment successful! Funds are held in Safe Deal.');
                void refreshMarketplaceData();
              }}
            />
          : <AuthPrompt page="profile" onLoginClick={() => setAuthModal({ isOpen: true, view: 'login' })} />;
     case 'profile':
  return currentUser
    ? (
      <ProfilePage
        currentUser={currentUser}
        onLogout={handleLogout}
        onUpdateProfilePicture={handleUpdateProfilePicture}
        setActivePage={handlePageChange}
        userProducts={userProducts}
        onMessageSeller={handleMessageSeller}
        savedProductIds={savedProductIds}
        onToggleSave={handleToggleSave}
        onSelectProduct={handleSelectProduct}
        onEditProduct={p => {
          setProductToEdit(p);
          setIsAddProductModalOpen(true);
        }}
        onDeleteProduct={handleDeleteProduct}
        theme={theme}
        setTheme={setTheme}
        onChangePassword={handleChangePassword}
        onMonetizationSuccess={handleMonetizationSuccess}
        onStatusChanged={handleProductStatusChanged}
      />
    )
    : (
      <AuthPrompt
        page="profile"
        onLoginClick={() => setAuthModal({ isOpen: true, view: 'login' })}
      />
    );
      case 'edit-profile':
        return currentUser
          ? <EditProfilePage currentUser={currentUser} onSaveChanges={handleUpdateProfile} onClose={handleBack} />
          : <AuthPrompt page="edit-profile" onLoginClick={() => setAuthModal({ isOpen: true, view: 'login' })} />;

        case 'seller-orders':
  return currentUser
    ? <SellerOrdersPage
        currentUser={currentUser}
        orders={orders}
        products={products}
        buyRequests={buyRequests}
        initialView={sellerOrdersInitialView ?? undefined}
        onBack={handleBack}
        onUpdateOrderStatus={handleUpdateOrderStatus}
        onRespondBuyRequest={handleRespondBuyRequest}
      />
    : <AuthPrompt page="profile" onLoginClick={() => setAuthModal({ isOpen: true, view: 'login' })} />;
        
      case 'home':
      default:
        // Search results
        if (searchQuery) {
          return (
            <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4 pb-8">
              <div className="pb-2">
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  <span className="font-semibold text-gray-800 dark:text-gray-200">
                    {filteredProducts.length + filteredSellers.length} results
                  </span>{' '}
                  for "{searchQuery}"
                </p>
              </div>

              {/* Matching Shops */}
              {filteredSellers.length > 0 && (
                <div className="mb-8">
                  <h3 className="text-base font-bold text-gray-900 dark:text-white mb-3 flex items-center gap-2">
                    <svg className="w-4 h-4 text-indigo-500" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 21v-7.5a.75.75 0 0 1 .75-.75h3a.75.75 0 0 1 .75.75V21m-4.5 0H2.36m11.14 0H18m0 0h3.64m-1.39 0V9.349M3.75 21V9.349m0 0a3.001 3.001 0 0 0 3.75-.615A2.993 2.993 0 0 0 9.75 9.75c.896 0 1.7-.393 2.25-1.016a2.993 2.993 0 0 0 2.25 1.016c.896 0 1.7-.393 2.25-1.015a3.001 3.001 0 0 0 3.75.614m-16.5 0a3.004 3.004 0 0 1-.621-4.72l1.189-1.19A1.5 1.5 0 0 1 5.378 3h13.243a1.5 1.5 0 0 1 1.06.44l1.19 1.189a3 3 0 0 1-.621 4.72M6.75 18h3.75a.75.75 0 0 0 .75-.75V13.5a.75.75 0 0 0-.75-.75H6.75a.75.75 0 0 0-.75.75v3.75c0 .414.336.75.75.75Z" />
                    </svg>
                    Shops
                    <span className="text-xs font-normal text-gray-400">({filteredSellers.length})</span>
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {filteredSellers.map(seller => {
                      const sellerProducts = liveProducts.filter(p => p.sellerId === seller.id);
                      const thumbnail = sellerProducts[0]?.images?.[0] ?? '';
                      const boosted = isActiveBoosted(seller);
                      return (
                        <button
                          key={seller.id}
                          onClick={() => handleSelectShop(seller)}
                          className="group bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 hover:border-indigo-200 dark:hover:border-indigo-800/60 overflow-hidden hover:shadow-xl hover:shadow-indigo-50 dark:hover:shadow-indigo-900/10 transition-all duration-300 hover:-translate-y-0.5 text-left"
                        >
                          {/* Banner / thumbnail */}
                          <div className="relative h-24 bg-gradient-to-br from-indigo-50 to-amber-50 dark:from-gray-800 dark:to-gray-900 overflow-hidden">
                            {thumbnail
                              ? <img src={thumbnail} alt="" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 opacity-70" />
                              : <div className="flex items-center justify-center h-full text-3xl opacity-20">🏪</div>
                            }
                            <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent" />
                            <div className="absolute bottom-2 right-2">
                              <span className="bg-indigo-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                                {sellerProducts.length} listing{sellerProducts.length !== 1 ? 's' : ''}
                              </span>
                            </div>
                            {boosted && (
                              <div className="absolute top-2 left-2 flex items-center gap-1 bg-amber-400 text-amber-900 text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm">
                                <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                                  <path fillRule="evenodd" d="M9 4.5a.75.75 0 0 1 .721.544l.813 2.846a3.75 3.75 0 0 0 2.576 2.576l2.846.813a.75.75 0 0 1 0 1.442l-2.846.813a3.75 3.75 0 0 0-2.576 2.576l-.813 2.846a.75.75 0 0 1-1.442 0l-.813-2.846a3.75 3.75 0 0 0-2.576-2.576l-2.846-.813a.75.75 0 0 1 0-1.442l2.846-.813A3.75 3.75 0 0 0 7.466 7.89l.813-2.846A.75.75 0 0 1 9 4.5Z" clipRule="evenodd" />
                                </svg>
                                TOP
                              </div>
                            )}
                          </div>

                          {/* Info */}
                          <div className="p-3.5 flex items-center gap-3">
                            <img src={seller.profilePicture} alt={seller.name} className="w-10 h-10 rounded-full object-cover ring-2 ring-white dark:ring-gray-900 shadow-sm flex-shrink-0" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1 flex-wrap">
                                <p className="font-bold text-gray-900 dark:text-white text-sm truncate">{seller.name}</p>
                                {seller.isVerified && (
                                  <svg className="w-3.5 h-3.5 text-blue-500 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor">
                                    <path fillRule="evenodd" d="M8.603 3.799A4.49 4.49 0 0 1 12 2.25c1.357 0 2.573.6 3.397 1.549a4.49 4.49 0 0 1 3.498 1.307 4.491 4.491 0 0 1 1.307 3.497A4.49 4.49 0 0 1 21.75 12a4.49 4.49 0 0 1-1.549 3.397 4.491 4.491 0 0 1-1.307 3.497 4.491 4.491 0 0 1-3.497 1.307A4.49 4.49 0 0 1 12 21.75a4.49 4.49 0 0 1-3.397-1.549 4.491 4.491 0 0 1-3.497-1.307 4.491 4.491 0 0 1-1.307-3.497A4.49 4.49 0 0 1 2.25 12a4.49 4.49 0 0 1 1.549-3.397 4.491 4.491 0 0 1 1.307-3.497 4.491 4.491 0 0 1 3.497-1.307Zm7.007 6.387a.75.75 0 1 0-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.094l3.75-5.25Z" clipRule="evenodd" />
                                  </svg>
                                )}
                              </div>
                              <p className="text-xs text-gray-400 truncate">@{seller.username}</p>
                              {seller.bio && (
                                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 line-clamp-1">{seller.bio}</p>
                              )}
                            </div>
                            <svg className="w-4 h-4 text-gray-300 dark:text-gray-600 group-hover:text-indigo-400 transition-colors flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
                            </svg>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Matching Products */}
              {filteredProducts.length > 0 && (
                <>
                  <h3 className="text-base font-bold text-gray-900 dark:text-white mb-3 flex items-center gap-2">
                    <svg className="w-4 h-4 text-indigo-500" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25Z" />
                    </svg>
                    Products
                    <span className="text-xs font-normal text-gray-400">({filteredProducts.length})</span>
                  </h3>
                  <ProductGrid
                    products={[...filteredProducts].sort((a, b) => {
                      const aB = isActiveBoosted(users.find(u => u.id === a.sellerId) as any) ? 1 : 0;
                      const bB = isActiveBoosted(users.find(u => u.id === b.sellerId) as any) ? 1 : 0;
                      return bB - aB;
                    })}
                    users={users}
                    onMessageSeller={handleMessageSeller}
                    savedProductIds={savedProductIds}
                    onToggleSave={handleToggleSave}
                    onSelectProduct={handleSelectProduct}
                    onSelectShop={handleSelectShop}
                    onStatusChanged={handleProductStatusChanged}
                  />
                </>
              )}

              {/* Nothing found */}
              {filteredProducts.length === 0 && filteredSellers.length === 0 && (
                <div className="text-center py-16 bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 mt-4">
                  <div className="text-4xl mb-3">🔍</div>
                  <h3 className="font-bold text-gray-800 dark:text-gray-200">No results found</h3>
                  <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Try a different search term.</p>
                </div>
              )}
            </div>
          );
        }

        if (selectedShop) {
          return <ShopProductsPage seller={selectedShop} category={selectedCategory} products={liveProducts} users={users} savedProductIds={savedProductIds} onToggleSave={handleToggleSave} onSelectProduct={handleSelectProduct} onMessageSeller={handleMessageSeller} onSelectShop={handleSelectShop} onBack={handleBack} referralCode={currentUser?.referralCode} onStatusChanged={handleProductStatusChanged} />;
        }

        if (selectedCategory) {
          const categoryProducts = homeProducts.filter(product => product.category === selectedCategory);
          const boostedSellerIds = new Set<string>(users.filter(u => isActiveBoosted(u)).map(u => u.id));
          const mixedCategoryProducts = interleaveBySeller(categoryProducts, boostedSellerIds);
          return (
            <section className="min-h-screen bg-[#F4F2ED] dark:bg-gray-950 py-5">
              <div className="max-w-7xl mx-auto px-3 sm:px-6">
                <button
                  onClick={handleBack}
                  className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 dark:text-slate-400 hover:text-[#4338CA] transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
                  </svg>
                  Back to marketplace
                </button>
                <div className="mb-4">
                  <h1 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] dark:text-white">{selectedCategory}</h1>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    {categoryProducts.length} listing{categoryProducts.length === 1 ? '' : 's'}
                    {location && location !== ALL_NIGERIA ? ` in ${location}` : ' across Nigeria'}
                  </p>
                </div>
                <ProductGrid
                  products={mixedCategoryProducts}
                  users={users}
                  onMessageSeller={handleMessageSeller}
                  savedProductIds={savedProductIds}
                  onToggleSave={handleToggleSave}
                  onSelectProduct={handleSelectProduct}
                  onSelectShop={handleSelectShop}
                  onStatusChanged={handleProductStatusChanged}
                />
              </div>
            </section>
          );
        }

        return (
          <HomePage
            products={homeProducts}
            users={users}
            announcements={announcements}
            currentUser={currentUser}
            savedProductIds={savedProductIds}
            onToggleSave={handleToggleSave}
            onSelectProduct={handleSelectProduct}
            onSelectCategory={handleSelectCategory}
            onSelectShop={handleSelectShop}
            onMessageSeller={handleMessageSeller}
            onPostAdClick={handlePostAdClick}
            onOpenOrders={() => handlePageChange('orders')}
            onOpenProfile={() => handlePageChange('profile')}
            onLoginClick={() => setAuthModal({ isOpen: true, view: 'login' })}
            locationLabel={location}
            onStatusChanged={handleProductStatusChanged}
          />
        );
    }
  };

  // Hide header/footer/nav on admin page
  const isAdmin = activePage === 'admin';
  // Pages that render their own mobile top bar
  const hasOwnMobileHeader =
    !!selectedProduct || !!activeThread || activePage === 'messages' ||
    activePage === 'orders' || activePage === 'seller-orders';
  const isHomeHero =
    activePage === 'home' && !selectedProduct && !activeThread &&
    !searchQuery && !selectedCategory && !selectedShop;

  return (
    <div className="flex flex-col min-h-screen bg-[#F4F2ED] dark:bg-gray-950" style={{ fontFamily: "'Plus Jakarta Sans', 'Segoe UI', sans-serif" }}>
      {!isAdmin && (
        <Header
          searchQuery={searchQuery}
          setSearchQuery={handleSearchChange}
          onPostAdClick={handlePostAdClick}
          activePage={activePage}
          setActivePage={handlePageChange}
          currentUser={currentUser}
          unreadCount={unreadThreadIds.size}
          location={location}
          setLocation={setLocation}
          onLoginClick={() => setAuthModal({ isOpen: true, view: 'login' })}
          variant={isHomeHero ? 'full' : 'compact'}
          desktopOnly={hasOwnMobileHeader}
        />
      )}
      <main className={`flex-grow ${!isAdmin ? 'pb-16 md:pb-0' : ''}`}>
        {renderPage()}
      </main>
      {!isAdmin && !selectedProduct && !activeThread && <Footer />}
      {!isAdmin && (
        <BottomNav
          onPostAdClick={handlePostAdClick}
          activePage={activePage}
          setActivePage={handlePageChange}
          unreadCount={unreadThreadIds.size}
        />
      )}
      <AddProductModal
        isOpen={isAddProductModalOpen}
        onClose={() => { setIsAddProductModalOpen(false); setProductToEdit(null); setImportedProductData(null); }}
        onAddProduct={handleAddProduct}
        onUpdateProduct={handleUpdateProduct}
        productToEdit={productToEdit}
        initialData={importedProductData}
      />
      <AuthModal
        isOpen={authModal.isOpen}
        onClose={() => setAuthModal({ isOpen: false, view: 'login' })}
        onLogin={handleLogin}
        onRegister={handleRegister}
        initialView={authModal.view}
      />
      {messageModal.isOpen && messageModal.product && (
        <MessageModal
          isOpen={messageModal.isOpen}
          onClose={() => setMessageModal({ isOpen: false, product: null })}
          product={messageModal.product}
          onSendMessage={handleSendMessage}
        />
      )}
      <Toast toast={toast} />
    </div>
  );
};

export default App;
