// Supabase Edge Function: paystack-webhook
// Deploy and configure the URL in Paystack Dashboard -> Settings -> API Keys & Webhooks.
// Secret: PAYSTACK_SECRET_KEY

import { createClient } from 'npm:@supabase/supabase-js@2.39.0';

Deno.serve(async req => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  const secret = Deno.env.get('PAYSTACK_SECRET_KEY');
  if (!secret) return new Response('PAYSTACK_SECRET_KEY missing', { status: 500 });

  const rawBody = await req.text();
  const signature = req.headers.get('x-paystack-signature') ?? '';
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']
  );
  const expected = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody));
  const expectedHex = Array.from(new Uint8Array(expected)).map(b => b.toString(16).padStart(2, '0')).join('');
  if (signature !== expectedHex) return new Response('Invalid signature', { status: 401 });

  try {
    const event = JSON.parse(rawBody);
    if (event.event !== 'charge.success') return new Response('ignored', { status: 200 });

    const reference = event.data?.reference as string | undefined;
    if (!reference) return new Response('Missing reference', { status: 400 });

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: order } = await supabase
      .from('orders')
      .select('id,status')
      .eq('korapay_reference', reference)
      .maybeSingle();

    if (!order) return new Response('Order not found', { status: 404 });
    if (order.status === 'success') return new Response('already processed', { status: 200 });

    const { error } = await supabase
      .from('orders')
      .update({ status: 'success', updated_at: new Date().toISOString() })
      .eq('id', order.id)
      .in('status', ['pending', 'processing']);
    if (error) throw error;

    return new Response('ok', { status: 200 });
  } catch (error) {
    console.error(error);
    return new Response('Webhook failed', { status: 500 });
  }
});
