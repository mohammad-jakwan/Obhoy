-- Move a staff login to another email address.
-- Used by web/scripts/create-accounts.mjs --email-base, for Supabase projects
-- whose sign-in service refuses the demo's made-up @obhoy.test addresses.
-- Like every api_* function, only the server's service role may call it.

create or replace function api_staff_set_email(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_from text := lower(btrim(coalesce(p->>'from', '')));
  v_to text := lower(btrim(coalesce(p->>'to', '')));
  v_n integer;
begin
  if v_to !~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$' or length(v_to) > 254 then
    return jsonb_build_object('ok', false, 'error', 'bad_email');
  end if;
  if v_from = v_to or exists (select 1 from staff where email = v_to) then
    return jsonb_build_object('ok', true, 'email', v_to, 'changed', false);
  end if;
  update staff set email = v_to where email = v_from;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    return jsonb_build_object('ok', false, 'error', 'not_staff');
  end if;
  return jsonb_build_object('ok', true, 'email', v_to, 'changed', true);
end $$;

-- New functions get Supabase's default grants, so lock this one down too.
revoke all on function api_staff_set_email(jsonb) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function api_staff_set_email(jsonb) from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function api_staff_set_email(jsonb) from authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function api_staff_set_email(jsonb) to service_role';
  end if;
end $$;
