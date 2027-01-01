// Referral capture + helpers.
// Keep REFERRAL_REWARD_DAYS in sync with supabase/migrations/20261231050000_referrals.sql.

export const REFERRAL_REWARD_DAYS = 3;

const REFERRAL_STORAGE_KEY = 'nairabulk-referral-code';
const UTM_STORAGE_KEY = 'nairabulk-signup-utm';
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const;

export type SignupUtm = Partial<Record<(typeof UTM_KEYS)[number], string>>;

export const normalizeReferralCode = (value?: string | null): string =>
  (value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);

const isValidReferralCode = (code: string): boolean => code.length >= 4 && code.length <= 16;

export const getStoredReferralCode = (): string => {
  try {
    const code = normalizeReferralCode(localStorage.getItem(REFERRAL_STORAGE_KEY));
    return isValidReferralCode(code) ? code : '';
  } catch {
    return '';
  }
};

export const getStoredUtm = (): SignupUtm | null => {
  try {
    const parsed = JSON.parse(localStorage.getItem(UTM_STORAGE_KEY) || 'null');
    if (!parsed || typeof parsed !== 'object') return null;
    const result: SignupUtm = {};
    for (const key of UTM_KEYS) {
      if (typeof parsed[key] === 'string' && parsed[key].trim()) {
        result[key] = parsed[key].trim().slice(0, 120);
      }
    }
    return Object.keys(result).length ? result : null;
  } catch {
    return null;
  }
};

export const clearStoredAttribution = (): void => {
  try {
    localStorage.removeItem(REFERRAL_STORAGE_KEY);
    localStorage.removeItem(UTM_STORAGE_KEY);
  } catch { /* ignore */ }
};

/**
 * Reads `?ref=CODE` and UTM parameters from a shared/marketing link and
 * remembers them until the visitor creates an account.
 */
export const rememberReferralCode = (value?: string | null): void => {
  try {
    const code = normalizeReferralCode(value);
    if (isValidReferralCode(code)) localStorage.setItem(REFERRAL_STORAGE_KEY, code);
  } catch { /* ignore */ }
};

export const captureAttributionFromUrl = (): void => {
  try {
    const url = new URL(window.location.href);

    rememberReferralCode(url.searchParams.get('ref'));

    const utm: SignupUtm = getStoredUtm() || {};
    let changed = false;
    for (const key of UTM_KEYS) {
      const value = url.searchParams.get(key)?.trim();
      if (value) {
        utm[key] = value.slice(0, 120);
        changed = true;
      }
    }
    if (changed) localStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(utm));
  } catch { /* ignore */ }
};
