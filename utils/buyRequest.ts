// Shared helpers for the Safe Deal "Request to buy" flow.
// A request stays open for 24 hours awaiting the seller, and once approved the
// buyer has another 24 hours to pay. Keep this in sync with the SQL functions
// in supabase/migrations/20270101000000_buy_requests.sql.
export type BuyRequestStatus =
  | 'pending'
  | 'approved'
  | 'declined'
  | 'expired'
  | 'cancelled'
  | 'closed'
  | 'paid';

export const BUY_REQUEST_WINDOW_MS = 24 * 60 * 60 * 1000;

export const BUY_REQUEST_STATUS_LABELS: Record<BuyRequestStatus, string> = {
  pending: 'Awaiting seller',
  approved: 'Accepted · Pay now',
  declined: 'Declined',
  expired: 'Expired',
  cancelled: 'Cancelled',
  closed: 'Closed',
  paid: 'Paid · In Safe Deal',
};

export const BUY_REQUEST_STATUS_STYLES: Record<BuyRequestStatus, string> = {
  pending: 'bg-yellow-50 text-yellow-700 border-yellow-200',
  approved: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  declined: 'bg-red-50 text-red-600 border-red-200',
  expired: 'bg-gray-100 text-gray-500 border-gray-200',
  cancelled: 'bg-gray-100 text-gray-500 border-gray-200',
  closed: 'bg-gray-100 text-gray-500 border-gray-200',
  paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

export const ACTIVE_ORDER_STATUSES = ['pending', 'processing', 'success', 'shipped', 'delivered', 'disputed'];

export interface BuyRequestLike {
  status: BuyRequestStatus | string;
  expiresAt: string;
  paymentExpiresAt: string | null;
}

const toTime = (iso: string | null | undefined): number => {
  if (!iso) return NaN;
  return new Date(iso).getTime();
};

export const isBuyRequestExpired = (request: BuyRequestLike, now = Date.now()): boolean => {
  if (request.status === 'pending') {
    const expires = toTime(request.expiresAt);
    return Number.isFinite(expires) && expires <= now;
  }
  if (request.status === 'approved') {
    const expires = toTime(request.paymentExpiresAt);
    return Number.isFinite(expires) && expires <= now;
  }
  return false;
};

export const isBuyRequestOpen = (request: BuyRequestLike, now = Date.now()): boolean =>
  (request.status === 'pending' || request.status === 'approved') && !isBuyRequestExpired(request, now);

/** Human-friendly countdown for a pending/approved request deadline. */
export const formatBuyRequestTimeLeft = (request: BuyRequestLike, now = Date.now()): string => {
  const deadline = request.status === 'approved' ? request.paymentExpiresAt : request.expiresAt;
  const time = toTime(deadline);
  if (!Number.isFinite(time)) return '';
  const diff = time - now;
  if (diff <= 0) return 'Expired';
  const totalMinutes = Math.floor(diff / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours >= 1) return `${hours}h ${minutes}m left`;
  if (minutes >= 1) return `${minutes}m left`;
  return 'Less than 1m left';
};

export const hasActiveOrderForProduct = (
  orders: { productId: string | null; status: string }[],
  productId: string | null | undefined,
): boolean => {
  if (!productId) return false;
  return orders.some(o => o.productId === productId && ACTIVE_ORDER_STATUSES.includes(o.status));
};
