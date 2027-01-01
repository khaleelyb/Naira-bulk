// Supabase Edge Function: paystack-webhook
// Deploy without JWT verification and configure the URL in Paystack Dashboard -> Settings -> API Keys & Webhooks.
// Secret: PAYSTACK_SECRET_KEY

import { createClient } from 'npm:@supabase/supabase-js@2.39.0';

const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const sendTelegram = async (chatId: string | number, text: string): Promise<void> => {
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!token) return;

  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  };
  const miniAppUrl = (Deno.env.get('TELEGRAM_MINI_APP_URL') ?? '').trim();
  if (/^https?:\/\//i.test(miniAppUrl)) {
    payload.reply_markup = {
      inline_keyboard: [[{ text: 'Open NairaBulk', url: miniAppUrl }]],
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
    }
  } catch (error) {
    console.error('Telegram notification failed:', error);
  }
};

// Marks the approved buy request as paid, closes every other open request for
// the listing, and voids abandoned payment attempts for the same request.
const finalizeBuyRequest = async (supabase: any, order: any): Promise<void> => {
  if (!order?.buy_request_id) return;
  const nowIso = new Date().toISOString();
  try {
    const { error: requestError } = await supabase
      .from('buy_requests')
      .update({ status: 'paid', order_id: order.id, updated_at: nowIso })
      .eq('id', order.buy_request_id);
    if (requestError) throw requestError;

    if (order.product_id) {
      const { error: closeError } = await supabase
        .from('buy_requests')
        .update({ status: 'closed', updated_at: nowIso })
        .eq('product_id', order.product_id)
        .neq('id', order.buy_request_id)
        .in('status', ['pending', 'approved']);
      if (closeError) throw closeError;
    }

    const { error: cancelOrdersError } = await supabase
      .from('orders')
      .update({ status: 'failed', updated_at: nowIso })
      .eq('buy_request_id', order.buy_request_id)
      .neq('id', order.id)
      .in('status', ['pending', 'processing']);
    if (cancelOrdersError) throw cancelOrdersError;
  } catch (error) {
    console.error('finalizeBuyRequest failed:', error);
  }
};

const notifyPaidOrder = async (supabase: any, order: any): Promise<void> => {
  try {
    const ids = [order.buyer_id, order.seller_id].filter(Boolean);
    if (!ids.length) return;

    const { data: users } = await supabase
      .from('users')
      .select('id, name, telegram_id')
      .in('id', ids);
    const byId = new Map<string, any>((users ?? []).map((u: any) => [u.id, u]));

    const amountValue = Number(order.amount);
    const amount = Number.isFinite(amountValue)
      ? amountValue.toLocaleString('en-NG', { maximumFractionDigits: 2 })
      : String(order.amount ?? '');
    const title = escapeHtml(order.product_title ?? 'your order');

    const buyer = byId.get(order.buyer_id);
    const seller = byId.get(order.seller_id);
    const sends: Promise<void>[] = [];

    if (buyer?.telegram_id) {
      sends.push(sendTelegram(
        buyer.telegram_id,
        `✅ <b>Payment confirmed</b>\n\nYour payment of <b>₦${amount}</b> for <b>${title}</b> was successful. Your order is now marked as Paid and protected by Safe Deal.\n\nWe'll notify you when the seller ships it.`
      ));
    }
    if (seller?.telegram_id) {
      const buyerName = escapeHtml(order.buyer_name || buyer?.name || 'Customer');
      sends.push(sendTelegram(
        seller.telegram_id,
        `🛒 <b>New paid order</b>\n\n<b>${title}</b>\nAmount: <b>₦${amount}</b>\nBuyer: ${buyerName}\n\nOpen NairaBulk to ship this order.`
      ));
    }

    await Promise.all(sends);
  } catch (error) {
    console.error('notifyPaidOrder failed:', error);
  }
};

const formatBoostUntil = (value: unknown): string => {
  if (!value) return '';
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return '';
  try {
    return date.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return date.toISOString().slice(0, 10);
  }
};

const notifyPurchase = async (supabase: any, purchase: any, fulfillment: any): Promise<void> => {
  try {
    const { data: user } = await supabase
      .from('users')
      .select('telegram_id')
      .eq('id', purchase.user_id)
      .maybeSingle();
    if (!user?.telegram_id) return;

    if (purchase.purpose === 'verification') {
      await sendTelegram(
        user.telegram_id,
        `✅ <b>Verification confirmed</b>\n\nYour Verified badge is now active on NairaBulk. Buyers will see the blue check on your profile and listings.`
      );
      return;
    }

    const days = Number(purchase.boost_days) || 0;
    const until = formatBoostUntil(fulfillment?.boostedUntil);
    await sendTelegram(
      user.telegram_id,
      `🚀 <b>Boost activated</b>\n\nYour listings are now featured for <b>${days} day${days === 1 ? '' : 's'}</b>${until ? `, active until <b>${until}</b>` : ''}.`
    );
  } catch (error) {
    console.error('notifyPurchase failed:', error);
  }
};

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
  if (signature.length !== expectedHex.length) return new Response('Invalid signature', { status: 401 });
  let mismatch = 0;
  for (let i = 0; i < expectedHex.length; i += 1) {
    mismatch |= signature.charCodeAt(i) ^ expectedHex.charCodeAt(i);
  }
  if (mismatch !== 0) return new Response('Invalid signature', { status: 401 });

  try {
    const event = JSON.parse(rawBody);
    if (event.event !== 'charge.success') return new Response('ignored', { status: 200 });

    const reference = event.data?.reference as string | undefined;
    if (!reference) return new Response('Missing reference', { status: 400 });

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: order, error: lookupError } = await supabase
      .from('orders')
      .select('id, buyer_id, seller_id, product_id, product_title, buyer_name, status, amount, currency, buy_request_id')
      .eq('korapay_reference', reference)
      .maybeSingle();
    if (lookupError) throw lookupError;

    if (order) {
      if (order.status === 'success') return new Response('already processed', { status: 200 });

      const paidAmount = Number(event.data?.amount);
      const expectedAmount = Math.round(Number(order.amount) * 100);
      const paidCurrency = typeof event.data?.currency === 'string'
        ? event.data.currency.toUpperCase()
        : '';
      const expectedCurrency = String(order.currency ?? 'NGN').toUpperCase();
      if (paidAmount !== expectedAmount || paidCurrency !== expectedCurrency) {
        console.error('Webhook amount mismatch', { reference, paidAmount, expectedAmount, paidCurrency, expectedCurrency });
        return new Response('Payment mismatch', { status: 400 });
      }

      const { data: updatedRows, error } = await supabase
        .from('orders')
        .update({ status: 'success', updated_at: new Date().toISOString() })
        .eq('id', order.id)
        .in('status', ['pending', 'processing'])
        .select('id');
      if (error) throw error;

      if (updatedRows && updatedRows.length > 0) {
        await finalizeBuyRequest(supabase, order);
        await notifyPaidOrder(supabase, order);
      }

      return new Response('ok', { status: 200 });
    }

    const { data: purchase, error: purchaseError } = await supabase
      .from('user_purchases')
      .select('id, user_id, purpose, boost_days, amount, currency, status')
      .eq('paystack_reference', reference)
      .maybeSingle();
    if (purchaseError) throw purchaseError;
    if (!purchase) return new Response('Order not found', { status: 404 });
    if (purchase.status === 'success') return new Response('already processed', { status: 200 });

    const paidAmount = Number(event.data?.amount);
    const expectedAmount = Math.round(Number(purchase.amount) * 100);
    const paidCurrency = typeof event.data?.currency === 'string'
      ? event.data.currency.toUpperCase()
      : '';
    const expectedCurrency = String(purchase.currency ?? 'NGN').toUpperCase();
    if (paidAmount !== expectedAmount || paidCurrency !== expectedCurrency) {
      console.error('Purchase webhook amount mismatch', { reference, paidAmount, expectedAmount, paidCurrency, expectedCurrency });
      return new Response('Payment mismatch', { status: 400 });
    }

    const { data: fulfillment, error: fulfillmentError } = await supabase.rpc('fulfill_user_purchase', {
      p_purchase_id: purchase.id,
    });
    if (fulfillmentError) throw fulfillmentError;
    if (fulfillment && (fulfillment as any).applied) {
      await notifyPurchase(supabase, purchase, fulfillment);
    }

    return new Response('ok', { status: 200 });
  } catch (error) {
    console.error(error);
    return new Response('Webhook failed', { status: 500 });
  }
});
