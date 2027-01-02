-- Listing lifecycle: 14-day expiry, status (active/sold/unavailable), renewal
-- trigger, and RLS so expired/closed listings disappear from public browse while
-- remaining visible to their owner, admins, saved buyers, and active
-- conversation/order participants.
--
-- This migration is idempotent and brings the repository schema in sync with
-- the live Supabase project where the trigger and policies were first applied.

alter table public.products
  add column if not exists status text not null default 'active',
  add column if not exists confirmed_at timestamptz,
  add column if not exists expires_at timestamptz;

-- Drop the trigger while backfilling so updating confirmed_at/expires_at does
-- not overwrite historical dates with now() + 14 days.
drop trigger if exists set_listing_dates on public.products;

update public.products
set status = coalesce(nullif(status, ''), 'active')
where status is null or status = '';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_status_check'
  ) then
    alter table public.products
      add constraint products_status_check
      check (status in ('active', 'sold', 'unavailable'));
  end if;
end;
$$;

-- Backfill lifecycle dates for older rows. New rows are handled by the trigger.
update public.products
set confirmed_at = coalesce(confirmed_at, created_at, now()),
    expires_at = coalesce(
      expires_at,
      coalesce(confirmed_at, created_at, now()) + interval '14 days'
    )
where confirmed_at is null or expires_at is null;

alter table public.products
  alter column status set default 'active',
  alter column status set not null,
  alter column expires_at set default (now() + interval '14 days'),
  alter column expires_at set not null;

create index if not exists products_active_expiry_idx
  on public.products (expires_at)
  where status = 'active';

-- Publishing a listing, or renewing it with "Still available" (which updates
-- confirmed_at), starts a fresh 14-day cycle. Any other edit preserves the
-- existing expiry timestamp.
create or replace function public.set_listing_dates()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT'
     or (tg_op = 'UPDATE' and new.confirmed_at is distinct from old.confirmed_at) then
    new.confirmed_at := now();
    new.expires_at := now() + interval '14 days';
  elsif tg_op = 'UPDATE' then
    new.expires_at := old.expires_at;
  end if;
  return new;
end;
$$;

drop trigger if exists set_listing_dates on public.products;
create trigger set_listing_dates
  before insert or update on public.products
  for each row execute function public.set_listing_dates();

-- Replace the original loose public select policy with the live-equivalent
-- visibility rules: anyone can read active, unexpired listings; authenticated
-- users can also see their own listings plus listings they saved, discussed,
-- or ordered.
do $$
declare
  r record;
begin
  for r in
    select policyname
    from pg_policies
    where schemaname = 'public' and tablename = 'products'
  loop
    execute format('drop policy %I on public.products', r.policyname);
  end loop;
end;
$$;

alter table public.products enable row level security;

create policy products_select_anon on public.products
  for select to anon
  using (status = 'active' and expires_at > now());

create policy products_select_authenticated on public.products
  for select to authenticated
  using (
    (status = 'active' and expires_at > now())
    or seller_id = (select auth.uid())
    or (select public.is_admin())
    or exists (
      select 1
      from public.saved_products sp
      where sp.product_id = products.id
        and sp.user_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.message_threads mt
      where mt.product_id = products.id
        and (select auth.uid()) in (mt.participant1_id, mt.participant2_id)
    )
    or exists (
      select 1
      from public.orders o
      where o.product_id = products.id
        and o.buyer_id = (select auth.uid())
    )
  );

create policy products_insert_seller on public.products
  for insert to authenticated
  with check (seller_id = (select auth.uid()));

create policy products_update_seller_or_admin on public.products
  for update to authenticated
  using (seller_id = (select auth.uid()) or (select public.is_admin()))
  with check (seller_id = (select auth.uid()) or (select public.is_admin()));

create policy products_delete_seller_or_admin on public.products
  for delete to authenticated
  using (seller_id = (select auth.uid()) or (select public.is_admin()));

-- Harden Request to Buy: never accept a new request for a sold, unavailable,
-- or expired listing (the RLS policy alone cannot stop a direct RPC call).
create or replace function public.create_buy_request(
  p_product_id uuid,
  p_buyer_name text,
  p_buyer_email text,
  p_buyer_phone text,
  p_buyer_address text
)
returns public.buy_requests
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_product public.products%rowtype;
  v_request public.buy_requests%rowtype;
  v_name text := trim(coalesce(p_buyer_name, ''));
  v_email text := lower(trim(coalesce(p_buyer_email, '')));
  v_phone text := trim(coalesce(p_buyer_phone, ''));
  v_address text := trim(coalesce(p_buyer_address, ''));
begin
  if v_actor is null then
    raise exception 'Please sign in to request this item.';
  end if;
  if p_product_id is null then
    raise exception 'Invalid listing.';
  end if;
  if v_name = '' then
    raise exception 'Please enter your full name.';
  end if;
  if length(v_name) > 120 then
    raise exception 'Name is too long.';
  end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'Please enter a valid email address.';
  end if;
  if length(v_email) > 254 then
    raise exception 'Email address is too long.';
  end if;
  if length(regexp_replace(v_phone, '\D', '', 'g')) < 7 then
    raise exception 'Please enter a valid phone number.';
  end if;
  if length(v_phone) > 40 then
    raise exception 'Phone number is too long.';
  end if;
  if length(v_address) < 4 then
    raise exception 'Please enter your delivery address.';
  end if;
  if length(v_address) > 500 then
    raise exception 'Delivery address is too long.';
  end if;

  -- Lock the listing so concurrent requests/acceptances are serialized per item.
  select * into v_product from public.products where id = p_product_id for update;
  if not found then
    raise exception 'Listing not found.';
  end if;
  if v_product.seller_id is null then
    raise exception 'This listing is no longer available.';
  end if;
  if coalesce(v_product.status, 'active') <> 'active'
     or (v_product.expires_at is not null and v_product.expires_at <= now()) then
    raise exception 'This listing is no longer available.';
  end if;
  if v_product.seller_id = v_actor then
    raise exception 'You cannot request your own listing.';
  end if;
  if not (v_product.price > 0) then
    raise exception 'This listing cannot be paid for online.';
  end if;

  -- Expire stale requests for this listing (buyers can then request again).
  update public.buy_requests
  set status = 'expired', updated_at = now()
  where product_id = v_product.id
    and (
      (status = 'pending' and expires_at <= now())
      or (status = 'approved' and payment_expires_at is not null and payment_expires_at <= now())
    );

  if exists (
    select 1 from public.orders o
    where o.product_id = v_product.id
      and o.status in ('pending', 'processing', 'success', 'shipped', 'delivered', 'disputed')
  ) then
    raise exception 'This item is already in a Safe Deal order.';
  end if;

  if exists (
    select 1 from public.buy_requests br
    where br.product_id = v_product.id and br.status = 'approved'
  ) then
    raise exception 'This item is reserved for another buyer right now.';
  end if;

  if exists (
    select 1 from public.buy_requests br
    where br.product_id = v_product.id and br.buyer_id = v_actor and br.status = 'approved'
  ) then
    raise exception 'Your request for this item was already accepted. Please pay for it from Safe Deal.';
  end if;

  if exists (
    select 1 from public.buy_requests br
    where br.product_id = v_product.id and br.buyer_id = v_actor and br.status = 'pending'
  ) then
    raise exception 'You already have a pending request for this item.';
  end if;

  insert into public.buy_requests (
    product_id, buyer_id, seller_id, product_title, amount, currency,
    buyer_name, buyer_email, buyer_phone, buyer_address, status, expires_at
  )
  values (
    v_product.id, v_actor, v_product.seller_id, v_product.title, v_product.price, 'NGN',
    v_name, v_email, v_phone, v_address, 'pending', now() + interval '24 hours'
  )
  returning * into v_request;

  return v_request;
end;
$$;

revoke all on function public.create_buy_request(uuid, text, text, text, text) from public, anon;
grant execute on function public.create_buy_request(uuid, text, text, text, text) to authenticated;

-- Harden seller acceptance: an expired, sold, or unavailable listing cannot
-- be accepted into a new Safe Deal order.
create or replace function public.respond_buy_request(p_request_id uuid, p_accept boolean)
returns public.buy_requests
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_request public.buy_requests%rowtype;
  v_product_id uuid;
begin
  if v_actor is null then
    raise exception 'Please sign in.';
  end if;
  if p_request_id is null then
    raise exception 'Invalid request.';
  end if;

  select product_id into v_product_id from public.buy_requests where id = p_request_id;
  if not found then
    raise exception 'Request not found.';
  end if;

  if coalesce(p_accept, false) then
    if v_product_id is null then
      raise exception 'This listing is no longer available.';
    end if;

    -- Serialize with other requests/acceptances for this listing and reject
    -- accepting a request once the listing is sold, unavailable, or expired.
    perform 1 from public.products
    where id = v_product_id
      and coalesce(status, 'active') = 'active'
      and (expires_at is null or expires_at > now())
    for update;
    if not found then
      raise exception 'This listing is no longer available.';
    end if;

    update public.buy_requests
    set status = 'expired', updated_at = now()
    where product_id = v_product_id
      and (
        (status = 'pending' and expires_at <= now())
        or (status = 'approved' and payment_expires_at is not null and payment_expires_at <= now())
      );

    select * into v_request from public.buy_requests where id = p_request_id for update;
    if not found then
      raise exception 'Request not found.';
    end if;
    if v_request.seller_id <> v_actor then
      raise exception 'Only the seller can respond to this request.';
    end if;
    if v_request.status = 'expired' then
      raise exception 'This request has expired.';
    end if;
    if v_request.status <> 'pending' then
      raise exception 'This request is no longer pending.';
    end if;

    if not exists (
      select 1 from public.products where id = v_product_id and seller_id = v_actor
    ) then
      raise exception 'This listing is no longer available.';
    end if;

    if exists (
      select 1 from public.orders o
      where o.product_id = v_product_id
        and o.status in ('pending', 'processing', 'success', 'shipped', 'delivered', 'disputed')
    ) then
      raise exception 'This item is already in a Safe Deal order.';
    end if;

    if exists (
      select 1 from public.buy_requests br
      where br.product_id = v_product_id and br.status = 'approved' and br.id <> v_request.id
    ) then
      raise exception 'Another request for this item has already been accepted.';
    end if;

    begin
      update public.buy_requests
      set status = 'approved',
          approved_at = now(),
          payment_expires_at = now() + interval '24 hours',
          updated_at = now()
      where id = v_request.id
      returning * into v_request;
    exception when unique_violation then
      raise exception 'Another request for this item has already been accepted.';
    end;

    -- First acceptance wins: close every other pending request for this item.
    update public.buy_requests
    set status = 'closed', updated_at = now()
    where product_id = v_product_id and id <> v_request.id and status = 'pending';

    return v_request;
  end if;

  -- Decline
  select * into v_request from public.buy_requests where id = p_request_id for update;
  if not found then
    raise exception 'Request not found.';
  end if;
  if v_request.seller_id <> v_actor then
    raise exception 'Only the seller can respond to this request.';
  end if;
  if v_request.status = 'pending' and v_request.expires_at <= now() then
    raise exception 'This request has expired.';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'This request is no longer pending.';
  end if;

  update public.buy_requests
  set status = 'declined', updated_at = now()
  where id = v_request.id
  returning * into v_request;

  return v_request;
end;
$$;

revoke all on function public.respond_buy_request(uuid, boolean) from public, anon;
grant execute on function public.respond_buy_request(uuid, boolean) to authenticated;
