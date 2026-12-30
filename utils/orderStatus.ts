// Shared order status helpers (Safe Deal escrow-style flow)
export type OrderStatus =
  | 'pending'
  | 'processing'
  | 'success'
  | 'failed'
  | 'shipped'
  | 'delivered'
  | 'completed'
  | 'disputed'
  | 'cancelled';

export const ORDER_STATUSES: OrderStatus[] = [
  'pending', 'processing', 'success', 'failed', 'shipped',
  'delivered', 'completed', 'disputed', 'cancelled',
];

export const ORDER_STATUS_STYLES: Record<string, string> = {
  pending:    'bg-yellow-50 text-yellow-700 border-yellow-200',
  processing: 'bg-blue-50 text-blue-700 border-blue-200',
  success:    'bg-green-50 text-green-700 border-green-200',
  failed:     'bg-red-50 text-red-600 border-red-200',
  shipped:    'bg-purple-50 text-purple-700 border-purple-200',
  delivered:  'bg-teal-50 text-teal-700 border-teal-200',
  completed:  'bg-emerald-50 text-emerald-700 border-emerald-200',
  disputed:   'bg-amber-50 text-amber-700 border-amber-200',
  cancelled:  'bg-gray-100 text-gray-500 border-gray-200',
};

export const ORDER_STATUS_LABELS: Record<string, string> = {
  pending:    'Pending payment',
  processing: 'Processing',
  success:    'Paid · In Safe Deal',
  failed:     'Payment failed',
  shipped:    'Shipped',
  delivered:  'Delivered · 24h review',
  completed:  'Completed',
  disputed:   'Disputed · On hold',
  cancelled:  'Cancelled',
};

// The buyer has 24 hours after delivery to confirm or report a problem.
export const REVIEW_WINDOW_MS = 24 * 60 * 60 * 1000;

const BUYER_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  delivered: ['completed', 'disputed'],
};

const SELLER_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  success: ['shipped'],
  shipped: ['delivered'],
};

// Admins can move orders through the normal lifecycle and resolve disputes.
const ADMIN_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  pending: ['processing', 'success', 'failed', 'cancelled'],
  processing: ['success', 'failed', 'cancelled'],
  success: ['shipped', 'cancelled'],
  shipped: ['delivered', 'disputed', 'cancelled'],
  delivered: ['completed', 'disputed'],
  disputed: ['completed', 'cancelled'],
  failed: [],
  completed: [],
  cancelled: [],
};

interface OrderLike {
  status: OrderStatus | string;
  buyerId: string | null;
  sellerId: string | null;
  updatedAt: string;
}

interface ActorLike {
  id?: string;
  isAdmin?: boolean;
}

/**
 * Returns true only when the given actor is allowed to move the order
 * from its current status to `nextStatus`.
 */
export const canTransitionOrder = (
  order: Pick<OrderLike, 'status' | 'buyerId' | 'sellerId'>,
  nextStatus: OrderStatus,
  actor: ActorLike | null,
): boolean => {
  if (!actor) return false;
  if (order.status === nextStatus) return false;

  if (actor.isAdmin) {
    return (ADMIN_TRANSITIONS[order.status as OrderStatus] ?? []).includes(nextStatus);
  }
  if (order.buyerId && actor.id === order.buyerId) {
    return (BUYER_TRANSITIONS[order.status as OrderStatus] ?? []).includes(nextStatus);
  }
  if (order.sellerId && actor.id === order.sellerId) {
    return (SELLER_TRANSITIONS[order.status as OrderStatus] ?? []).includes(nextStatus);
  }
  return false;
};

export const getAllowedTransitions = (
  order: Pick<OrderLike, 'status' | 'buyerId' | 'sellerId'>,
  actor: ActorLike | null,
): OrderStatus[] =>
  ORDER_STATUSES.filter(status => canTransitionOrder(order, status, actor));

/** Delivered orders past the 24-hour review window are auto-completed. */
export const isAutoReleasableOrder = (order: Pick<OrderLike, 'status' | 'updatedAt'>, now = Date.now()): boolean => {
  if (order.status !== 'delivered' || !order.updatedAt) return false;
  const deliveredAt = new Date(order.updatedAt).getTime();
  if (!Number.isFinite(deliveredAt)) return false;
  return now - deliveredAt >= REVIEW_WINDOW_MS;
};

export const formatOrderDate = (iso: string) => {
  try {
    return new Date(iso).toLocaleDateString('en-NG', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
  } catch { return iso; }
};

export const formatOrderDateTime = (iso: string) => {
  try {
    return new Date(iso).toLocaleDateString('en-NG', {
      day: 'numeric', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  } catch { return iso; }
};
