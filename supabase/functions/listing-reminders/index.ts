// Supabase Edge Function: listing-reminders
// Daily anti-flood Telegram reminders for listings expiring within 3 days and
// boosts ending within 24 hours.
//
// Deploy with JWT verification disabled and protect it with a shared secret:
//   supabase functions deploy listing-reminders --no-verify-jwt
//   supabase secrets set LISTING_REMINDERS_SECRET=<random-long-secret>
//
// Call it with POST and header `x-cron-secret: <secret>` (or
// `Authorization: Bearer <secret>`). See supabase/TELEGRAM_SETUP.md for the
// daily 08:00 WAT pg_cron schedule.

import { createClient } from 'npm:@supabase/supabase-js@2.39.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const LISTING_LIFETIME_DAYS = 14;

const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const truncate = (value: string, maxLength: number): string =>
  value.length > maxLength ? value.slice(0, maxLength - 1).trimEnd() + '…' : value;

const formatTimestampKey = (value: unknown): string => {
  const ms = Date.parse(String(value ?? ''));
  return Number.isFinite(ms) ? String(ms) : String(value ?? '');
};

const listingNoticeKey = (productId: string, expiresAt: string): string =>
  `${productId}|${formatTimestampKey(expiresAt)}`;

const boostNoticeKey = (userId: string, boostedUntil: string): string =>
  `${userId}|${formatTimestampKey(boostedUntil)}`;

const formatWatDateTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-NG', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Africa/Lagos',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
};

const listingTimeLeft = (expiresAt: string, now: number): string => {
  const msLeft = Math.max(0, Date.parse(expiresAt) - now);
  const hours = msLeft / HOUR_MS;
  if (hours < 24) {
    const rounded = Math.max(1, Math.ceil(hours));
    return `${rounded} hour${rounded === 1 ? '' : 's'}`;
  }
  const days = Math.max(1, Math.ceil(hours / 24));
  return `${days} day${days === 1 ? '' : 's'}`;
};

const boostTimeLeft = (boostedUntil: string, now: number): string => {
  const msLeft = Math.max(0, Date.parse(boostedUntil) - now);
  const hours = msLeft / HOUR_MS;
  if (hours <= 1) return 'less than 1 hour';
  if (hours < 24) {
    const rounded = Math.ceil(hours);
    return `${rounded} hour${rounded === 1 ? '' : 's'}`;
  }
  const days = Math.ceil(hours / 24);
  return `${days} day${days === 1 ? '' : 's'}`;
};

const buildMiniAppUrl = (): string | null => {
  const miniAppUrl = (Deno.env.get('TELEGRAM_MINI_APP_URL') ?? '').trim();
  return /^https?:\/\//i.test(miniAppUrl) ? miniAppUrl : null;
};

const sendTelegram = async (chatId: string | number, text: string): Promise<boolean> => {
  const token = (Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '').trim();
  if (!token) {
    console.error('TELEGRAM_BOT_TOKEN is not configured');
    return false;
  }

  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  };

  const buttonUrl = buildMiniAppUrl();
  if (buttonUrl) {
    payload.reply_markup = {
      inline_keyboard: [[{ text: 'Open NairaBulk', url: buttonUrl }]],
    };
  }

  try {
    const response = await fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      console.error('Telegram sendMessage failed:', response.status, await response.text().catch(() => ''));
      return false;
    }
    return true;
  } catch (error) {
    console.error('Telegram sendMessage error:', error);
    return false;
  }
};

type ProductRow = {
  id: string;
  title: string;
  seller_id: string;
  expires_at: string;
  confirmed_at: string;
};

type BoostRow = {
  id: string;
  telegram_id: number | string;
  boosted_until: string;
  boost_started_at: string;
};

type SellerRow = {
  id: string;
  name?: string | null;
  telegram_id?: number | string | null;
};

interface Recipient {
  userId: string;
  chatId: string | number;
  products: ProductRow[];
  boost?: BoostRow;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const cronSecret = (Deno.env.get('LISTING_REMINDERS_SECRET') ?? '').trim();
    if (!cronSecret) return json({ error: 'LISTING_REMINDERS_SECRET is not configured' }, 500);

    const providedSecret = (req.headers.get('x-cron-secret') ?? '').trim();
    const bearerSecret = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
    if (providedSecret !== cronSecret && bearerSecret !== cronSecret) {
      return json({ error: 'Unauthorized' }, 401);
    }

    if (!(Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '').trim()) {
      return json({ error: 'TELEGRAM_BOT_TOKEN is not configured' }, 500);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const listingWindowEndIso = new Date(now + 3 * DAY_MS).toISOString();
    const listingConfirmedCutoffIso = new Date(now - DAY_MS).toISOString();

    // 1. Listings inside the 3-day window, not renewed/posted in the last 24h.
    const { data: productData, error: productError } = await admin
      .from('products')
      .select('id, title, seller_id, expires_at, confirmed_at')
      .eq('status', 'active')
      .gt('expires_at', nowIso)
      .lte('expires_at', listingWindowEndIso)
      .lt('confirmed_at', listingConfirmedCutoffIso)
      .not('seller_id', 'is', null)
      .order('expires_at', { ascending: true });
    if (productError) throw productError;

    const candidateProducts = (productData ?? []) as ProductRow[];

    // 2. Drop cycles that already received a reminder.
    let unnotifiedProducts = candidateProducts;
    if (candidateProducts.length) {
      const productIds = [...new Set(candidateProducts.map(p => p.id))];
      const { data: existingNotices, error: noticesError } = await admin
        .from('product_expiry_notices')
        .select('product_id, expires_at')
        .in('product_id', productIds);
      if (noticesError) throw noticesError;

      const sentKeys = new Set(
        (existingNotices ?? []).map((n: any) => listingNoticeKey(n.product_id, n.expires_at)),
      );
      unnotifiedProducts = candidateProducts.filter(
        p => !sentKeys.has(listingNoticeKey(p.id, p.expires_at)),
      );
    }

    // 3. Boosts ending within 24h that have been active for at least 24h.
    const boostWindowEndIso = new Date(now + DAY_MS).toISOString();
    const boostStartCutoffIso = new Date(now - DAY_MS).toISOString();
    const { data: boostData, error: boostError } = await admin
      .from('users')
      .select('id, telegram_id, boosted_until, boost_started_at')
      .eq('is_boosted', true)
      .not('telegram_id', 'is', null)
      .not('boosted_until', 'is', null)
      .gt('boosted_until', nowIso)
      .lte('boosted_until', boostWindowEndIso)
      .not('boost_started_at', 'is', null)
      .lte('boost_started_at', boostStartCutoffIso);
    if (boostError) throw boostError;

    const candidateBoosts = (boostData ?? []) as BoostRow[];

    let unnotifiedBoosts = candidateBoosts;
    if (candidateBoosts.length) {
      const userIds = [...new Set(candidateBoosts.map(b => b.id))];
      const { data: existingBoostNotices, error: boostNoticesError } = await admin
        .from('boost_expiry_notices')
        .select('user_id, boosted_until')
        .in('user_id', userIds);
      if (boostNoticesError) throw boostNoticesError;

      const sentBoostKeys = new Set(
        (existingBoostNotices ?? []).map((n: any) => boostNoticeKey(n.user_id, n.boosted_until)),
      );
      unnotifiedBoosts = candidateBoosts.filter(
        b => !sentBoostKeys.has(boostNoticeKey(b.id, b.boosted_until)),
      );
    }

    // 4. Resolve sellers and group everything into one DM per user per run.
    const sellerIds = [...new Set(unnotifiedProducts.map(p => p.seller_id))];
    const sellersById = new Map<string, SellerRow>();
    if (sellerIds.length) {
      const { data: sellers, error: sellersError } = await admin
        .from('users')
        .select('id, name, telegram_id')
        .in('id', sellerIds);
      if (sellersError) throw sellersError;
      for (const seller of (sellers ?? []) as SellerRow[]) {
        sellersById.set(seller.id, seller);
      }
    }

    const recipients = new Map<string, Recipient>();

    for (const product of unnotifiedProducts) {
      const seller = sellersById.get(product.seller_id);
      if (!seller?.telegram_id) continue;

      let recipient = recipients.get(seller.id);
      if (!recipient) {
        recipient = {
          userId: seller.id,
          chatId: seller.telegram_id,
          products: [],
        };
        recipients.set(seller.id, recipient);
      }
      recipient.products.push(product);
    }

    for (const boost of unnotifiedBoosts) {
      if (!boost.telegram_id) continue;
      let recipient = recipients.get(boost.id);
      if (!recipient) {
        recipient = {
          userId: boost.id,
          chatId: boost.telegram_id,
          products: [],
        };
        recipients.set(boost.id, recipient);
      }
      recipient.boost = boost;
    }

    let notifiedUsers = 0;
    let listingsNotified = 0;
    let boostsNotified = 0;
    let failedUsers = 0;

    for (const recipient of recipients.values()) {
      const sections: string[] = [];

      if (recipient.products.length) {
        const visible = recipient.products.slice(0, 20);
        const lines = visible.map(product => {
          const title = escapeHtml(truncate(product.title, 80));
          const when = formatWatDateTime(product.expires_at);
          const left = listingTimeLeft(product.expires_at, now);
          return `• <b>${title}</b> — expires in ${left}${when ? ` (${escapeHtml(when)})` : ''}`;
        });
        const moreCount = recipient.products.length - visible.length;
        const moreLine = moreCount > 0
          ? `\n…and ${moreCount} more listing${moreCount === 1 ? '' : 's'}`
          : '';
        sections.push(
          `⏰ <b>Your listings expire soon</b>\n\n${lines.join('\n')}${moreLine}\n\n` +
          `Open NairaBulk → Profile → My Listings and tap <b>“Still available”</b> to renew for ${LISTING_LIFETIME_DAYS} more days.`,
        );
      }

      if (recipient.boost) {
        const until = formatWatDateTime(recipient.boost.boosted_until);
        const left = boostTimeLeft(recipient.boost.boosted_until, now);
        sections.push(
          `⭐ <b>Your boost ends soon</b>\n\n` +
          `Your featured boost ends in <b>${escapeHtml(left)}</b>${until ? ` (${escapeHtml(until)})` : ''}. ` +
          `Your listings stay live until their own expiry, but they will lose featured placement when the boost ends.\n\n` +
          `Open NairaBulk → Profile → Grow your store to extend your boost.`,
        );
      }

      const text = sections.join('\n\n———\n\n');
      if (!text) continue;

      const listingClaims = recipient.products.map(p => ({
        product_id: p.id,
        expires_at: p.expires_at,
      }));
      const boostClaim = recipient.boost
        ? { user_id: recipient.userId, boosted_until: recipient.boost.boosted_until }
        : null;

      let claimedListings = false;
      let claimedBoost = false;

      const releaseClaims = async () => {
        if (claimedListings) {
          await Promise.all(listingClaims.map(row =>
            admin.from('product_expiry_notices')
              .delete()
              .eq('product_id', row.product_id)
              .eq('expires_at', row.expires_at),
          ));
        }
        if (claimedBoost && boostClaim) {
          await admin.from('boost_expiry_notices')
            .delete()
            .eq('user_id', boostClaim.user_id)
            .eq('boosted_until', boostClaim.boosted_until);
        }
      };

      try {
        if (listingClaims.length) {
          const { error } = await admin.from('product_expiry_notices').insert(listingClaims);
          if (error) {
            // Another run claimed this cycle first; skip instead of double-sending.
            if ((error as any).code === '23505') continue;
            throw error;
          }
          claimedListings = true;
        }
        if (boostClaim) {
          const { error } = await admin.from('boost_expiry_notices').insert(boostClaim);
          if (error) {
            if ((error as any).code === '23505') {
              await releaseClaims();
              continue;
            }
            throw error;
          }
          claimedBoost = true;
        }
      } catch (claimError) {
        console.error('reminder claim failed:', claimError);
        await releaseClaims();
        failedUsers += 1;
        continue;
      }

      const sent = await sendTelegram(recipient.chatId, text);
      if (!sent) {
        await releaseClaims();
        failedUsers += 1;
        continue;
      }

      notifiedUsers += 1;
      listingsNotified += recipient.products.length;
      boostsNotified += recipient.boost ? 1 : 0;
    }

    return json({
      ok: true,
      users: notifiedUsers,
      listings: listingsNotified,
      boosts: boostsNotified,
      failed: failedUsers,
    });
  } catch (error) {
    console.error('listing-reminders failed:', error);
    return json({ error: 'Reminder run failed.' }, 500);
  }
});
