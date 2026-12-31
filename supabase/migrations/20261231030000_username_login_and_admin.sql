-- Allow signing in with a username without exposing account emails.
-- The password is checked against Supabase Auth's bcrypt hash before the
-- account email is returned, so this cannot be used to look up emails.
create or replace function public.login_email_for_username(p_username text, p_password text)
returns text
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_email text;
  v_hash text;
begin
  if p_username is null or trim(p_username) = '' or p_password is null then
    return null;
  end if;

  select au.email, au.encrypted_password
    into v_email, v_hash
  from public.users u
  join auth.users au on au.id = u.id
  where lower(u.username) = lower(trim(p_username))
  limit 1;

  if v_email is null or v_hash is null then
    return null;
  end if;

  if extensions.crypt(p_password, v_hash) = v_hash then
    return v_email;
  end if;

  return null;
end;
$$;

revoke all on function public.login_email_for_username(text, text) from public;
grant execute on function public.login_email_for_username(text, text) to anon, authenticated;

-- The frontend admin username list (utils/admin.ts) controls the admin UI.
-- Backend RLS admin actions still check public.is_admin(), so keep the primary
-- admin account flagged here as well.
update public.users
set is_admin = true
where lower(username) = 'khaleelyb';
