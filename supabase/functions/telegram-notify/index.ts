// Supabase Edge Function: telegram-notify
// Sends Telegram DM notifications for marketplace messages and order updates.
// Keep JWT verification enabled: the caller must be an authenticated participant.
// Secrets: TELEGRAM_BOT_TOKEN (optional: TELEGRAM_MINI_APP_URL, ADMIN_TELEGRAM_IDS)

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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const truncate = (value: string, maxLength: number): string =>
  value.length > maxLength ? value.slice(0, maxLength - 1).trimEnd() + '…' : value;

const formatNaira = (amount: unknown): string => {
  const value = Number(amount);
  if (!Number.isFinite(value)) return escapeHtml(amount);
  return value.toLocaleString('en-NG', { maximumFractionDigits: 2 });
};

const buildMiniAppUrl = (startParam?: string): string | null => {
  const miniAppUrl = (Deno.env.get('TELEGRAM_MINI_APP_URL') ?? '').trim();
  if (!/^https?:\/\//i.test(miniAppUrl)) return null;
  if (!startParam) return miniAppUrl;
  try {
    const url = new URL(miniAppUrl);
    url.searchParams.set('startapp', startParam);
    return url.toString();
  } catch {
    return miniAppUrl;
  }
};

type TelegramButton = { text: string; startParam?: string };

const sendTelegram = async (
  chatId: string | number,
  text: string,
  button?: TelegramButton,
): Promise<boolean> => {
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!token) {
    console.warn('TELEGRAM_BOT_TOKEN is not configured');
    return false;
  }

  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  };

  const buttonUrl = buildMiniAppUrl(button?.startParam);
  if (buttonUrl) {
    payload.reply_markup = {
      inline_keyboard: [[{ text: button?.text || 'Open NairaBulk', url: buttonUrl }]],
    };
  }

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
};

type ProfileRow = { id: string; name?: string | null; telegram_id?: number | string | null };

const buyerMessages: Record<string, string> = {
  success: '✅ <b>Payment received</b>\n\nYour order for <b>{title}</b> (₦{amount}) is now marked Paid and protected by Safe Deal.',
  shipped: '🚚 <b>Order shipped</b>\n\nYour order for <b>{title}</b> (₦{amount}) has been marked as shipped.',
  delivered: '📬 <b>Order delivered</b>\n\nYour order for <b>{title}</b> (₦{amount}) was marked delivered. Please inspect it and confirm within 24 hours.',
  completed: '✅ <b>Order completed</b>\n\nYour order for <b>{title}</b> (₦{amount}) is complete. Thank you for using Safe Deal.',
  disputed: '⚠️ <b>Dispute opened</b>\n\nYour report for <b>{title}</b> (₦{amount}) is with our support team. We will review it shortly.',
  cancelled: '❌ <b>Order cancelled</b>\n\nYour order for <b>{title}</b> (₦{amount}) has been cancelled.',
};

const sellerMessages: Record<string, string> = {
  success: '🛒 <b>New paid order</b>\n\n<b>{title}</b>\nAmount: <b>₦{amount}</b>\n\nOpen NairaBulk to ship this order.',
  shipped: '📦 <b>Order shipped</b>\n\n<b>{title}</b> (₦{amount}) was marked as shipped.',
  delivered: '📬 <b>Order delivered</b>\n\n<b>{title}</b> (₦{amount}) was marked delivered. The buyer has 24 hours to confirm.',
  completed: '✅ <b>Order completed — payout queued</b>\n\n<b>{title}</b>\nYour payout: <b>₦{amount}</b>\n\nWe\'ll message you here on Telegram to arrange your payout.',
  disputed: '⚠️ <b>Buyer reported a problem</b>\n\nOrder: <b>{title}</b> (₦{amount})\nFunds are on hold while support reviews. Please keep evidence of delivery.',
  cancelled: '❌ <b>Order cancelled</b>\n\n<b>{title}</b> (₦{amount}) has been cancelled.',
};

const fillTemplate = (template: string, title: string, amount: string) =>
  template.replaceAll('{title}', title).replaceAll('{amount}', amount);

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? serviceRoleKey;

    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
    if (!token) return json({ error: 'Please sign in.' }, 401);

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: { user }, error: authError } = await authClient.auth.getUser(token);
    if (authError || !user) return json({ error: 'Please sign in again.' }, 401);

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const body = await req.json().catch(() => null);
    const type = typeof body?.type === 'string' ? body.type : '';

    if (type === 'message') {
      const threadId = typeof body.threadId === 'string' ? body.threadId.slice(0, 300) : '';
      const messageId = typeof body.messageId === 'string' ? body.messageId.slice(0, 64) : '';
      if (!threadId || !messageId) return json({ error: 'Invalid request.' }, 400);

      const { data: message, error: messageError } = await admin
        .from('messages')
        .select('id, thread_id, sender_id, text')
        .eq('id', messageId)
        .maybeSingle();
      if (messageError) throw messageError;
      if (!message || message.thread_id !== threadId || message.sender_id !== user.id) {
        return json({ error: 'Message not found.' }, 404);
      }

      const { data: thread, error: threadError } = await admin
        .from('message_threads')
        .select('id, product_title, participant1_id, participant2_id')
        .eq('id', threadId)
        .maybeSingle();
      if (threadError) throw threadError;
      if (!thread) return json({ error: 'Conversation not found.' }, 404);

      const isParticipant = thread.participant1_id === user.id || thread.participant2_id === user.id;
      if (!isParticipant) return json({ error: 'You cannot notify this conversation.' }, 403);

      const recipientId = thread.participant1_id === user.id
        ? thread.participant2_id
        : thread.participant1_id;

      const { data: recipient, error: recipientError } = await admin
        .from('users')
        .select('name, telegram_id')
        .eq('id', recipientId)
        .maybeSingle();
      if (recipientError) throw recipientError;
      if (!recipient?.telegram_id) return json({ ok: true, skipped: 'no Telegram account' });

      const { data: sender } = await admin
        .from('users')
        .select('name')
        .eq('id', user.id)
        .maybeSingle();
      const senderName = sender?.name || 'NairaBulk user';

      const text = [
        `💬 <b>New message from ${escapeHtml(senderName)}</b>`,
        '',
        `<b>${escapeHtml(thread.product_title)}</b>`,
        `“${escapeHtml(truncate(String(message.text ?? ''), 300))}”`,
      ].join('\n');

      const sent = await sendTelegram(recipient.telegram_id, text);
      return json({ ok: true, sent });
    }

    if (type === 'order_status') {
      const orderId = typeof body.orderId === 'string' ? body.orderId.slice(0, 64) : '';
      if (!UUID_RE.test(orderId)) return json({ error: 'Invalid order.' }, 400);

      const { data: order, error: orderError } = await admin
        .from('orders')
        .select('id, buyer_id, seller_id, product_title, amount, currency, status, buyer_name')
        .eq('id', orderId)
        .maybeSingle();
      if (orderError) throw orderError;
      if (!order) return json({ error: 'Order not found.' }, 404);

      const { data: actorProfile } = await admin
        .from('users')
        .select('name, is_admin')
        .eq('id', user.id)
        .maybeSingle();
      const actorIsAdmin = actorProfile?.is_admin === true;
      const isParticipant = order.buyer_id === user.id || order.seller_id === user.id;
      if (!isParticipant && !actorIsAdmin) {
        return json({ error: 'You cannot access this order.' }, 403);
      }

      const status = String(order.status ?? '');
      const title = escapeHtml(order.product_title);
      const amount = formatNaira(order.amount);

      const participantIds = [order.buyer_id, order.seller_id].filter(
        (id): id is string => typeof id === 'string' && id.length > 0
      );

      const profilesById = new Map<string, ProfileRow>();
      if (participantIds.length) {
        const { data: profiles, error: profilesError } = await admin
          .from('users')
          .select('id, name, telegram_id')
          .in('id', participantIds);
        if (profilesError) throw profilesError;
        for (const profile of (profiles ?? []) as ProfileRow[]) profilesById.set(profile.id, profile);
      }

      const buyerProfile = order.buyer_id ? profilesById.get(order.buyer_id) : undefined;
      const sellerProfile = order.seller_id ? profilesById.get(order.seller_id) : undefined;

      const deliveries: { chatId: string | number; text: string }[] = [];
      const seenChats = new Set<string>();

      const addDelivery = (chatId: string | number | null | undefined, text: string) => {
        if (!chatId) return;
        const key = String(chatId);
        if (seenChats.has(key)) return;
        seenChats.add(key);
        deliveries.push({ chatId, text });
      };

      if (buyerProfile && actorProfile && order.buyer_id !== user.id && buyerMessages[status]) {
        addDelivery(
          buyerProfile.telegram_id,
          fillTemplate(buyerMessages[status], title, amount)
        );
      }

      // The payout notice always goes to the seller, even when their own app
      // triggered the 24-hour auto-completion.
      if (
        sellerProfile && sellerMessages[status] &&
        (order.seller_id !== user.id || status === 'completed')
      ) {
        addDelivery(
          sellerProfile.telegram_id,
          fillTemplate(sellerMessages[status], title, amount)
        );
      }

      if (status === 'disputed') {
        const adminText = [
          '⚠️ <b>New dispute — action needed</b>',
          '',
          `Order: <b>${title}</b> (₦${amount})`,
          `Buyer: ${escapeHtml(order.buyer_name || buyerProfile?.name || 'Customer')}`,
          `Seller: ${escapeHtml(sellerProfile?.name || 'Seller')}`,
          '',
          'Open the Admin Dashboard to review.',
        ].join('\n');

        const { data: admins, error: adminsError } = await admin
          .from('users')
          .select('id, telegram_id')
          .eq('is_admin', true)
          .not('telegram_id', 'is', null);
        if (adminsError) throw adminsError;
        for (const adminUser of (admins ?? []) as ProfileRow[]) {
          if (adminUser.id !== user.id) addDelivery(adminUser.telegram_id, adminText);
        }

        const configuredAdminIds = (Deno.env.get('ADMIN_TELEGRAM_IDS') ?? '')
          .split(',')
          .map(value => value.trim())
          .filter(value => /^\d+$/.test(value));
        for (const adminTelegramId of configuredAdminIds) {
          if (String(adminTelegramId) !== String(actorProfile?.telegram_id ?? '')) {
            addDelivery(adminTelegramId, adminText);
          }
        }
      }

      if (!deliveries.length) return json({ ok: true, sent: 0 });

      const results = await Promise.all(
        deliveries.map(delivery => sendTelegram(delivery.chatId, delivery.text))
      );
      return json({ ok: true, sent: results.filter(Boolean).length });
    }

    if (type === 'buy_request_created' || type === 'buy_request_responded') {
      const requestId = typeof body.requestId === 'string' ? body.requestId : '';
      if (!UUID_RE.test(requestId)) return json({ error: 'Invalid request.' }, 400);

      const { data: request, error: requestError } = await admin
        .from('buy_requests')
        .select('id, product_title, amount, status, buyer_id, seller_id, buyer_name')
        .eq('id', requestId)
        .maybeSingle();
      if (requestError) throw requestError;
      if (!request) return json({ error: 'Request not found.' }, 404);

      const title = escapeHtml(request.product_title);
      const amount = formatNaira(request.amount);

      if (type === 'buy_request_created') {
        if (request.buyer_id !== user.id) {
          return json({ error: 'You cannot notify this request.' }, 403);
        }
        const { data: seller, error: sellerError } = await admin
          .from('users')
          .select('telegram_id')
          .eq('id', request.seller_id)
          .maybeSingle();
        if (sellerError) throw sellerError;
        if (!seller?.telegram_id) return json({ ok: true, skipped: 'no Telegram account' });

        const buyerName = escapeHtml(request.buyer_name || 'A buyer');
        const text = [
          '🛒 <b>New Safe Deal request</b>',
          '',
          `<b>${title}</b>`,
          `Amount: <b>₦${amount}</b>`,
          `Buyer: ${buyerName}`,
          '',
          'Open NairaBulk → Profile → My Store Orders → Buy requests to accept or decline within 24 hours.',
        ].join('\n');

        const sent = await sendTelegram(seller.telegram_id, text, {
          text: 'Review buy request',
          startParam: 'seller_requests',
        });
        return json({ ok: true, sent });
      }

      if (request.seller_id !== user.id) {
        return json({ error: 'You cannot notify this request.' }, 403);
      }
      const { data: buyer, error: buyerError } = await admin
        .from('users')
        .select('telegram_id')
        .eq('id', request.buyer_id)
        .maybeSingle();
      if (buyerError) throw buyerError;
      if (!buyer?.telegram_id) return json({ ok: true, skipped: 'no Telegram account' });

      let text: string | null = null;
      if (request.status === 'approved') {
        text = [
          '✅ <b>Request accepted</b>',
          '',
          `<b>${title}</b>`,
          `Amount: <b>₦${amount}</b>`,
          '',
          'The seller accepted your request. Pay within 24 hours from Safe Deal → Requests to start your protected order.',
        ].join('\n');
      } else if (request.status === 'declined') {
        text = [
          '❌ <b>Request declined</b>',
          '',
          `The seller declined your request for <b>${title}</b> (₦${amount}).`,
        ].join('\n');
      }
      if (!text) return json({ ok: true, skipped: 'no notification for this status' });

      const sent = await sendTelegram(
        buyer.telegram_id,
        text,
        request.status === 'approved'
          ? { text: 'Open Safe Deal requests', startParam: 'buyer_requests' }
          : undefined,
      );
      return json({ ok: true, sent });
    }

    if (type === 'broadcast') {
      const announcementId = typeof body.announcementId === 'string' ? body.announcementId : '';
      if (!UUID_RE.test(announcementId)) return json({ error: 'Invalid announcement.' }, 400);

      const { data: actorProfile, error: actorError } = await admin
        .from('users')
        .select('is_admin')
        .eq('id', user.id)
        .maybeSingle();
      if (actorError) throw actorError;
      if (actorProfile?.is_admin !== true) {
        return json({ error: 'Only admins can send announcements.' }, 403);
      }

      const { data: announcement, error: announcementError } = await admin
        .from('announcements')
        .select('id, title, body, kind')
        .eq('id', announcementId)
        .maybeSingle();
      if (announcementError) throw announcementError;
      if (!announcement) return json({ error: 'Announcement not found.' }, 404);

      const { data: recipients, error: recipientsError } = await admin
        .from('users')
        .select('telegram_id')
        .not('telegram_id', 'is', null);
      if (recipientsError) throw recipientsError;

      const chatIds = (recipients ?? [])
        .map(recipient => recipient.telegram_id)
        .filter((id): id is string | number => id !== null && id !== undefined && String(id).length > 0);

      if (!chatIds.length) return json({ ok: true, sent: 0, total: 0 });

      const kindEmoji: Record<string, string> = { info: '📣', promo: '🔥', update: '🛠️' };
      const emoji = kindEmoji[String(announcement.kind ?? 'info')] || '📣';
      const text = [
        `${emoji} <b>${escapeHtml(announcement.title)}</b>`,
        '',
        escapeHtml(announcement.body).replaceAll('\n', '<br>'),
      ].join('\n');

      // Telegram allows roughly 30 messages/second globally; send in chunks with a
      // short pause between them so large broadcasts stay under the limit.
      const CHUNK_SIZE = 20;
      let sent = 0;
      for (let i = 0; i < chatIds.length; i += CHUNK_SIZE) {
        const chunk = chatIds.slice(i, i + CHUNK_SIZE);
        const results = await Promise.all(
          chunk.map(chatId => sendTelegram(chatId, text, { text: 'Open NairaBulk' }))
        );
        sent += results.filter(Boolean).length;
        if (i + CHUNK_SIZE < chatIds.length) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }
      return json({ ok: true, sent, total: chatIds.length });
    }

    return json({ error: 'Unsupported notification type.' }, 400);
  } catch (error) {
    console.error('telegram-notify failed:', error);
    return json({ error: 'Could not send notification.' }, 500);
  }
});
