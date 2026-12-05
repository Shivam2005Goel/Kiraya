-- Kiraya initial schema. Source of truth: specs/02-database.md
-- Money is integer paise. Rent dates are IST calendar dates.

------------------------------------------------------------------------------
-- Enums
------------------------------------------------------------------------------
create type public.rent_status as enum ('paid', 'partly_paid', 'promised', 'pending', 'overdue', 'needs_check');
create type public.tenant_language as enum ('hi', 'en', 'hinglish');
create type public.promise_status as enum ('open', 'kept', 'broken', 'cancelled');
create type public.interaction_channel as enum ('call', 'whatsapp');
create type public.interaction_direction as enum ('outbound', 'inbound');
create type public.interaction_status as enum ('queued', 'in_progress', 'completed', 'no_answer', 'busy', 'voicemail', 'failed');
create type public.issue_kind as enum ('payment_claim', 'dispute', 'maintenance', 'complaint', 'other');
create type public.issue_status as enum ('open', 'resolved');
create type public.payment_source as enum ('razorpay', 'manual');

------------------------------------------------------------------------------
-- Helpers
------------------------------------------------------------------------------

-- Today in IST. Tests and the seed may pin it with: set kiraya.today = 'YYYY-MM-DD'
create function public.kiraya_today() returns date
language sql stable set search_path = '' as $$
  select coalesce(
    nullif(current_setting('kiraya.today', true), '')::date,
    (now() at time zone 'Asia/Kolkata')::date
  )
$$;

-- Due date for a month, with the due day clamped to the month's last day.
create function public.rent_due_date(p_period date, p_due_day int) returns date
language sql immutable set search_path = '' as $$
  select (
    date_trunc('month', p_period)::date
    + least(p_due_day, extract(day from (date_trunc('month', p_period) + interval '1 month - 1 day'))::int)
    - 1
  )
$$;

create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end
$$;

------------------------------------------------------------------------------
-- Tables
------------------------------------------------------------------------------
create table public.landlord (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  phone text check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Single landlord: at most one row.
create unique index landlord_singleton on public.landlord ((true));

create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  phone text not null check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  unit text not null check (length(trim(unit)) > 0),
  monthly_rent_paise bigint not null check (monthly_rent_paise > 0),
  due_day smallint not null check (due_day between 1 and 31),
  language public.tenant_language not null default 'hinglish',
  move_in_date date,
  notes text,
  opted_out_at timestamptz,
  archived_at timestamptz,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index tenants_phone_active on public.tenants (phone) where archived_at is null;

create table public.rent_cycles (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  period date not null check (period = date_trunc('month', period)::date),
  due_date date not null,
  amount_due_paise bigint not null check (amount_due_paise > 0),
  amount_paid_paise bigint not null default 0,
  status public.rent_status not null default 'pending',
  needs_check_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, period),
  unique (id, tenant_id) -- target for composite FKs that keep tenant_id consistent
);
create index rent_cycles_period_status on public.rent_cycles (period, status);

create table public.interactions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  rent_cycle_id uuid,
  channel public.interaction_channel not null,
  direction public.interaction_direction not null,
  status public.interaction_status not null default 'queued',
  twilio_sid text unique,
  started_at timestamptz,
  ended_at timestamptz,
  language public.tenant_language,
  body text,
  summary text,
  transcript jsonb,
  recording_sid text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (rent_cycle_id, tenant_id) references public.rent_cycles (id, tenant_id) on delete cascade
);
create index interactions_tenant_created on public.interactions (tenant_id, created_at desc);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  rent_cycle_id uuid not null,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  amount_paise bigint not null check (amount_paise > 0),
  source public.payment_source not null,
  razorpay_payment_id text unique,
  razorpay_payment_link_id text,
  note text,
  recorded_by uuid references auth.users (id) on delete set null,
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  foreign key (rent_cycle_id, tenant_id) references public.rent_cycles (id, tenant_id) on delete cascade,
  check (
    (source = 'razorpay' and razorpay_payment_id is not null)
    or (source = 'manual' and razorpay_payment_id is null)
  )
);
create index payments_cycle on public.payments (rent_cycle_id);

create table public.promises (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  rent_cycle_id uuid not null,
  amount_paise bigint not null check (amount_paise > 0),
  promised_date date not null,
  status public.promise_status not null default 'open',
  paid_before_paise bigint not null default 0,
  interaction_id uuid references public.interactions (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (rent_cycle_id, tenant_id) references public.rent_cycles (id, tenant_id) on delete cascade
);
create unique index promises_one_open_per_cycle on public.promises (rent_cycle_id) where status = 'open';

create table public.issues (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  rent_cycle_id uuid,
  interaction_id uuid references public.interactions (id) on delete set null,
  kind public.issue_kind not null,
  status public.issue_status not null default 'open',
  description text not null check (length(trim(description)) > 0),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (rent_cycle_id, tenant_id) references public.rent_cycles (id, tenant_id) on delete cascade,
  check (kind <> 'payment_claim' or rent_cycle_id is not null)
);
create index issues_open on public.issues (rent_cycle_id) where status = 'open';

create trigger landlord_updated_at before update on public.landlord
  for each row execute function public.set_updated_at();
create trigger tenants_updated_at before update on public.tenants
  for each row execute function public.set_updated_at();
create trigger interactions_updated_at before update on public.interactions
  for each row execute function public.set_updated_at();
create trigger issues_updated_at before update on public.issues
  for each row execute function public.set_updated_at();

------------------------------------------------------------------------------
-- Status rules (specs/02-database.md, "Status rules")
------------------------------------------------------------------------------
create function public.rent_cycle_status(
  p_cycle_id uuid,
  p_amount_due bigint,
  p_amount_paid bigint,
  p_due_date date,
  p_needs_check_reason text
) returns public.rent_status
language sql stable set search_path = '' as $$
  select (case
    when p_amount_paid >= p_amount_due then 'paid'
    when nullif(trim(p_needs_check_reason), '') is not null
      or exists (
        select 1 from public.issues i
        where i.rent_cycle_id = p_cycle_id and i.status = 'open' and i.kind in ('payment_claim', 'dispute')
      ) then 'needs_check'
    when exists (
        select 1 from public.promises p
        where p.rent_cycle_id = p_cycle_id and p.status = 'open' and p.promised_date >= public.kiraya_today()
      ) then 'promised'
    when public.kiraya_today() > p_due_date then 'overdue'
    when p_amount_paid > 0 then 'partly_paid'
    else 'pending'
  end)::public.rent_status
$$;

-- Read-only: what the status of a cycle should be right now.
create function public.compute_rent_cycle_status(p_cycle_id uuid) returns public.rent_status
language sql stable set search_path = '' as $$
  select public.rent_cycle_status(
    c.id,
    c.amount_due_paise,
    (select coalesce(sum(p.amount_paise), 0)::bigint from public.payments p where p.rent_cycle_id = c.id),
    c.due_date,
    c.needs_check_reason
  )
  from public.rent_cycles c
  where c.id = p_cycle_id
$$;

-- Always recalculates amount paid and status, so client writes to them are ignored.
create function public.rent_cycles_before_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.amount_paid_paise := 0;
  else
    select coalesce(sum(p.amount_paise), 0) into new.amount_paid_paise
    from public.payments p where p.rent_cycle_id = new.id;

    -- Close promises that have been kept.
    update public.promises p
       set status = 'kept', resolved_at = now()
     where p.rent_cycle_id = new.id
       and p.status = 'open'
       and (new.amount_paid_paise >= new.amount_due_paise
            or new.amount_paid_paise >= p.paid_before_paise + p.amount_paise);
  end if;

  new.status := public.rent_cycle_status(
    new.id, new.amount_due_paise, new.amount_paid_paise, new.due_date, new.needs_check_reason
  );
  new.updated_at := now();
  return new;
end
$$;

create trigger rent_cycles_before_write before insert or update on public.rent_cycles
  for each row execute function public.rent_cycles_before_write();

create function public.refresh_rent_cycle(p_cycle_id uuid) returns void
language sql set search_path = '' as $$
  update public.rent_cycles set updated_at = now() where id = p_cycle_id
$$;

-- Payments, promises and issues refresh the cycle they belong to.
create function public.payments_after_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then perform public.refresh_rent_cycle(old.rent_cycle_id); end if;
  if tg_op in ('INSERT', 'UPDATE') then perform public.refresh_rent_cycle(new.rent_cycle_id); end if;
  return null;
end
$$;

create trigger payments_after_write after insert or update or delete on public.payments
  for each row execute function public.payments_after_write();

create function public.promises_before_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    select c.amount_paid_paise into new.paid_before_paise
    from public.rent_cycles c where c.id = new.rent_cycle_id;
    new.paid_before_paise := coalesce(new.paid_before_paise, 0);

    -- A new open promise replaces any other open promise on the cycle.
    if new.status = 'open' then
      update public.promises
         set status = 'cancelled', resolved_at = now()
       where rent_cycle_id = new.rent_cycle_id and status = 'open';
    end if;
  else
    new.paid_before_paise := old.paid_before_paise;
  end if;

  if new.status <> 'open' and new.resolved_at is null then
    new.resolved_at := now();
  end if;
  new.updated_at := now();
  return new;
end
$$;

create trigger promises_before_write before insert or update on public.promises
  for each row execute function public.promises_before_write();

create function public.promises_after_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Promise changes made by the rent_cycles trigger itself must not re-enter it.
  if pg_trigger_depth() > 1 then return null; end if;
  if tg_op in ('UPDATE', 'DELETE') then perform public.refresh_rent_cycle(old.rent_cycle_id); end if;
  if tg_op in ('INSERT', 'UPDATE') then perform public.refresh_rent_cycle(new.rent_cycle_id); end if;
  return null;
end
$$;

create trigger promises_after_write after insert or update or delete on public.promises
  for each row execute function public.promises_after_write();

create function public.issues_after_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op in ('UPDATE', 'DELETE') and old.rent_cycle_id is not null then
    perform public.refresh_rent_cycle(old.rent_cycle_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.rent_cycle_id is not null then
    perform public.refresh_rent_cycle(new.rent_cycle_id);
  end if;
  return null;
end
$$;

create trigger issues_after_write after insert or update or delete on public.issues
  for each row execute function public.issues_after_write();

create function public.issues_before_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'resolved' and new.resolved_at is null then new.resolved_at := now(); end if;
  if new.status = 'open' then new.resolved_at := null; end if;
  return new;
end
$$;

create trigger issues_before_write before insert or update on public.issues
  for each row execute function public.issues_before_write();

------------------------------------------------------------------------------
-- Jobs (run daily from phase 12; callable by hand before then)
------------------------------------------------------------------------------

-- Marks overdue promises as broken and recomputes every unpaid cycle.
create function public.refresh_all_rent_cycles() returns void
language plpgsql set search_path = '' as $$
begin
  update public.rent_cycles set updated_at = now()
   where status <> 'paid' or amount_paid_paise < amount_due_paise;

  update public.promises
     set status = 'broken', resolved_at = now()
   where status = 'open' and promised_date < public.kiraya_today();
end
$$;

-- Creates the month's cycle for each active tenant. Idempotent. Returns rows created.
create function public.create_rent_cycles(p_period date) returns integer
language plpgsql set search_path = '' as $$
declare
  v_period date := date_trunc('month', p_period)::date;
  v_created integer;
begin
  insert into public.rent_cycles (tenant_id, period, due_date, amount_due_paise)
  select t.id, v_period, public.rent_due_date(v_period, t.due_day), t.monthly_rent_paise
    from public.tenants t
   where t.archived_at is null
     and (t.move_in_date is null or t.move_in_date <= (v_period + interval '1 month - 1 day')::date)
  on conflict (tenant_id, period) do nothing;

  get diagnostics v_created = row_count;
  return v_created;
end
$$;

------------------------------------------------------------------------------
-- Row Level Security: only the landlord's session can read or write.
-- The voice server uses the service role, which bypasses RLS.
------------------------------------------------------------------------------
create function public.is_landlord() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.landlord where id = (select auth.uid()))
$$;

alter table public.landlord enable row level security;
alter table public.tenants enable row level security;
alter table public.rent_cycles enable row level security;
alter table public.interactions enable row level security;
alter table public.payments enable row level security;
alter table public.promises enable row level security;
alter table public.issues enable row level security;

create policy landlord_self_select on public.landlord
  for select to authenticated using (id = (select auth.uid()));
create policy landlord_self_update on public.landlord
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy landlord_all on public.tenants
  for all to authenticated using ((select public.is_landlord())) with check ((select public.is_landlord()));
create policy landlord_all on public.rent_cycles
  for all to authenticated using ((select public.is_landlord())) with check ((select public.is_landlord()));
create policy landlord_all on public.interactions
  for all to authenticated using ((select public.is_landlord())) with check ((select public.is_landlord()));
create policy landlord_all on public.promises
  for all to authenticated using ((select public.is_landlord())) with check ((select public.is_landlord()));
create policy landlord_all on public.issues
  for all to authenticated using ((select public.is_landlord())) with check ((select public.is_landlord()));

-- Payments: landlord reads all, records and deletes only manual ones. Never updated.
create policy landlord_select on public.payments
  for select to authenticated using ((select public.is_landlord()));
create policy landlord_insert_manual on public.payments
  for insert to authenticated
  with check ((select public.is_landlord()) and source = 'manual' and recorded_by = (select auth.uid()));
create policy landlord_delete_manual on public.payments
  for delete to authenticated using ((select public.is_landlord()) and source = 'manual');

-- The anon role gets nothing.
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
