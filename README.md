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

For a **new Supabase project**, run `supabase/migrations/20261231000000_marketplace_schema.sql` in the Supabase SQL Editor. It creates the marketplace tables, indexes, profile trigger, order transition functions, storage buckets, realtime publication entries, and row-level security policies.

The app uses Supabase Auth email/password accounts. Enable email/password under **Authentication → Providers**; if email confirmations are enabled, users must confirm before logging in. Passwords are handled by Supabase Auth and are never stored in `public.users`.

To grant administrator access, first find the profile ID in `public.users`, then run this from the SQL Editor:

```sql
update public.users set is_admin = true where id = '<profile-uuid>';
```

The migration is for a fresh database. Existing users and plaintext passwords from older deployments are not automatically imported; use a deliberate account migration and password reset rather than copying those passwords into Supabase.

## Tech Stack

- **Frontend**: React, TypeScript, Vite, TailwindCSS
- **Backend**: Supabase (PostgreSQL, Auth, Realtime, Storage)

## License

MIT
```
