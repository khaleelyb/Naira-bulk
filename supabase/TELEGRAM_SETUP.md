# Telegram Mini App setup

## 1. Database migration

For a new project, run `supabase/migrations/20261231000000_marketplace_schema.sql` in the Supabase SQL Editor first. It creates the Telegram profile columns and the auth-user profile trigger used by the app.

## 2. Supabase secrets

```bash
supabase secrets set TELEGRAM_BOT_TOKEN=<bot-token>
supabase secrets set ADMIN_TELEGRAM_IDS=123456789,987654321
supabase secrets set TELEGRAM_MINI_APP_URL=https://t.me/<bot_username>/<short_name>
supabase secrets set PAYSTACK_SECRET_KEY=<paystack-secret>
```

`ADMIN_TELEGRAM_IDS` is optional. Telegram numeric user IDs, not usernames, are used. The Telegram auth function exchanges Telegram's validated init data for a one-time Supabase Auth magic-link token. Keep JWT verification enabled for `telegram-auth` when the app uses the legacy anon key; the function validates Telegram's signed initData itself.

`TELEGRAM_MINI_APP_URL` is optional and adds an "Open NairaBulk" button to notification DMs. A Telegram bot can only DM users who have started the bot; website/email accounts without a linked `telegram_id` are skipped automatically.

## 3. Deploy edge functions

```bash
supabase functions deploy telegram-auth
supabase functions deploy telegram-notify
supabase functions deploy paystack-verify
supabase functions deploy paystack-webhook --no-verify-jwt
```

Keep JWT verification enabled for `telegram-auth`, `telegram-notify`, `paystack-charge`, and `paystack-verify` when the app uses the legacy anon key. Disable it only for `paystack-webhook`, which authenticates requests with Paystack's HMAC signature.

`telegram-notify` sends Telegram DMs for:
- new chat messages (notifies the other participant),
- order status changes (shipped/delivered/completed/disputed/cancelled/success),
- new disputes (notifies admin accounts that have a `telegram_id`, plus `ADMIN_TELEGRAM_IDS`).

Payment confirmation notifications are sent directly from `paystack-verify` and `paystack-webhook` when an order transitions to `success`, so buyers and sellers are notified even if the app is closed.

Keep `paystack-charge` and `paystack-verify` deployed. `paystack-charge` must return either `authorizationUrl` or `authorization_url`, and its Paystack initialize call must set a callback/return URL.

Example Paystack initialize payload:

```json
{
  "email": "buyer@example.com",
  "amount": 500000,
  "currency": "NGN",
  "reference": "NB_<unique-reference>",
  "callback_url": "https://your-domain.example/payment-return",
  "metadata": { "order_id": "<order-id>", "product_id": "<product-id>" }
}
```

The `/payment-return` route can verify the reference with `paystack-verify`, then link back to `VITE_TELEGRAM_MINI_APP_URL`.

## 4. Frontend environment

Add to `env.local`:

```text
VITE_TELEGRAM_MINI_APP_URL=https://t.me/<bot_username>/<short_name>
VITE_PAYSTACK_PUBLIC_KEY=<paystack-public-key>
```

The public key is only used by the normal website Inline flow. Telegram opens `authorizationUrl` externally through `Telegram.WebApp.openLink`, so it does not mount Paystack Inline inside the Telegram WebView.

## 5. Paystack webhook

In Paystack Dashboard, set the webhook URL to:

```text
https://<project-ref>.supabase.co/functions/v1/paystack-webhook
```

Confirm the webhook's `charge.success` event updates an order whose `korapay_reference` matches the Paystack reference.

## 6. Telegram BotFather

- Create or edit the bot.
- Set the Mini App URL to your HTTPS deployment.
- Set the persistent Menu Button to open the Mini App.
- `/start` can open the app through a `Web App` inline keyboard button.

No bot token belongs in `env.local`, `VITE_*`, or frontend source.
