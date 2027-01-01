-- Request-to-buy flow for Safe Deal.
-- Buyers send a request first; the seller approves or declines within 24 hours.
-- Once approved, the buyer has 24 hours to pay through Paystack, and all other
-- pending requests for that item are closed. Only the first approval wins.
-- Keep the request/payment window in sync with utils/buyRequest.ts.

create table if not exists public.buy_requests (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products (id) on delete set null,
  buyer_id uuid not null references public.users (id) on delete cascade,
  seller_id uuid not null references public.users (id) on delete cascade,
  product_title text not null,
  amount numeric(12, 2) not null check (amount > 0),
  currency text not null default 'NGN',
  buyer_name text not null,
  buyer_email text not null,
  buyer_phone text not null,
  buyer_address text not null,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'declined', 'expired', 'cancelled', 'closed', 'paid')),
  expires_at timestamptz not null,
  approved_at timestamptz,
  payment_expires_at timestamptz,
  order_id uuid references public.orders (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (buyer_id <> seller_id)
);

-- One open request per buyer per listing (they can request again later if a
-- previous one was declined/expired/cancelled).
create unique index if not exists buy_requests_one_open_per_buyer_product_idx
  on public.buy_requests (product_id, buyer_id)
  where status in ('pending', 'approved') and product_id is not null;

-- First acceptance wins: at most one approved (unpaid) request per listing.
create unique index if not exists buy_requests_one_approved_per_product_idx
  on public.buy_requests (product_id)
  where status = 'approved' and product_id is not null;

create index if not exists buy_requests_seller_status_idx
  on public.buy_requests (seller_id, status);
create index if not exists buy_requests_buyer_created_idx
  on public.buy_requests (buyer_id, created_at desc);
create index if not exists buy_requests_product_status_idx
  on public.buy_requests (product_id, status);

alter table public.orders
  add column if not exists buy_request_id uuid references public.buy_requests (id) on delete set null;
create index if not exists orders_buy_request_id_idx on public.orders (buy_request_id);

alter table public.buy_requests enable row level security;

revoke all on public.buy_requests from anon, authenticated;
grant select on public.buy_requests to authenticated;
grant select, insert, update, delete on public.buy_requests to service_role;

drop policy if exists buy_requests_select_participant_or_admin on public.buy_requests;
create policy buy_requests_select_participant_or_admin on public.buy_requests
  for select to authenticated
  using (
    buyer_id = (select auth.uid())
    or seller_id = (select auth.uid())
    or (select public.is_admin())
  );

-- Realtime: buyers/sellers see status changes live.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'buy_requests'
  ) then
    alter publication supabase_realtime add table public.buy_requests;
  end if;
end;
$$;

alter table public.buy_requests replica identity full;

-- Lazily expire stale requests. Called on app load/focus and before creating
-- or accepting requests so buyers can request an item again once it lapses.
create or replace function public.expire_buy_requests()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer := 0;
  v_rows integer := 0;
begin
  update public.buy_requests
  set status = 'expired', updated_at = now()
  where status = 'pending' and expires_at <= now();
  get diagnostics v_rows = row_count;
  v_count := v_count + v_rows;

  update public.buy_requests
  set status = 'expired', updated_at = now()
  where status = 'approved'
    and payment_expires_at is not null
    and payment_expires_at <= now();
  get diagnostics v_rows = row_count;
  v_count := v_count + v_rows;

  return v_count;
end;
$$;

revoke all on function public.expire_buy_requests() from public, anon;
grant execute on function public.expire_buy_requests() to authenticated, service_role;

-- Buyer creates a request. Price is snapshotted now so the seller cannot raise
-- it after accepting; the buyer has 24 hours to pay once approved.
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

-- Seller accepts or declines a pending request.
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

    -- Serialize with other requests/acceptances for this listing.
    perform 1 from public.products where id = v_product_id for update;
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

-- Buyer cancels their own pending/approved request, releasing the item.
create or replace function public.cancel_buy_request(p_request_id uuid)
returns public.buy_requests
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_request public.buy_requests%rowtype;
begin
  if v_actor is null then
    raise exception 'Please sign in.';
  end if;
  if p_request_id is null then
    raise exception 'Invalid request.';
  end if;

  select * into v_request from public.buy_requests where id = p_request_id for update;
  if not found then
    raise exception 'Request not found.';
  end if;
  if v_request.buyer_id <> v_actor then
    raise exception 'You can only cancel your own request.';
  end if;
  if v_request.status not in ('pending', 'approved') then
    raise exception 'This request can no longer be cancelled.';
  end if;
  if (v_request.status = 'pending' and v_request.expires_at <= now())
     or (v_request.status = 'approved' and v_request.payment_expires_at is not null and v_request.payment_expires_at <= now()) then
    raise exception 'This request has expired.';
  end if;

  update public.buy_requests
  set status = 'cancelled', updated_at = now()
  where id = v_request.id
  returning * into v_request;

  return v_request;
end;
$$;

revoke all on function public.cancel_buy_request(uuid) from public, anon;
grant execute on function public.cancel_buy_request(uuid) to authenticated;

comment on table public.buy_requests is
  'Safe Deal buy requests: buyer requests, seller approves within 24h, buyer pays within 24h.';
comment on column public.buy_requests.amount is
  'Listing price snapshot captured when the request was created.';
comment on column public.orders.buy_request_id is
  'Approved buy request that authorized this Safe Deal order, if any.';
