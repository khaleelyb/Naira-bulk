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

const resolveAppUrl = (req: Request): string => {
  const configuredAppUrl = (Deno.env.get('APP_URL') ?? '').trim().replace(/\/+$/, '');
  const origin = (req.headers.get('Origin') ?? '').trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(configuredAppUrl)
    ? configuredAppUrl
    : /^https?:\/\//i.test(origin) ? origin : '';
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
      const callbackUrl = appUrl
        ? appUrl + '/?payment_reference=' + encodeURIComponent(reference) + '#profile'
        : null;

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
        return json({ error: paystackData?.message ?? 'Could not initialize payment.' }, 502);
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

    const productId = cleanText(body.productId, 64);
    const buyerName = cleanText(body.buyerName, 120);
    const buyerEmail = cleanText(body.buyerEmail, 254).toLowerCase();
    const buyerPhone = cleanText(body.buyerPhone, 40);
    const buyerAddress = cleanText(body.buyerAddress, 500);

    if (!UUID_RE.test(productId)) return json({ error: 'Invalid listing.' }, 400);
    if (!buyerName) return json({ error: 'Please enter your full name.' }, 400);
    if (!EMAIL_RE.test(buyerEmail)) return json({ error: 'Please enter a valid email address.' }, 400);
    if (buyerPhone.replace(/\D/g, '').length < 7) return json({ error: 'Please enter a valid phone number.' }, 400);
    if (buyerAddress.length < 4) return json({ error: 'Please enter your delivery address.' }, 400);

    const { data: product, error: productError } = await admin
      .from('products')
      .select('id, title, price, seller_id')
      .eq('id', productId)
      .maybeSingle();
    if (productError) throw productError;
    if (!product) return json({ error: 'Listing not found.' }, 404);
    if (product.seller_id === user.id) return json({ error: "You can't buy your own listing." }, 400);

    const amount = Number(product.price);
    if (!Number.isFinite(amount) || amount <= 0) {
      return json({ error: 'This listing cannot be paid for online.' }, 400);
    }
    const amountKobo = Math.round(amount * 100);
    const currency = 'NGN';
    const reference = 'NB_' + crypto.randomUUID().replace(/-/g, '');
    const appUrl = resolveAppUrl(req);
    const callbackUrl = appUrl
      ? appUrl + '/?payment_reference=' + encodeURIComponent(reference) + '#orders'
      : null;

    const { data: order, error: orderError } = await admin
      .from('orders')
      .insert({
        buyer_id: user.id,
        seller_id: product.seller_id,
        product_id: product.id,
        product_title: product.title,
        amount,
        currency,
        status: 'pending',
        korapay_reference: reference,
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
        product_id: product.id,
        buyer_id: user.id,
        seller_id: product.seller_id,
        custom_fields: [
          { display_name: 'Product', variable_name: 'product', value: product.title },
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
      return json({ error: paystackData?.message ?? 'Could not initialize payment.' }, 502);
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
      productTitle: product.title,
      authorizationUrl,
      authorization_url: authorizationUrl,
    });
  } catch (error) {
    console.error('paystack-charge failed:', error);
    return json({ error: error instanceof Error ? error.message : 'Could not initialize payment.' }, 500);
  }
});
