import type { ListingStatus, Product } from '../types';

/** Listings stay live for 14 days unless the seller renews them with "Still available". */
export const LISTING_LIFETIME_DAYS = 14;

/** Show amber warnings and count a listing as "expiring soon" inside this window. */
export const LISTING_EXPIRY_WARNING_DAYS = 3;

/** Warn sellers on the profile page when a boost has this many hours (or fewer) left. */
export const BOOST_EXPIRY_WARNING_HOURS = 48;

export interface ListingLifecycleState {
  status: ListingStatus;
  expired: boolean;
  unavailable: boolean;
  expiresAtMs: number | null;
  daysLeft: number | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

export const getListingLifecycleState = (
  product: Pick<Product, 'status' | 'expiresAt'>,
  now: number = Date.now(),
): ListingLifecycleState => {
  const status: ListingStatus = product.status ?? 'active';
  const parsed = product.expiresAt ? new Date(product.expiresAt).getTime() : NaN;
  const expiresAtMs = Number.isFinite(parsed) ? parsed : null;
  const expired = status === 'active' && expiresAtMs !== null && expiresAtMs <= now;
  const daysLeft = expiresAtMs !== null
    ? Math.max(0, Math.ceil((expiresAtMs - now) / DAY_MS))
    : null;

  return {
    status,
    expired,
    unavailable: status !== 'active' || expired,
    expiresAtMs,
    daysLeft,
  };
};

export const getListingStatusText = (state: ListingLifecycleState): string => {
  if (state.status === 'sold') return 'Sold';
  if (state.status === 'unavailable') return 'Unavailable';
  if (state.expired) return 'Expired';
  return '';
};

export const getListingCountdownText = (
  product: Pick<Product, 'status' | 'expiresAt'>,
  now: number = Date.now(),
): string => {
  const state = getListingLifecycleState(product, now);
  const statusText = getListingStatusText(state);
  if (statusText) return statusText;
  if (state.daysLeft === null) return '';
  if (state.daysLeft <= 0) return 'Expires today';
  return `Expires in ${state.daysLeft} day${state.daysLeft === 1 ? '' : 's'}`;
};

export const isListingExpiringSoon = (
  product: Pick<Product, 'status' | 'expiresAt'>,
  now: number = Date.now(),
): boolean => {
  const state = getListingLifecycleState(product, now);
  return !state.unavailable && state.daysLeft !== null && state.daysLeft <= LISTING_EXPIRY_WARNING_DAYS;
};

export const isListingActive = (
  product: Pick<Product, 'status' | 'expiresAt'>,
  now: number = Date.now(),
): boolean => !getListingLifecycleState(product, now).unavailable;

export const formatListingExpiryDate = (iso?: string | null): string => {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return date.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return date.toISOString().slice(0, 10);
  }
};

export const getBoostHoursLeft = (
  boostedUntil: string | null | undefined,
  now: number = Date.now(),
): number | null => {
  if (!boostedUntil) return null;
  const endsAt = new Date(boostedUntil).getTime();
  if (!Number.isFinite(endsAt)) return null;
  return Math.max(0, (endsAt - now) / HOUR_MS);
};

export const isBoostEndingSoon = (
  user: { isBoosted?: boolean; boostedUntil?: string | null },
  now: number = Date.now(),
): boolean => {
  if (!user.isBoosted || !user.boostedUntil) return false;
  const hoursLeft = getBoostHoursLeft(user.boostedUntil, now);
  return hoursLeft !== null && hoursLeft > 0 && hoursLeft <= BOOST_EXPIRY_WARNING_HOURS;
};

export const formatBoostTimeLeft = (boostedUntil: string, now: number = Date.now()): string => {
  const hoursLeft = getBoostHoursLeft(boostedUntil, now);
  if (hoursLeft === null) return '';
  if (hoursLeft <= 1) return 'less than 1 hour';
  if (hoursLeft < 24) return `${Math.ceil(hoursLeft)} hour${Math.ceil(hoursLeft) === 1 ? '' : 's'}`;
  const days = Math.ceil(hoursLeft / 24);
  return `${days} day${days === 1 ? '' : 's'}`;
};
