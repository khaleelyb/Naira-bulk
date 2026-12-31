// Supabase Edge Function: paystack-verify
// Verifies a Paystack transaction and marks the matching order as paid.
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
    const reference = typeof body?.reference === 'string' ? body.reference.trim().slice(0, 120) : '';
    if (!reference) return json({ error: 'Missing payment reference.' }, 400);

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: order, error: orderError } = await admin
      .from('orders')
      .select('id, buyer_id, seller_id, amount, currency, status, korapay_reference')
      .eq('korapay_reference', reference)
      .maybeSingle();
    if (orderError) throw orderError;
    if (!order) return json({ error: 'Order not found.' }, 404);

    const isParticipant = order.buyer_id === user.id || order.seller_id === user.id;
    if (!isParticipant) {
      const { data: profile } = await admin
        .from('users')
        .select('is_admin')
        .eq('id', user.id)
        .maybeSingle();
      if (!profile?.is_admin) return json({ error: 'You cannot verify this order.' }, 403);
    }

    if (['success', 'shipped', 'delivered', 'completed', 'disputed'].includes(order.status)) {
      return json({ status: 'success', transactionRef: reference, orderId: order.id });
    }

    const paystackResponse = await fetch(
      'https://api.paystack.co/transaction/verify/' + encodeURIComponent(reference),
      { headers: { Authorization: 'Bearer ' + secret } }
    );
    const paystackData = await paystackResponse.json().catch(() => ({}));

    if (!paystackResponse.ok || !paystackData?.status) {
      console.error('Paystack verify failed:', paystackData);
      return json({ error: paystackData?.message ?? 'Could not verify payment.' }, 502);
    }

    const transaction = paystackData.data ?? {};
    const transactionStatus = typeof transaction.status === 'string' ? transaction.status : 'failed';
    const paidAmount = Number(transaction.amount);
    const expectedAmount = Math.round(Number(order.amount) * 100);
    const paidCurrency = typeof transaction.currency === 'string' ? transaction.currency.toUpperCase() : '';
    const expectedCurrency = String(order.currency ?? 'NGN').toUpperCase();
    const matches =
      transactionStatus === 'success' &&
      transaction.reference === reference &&
      paidAmount === expectedAmount &&
      paidCurrency === expectedCurrency;

    if (!matches) {
      if (['failed', 'reversed'].includes(transactionStatus) && ['pending', 'processing'].includes(order.status)) {
        await admin
          .from('orders')
          .update({ status: 'failed', updated_at: new Date().toISOString() })
          .eq('id', order.id);
      }
      return json({
        status: transactionStatus === 'success' ? 'failed' : transactionStatus,
        transactionRef: reference,
        orderId: order.id,
      });
    }

    const { error: updateError } = await admin
      .from('orders')
      .update({ status: 'success', updated_at: new Date().toISOString() })
      .eq('id', order.id)
      .in('status', ['pending', 'processing']);
    if (updateError) throw updateError;

    return json({ status: 'success', transactionRef: reference, orderId: order.id });
  } catch (error) {
    console.error('paystack-verify failed:', error);
    return json({ error: error instanceof Error ? error.message : 'Could not verify payment.' }, 500);
  }
});
