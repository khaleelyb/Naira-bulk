# Telegram Mini App setup

## 1. Database migrations

For a new project, run the SQL files in `supabase/migrations/` in order in the Supabase SQL Editor. `20261231000000_marketplace_schema.sql` creates the base schema and auth-user profile trigger; `20261231040000_monetization_purchases.sql` adds paid verification/boost purchase records and the fulfillment RPC used by the payment functions.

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
supabase functions deploy paystack-charge
supabase functions deploy paystack-verify
supabase functions deploy paystack-webhook --no-verify-jwt
supabase functions deploy listing-reminders --no-verify-jwt
```

Keep JWT verification enabled for `telegram-auth`, `telegram-notify`, `paystack-charge`, and `paystack-verify` when the app uses the legacy anon key. Disable it only for `paystack-webhook`, which authenticates requests with Paystack's HMAC signature, and `listing-reminders`, which requires the `x-cron-secret` header described below.

`telegram-notify` sends Telegram DMs for:
- new chat messages (notifies the other participant),
- order status changes (shipped/delivered/completed/disputed/cancelled/success),
- new disputes (notifies admin accounts that have a `telegram_id`, plus `ADMIN_TELEGRAM_IDS`).

Payment confirmation notifications are sent directly from `paystack-verify` and `paystack-webhook` when an order transitions to `success`, so buyers and sellers are notified even if the app is closed.

Keep `paystack-charge` and `paystack-verify` deployed. `paystack-charge` handles marketplace orders plus `verification` and `boost` purchases (server-authoritative pricing in `supabase/functions/paystack-charge/index.ts`), and must return either `authorizationUrl` or `authorization_url` with a Paystack callback/return URL. `paystack-verify` and `paystack-webhook` both fulfill paid verification/boost purchases through `fulfill_user_purchase`, so activation works even if the buyer closes the app after paying.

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


## 7. Listing and boost expiry reminders

`supabase/migrations/20270102130000_listing_lifecycle.sql` and `20270102140000_listing_expiry_notices.sql` add the 14-day listing lifecycle, `product_expiry_notices`, and `boost_expiry_notices`. Run both in the SQL Editor before deploying `listing-reminders`.

The daily `listing-reminders` function follows strict anti-flood rules:

- Sends only for `status = 'active'` listings where `expires_at > now()`, `expires_at <= now() + 3 days`, and `confirmed_at < now() - 1 day`.
- Remembers each `(product_id, expires_at)` cycle in `product_expiry_notices`, so a listing gets one reminder per 14-day cycle and nothing after expiry unless renewed.
- Sends at most one summary DM per seller per run (combined with a boost reminder if both are due).
- Sends boost reminders only within 24 hours of `boosted_until` ending and only when the boost has been active for at least 24 hours, keyed once per `(user_id, boosted_until)`.
- Skips sellers without a linked `telegram_id`.

Set the secret used to protect the function, then deploy it with JWT verification disabled:

```bash
supabase secrets set LISTING_REMINDERS_SECRET=<random-long-secret>
supabase functions deploy listing-reminders --no-verify-jwt
```

To schedule it daily at 08:00 WAT (07:00 UTC):

1. Enable **pg_cron** and **pg_net** under Supabase Dashboard → Database → Extensions (they are not enabled by default).
2. Edit `supabase/cron/listing-reminders.sql` with your project ref and the same `LISTING_REMINDERS_SECRET`, then run it in the SQL Editor. It stores the URL and secret in Supabase Vault and creates the `listing-reminders` cron job.
3. Verify with:

```sql
select jobid, jobname, schedule, active from cron.job where jobname = 'listing-reminders';
select status, content, created from net._http_response order by created desc limit 5;
```

Manual test (replace the URL and secret):

```bash
curl -X POST 'https://<project-ref>.supabase.co/functions/v1/listing-reminders' \
  -H 'Content-Type: application/json' \
  -H 'x-cron-secret: <random-long-secret>' \
  -d '{}'
```

The response reports `{ "ok": true, "users": N, "listings": N, "boosts": N, "failed": N }`. Failed Telegram sends are not recorded as notified, so those cycles can retry on the next daily run.
