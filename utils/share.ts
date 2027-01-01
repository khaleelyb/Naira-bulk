import type { Product, User } from '../types';
import { formatNaira } from './monetization';
import { REFERRAL_REWARD_DAYS } from './referral';

const trimTrailingSlashes = (value: string): string => value.replace(/\/+$/, '');

/** Public web app origin, used for links that are shared outside the app. */
export const getAppBaseUrl = (): string => {
  const configured = (import.meta.env?.VITE_WEB_APP_URL || '').trim();
  if (configured) return trimTrailingSlashes(configured);
  if (typeof window !== 'undefined') return window.location.origin;
  return '';
};

export const buildAppUrl = (params: Record<string, string | undefined> = {}): string => {
  const base = getAppBaseUrl();
  const url = new URL(`${base}/`);
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }
  return url.toString();
};

export const buildProductUrl = (productId: string, referralCode?: string | null): string =>
  buildAppUrl({ product: productId, ref: referralCode || undefined });

export const buildShopUrl = (sellerId: string, referralCode?: string | null): string =>
  buildAppUrl({ shop: sellerId, ref: referralCode || undefined });

export const buildInviteUrl = (referralCode?: string | null): string =>
  buildAppUrl({ ref: referralCode || undefined });

const getTelegramMiniAppBaseUrl = (): string =>
  (import.meta.env?.VITE_TELEGRAM_MINI_APP_URL || '').trim().replace(/\/+$/, '');

const normalizeStartParamReferral = (referralCode?: string | null): string =>
  (referralCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);

/**
 * Payload carried in a Telegram Mini App link's `startapp` parameter.
 * Telegram allows only letters, digits, "_" and "-" (max 512 chars), so the
 * UUID and referral code are joined with underscores.
 */
export const buildShopStartParam = (sellerId: string, referralCode?: string | null): string => {
  const ref = normalizeStartParamReferral(referralCode);
  return `shop_${sellerId}${ref ? `_${ref}` : ''}`;
};

/**
 * Telegram-only link for sharing a store: opens the Mini App directly on that
 * store. Returns undefined when no Mini App URL is configured so callers can
 * fall back to the regular website link.
 */
export const buildTelegramShopUrl = (
  sellerId: string,
  referralCode?: string | null,
): string | undefined => {
  const base = getTelegramMiniAppBaseUrl();
  if (!base) return undefined;
  const separator = base.includes('?') ? '&' : '?';
  return `${base}${separator}startapp=${buildShopStartParam(sellerId, referralCode)}`;
};

/**
 * Payload used by `paystack-charge` as the Paystack callback URL when a buyer
 * pays from the Telegram Mini App. Paystack redirects the external browser to
 * `https://t.me/<bot>/<app>?startapp=pay_<reference>`, which reopens the Mini
 * App and lets it verify the pending payment.
 */
export const parseTelegramPaymentStartParam = (
  value?: string | null,
): { reference: string } | null => {
  const match = /^pay_(NB_[0-9a-f]{32})$/i.exec((value || '').trim());
  if (!match) return null;
  return { reference: match[1] };
};

/**
 * Payload used by Telegram notifications to open the relevant Safe Deal
 * requests list directly inside the Mini App.
 */
export const parseTelegramRequestsStartParam = (
  value?: string | null,
): 'seller' | 'buyer' | null => {
  const normalized = (value || '').trim().toLowerCase();
  if (normalized === 'seller_requests') return 'seller';
  if (normalized === 'buyer_requests') return 'buyer';
  return null;
};

export interface TelegramStartTarget {
  type: 'shop' | 'product';
  id: string;
  referralCode?: string;
}

const TELEGRAM_START_TARGET_RE =
  /^(shop|product)_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:_([A-Za-z0-9]{4,16}))?$/i;

export const parseTelegramStartParam = (value?: string | null): TelegramStartTarget | null => {
  const match = TELEGRAM_START_TARGET_RE.exec((value || '').trim());
  if (!match) return null;
  const referralCode = match[3] ? match[3].toUpperCase() : '';
  return {
    type: match[1].toLowerCase() as 'shop' | 'product',
    id: match[2],
    ...(referralCode ? { referralCode } : {}),
  };
};

export const productShareText = (product: Product): string => {
  const location = product.location ? ` (${product.location})` : '';
  return `Check out "${product.title}" — ${formatNaira(product.price)} on NairaBulk${location}. Nationwide delivery in Nigeria.`;
};

export const shopShareText = (seller: Pick<User, 'name' | 'username'>): string =>
  `Check out ${seller.name} (@${seller.username}) on NairaBulk — buy and sell safely with nationwide delivery.`;

export const inviteShareText = (days: number = REFERRAL_REWARD_DAYS): string =>
  `Join me on NairaBulk — Nigeria's marketplace to buy and sell safely. Sign up with my link and we both get a free ${days}-day boost!`;

export const whatsappShareUrl = (url: string, text: string): string =>
  `https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`;

export const telegramShareUrl = (url: string, text: string): string =>
  `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;

export const copyToClipboard = async (value: string): Promise<boolean> => {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch { /* fall through to legacy path */ }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
};
