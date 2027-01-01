import { supabase } from './supabase_client';
import { getUser } from './dbService';
import type { User } from '../types';

// Minimal typings for the Telegram Mini App SDK (loaded from telegram.org in index.html).
export interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: {
    user?: {
      id: number;
      first_name?: string;
      last_name?: string;
      username?: string;
      photo_url?: string;
    };
    start_param?: string;
  };
  platform?: string;
  version?: string;
  colorScheme?: 'light' | 'dark';
  ready: () => void;
  expand: () => void;
  close: () => void;
  openLink?: (url: string, options?: { try_instant_view?: boolean }) => void;
  openTelegramLink?: (url: string) => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  onEvent?: (event: string, cb: () => void) => void;
  offEvent?: (event: string, cb: () => void) => void;
  BackButton?: {
    isVisible: boolean;
    show: () => void;
    hide: () => void;
    onClick: (cb: () => void) => void;
    offClick: (cb: () => void) => void;
  };
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

const getWebApp = (): TelegramWebApp | null => {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp ?? null;
};

/**
 * True only when the page is running as a Telegram Mini App with signed initData.
 * In a normal browser (or Telegram's in-app browser opened from a link) initData is
 * empty, so the website keeps its regular email/password + Paystack Inline flow.
 */
export const isTelegramMiniApp = (): boolean => {
  const wa = getWebApp();
  return !!wa && typeof wa.initData === 'string' && wa.initData.length > 0;
};

export const getTelegramInitData = (): string => getWebApp()?.initData ?? '';

/** The deep link to the Mini App, e.g. https://t.me/NairaBulkBot/app (set in env.local). */
export const getTelegramMiniAppUrl = (): string =>
  (import.meta.env.VITE_TELEGRAM_MINI_APP_URL ?? '').trim();

/**
 * `startapp` payload of the link that launched the Mini App (e.g.
 * `shop_<uuid>_<REF>`). Older Telegram clients expose it in the URL query as
 * `tgWebAppStartParam`.
 */
export const getTelegramStartParam = (): string => {
  const wa = getWebApp();
  const fromInit = wa?.initDataUnsafe?.start_param;
  if (typeof fromInit === 'string' && fromInit) return fromInit;
  try {
    return new URLSearchParams(window.location.search).get('tgWebAppStartParam') || '';
  } catch {
    return '';
  }
};

let initialized = false;

/** Tells Telegram the app is ready and makes it use the full available height. */
export const initTelegramWebApp = (): void => {
  const wa = getWebApp();
  if (!wa || initialized) return;
  try {
    wa.ready();
    wa.expand();
    initialized = true;
  } catch (err) {
    console.warn('[Telegram] init failed:', err);
  }
};

/** Keep the Telegram chrome in sync with NairaBulk's theme. */
export const syncTelegramChrome = (isDark: boolean): void => {
  const wa = getWebApp();
  if (!wa || !isTelegramMiniApp()) return;
  try {
    wa.setHeaderColor?.('#0F172A');
    wa.setBackgroundColor?.(isDark ? '#030712' : '#F4F2ED');
  } catch {
    /* Older Telegram clients don't support these methods. */
  }
};

let backHandler: (() => void) | null = null;

export const showTelegramBackButton = (handler: () => void): void => {
  const btn = getWebApp()?.BackButton;
  if (!btn) return;
  try {
    if (backHandler) btn.offClick(backHandler);
    backHandler = handler;
    btn.onClick(handler);
    btn.show();
  } catch {
    /* BackButton requires Telegram 6.1+ */
  }
};

export const hideTelegramBackButton = (): void => {
  const btn = getWebApp()?.BackButton;
  if (!btn) return;
  try {
    if (backHandler) {
      btn.offClick(backHandler);
      backHandler = null;
    }
    btn.hide();
  } catch {
    /* BackButton requires Telegram 6.1+ */
  }
};

/**
 * Opens an external https URL outside the Mini App WebView (Telegram's openLink
 * uses the system browser, avoiding in-WebView payment crashes). Falls back to a
 * normal new-tab / same-tab navigation everywhere else.
 */
export const openExternalLink = (url: string): void => {
  if (!/^https?:\/\//i.test(url)) {
    window.location.href = url;
    return;
  }
  const wa = getWebApp();
  if (wa && isTelegramMiniApp() && typeof wa.openLink === 'function') {
    try {
      wa.openLink(url, { try_instant_view: false });
      return;
    } catch (err) {
      console.warn('[Telegram] openLink failed, falling back to window.open:', err);
    }
  }
  const opened = window.open(url, '_blank');
  if (opened) {
    try { opened.opener = null; } catch { /* ignore */ }
  } else {
    window.location.href = url;
  }
};

/** Opens a Telegram user link in the Telegram app when running inside a Mini App. */
export const openTelegramLink = (url: string): void => {
  if (!/^https:\/\/t\.me\/[A-Za-z0-9_]{5,32}(?:\?.*)?$/i.test(url)) return;
  const wa = getWebApp();
  if (wa && isTelegramMiniApp() && typeof wa.openTelegramLink === 'function') {
    try {
      wa.openTelegramLink(url);
      return;
    } catch (err) {
      console.warn('[Telegram] openTelegramLink failed, falling back to browser:', err);
    }
  }
  const opened = window.open(url, '_blank', 'noopener,noreferrer');
  if (!opened) window.location.href = url;
};

/**
 * Silent sign-in: sends Telegram's signed initData to the telegram-auth edge
 * function, which validates it and returns a one-time Supabase magic-link token.
 * Returns null on any failure so the caller can keep the user browsing as a guest.
 */
export const loginWithTelegram = async (): Promise<User | null> => {
  const initData = getTelegramInitData();
  if (!initData) return null;
  try {
    const { data, error } = await supabase.functions.invoke('telegram-auth', {
      body: { initData },
    });
    if (error) {
      console.warn('[telegram-auth] sign-in failed:', error.message ?? error);
      return null;
    }
    const signIn = data as { email?: string; tokenHash?: string } | null;
    if (!signIn?.email || !signIn.tokenHash) return null;
    const { data: authData, error: authError } = await supabase.auth.verifyOtp({
      token_hash: signIn.tokenHash,
      type: 'magiclink',
    });
    if (authError || !authData.user) {
      console.warn('[telegram-auth] Supabase sign-in failed:', authError?.message);
      return null;
    }
    return getUser(authData.user.id);
  } catch (err) {
    console.warn('[telegram-auth] unexpected error:', err);
    return null;
  }
};
