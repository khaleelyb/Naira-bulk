// Supabase Edge Function: paystack-charge
// Initializes a Paystack transaction and creates the corresponding pending order.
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

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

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

    const configuredAppUrl = (Deno.env.get('APP_URL') ?? '').trim().replace(/\/+$/, '');
    const origin = (req.headers.get('Origin') ?? '').trim().replace(/\/+$/, '');
    const appUrl = /^https?:\/\//i.test(configuredAppUrl)
      ? configuredAppUrl
      : /^https?:\/\//i.test(origin) ? origin : '';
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
