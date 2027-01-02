-- Announcements: admin-authored notices shown as in-app banners on the home
-- page, optionally broadcast to every Telegram-linked user.
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) <= 80),
  body text not null check (char_length(body) <= 300),
  kind text not null default 'info' check (kind in ('info', 'promo', 'update')),
  send_telegram boolean not null default false,
  active boolean not null default true,
  expires_at timestamptz,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- Featured products: admin-marked highlights surfaced in the home "Featured ads"
-- section alongside boosted sellers' listings.
alter table public.products
  add column if not exists is_featured boolean not null default false;

alter table public.announcements enable row level security;

revoke all on public.announcements from anon, authenticated;
grant select on public.announcements to anon, authenticated;
grant insert, update, delete on public.announcements to authenticated;

create policy announcements_select_visible on public.announcements
  for select to anon, authenticated
  using (
    (active = true and (expires_at is null or expires_at > now()))
    or (select public.is_admin())
  );

create policy announcements_insert_admin on public.announcements
  for insert to authenticated
  with check ((select public.is_admin()));

create policy announcements_update_admin on public.announcements
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy announcements_delete_admin on public.announcements
  for delete to authenticated
  using ((select public.is_admin()));