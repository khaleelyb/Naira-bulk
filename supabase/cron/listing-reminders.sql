-- Schedule the daily listing-reminders Edge Function (08:00 WAT = 07:00 UTC).
--
-- Before running this file:
--   1. Enable the pg_cron and pg_net extensions under
--      Supabase Dashboard → Database → Extensions.
--   2. Deploy the function with JWT verification disabled:
--        supabase functions deploy listing-reminders --no-verify-jwt
--   3. Set the same long random secret used by the function:
--        supabase secrets set LISTING_REMINDERS_SECRET=<random-long-secret>
--   4. Replace <project-ref> and <random-long-secret> below, then run this SQL
--      in the Supabase SQL Editor. Secrets are stored in Supabase Vault instead
--      of being embedded in the cron job definition.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret(
  'https://<project-ref>.supabase.co/functions/v1/listing-reminders',
  'listing_reminders_url'
);

select vault.create_secret(
  '<random-long-secret>',
  'listing_reminders_secret'
);

do $$
begin
  if exists (select 1 from cron.job where jobname = 'listing-reminders') then
    perform cron.unschedule('listing-reminders');
  end if;
end;
$$;

select cron.schedule(
  'listing-reminders',
  '0 7 * * *', -- 08:00 West Africa Time (UTC+1)
  $cmd$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'listing_reminders_url'),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'listing_reminders_secret')
      ),
      body := '{}'::jsonb
    );
  $cmd$
);
