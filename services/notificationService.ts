import { supabase } from './supabase_client';

type NotificationPayload =
  | { type: 'message'; threadId: string; messageId: string }
  | { type: 'order_status'; orderId: string }
  | { type: 'buy_request_created'; requestId: string }
  | { type: 'buy_request_responded'; requestId: string };

/**
 * Fire-and-forget Telegram DM notification. The edge function verifies the
 * signed-in user and loads recipients itself, so failures never block the
 * underlying message/order action.
 */
export const notifyTelegram = (payload: NotificationPayload): void => {
  void supabase.functions
    .invoke('telegram-notify', { body: payload })
    .then(({ error }) => {
      if (error) console.warn('[telegram-notify]', error.message);
    })
    .catch(err => {
      console.warn('[telegram-notify] unexpected error:', err);
    });
};
