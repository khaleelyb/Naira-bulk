import { supabase } from './supabase_client';
import type { MonetizationPurpose } from '../utils/monetization';

export interface InitiatePaymentParams {
  purpose?: 'order';
  /** 'telegram' makes Paystack redirect back into the Telegram Mini App. */
  returnTo?: 'telegram';
  /** Approved Safe Deal buy request that authorizes this payment. */
  requestId: string;
  productId: string;
  productTitle: string;
  amount: number;
  buyerId: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  buyerAddress: string;
  sellerId?: string;
}

export interface InitiateMonetizationParams {
  purpose: MonetizationPurpose;
  boostDays?: number;
  email: string;
  name?: string;
  /** 'telegram' makes Paystack redirect back into the Telegram Mini App. */
  returnTo?: 'telegram';
}

export interface PaymentInitResult {
  reference: string;
  orderId?: string;
  purchaseId?: string;
  kind?: 'order' | 'monetization';
  purpose?: MonetizationPurpose;
  boostDays?: number | null;
  amount: number;
  currency: string;
  customer: { name: string; email: string };
  productTitle: string;
  /** Paystack-hosted payment URL for external-browser checkout. */
  authorizationUrl?: string;
  authorization_url?: string;
}

export interface PaymentVerifyResult {
  status: string;
  transactionRef?: string;
  orderId?: string;
  purchaseId?: string;
  kind?: 'order' | 'monetization';
  purpose?: MonetizationPurpose;
  boostDays?: number | null;
  applied?: boolean;
}

export interface PendingPayment {
  reference: string;
  orderId: string;
  userId: string;
  createdAt: number;
  kind?: 'order' | 'monetization';
  purpose?: MonetizationPurpose;
}

const PENDING_PAYMENTS_KEY = 'nairabulk-pending-payments';
const PENDING_MAX_AGE_MS = 30 * 60 * 1000;

const writePendingPayments = (payments: PendingPayment[]): void => {
  try {
    if (payments.length) localStorage.setItem(PENDING_PAYMENTS_KEY, JSON.stringify(payments));
    else localStorage.removeItem(PENDING_PAYMENTS_KEY);
  } catch {
    /* localStorage can be unavailable in private or restricted WebViews. */
  }
};

export const getPendingPayments = (userId?: string): PendingPayment[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(PENDING_PAYMENTS_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    const now = Date.now();
    const valid = raw.filter((p: any): p is PendingPayment =>
      p &&
      typeof p.reference === 'string' &&
      typeof p.orderId === 'string' &&
      typeof p.userId === 'string' &&
      typeof p.createdAt === 'number' &&
      now - p.createdAt < PENDING_MAX_AGE_MS
    );
    if (valid.length !== raw.length) writePendingPayments(valid);
    return userId ? valid.filter(p => p.userId === userId) : valid;
  } catch {
    return [];
  }
};

export const addPendingPayment = (
  reference: string,
  orderId: string,
  userId: string,
  meta?: Pick<PendingPayment, 'kind' | 'purpose'>
): void => {
  const existing = getPendingPayments().filter(p => p.reference !== reference);
  writePendingPayments([...existing, {
    reference,
    orderId,
    userId,
    createdAt: Date.now(),
    ...(meta?.kind ? { kind: meta.kind } : {}),
    ...(meta?.purpose ? { purpose: meta.purpose } : {}),
  }]);
};

export const removePendingPayment = (reference: string): void => {
  writePendingPayments(getPendingPayments().filter(p => p.reference !== reference));
};

const extractFunctionError = async (error: any, fallback: string): Promise<string> => {
  try {
    const context = error?.context;
    if (context && typeof context.json === 'function') {
      const body = await context.json();
      if (body && typeof body.error === 'string' && body.error) return body.error;
    }
  } catch {
    /* response body may already be consumed or unavailable */
  }
  return typeof error?.message === 'string' && error.message ? error.message : fallback;
};

export const initiatePayment = async (
  params: InitiatePaymentParams
): Promise<{ data: PaymentInitResult | null; error: string | null }> => {
  try {
    const { data, error } = await supabase.functions.invoke('paystack-charge', {
      body: params,
    });
    if (error) {
      const message = await extractFunctionError(error, 'Could not initialize payment. Please try again.');
      console.error('initiatePayment error:', message);
      return { data: null, error: message };
    }
    return { data: data as PaymentInitResult, error: null };
  } catch (err) {
    console.error('initiatePayment unexpected error:', err);
    return { data: null, error: err instanceof Error ? err.message : 'Could not initialize payment. Please try again.' };
  }
};

export const initiateMonetizationPayment = async (
  params: InitiateMonetizationParams
): Promise<{ data: PaymentInitResult | null; error: string | null }> => {
  try {
    const { data, error } = await supabase.functions.invoke('paystack-charge', {
      body: {
        purpose: params.purpose,
        boostDays: params.boostDays,
        buyerEmail: params.email,
        buyerName: params.name ?? '',
        returnTo: params.returnTo,
      },
    });
    if (error) {
      console.error('initiateMonetizationPayment error:', error);
      return { data: null, error: await extractFunctionError(error, 'Could not initialize payment. Please try again.') };
    }
    return { data: data as PaymentInitResult, error: null };
  } catch (err) {
    console.error('initiateMonetizationPayment unexpected error:', err);
    return { data: null, error: err instanceof Error ? err.message : 'Could not initialize payment. Please try again.' };
  }
};

export const verifyPayment = async (
  reference: string
): Promise<PaymentVerifyResult | null> => {
  try {
    const { data, error } = await supabase.functions.invoke('paystack-verify', {
      body: { reference },
    });
    if (error) { console.error('verifyPayment error:', error); return null; }
    return data as PaymentVerifyResult;
  } catch (err) { console.error('verifyPayment unexpected error:', err); return null; }
};
