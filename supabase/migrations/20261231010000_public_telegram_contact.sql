-- Expose only the seller's optional Telegram username through the public profile view.
-- Keep the numeric Telegram ID private; the username is intentionally public for listing contact.
create or replace view public.public_profiles as
  select id, name, username, profile_picture, phone, bio,
         is_verified, is_boosted, boosted_until, is_approved_seller, created_at,
         telegram_username
  from public.users;

grant update (telegram_username) on public.users to authenticated;

grant select on public.public_profiles to anon, authenticated;

comment on column public.users.telegram_username is
  'Optional public Telegram username buyers can use to contact the seller.';
