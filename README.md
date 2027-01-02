# NairaBulk

A bulk marketplace for buying and selling items across Nigeria. Built with React, TypeScript, Vite, TailwindCSS, and Supabase.

## Features

- **Browse Products** - Browse by category, search, filter by location, and view product details
- **Storefronts** - Every seller has a store page with all of their listings and category filters
- **Sell Items** - Post ads with up to 5 images; admins can bulk-import products from CSV/TSV
- **Safe Deal orders** - Buyer-protected order flow with delivery tracking and 24-hour confirmation
- **Messaging** - Real-time chat between buyers and sellers
- **Telegram Mini App** - Sign in through Telegram and share stores as Mini App links
- **Monetization** - Paid verification badge and featured (boosted) listings via Paystack
- **Referrals** - Personal invite links; both people get a free 3-day boost when a referral signs up
- **Sharing & PWA** - Share buttons with link previews and an optional in-app install prompt
- **User Profiles** - Edit profile, profile picture, phone, and Telegram username
- **Dark Mode** - System theme support
- **Admin Dashboard** - Manage users, products, orders, and payouts (admin only)

## Getting Started

### Prerequisites

- Node.js 18+
- pnpm (or npm)
- Supabase account (database, auth, realtime, edge functions)

### Installation

```bash
git clone https://github.com/khaleelyb/Naira-bulk.git
cd Naira-bulk
pnpm install
```

### Environment Variables

The repo reads configuration from `env.local` (no leading dot):

```
VITE_SUPABASE_URL=your_supabase_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
VITE_PAYSTACK_PUBLIC_KEY=your_paystack_public_key
VITE_WEB_APP_URL=https://your-production-domain
VITE_TELEGRAM_MINI_APP_URL=https://t.me/YourBot/app
```

### Run Development Server

```bash
pnpm dev
```

### Build for Production

```bash
pnpm build
```

## Supabase Setup

For a **new Supabase project**, run the SQL files in `supabase/migrations/` in order in the Supabase SQL Editor:

1. `20261231000000_marketplace_schema.sql` — marketplace tables, profile trigger, order transition functions, storage buckets, realtime publication entries, and row-level security policies.
2. `20261231010000_public_telegram_contact.sql` — exposes the public Telegram username safely.
3. `20261231020000_realtime_marketplace.sql` — enables realtime updates and replica identity.
4. `20261231030000_username_login_and_admin.sql` — username login RPC and primary admin flag.
5. `20261231040000_monetization_purchases.sql` — paid verification and boost purchase records plus fulfillment RPC.
6. `20261231050000_referrals.sql` — personal referral codes, `?ref=CODE` attribution, UTM capture at signup, and a free 3-day boost for both people when a referral signs up.
7. `20270101000000_buy_requests.sql` — Safe Deal request-to-buy flow.
8. `20270102000000_nationwide_delivery.sql` — nationwide delivery flag on listings.
9. `20270102120000_announcements_and_featured.sql` — admin announcement banners with optional Telegram broadcast and featured listings.
10. `20270102130000_listing_lifecycle.sql` — 14-day listing expiry, Sold/Unavailable status, renewal trigger, listing visibility RLS, and Request to Buy guards for unavailable listings.
11. `20270102140000_listing_expiry_notices.sql` — one-per-cycle reminder bookkeeping for listing and boost expiry Telegram DMs.

Paid verification and boosts use Paystack through the `paystack-charge`, `paystack-verify`, and `paystack-webhook` Edge Functions. Launch prices live in `utils/monetization.ts` and `supabase/functions/paystack-charge/index.ts` (the Edge Function is authoritative). Keep both in sync when changing prices, then redeploy `paystack-charge`.

The app uses Supabase Auth email/password accounts. Enable email/password under **Authentication → Providers**; if email confirmations are enabled, users must confirm before logging in. Passwords are handled by Supabase Auth and are never stored in `public.users`.

The Telegram Mini App signs in through the `telegram-auth` Edge Function (set `TELEGRAM_BOT_TOKEN` as a function secret). Order status updates and seller payout notices are sent by the `telegram-notify` Edge Function. Daily listing and boost expiry reminders are sent by the protected `listing-reminders` Edge Function scheduled with `pg_cron` at 08:00 WAT; see `supabase/TELEGRAM_SETUP.md` and `supabase/cron/listing-reminders.sql`.

To grant administrator access, first find the profile ID in `public.users`, then run this from the SQL Editor:

```sql
update public.users set is_admin = true where id = '<profile-uuid>';
```

The migration is for a fresh database. Existing users and plaintext passwords from older deployments are not automatically imported; use a deliberate account migration and password reset rather than copying those passwords into Supabase.

## Sharing, link previews & PWA

- Share links use query params so social apps can read them:
  `/?product=<id>&ref=<CODE>`, `/?shop=<id>&ref=<CODE>` and `/?ref=<CODE>`.
  The app also opens shared links directly.
- Store sharing uses a hybrid link: the Telegram button opens the Telegram Mini
  App with `?startapp=shop_<sellerId>_<REF>` (falls back to the website link when
  `VITE_TELEGRAM_MINI_APP_URL` is unset), while WhatsApp, Copy and native share use
  the website link so previews and non-Telegram buyers keep working. The Mini App
  reads `start_param` to open the store and `telegram-auth` forwards the referral
  code on new Telegram signups.
- When an order is completed the seller receives a Telegram payout notice; payouts
  are handled manually (seller Telegram contact is shown in Admin order details).
- `api/product-meta.ts` injects product/store Open Graph tags for links shared on
  Vercel (configured in `vercel.json`). Keep `VITE_SUPABASE_URL` and
  `VITE_SUPABASE_ANON_KEY` available to Vercel Functions (the function also falls
  back to `env.local`, which is included via `vercel.json`).
- Public PWA icons, `site.webmanifest` and a minimal `sw.js` live in `public/`.
  The "Install App" option only appears inside Profile → Settings when the
  browser fires `beforeinstallprompt`; it never auto-prompts.

## Listing lifecycle

- Every listing stays live for **14 days** after publishing. Sellers can tap
  **Still available** on a listing to renew it for another 14 days, or mark it
  **Sold** or **Unavailable** to hide it from buyers.
- Expired, sold, and unavailable listings disappear from public browse but stay
  visible in **Profile → My Listings** (and in **Saved** for buyers who saved
  them) with a clear label.
- In-app notices include card countdowns and expiry warnings, detail-page
  status banners with Request to Buy disabled for unavailable listings, a
  My Listings summary of listings expiring soon, and boost-ending warnings.
- Help & Support → FAQ explains the lifecycle, statuses, renewals, and reminders.

## Feed & Featured rules

- Home and category feeds interleave listings by seller (`utils/feed.ts`) so a
  single seller uploading many items cannot flood the feed. Boosted sellers lead
  each round without crowding others out.
- Featured ads show at most 2 listings per boosted seller and 10 total, with a
  "Show all" button for the full list.

## Tech Stack

- **Frontend**: React, TypeScript, Vite, TailwindCSS
- **Backend**: Supabase (PostgreSQL, Auth, Realtime, Storage, Edge Functions)
- **Payments**: Paystack
- **Notifications**: Telegram Bot API

## License

MIT
