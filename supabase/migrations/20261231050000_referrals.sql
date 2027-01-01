-- Referral codes and signup rewards.
-- Every profile gets a stable personal code (used as ?ref=CODE in share links).
-- When a new account is created with a valid referral code, both the referrer
-- and the new user receive a free 3-day listing boost.
-- Keep the reward duration in sync with REFERRAL_REWARD_DAYS in utils/referral.ts.

alter table public.users
  add column if not exists referral_code text,
  add column if not exists referred_by uuid references public.users (id) on delete set null,
  add column if not exists signup_utm jsonb;

create or replace function public.generate_referral_code()
returns text
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_code text;
begin
  loop
    v_code := upper(substr(encode(extensions.gen_random_bytes(5), 'hex'), 1, 8));
    exit when not exists (
      select 1 from public.users where upper(referral_code) = v_code
    );
  end loop;
  return v_code;
end;
$$;

revoke all on function public.generate_referral_code() from public, anon, authenticated;
grant execute on function public.generate_referral_code() to service_role;

-- Give existing profiles a code before enforcing uniqueness / NOT NULL.
do $$
declare
  v_user record;
begin
  for v_user in select id from public.users where referral_code is null loop
    update public.users
    set referral_code = public.generate_referral_code()
    where id = v_user.id;
  end loop;
end;
$$;

alter table public.users
  alter column referral_code set default public.generate_referral_code(),
  alter column referral_code set not null;

create unique index if not exists users_referral_code_upper_idx
  on public.users (upper(referral_code));

-- Audit log of successful referrals and their rewards.
create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references public.users (id) on delete cascade,
  referred_id uuid not null unique references public.users (id) on delete cascade,
  reward_days integer not null default 3 check (reward_days > 0),
  created_at timestamptz not null default now(),
  check (referrer_id <> referred_id)
);

create index if not exists referrals_referrer_created_idx
  on public.referrals (referrer_id, created_at desc);

alter table public.referrals enable row level security;

revoke all on public.referrals from anon, authenticated;
grant select on public.referrals to authenticated;
grant select, insert, update, delete on public.referrals to service_role;

drop policy if exists referrals_select_participant on public.referrals;
create policy referrals_select_participant on public.referrals
  for select to authenticated
  using (
    referrer_id = (select auth.uid())
    or referred_id = (select auth.uid())
  );

-- Extend the auth signup trigger to assign a personal code and apply a
-- referral reward once, atomically, when a valid code was supplied.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text;
  v_username text;
  v_referral_code text;
  v_supplied_code text;
  v_referrer_id uuid;
  v_referred_by uuid;
  v_signup_utm jsonb;
  v_reward_days constant integer := 3;
begin
  v_name := coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), 'NairaBulk user');
  v_username := lower(regexp_replace(
    coalesce(nullif(new.raw_user_meta_data ->> 'username', ''), split_part(coalesce(new.email, ''), '@', 1), 'user'),
    '[^a-zA-Z0-9_]+', '_', 'g'
  ));
  if v_username = '' then
    v_username := 'user_' || substr(new.id::text, 1, 8);
  end if;
  if exists (select 1 from public.users where username = v_username) then
    v_username := left(v_username, 22) || '_' || substr(new.id::text, 1, 8);
  end if;

  v_referral_code := public.generate_referral_code();
  v_supplied_code := upper(regexp_replace(coalesce(new.raw_user_meta_data ->> 'referral_code', ''), '[^a-zA-Z0-9]', '', 'g'));
  if jsonb_typeof(new.raw_user_meta_data -> 'signup_utm') = 'object' then
    v_signup_utm := new.raw_user_meta_data -> 'signup_utm';
  else
    v_signup_utm := null;
  end if;

  if v_supplied_code <> '' then
    select id into v_referrer_id
    from public.users
    where upper(referral_code) = v_supplied_code
    limit 1;

    if v_referrer_id is not null and v_referrer_id <> new.id then
      v_referred_by := v_referrer_id;
    end if;
  end if;

  insert into public.users (
    id, name, username, profile_picture, email, telegram_id, telegram_username,
    referral_code, referred_by, signup_utm
  )
  values (
    new.id,
    v_name,
    v_username,
    coalesce(nullif(new.raw_user_meta_data ->> 'profile_picture', ''), ''),
    new.email,
    nullif(new.raw_user_meta_data ->> 'telegram_id', '')::bigint,
    new.raw_user_meta_data ->> 'telegram_username',
    v_referral_code,
    v_referred_by,
    v_signup_utm
  )
  on conflict (id) do nothing;

  if v_referred_by is not null then
    insert into public.referrals (referrer_id, referred_id, reward_days)
    values (v_referred_by, new.id, v_reward_days)
    on conflict (referred_id) do nothing;

    if found then
      update public.users
      set is_boosted = true,
          boosted_until = greatest(coalesce(boosted_until, now()), now())
            + make_interval(days => v_reward_days)
      where id in (v_referred_by, new.id);
    end if;
  end if;

  return new;
end;
$$;

comment on column public.users.referral_code is
  'Stable personal code used as ?ref=CODE in share links.';
comment on column public.users.referred_by is
  'Profile that referred this account at signup, if any.';
comment on column public.users.signup_utm is
  'UTM parameters captured from the signup landing URL (utm_source, utm_medium, utm_campaign, utm_term, utm_content).';
