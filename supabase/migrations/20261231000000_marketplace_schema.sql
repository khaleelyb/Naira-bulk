create extension if not exists pgcrypto;

create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  username text not null unique,
  profile_picture text not null default '',
  phone text,
  bio text,
  is_verified boolean not null default false,
  is_boosted boolean not null default false,
  boosted_until timestamptz,
  is_approved_seller boolean not null default false,
  is_admin boolean not null default false,
  email text,
  address text,
  telegram_id bigint unique,
  telegram_username text,
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  price numeric(12, 2) not null check (price >= 0),
  category text not null,
  image text not null,
  location text not null,
  date text not null,
  description text not null,
  seller_id uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.saved_products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, product_id)
);

create table public.message_threads (
  id text primary key,
  product_id uuid not null references public.products (id) on delete cascade,
  product_title text not null,
  participant1_id uuid not null references public.users (id) on delete cascade,
  participant2_id uuid not null references public.users (id) on delete cascade,
  last_message_timestamp bigint not null default 0,
  created_at timestamptz not null default now(),
  check (participant1_id <> participant2_id)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  thread_id text not null references public.message_threads (id) on delete cascade,
  sender_id uuid not null references public.users (id) on delete cascade,
  text text not null check (length(trim(text)) > 0),
  timestamp bigint not null default ((extract(epoch from now()) * 1000)::bigint),
  created_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid references public.users (id) on delete set null,
  seller_id uuid references public.users (id) on delete set null,
  product_id uuid references public.products (id) on delete set null,
  product_title text not null,
  amount numeric(12, 2) not null check (amount >= 0),
  currency text not null default 'NGN',
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'success', 'failed', 'shipped', 'delivered', 'completed', 'disputed', 'cancelled')),
  korapay_reference text unique,
  buyer_email text,
  buyer_name text,
  buyer_phone text,
  buyer_address text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (buyer_id is null or seller_id is null or buyer_id <> seller_id)
);

create index products_created_at_idx on public.products (created_at desc);
create index products_seller_id_idx on public.products (seller_id);
create unique index users_username_lower_idx on public.users (lower(username));
create index saved_products_user_id_idx on public.saved_products (user_id);
create index message_threads_participants_idx on public.message_threads (participant1_id, participant2_id);
create index messages_thread_timestamp_idx on public.messages (thread_id, timestamp);
create index orders_buyer_created_at_idx on public.orders (buyer_id, created_at desc);
create index orders_seller_created_at_idx on public.orders (seller_id, created_at desc);

create function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text;
  v_username text;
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

  insert into public.users (id, name, username, profile_picture, email, telegram_id, telegram_username)
  values (
    new.id,
    v_name,
    v_username,
    coalesce(nullif(new.raw_user_meta_data ->> 'profile_picture', ''), ''),
    new.email,
    nullif(new.raw_user_meta_data ->> 'telegram_id', '')::bigint,
    new.raw_user_meta_data ->> 'telegram_username'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.users
    where id = (select auth.uid()) and is_admin
  );
$$;

create function public.update_message_thread_timestamp()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.message_threads
  set last_message_timestamp = greatest(last_message_timestamp, new.timestamp)
  where id = new.thread_id;
  return new;
end;
$$;

create trigger on_message_created
  after insert on public.messages
  for each row execute function public.update_message_thread_timestamp();

create function public.admin_update_user(p_user_id uuid, p_updates jsonb)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'Administrator access required';
  end if;
  if p_updates - array['isVerified', 'isBoosted', 'boostedUntil', 'isApprovedSeller'] <> '{}'::jsonb then
    raise exception 'Unsupported user update';
  end if;

  update public.users
  set is_verified = case when p_updates ? 'isVerified' then (p_updates ->> 'isVerified')::boolean else is_verified end,
      is_boosted = case when p_updates ? 'isBoosted' then (p_updates ->> 'isBoosted')::boolean else is_boosted end,
      boosted_until = case when p_updates ? 'boostedUntil' then nullif(p_updates ->> 'boostedUntil', '')::timestamptz else boosted_until end,
      is_approved_seller = case when p_updates ? 'isApprovedSeller' then (p_updates ->> 'isApprovedSeller')::boolean else is_approved_seller end
  where id = p_user_id;
  return found;
end;
$$;

create function public.admin_delete_user(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'Administrator access required';
  end if;
  delete from auth.users where id = p_user_id;
  return found;
end;
$$;

create function public.transition_order(p_order_id uuid, p_next_status text, p_expected_status text default null)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_actor uuid := auth.uid();
  v_allowed boolean := false;
begin
  if v_actor is null then
    raise exception 'Authentication required';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found
     or v_order.status = p_next_status
     or (p_expected_status is not null and v_order.status <> p_expected_status) then
    return false;
  end if;

  if public.is_admin() then
    v_allowed := case v_order.status
      when 'pending' then p_next_status in ('processing', 'success', 'failed', 'cancelled')
      when 'processing' then p_next_status in ('success', 'failed', 'cancelled')
      when 'success' then p_next_status in ('shipped', 'cancelled')
      when 'shipped' then p_next_status in ('delivered', 'disputed', 'cancelled')
      when 'delivered' then p_next_status in ('completed', 'disputed')
      when 'disputed' then p_next_status in ('completed', 'cancelled')
      else false
    end;
  elsif v_order.status = 'delivered'
    and p_next_status = 'completed'
    and now() >= v_order.updated_at + interval '24 hours'
    and v_actor in (v_order.buyer_id, v_order.seller_id) then
    v_allowed := true;
  elsif v_actor = v_order.buyer_id then
    v_allowed := v_order.status = 'delivered' and p_next_status in ('completed', 'disputed');
  elsif v_actor = v_order.seller_id then
    v_allowed := (v_order.status = 'success' and p_next_status = 'shipped')
      or (v_order.status = 'shipped' and p_next_status = 'delivered');
  end if;

  if not v_allowed then
    raise exception 'Order status transition is not allowed';
  end if;

  update public.orders
  set status = p_next_status, updated_at = now()
  where id = p_order_id;
  return true;
end;
$$;

create view public.public_profiles as
  select id, name, username, profile_picture, phone, bio,
         is_verified, is_boosted, boosted_until, is_approved_seller, created_at
  from public.users;

alter table public.users enable row level security;
alter table public.products enable row level security;
alter table public.saved_products enable row level security;
alter table public.message_threads enable row level security;
alter table public.messages enable row level security;
alter table public.orders enable row level security;

revoke all on public.users, public.products, public.saved_products,
  public.message_threads, public.messages, public.orders from anon, authenticated;
grant select on public.public_profiles to anon, authenticated;

grant select on public.users to authenticated;
grant update (name, username, profile_picture, phone, bio, email, address)
  on public.users to authenticated;
grant select on public.products to anon, authenticated;
grant insert, update, delete on public.products to authenticated;
grant select, insert, delete on public.saved_products to authenticated;
grant select, insert on public.message_threads to authenticated;
grant select, insert on public.messages to authenticated;
grant select on public.orders to authenticated;
grant execute on function public.admin_update_user(uuid, jsonb) to authenticated;
grant execute on function public.admin_delete_user(uuid) to authenticated;
grant execute on function public.transition_order(uuid, text, text) to authenticated;
revoke all on function public.admin_update_user(uuid, jsonb) from public, anon;
revoke all on function public.admin_delete_user(uuid) from public, anon;
revoke all on function public.transition_order(uuid, text, text) from public, anon;

create policy users_select_self_or_admin on public.users
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
create policy users_update_self on public.users
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy products_select_public on public.products
  for select to anon, authenticated using (true);
create policy products_insert_seller on public.products
  for insert to authenticated with check (seller_id = (select auth.uid()));
create policy products_update_seller_or_admin on public.products
  for update to authenticated
  using (seller_id = (select auth.uid()) or (select public.is_admin()))
  with check (seller_id = (select auth.uid()) or (select public.is_admin()));
create policy products_delete_seller_or_admin on public.products
  for delete to authenticated
  using (seller_id = (select auth.uid()) or (select public.is_admin()));

create policy saved_products_select_owner on public.saved_products
  for select to authenticated using (user_id = (select auth.uid()));
create policy saved_products_insert_owner on public.saved_products
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy saved_products_delete_owner on public.saved_products
  for delete to authenticated using (user_id = (select auth.uid()));

create policy message_threads_select_participant on public.message_threads
  for select to authenticated
  using ((select auth.uid()) in (participant1_id, participant2_id) or (select public.is_admin()));
create policy message_threads_insert_participant on public.message_threads
  for insert to authenticated
  with check (
    (select auth.uid()) in (participant1_id, participant2_id)
    and exists (
      select 1 from public.products p
      where p.id = product_id
        and p.seller_id in (participant1_id, participant2_id)
        and p.seller_id <> (select auth.uid())
    )
  );

create policy messages_select_participant on public.messages
  for select to authenticated
  using (
    (select public.is_admin()) or exists (
      select 1 from public.message_threads t
      where t.id = thread_id
        and (select auth.uid()) in (t.participant1_id, t.participant2_id)
    )
  );
create policy messages_insert_sender on public.messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.message_threads t
      where t.id = thread_id
        and (select auth.uid()) in (t.participant1_id, t.participant2_id)
    )
  );

create policy orders_select_participant_or_admin on public.orders
  for select to authenticated
  using (buyer_id = (select auth.uid()) or seller_id = (select auth.uid()) or (select public.is_admin()));

insert into storage.buckets (id, name, public)
values ('products', 'products', true), ('profiles', 'profiles', true)
on conflict (id) do update set public = excluded.public;

create policy marketplace_images_public_read on storage.objects
  for select to anon, authenticated
  using (bucket_id in ('products', 'profiles'));
create policy marketplace_images_insert_own_folder on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('products', 'profiles')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
create policy marketplace_images_update_own_folder on storage.objects
  for update to authenticated
  using (
    bucket_id in ('products', 'profiles')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id in ('products', 'profiles')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
create policy marketplace_images_delete_own_folder on storage.objects
  for delete to authenticated
  using (
    bucket_id in ('products', 'profiles')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;
end;
$$;
