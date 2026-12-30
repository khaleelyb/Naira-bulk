# Telegram Mini App setup

## 1. Database migration

Run this in Supabase SQL Editor:

```sql
alter table public.users add column if not exists telegram_id bigint unique;
alter table public.users add column if not exists telegram_username text;
alter table public.users add column if not exists is_admin boolean default false;

create index if not exists users_telegram_id_idx on public.users (telegram_id);
```

## 2. Supabase secrets

```bash
supabase secrets set TELEGRAM_BOT_TOKEN=<bot-token>
supabase secrets set ADMIN_TELEGRAM_IDS=123456789,987654321
supabase secrets set PAYSTACK_SECRET_KEY=<paystack-secret>
```

`ADMIN_TELEGRAM_IDS` is optional. Telegram numeric user IDs, not usernames, are used.

## 3. Deploy edge functions

```bash
supabase functions deploy telegram-auth --no-verify-jwt
supabase functions deploy paystack-webhook --no-verify-jwt
```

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
