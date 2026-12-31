import type { User } from '../types';

// ── Admin usernames – add yours here ──────────────────────────────────────────
export const ADMIN_USERNAMES = ['khaleelyb', 'admin', 'superadmin007gunfu', 'admin1', 'superadmin00700'];
// ──────────────────────────────────────────────────────────────────────────────

const ADMIN_USERNAME_SET = new Set(ADMIN_USERNAMES.map(name => name.trim().toLowerCase()));

export const isAdminUsername = (username?: string | null): boolean =>
  !!username && ADMIN_USERNAME_SET.has(username.trim().toLowerCase());

/** Applies the code-based admin gate on top of the backend is_admin flag. */
export const applyAdminGate = (user: User): User => ({
  ...user,
  isAdmin: user.isAdmin === true || isAdminUsername(user.username) ? true : undefined,
});
