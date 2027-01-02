// Supabase Edge Function: paystack-charge
// Initializes a Paystack transaction for either a marketplace order or a paid
// verification/boost purchase.
// Secret: PAYSTACK_SECRET_KEY

import { createClient } from 'npm:@supabase/supabase-js@2.39.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

const cleanText = (value: unknown, maxLength: number): string =>
  typeof value === 'string' ? value.trim().slice(0, maxLength) : '';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Keep these launch prices in sync with utils/monetization.ts.
// The server amount is authoritative; client-supplied amounts are never used.
const VERIFICATION_PRICE_NGN = 2500;
const BOOST_PRICES_NGN: Record<number, number> = {
  1: 500,
  3: 1200,
  7: 2500,
  30: 8000,
};

// Never leak provider configuration details (e.g. "Invalid key") to buyers.
const paystackFailureMessage = (data: any, fallback: string): string => {
  const message = typeof data?.message === 'string' ? data.message : '';
  const code = typeof data?.code === 'string' ? data.code : '';
  if (
    code === 'invalid_Key' ||
    /invalid key/i.test(message) ||
    /authorization/i.test(message)
  ) {
    return 'Payments are temporarily unavailable. Please try again shortly.';
  }
  return message || fallback;
};

const resolveAppUrl = (req: Request): string => {
  const configuredAppUrl = (Deno.env.get('APP_URL') ?? '').trim().replace(/\/+$/, '');
  const origin = (req.headers.get('Origin') ?? '').trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(configuredAppUrl)
    ? configuredAppUrl
    : /^https?:\/\//i.test(origin) ? origin : '';
};

// Keep in sync with VITE_TELEGRAM_MINI_APP_URL in env.local.
const DEFAULT_TELEGRAM_MINI_APP_URL = 'https://t.me/Nairabulk_bot/marketplace';

/**
 * Paystack callback for Telegram Mini App checkouts. Paystack redirects the
 * external browser to this t.me link after payment, which reopens the Mini App
 * with startapp=pay_<reference> so the app verifies the payment immediately.
 */
const buildTelegramReturnUrl = (reference: string): string | null => {
  const base = (Deno.env.get('TELEGRAM_MINI_APP_URL') ?? '').trim() || DEFAULT_TELEGRAM_MINI_APP_URL;
  if (!/^https:\/\/t\.me\//i.test(base)) return null;
  try {
    const url = new URL(base);
    url.searchParams.set('startapp', 'pay_' + reference);
    return url.toString();
  } catch {
    return null;
  }
};

const buildCallbackUrl = (
  appUrl: string,
  reference: string,
  hash: string,
  returnTo: string,
): string | null => {
  if (returnTo === 'telegram') {
    const telegramReturnUrl = buildTelegramReturnUrl(reference);
    if (telegramReturnUrl) return telegramReturnUrl;
  }
  return appUrl ? appUrl + '/?payment_reference=' + encodeURIComponent(reference) + hash : null;
};

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const secret = Deno.env.get('PAYSTACK_SECRET_KEY');
    if (!secret) return json({ error: 'Payment provider is not configured' }, 500);

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? serviceRoleKey;

    const authHeader = req.headers.get('Authorization') ?? '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) return json({ error: 'Please sign in to continue.' }, 401);

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: { user }, error: authError } = await authClient.auth.getUser(token);
    if (authError || !user) return json({ error: 'Please sign in again.' }, 401);

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') return json({ error: 'Invalid request.' }, 400);

    const purpose = (cleanText(body.purpose, 24).toLowerCase() || 'order');
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    if (purpose === 'verification' || purpose === 'boost') {
      const buyerEmail = cleanText(body.buyerEmail, 254).toLowerCase();
      const buyerName = cleanText(body.buyerName, 120);
      if (!EMAIL_RE.test(buyerEmail)) return json({ error: 'Please enter a valid email address.' }, 400);

      let boostDays: number | null = null;
      let amount = VERIFICATION_PRICE_NGN;
      let title = 'Verified badge';

      if (purpose === 'verification') {
        const { data: profile, error: profileError } = await admin
          .from('users')
          .select('is_verified')
          .eq('id', user.id)
          .maybeSingle();
        if (profileError) throw profileError;
        if (profile?.is_verified) return json({ error: 'Your account is already verified.' }, 400);
      } else {
        const requestedDays = Number(body.boostDays);
        if (!Number.isInteger(requestedDays) || !Object.prototype.hasOwnProperty.call(BOOST_PRICES_NGN, requestedDays)) {
          return json({ error: 'Please choose a valid boost duration.' }, 400);
        }
        boostDays = requestedDays;
        amount = BOOST_PRICES_NGN[requestedDays];
        title = `Boost — ${requestedDays} day${requestedDays === 1 ? '' : 's'}`;
      }

      const currency = 'NGN';
      const reference = 'NB_' + crypto.randomUUID().replace(/-/g, '');
      const appUrl = resolveAppUrl(req);
      const returnTo = cleanText(body.returnTo, 16).toLowerCase();
      const callbackUrl = buildCallbackUrl(appUrl, reference, '#profile', returnTo);

      const { data: purchase, error: purchaseError } = await admin
        .from('user_purchases')
        .insert({
          user_id: user.id,
          purpose,
          boost_days: boostDays,
          amount,
          currency,
          status: 'pending',
          paystack_reference: reference,
          buyer_email: buyerEmail,
        })
        .select('id')
        .single();
      if (purchaseError) throw purchaseError;

      const initializePayload: Record<string, unknown> = {
        email: buyerEmail,
        amount: Math.round(amount * 100),
        currency,
        reference,
        metadata: {
          kind: 'monetization',
          purchase_id: purchase.id,
          user_id: user.id,
          purpose,
          boost_days: boostDays,
          custom_fields: [
            { display_name: 'Purchase', variable_name: 'purchase', value: title },
            { display_name: 'Account', variable_name: 'account', value: buyerName || user.id },
          ],
        },
      };
      if (callbackUrl) initializePayload.callback_url = callbackUrl;

      const paystackResponse = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + secret,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(initializePayload),
      });
      const paystackData = await paystackResponse.json().catch(() => ({}));

      if (!paystackResponse.ok || !paystackData?.status) {
        await admin
          .from('user_purchases')
          .update({ status: 'failed', updated_at: new Date().toISOString() })
          .eq('id', purchase.id);
        console.error('Paystack initialize failed:', paystackData);
        return json({ error: paystackFailureMessage(paystackData, 'Could not initialize payment.') }, 502);
      }

      const authorizationUrl = paystackData.data?.authorization_url as string | undefined;
      if (!authorizationUrl) {
        await admin
          .from('user_purchases')
          .update({ status: 'failed', updated_at: new Date().toISOString() })
          .eq('id', purchase.id);
        return json({ error: 'Payment link could not be created.' }, 502);
      }

      return json({
        reference,
        purchaseId: purchase.id,
        kind: 'monetization',
        purpose,
        boostDays,
        amount,
        currency,
        customer: { name: buyerName || 'NairaBulk user', email: buyerEmail },
        productTitle: title,
        authorizationUrl,
        authorization_url: authorizationUrl,
      });
    }

    if (purpose !== 'order') return json({ error: 'Unsupported payment purpose.' }, 400);

    // Safe Deal orders can only be paid after the seller accepts a buy request.
    // The request is the source of truth for price and delivery details.
    const requestId = cleanText(body.requestId, 64);
    if (!UUID_RE.test(requestId)) {
      return json({ error: 'A seller must accept your Safe Deal request before you can pay.' }, 400);
    }

    const { data: buyRequest, error: requestError } = await admin
      .from('buy_requests')
      .select('*')
      .eq('id', requestId)
      .maybeSingle();
    if (requestError) throw requestError;
    if (!buyRequest) return json({ error: 'Buy request not found.' }, 404);
    if (buyRequest.buyer_id !== user.id) {
      return json({ error: 'You can only pay for your own request.' }, 403);
    }
    if (buyRequest.status === 'pending') {
      return json({ error: 'The seller has not accepted this request yet.' }, 409);
    }
    if (buyRequest.status === 'declined') {
      return json({ error: 'This request was declined by the seller.' }, 409);
    }
    if (buyRequest.status === 'expired') {
      return json({ error: 'This request has expired. Please send a new request.' }, 409);
    }
    if (buyRequest.status === 'cancelled' || buyRequest.status === 'closed') {
      return json({ error: 'This request is no longer active. Please send a new request.' }, 409);
    }
    if (buyRequest.status === 'paid') {
      return json({ error: 'This request has already been paid.' }, 409);
    }
    if (buyRequest.status !== 'approved') {
      return json({ error: 'This request is not approved for payment.' }, 409);
    }

    const paymentDeadline = buyRequest.payment_expires_at ? new Date(buyRequest.payment_expires_at).getTime() : NaN;
    if (!Number.isFinite(paymentDeadline) || paymentDeadline <= Date.now()) {
      await admin
        .from('buy_requests')
        .update({ status: 'expired', updated_at: new Date().toISOString() })
        .eq('id', buyRequest.id)
        .eq('status', 'approved');
      return json({ error: 'This request expired before payment. Please send a new request.' }, 409);
    }

    const productId = typeof buyRequest.product_id === 'string' ? buyRequest.product_id : '';
    if (!UUID_RE.test(productId)) return json({ error: 'Listing not found.' }, 404);

    const { data: product, error: productError } = await admin
      .from('products')
      .select('id, title, price, seller_id, status, expires_at')
      .eq('id', productId)
      .maybeSingle();
    if (productError) throw productError;
    if (!product || product.seller_id !== buyRequest.seller_id) {
      return json({ error: 'Listing not found.' }, 404);
    }
    const productExpired = product.expires_at ? new Date(product.expires_at).getTime() <= Date.now() : false;
    if ((product.status && product.status !== 'active') || productExpired) {
      return json({ error: 'This listing is no longer available.' }, 409);
    }
    if (buyRequest.seller_id === user.id) {
      return json({ error: "You can't buy your own listing." }, 400);
    }

    // Block if another buyer already has an active Safe Deal order for this item.
    // Pending attempts for this same request are ignored so the buyer can retry.
    const { data: activeOrders, error: activeOrdersError } = await admin
      .from('orders')
      .select('id, buy_request_id')
      .eq('product_id', product.id)
      .in('status', ['pending', 'processing', 'success', 'shipped', 'delivered', 'disputed']);
    if (activeOrdersError) throw activeOrdersError;
    if ((activeOrders ?? []).some((o: any) => o.buy_request_id !== buyRequest.id)) {
      return json({ error: 'This item is already in a Safe Deal order.' }, 409);
    }

    const buyerName = cleanText(buyRequest.buyer_name, 120);
    const buyerEmail = cleanText(buyRequest.buyer_email, 254).toLowerCase();
    const buyerPhone = cleanText(buyRequest.buyer_phone, 40);
    const buyerAddress = cleanText(buyRequest.buyer_address, 500);
    if (!buyerName || !EMAIL_RE.test(buyerEmail) || buyerPhone.replace(/\D/g, '').length < 7 || buyerAddress.length < 4) {
      return json({ error: 'Your request is missing delivery details. Please send a new request.' }, 400);
    }

    const amount = Number(buyRequest.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return json({ error: 'This listing cannot be paid for online.' }, 400);
    }
    const amountKobo = Math.round(amount * 100);
    const currency = typeof buyRequest.currency === 'string' && buyRequest.currency ? buyRequest.currency : 'NGN';
    const productTitle = cleanText(buyRequest.product_title, 200) || product.title;
    const reference = 'NB_' + crypto.randomUUID().replace(/-/g, '');
    const appUrl = resolveAppUrl(req);
    const returnTo = cleanText(body.returnTo, 16).toLowerCase();
    const callbackUrl = buildCallbackUrl(appUrl, reference, '#orders', returnTo);

    const { data: order, error: orderError } = await admin
      .from('orders')
      .insert({
        buyer_id: user.id,
        seller_id: product.seller_id,
        product_id: product.id,
        product_title: productTitle,
        amount,
        currency,
        status: 'pending',
        korapay_reference: reference,
        buy_request_id: buyRequest.id,
        buyer_email: buyerEmail,
        buyer_name: buyerName,
        buyer_phone: buyerPhone,
        buyer_address: buyerAddress,
      })
      .select('id')
      .single();
    if (orderError) throw orderError;

    const initializePayload: Record<string, unknown> = {
      email: buyerEmail,
      amount: amountKobo,
      currency,
      reference,
      metadata: {
        order_id: order.id,
        buy_request_id: buyRequest.id,
        product_id: product.id,
        buyer_id: user.id,
        seller_id: product.seller_id,
        custom_fields: [
          { display_name: 'Product', variable_name: 'product', value: productTitle },
          { display_name: 'Phone', variable_name: 'phone', value: buyerPhone },
          { display_name: 'Address', variable_name: 'address', value: buyerAddress },
        ],
      },
    };
    if (callbackUrl) initializePayload.callback_url = callbackUrl;

    const paystackResponse = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + secret,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(initializePayload),
    });
    const paystackData = await paystackResponse.json().catch(() => ({}));

    if (!paystackResponse.ok || !paystackData?.status) {
      await admin
        .from('orders')
        .update({ status: 'failed', updated_at: new Date().toISOString() })
        .eq('id', order.id);
      console.error('Paystack initialize failed:', paystackData);
      return json({ error: paystackFailureMessage(paystackData, 'Could not initialize payment.') }, 502);
    }

    const authorizationUrl = paystackData.data?.authorization_url as string | undefined;
    if (!authorizationUrl) {
      await admin
        .from('orders')
        .update({ status: 'failed', updated_at: new Date().toISOString() })
        .eq('id', order.id);
      return json({ error: 'Payment link could not be created.' }, 502);
    }

    return json({
      reference,
      orderId: order.id,
      kind: 'order',
      amount,
      currency,
      customer: { name: buyerName, email: buyerEmail },
      productTitle,
      authorizationUrl,
      authorization_url: authorizationUrl,
    });
  } catch (error) {
    console.error('paystack-charge failed:', error);
    return json({ error: error instanceof Error ? error.message : 'Could not initialize payment.' }, 500);
  }
});
