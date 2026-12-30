import { supabase } from './supabase_client';

export interface InitiatePaymentParams {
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

export interface PaymentInitResult {
  reference: string;
  orderId: string;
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
}

export const initiatePayment = async (
  params: InitiatePaymentParams
): Promise<PaymentInitResult | null> => {
  try {
    const { data, error } = await supabase.functions.invoke('paystack-charge', {
      body: params,
    });
    if (error) { console.error('initiatePayment error:', error); return null; }
    return data as PaymentInitResult;
  } catch (err) { console.error('initiatePayment unexpected error:', err); return null; }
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
