// Supabase Edge Function: paystack-verify
// Verifies a Paystack transaction and marks the matching order as paid or
// fulfills a verification/boost purchase.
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
const finalizeBuyRequest = async (admin: any, order: any): Promise<void> => {
  if (!order?.buy_request_id) return;
  const nowIso = new Date().toISOString();
  try {
    const { error: requestError } = await admin
      .from('buy_requests')
      .update({ status: 'paid', order_id: order.id, updated_at: nowIso })
      .eq('id', order.buy_request_id);
    if (requestError) throw requestError;

    if (order.product_id) {
      const { error: closeError } = await admin
        .from('buy_requests')
        .update({ status: 'closed', updated_at: nowIso })
        .eq('product_id', order.product_id)
        .neq('id', order.buy_request_id)
        .in('status', ['pending', 'approved']);
      if (closeError) throw closeError;
    }

    const { error: cancelOrdersError } = await admin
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

const notifyPaidOrder = async (admin: any, order: any): Promise<void> => {
  try {
    const ids = [order.buyer_id, order.seller_id].filter(Boolean);
    if (!ids.length) return;

    const { data: users } = await admin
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

const notifyPurchase = async (admin: any, purchase: any, fulfillment: any): Promise<void> => {
  try {
    const { data: user } = await admin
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
      .select('id, buyer_id, seller_id, product_id, product_title, amount, currency, status, korapay_reference, buy_request_id, buyer_name')
      .eq('korapay_reference', reference)
      .maybeSingle();
    if (orderError) throw orderError;

    let purchase: any = null;
    if (!order) {
      const { data, error: purchaseError } = await admin
        .from('user_purchases')
        .select('id, user_id, purpose, boost_days, amount, currency, status, paystack_reference')
        .eq('paystack_reference', reference)
        .maybeSingle();
      if (purchaseError) throw purchaseError;
      purchase = data;
      if (!purchase) return json({ error: 'Payment not found.' }, 404);
    }

    const isParticipant = order
      ? (order.buyer_id === user.id || order.seller_id === user.id)
      : purchase.user_id === user.id;
    if (!isParticipant) {
      const { data: profile } = await admin
        .from('users')
        .select('is_admin')
        .eq('id', user.id)
        .maybeSingle();
      if (!profile?.is_admin) {
        return json({ error: order ? 'You cannot verify this order.' : 'You cannot verify this payment.' }, 403);
      }
    }

    if (order) {
      if (['success', 'shipped', 'delivered', 'completed', 'disputed'].includes(order.status)) {
        return json({ status: 'success', transactionRef: reference, orderId: order.id, kind: 'order' });
      }
    } else if (purchase.status === 'success') {
      return json({
        status: 'success',
        transactionRef: reference,
        purchaseId: purchase.id,
        kind: 'monetization',
        purpose: purchase.purpose,
        boostDays: purchase.boost_days,
        applied: false,
      });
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
    const expectedAmount = Math.round(Number(order ? order.amount : purchase.amount) * 100);
    const paidCurrency = typeof transaction.currency === 'string' ? transaction.currency.toUpperCase() : '';
    const expectedCurrency = String((order ? order.currency : purchase.currency) ?? 'NGN').toUpperCase();
    const matches =
      transactionStatus === 'success' &&
      transaction.reference === reference &&
      paidAmount === expectedAmount &&
      paidCurrency === expectedCurrency;

    if (!matches) {
      if (['failed', 'reversed'].includes(transactionStatus)) {
        if (order && ['pending', 'processing'].includes(order.status)) {
          await admin
            .from('orders')
            .update({ status: 'failed', updated_at: new Date().toISOString() })
            .eq('id', order.id);
        }
        if (purchase && ['pending', 'processing'].includes(purchase.status)) {
          await admin
            .from('user_purchases')
            .update({ status: 'failed', updated_at: new Date().toISOString() })
            .eq('id', purchase.id);
        }
      }
      return json({
        status: transactionStatus === 'success' ? 'failed' : transactionStatus,
        transactionRef: reference,
        ...(order
          ? { orderId: order.id, kind: 'order' }
          : { purchaseId: purchase.id, kind: 'monetization', purpose: purchase.purpose, boostDays: purchase.boost_days }),
      });
    }

    if (order) {
      const { data: updatedRows, error: updateError } = await admin
        .from('orders')
        .update({ status: 'success', updated_at: new Date().toISOString() })
        .eq('id', order.id)
        .in('status', ['pending', 'processing'])
        .select('id');
      if (updateError) throw updateError;

      if (updatedRows && updatedRows.length > 0) {
        await finalizeBuyRequest(admin, order);
        await notifyPaidOrder(admin, order);
      }

      return json({ status: 'success', transactionRef: reference, orderId: order.id, kind: 'order' });
    }

    const { data: fulfillment, error: fulfillmentError } = await admin.rpc('fulfill_user_purchase', {
      p_purchase_id: purchase.id,
    });
    if (fulfillmentError) throw fulfillmentError;
    const applied = !!(fulfillment && (fulfillment as any).applied);
    if (applied) await notifyPurchase(admin, purchase, fulfillment);

    return json({
      status: 'success',
      transactionRef: reference,
      purchaseId: purchase.id,
      kind: 'monetization',
      purpose: purchase.purpose,
      boostDays: purchase.boost_days,
      applied,
    });
  } catch (error) {
    console.error('paystack-verify failed:', error);
    return json({ error: error instanceof Error ? error.message : 'Could not verify payment.' }, 500);
  }
});
