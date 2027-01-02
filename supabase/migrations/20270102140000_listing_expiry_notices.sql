-- Anti-flood reminder bookkeeping for the daily listing-reminders job.
--
-- A listing cycle is uniquely identified by (product_id, expires_at); once a
-- reminder is sent for that cycle, renewing the listing changes expires_at and
-- starts a new cycle. Boost reminders use (user_id, boosted_until) the same way.
-- Tables are service-role only: the edge function records notices after
-- claiming/sending a Telegram summary.

create table if not exists public.product_expiry_notices (
  product_id uuid not null references public.products (id) on delete cascade,
  expires_at timestamptz not null,
  notified_at timestamptz not null default now(),
  primary key (product_id, expires_at)
);

create table if not exists public.boost_expiry_notices (
  user_id uuid not null references public.users (id) on delete cascade,
  boosted_until timestamptz not null,
  notified_at timestamptz not null default now(),
  primary key (user_id, boosted_until)
);

alter table public.product_expiry_notices enable row level security;
alter table public.boost_expiry_notices enable row level security;

revoke all on public.product_expiry_notices from anon, authenticated;
revoke all on public.boost_expiry_notices from anon, authenticated;
grant select, insert, update, delete on public.product_expiry_notices to service_role;
grant select, insert, update, delete on public.boost_expiry_notices to service_role;

-- Track when the current boost cycle started so boost reminders only go to
-- sellers whose boost has been active for at least 24 hours.
alter table public.users
  add column if not exists boost_started_at timestamptz;

drop trigger if exists sync_boost_started_at on public.users;

-- Backfill conservatively: the most recent boost event (a successful boost
-- purchase or a referral reward) is a safe lower bound on how long the
-- current boost has been active. Users with no recorded boost event are
-- treated as starting now so they are never reminded before 24 hours.
update public.users u
set boost_started_at = coalesce(
  greatest(
    (
      select max(up.completed_at)
      from public.user_purchases up
      where up.user_id = u.id
        and up.purpose = 'boost'
        and up.status = 'success'
        and up.completed_at is not null
    ),
    (
      select max(r.created_at)
      from public.referrals r
      where r.reward_days > 0
        and (r.referrer_id = u.id or r.referred_id = u.id)
    )
  ),
  now()
)
where u.is_boosted
  and u.boosted_until is not null
  and u.boosted_until > now()
  and u.boost_started_at is null;

create or replace function public.sync_boost_started_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.is_boosted and new.boosted_until is not null and new.boosted_until > now() then
    if tg_op = 'UPDATE'
       and old.is_boosted
       and old.boosted_until is not null
       and old.boosted_until > now() then
      -- Extending an active boost keeps the original start time.
      new.boost_started_at := coalesce(old.boost_started_at, now());
    else
      new.boost_started_at := now();
    end if;
  else
    new.boost_started_at := null;
  end if;
  return new;
end;
$$;

create trigger sync_boost_started_at
  before insert or update of is_boosted, boosted_until on public.users
  for each row execute function public.sync_boost_started_at();
