-- Paid verification and seller boosts.
-- Purchases are created and fulfilled only by trusted Edge Functions using the
-- service role. Users can read their own purchase history; admins can read all.

create table public.user_purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  purpose text not null check (purpose in ('verification', 'boost')),
  boost_days integer check (boost_days is null or (boost_days >= 1 and boost_days <= 365)),
  amount numeric(12, 2) not null check (amount >= 0),
  currency text not null default 'NGN',
  paystack_reference text not null unique,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'success', 'failed', 'abandoned', 'reversed')),
  buyer_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  check (
    (purpose = 'verification' and boost_days is null)
    or (purpose = 'boost' and boost_days is not null)
  )
);

create index user_purchases_user_id_idx on public.user_purchases (user_id, created_at desc);
create index user_purchases_status_idx on public.user_purchases (status);

alter table public.user_purchases enable row level security;

revoke all on public.user_purchases from anon, authenticated;
grant select on public.user_purchases to authenticated;
grant select, insert, update, delete on public.user_purchases to service_role;

create policy user_purchases_select_own_or_admin on public.user_purchases
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- Marks a verified purchase as paid and applies the entitlement exactly once.
-- Locks the purchase row so concurrent Paystack verify/webhook calls cannot
-- double-apply a boost.
create function public.fulfill_user_purchase(p_purchase_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_purchase public.user_purchases%rowtype;
  v_boost_until timestamptz;
begin
  select * into v_purchase
  from public.user_purchases
  where id = p_purchase_id
  for update;

  if not found then
    raise exception 'Purchase not found';
  end if;

  if v_purchase.status = 'success' then
    return jsonb_build_object(
      'applied', false,
      'purpose', v_purchase.purpose,
      'boostDays', v_purchase.boost_days
    );
  end if;

  if v_purchase.purpose = 'verification' then
    update public.users
    set is_verified = true
    where id = v_purchase.user_id;
  elsif v_purchase.purpose = 'boost' then
    select greatest(coalesce(boosted_until, now()), now())
      + make_interval(days => v_purchase.boost_days)
      into v_boost_until
    from public.users
    where id = v_purchase.user_id;

    update public.users
    set is_boosted = true,
        boosted_until = v_boost_until
    where id = v_purchase.user_id;
  end if;

  update public.user_purchases
  set status = 'success',
      updated_at = now(),
      completed_at = now()
  where id = p_purchase_id;

  return jsonb_build_object(
    'applied', true,
    'purpose', v_purchase.purpose,
    'boostDays', v_purchase.boost_days,
    'boostedUntil', v_boost_until
  );
end;
$$;

revoke all on function public.fulfill_user_purchase(uuid) from public, anon, authenticated;
grant execute on function public.fulfill_user_purchase(uuid) to service_role;
