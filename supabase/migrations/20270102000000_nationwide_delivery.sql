-- Nationwide delivery flag on product listings.
-- Sellers pick a home state from the states list; this boolean records whether
-- they also deliver to buyers anywhere in Nigeria. Existing rows default to true
-- (nationwide delivery), matching the marketplace's previous "Nationwide" default.
alter table public.products
  add column if not exists nationwide_delivery boolean not null default true;