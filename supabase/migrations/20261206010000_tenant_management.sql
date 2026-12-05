-- Phase 3: landlord setup, rent changes flowing into the current month, daily cycle job.
-- Source of truth: specs/03-tenant-management.md

------------------------------------------------------------------------------
-- First login: link the signed-in user as the landlord.
-- Fails closed unless this is the only user and no landlord exists yet.
------------------------------------------------------------------------------
create function public.claim_landlord(p_name text, p_phone text default null) returns public.landlord
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_row public.landlord;
begin
  if v_uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if exists (select 1 from public.landlord) then
    raise exception 'The landlord is already set up' using errcode = '42501';
  end if;
  if (select count(*) from auth.users) <> 1 then
    raise exception 'More than one user exists. Turn off sign-ups in Supabase and remove the extra users.'
      using errcode = '42501';
  end if;

  insert into public.landlord (id, name, phone)
  values (v_uid, trim(p_name), nullif(trim(p_phone), ''))
  returning * into v_row;
  return v_row;
end
$$;

------------------------------------------------------------------------------
-- Rent or due-day changes update this month's cycle if nothing has been paid on it.
------------------------------------------------------------------------------
create function public.tenants_apply_terms() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.rent_cycles c
     set amount_due_paise = new.monthly_rent_paise,
         due_date = public.rent_due_date(c.period, new.due_day)
   where c.tenant_id = new.id
     and c.period = date_trunc('month', public.kiraya_today())::date
     and c.amount_paid_paise = 0;
  return null;
end
$$;

create trigger tenants_apply_terms after update of monthly_rent_paise, due_day on public.tenants
  for each row
  when (old.monthly_rent_paise is distinct from new.monthly_rent_paise or old.due_day is distinct from new.due_day)
  execute function public.tenants_apply_terms();

------------------------------------------------------------------------------
-- Function privileges: no access for anon (new functions get Supabase's default grants).
------------------------------------------------------------------------------
revoke execute on function public.claim_landlord(text, text) from public, anon;
revoke execute on function public.tenants_apply_terms() from public, anon;
grant execute on function public.claim_landlord(text, text) to authenticated, service_role;

------------------------------------------------------------------------------
-- Daily job at 00:05 IST (18:35 UTC): create this month's cycles and refresh statuses.
-- Both are idempotent. Skipped where pg_cron isn't available (e.g. tests).
------------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule(
      'kiraya-daily',
      '35 18 * * *',
      $job$ select public.create_rent_cycles(public.kiraya_today()); select public.refresh_all_rent_cycles(); $job$
    );
  end if;
end
$$;
