import type { User } from '../types';

export type MonetizationPurpose = 'verification' | 'boost';

export interface BoostPlan {
  days: number;
  label: string;
  price: number;
  badge?: string;
}

// Keep these launch prices in sync with supabase/functions/paystack-charge/index.ts.
// The edge function is the source of truth for the amount actually charged.
export const VERIFICATION_PRICE_NGN = 2500;

export const BOOST_PLANS: BoostPlan[] = [
  { days: 1, label: '1 Day', price: 500 },
  { days: 3, label: '3 Days', price: 1200 },
  { days: 7, label: '7 Days', price: 2500, badge: 'Popular' },
  { days: 30, label: '30 Days', price: 8000, badge: 'Best value' },
];

export const getBoostPlan = (days?: number | null): BoostPlan | null =>
  BOOST_PLANS.find(plan => plan.days === Number(days)) ?? null;

export const formatNaira = (amount: number): string =>
  '₦' + Number(amount || 0).toLocaleString('en-NG', { maximumFractionDigits: 0 });

export const isActiveBoost = (user: Pick<User, 'isBoosted' | 'boostedUntil'>): boolean =>
  !!user.isBoosted && (!user.boostedUntil || new Date(user.boostedUntil) > new Date());
