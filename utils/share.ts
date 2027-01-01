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
