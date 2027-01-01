Here's the full README.md content you can copy:

---

```
# KanoStores

A marketplace app for buying and selling items in Kano, Nigeria. Built with React, TypeScript, Vite, and Supabase.

## Features

- **Browse Products** - Filter by category, search, and view product details
- **Sell Items** - Post new ads with up to 3 images
- **Messaging** - Real-time chat between buyers and sellers
- **Call Sellers** - Click-to-call button (requires phone number in profile)
- **Save Favorites** - Save products to view later
- **User Profiles** - Edit your profile, profile picture, and phone number
- **Dark Mode** - System theme support
- **Admin Dashboard** - Manage users and products (admin only)

## Getting Started

### Prerequisites

- Node.js 18+
- npm or yarn
- Supabase account (for database and realtime)

### Installation

```bash
git clone https://github.com/khaleelyb/kanostores.git
cd kanostores
npm install
cp env.local .env
```

### Environment Variables

Create a `.env` file:
```
VITE_SUPABASE_URL=your_supabase_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

### Run Development Server
```
npm run dev
```

### Build for Production
```
npm run build
```

## Supabase Setup

For a **new Supabase project**, run the SQL files in `supabase/migrations/` in order in the Supabase SQL Editor:

1. `20261231000000_marketplace_schema.sql` — marketplace tables, profile trigger, order transition functions, storage buckets, realtime publication entries, and row-level security policies.
2. `20261231010000_public_telegram_contact.sql` — exposes the public Telegram username safely.
3. `20261231020000_realtime_marketplace.sql` — enables realtime updates and replica identity.
4. `20261231030000_username_login_and_admin.sql` — username login RPC and primary admin flag.
5. `20261231040000_monetization_purchases.sql` — paid verification and boost purchase records plus fulfillment RPC.
6. `20261231050000_referrals.sql` — personal referral codes, `?ref=CODE` attribution, UTM capture at signup, and a free 3-day boost for both people when a referral signs up.

Paid verification and boosts use Paystack through the `paystack-charge`, `paystack-verify`, and `paystack-webhook` Edge Functions. Launch prices live in `utils/monetization.ts` and `supabase/functions/paystack-charge/index.ts` (the Edge Function is authoritative). Keep both in sync when changing prices, then redeploy `paystack-charge`.

The app uses Supabase Auth email/password accounts. Enable email/password under **Authentication → Providers**; if email confirmations are enabled, users must confirm before logging in. Passwords are handled by Supabase Auth and are never stored in `public.users`.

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

## Tech Stack

- **Frontend**: React, TypeScript, Vite, TailwindCSS
- **Backend**: Supabase (PostgreSQL, Auth, Realtime, Storage)

## License

MIT
```
