-- Phase 11: Razorpay payment links, one open link per rent month.
-- Source of truth: specs/11-payments.md

create table public.payment_links (
  id uuid primary key default gen_random_uuid(), -- also the Razorpay reference_id
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  rent_cycle_id uuid not null,
  razorpay_link_id text not null unique,
  short_url text not null,
  amount_paise bigint not null check (amount_paise >= 100),
  amount_paid_paise bigint not null default 0 check (amount_paid_paise >= 0),
  status text not null default 'created' check (status in ('created', 'partially_paid', 'paid', 'expired', 'cancelled')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (rent_cycle_id, tenant_id) references public.rent_cycles (id, tenant_id) on delete cascade
);

create index payment_links_cycle on public.payment_links (rent_cycle_id, created_at desc);

alter table public.payment_links enable row level security;

-- The landlord creates links and cancels them from the dashboard. Payments still come only from the webhook.
create policy landlord_all on public.payment_links
  for all to authenticated using ((select public.is_landlord())) with check ((select public.is_landlord()));
