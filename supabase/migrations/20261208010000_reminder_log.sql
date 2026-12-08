-- Phase 12: what the scheduler has already sent, so nothing goes out twice.
-- Source of truth: specs/12-scheduler.md

create table public.reminder_log (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  rent_cycle_id uuid not null,
  step text not null check (length(step) between 1 and 80), -- 'before', 'due', 'overdue', 'promise:<id>'
  channel public.interaction_channel not null,
  interaction_id uuid references public.interactions (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (rent_cycle_id, tenant_id) references public.rent_cycles (id, tenant_id) on delete cascade
);

-- Each WhatsApp step once per month; calls may be retried, so they aren't unique.
create unique index reminder_log_whatsapp_once on public.reminder_log (rent_cycle_id, step) where channel = 'whatsapp';
create index reminder_log_cycle on public.reminder_log (rent_cycle_id);

alter table public.reminder_log enable row level security;

create policy landlord_select on public.reminder_log
  for select to authenticated using ((select public.is_landlord()));
