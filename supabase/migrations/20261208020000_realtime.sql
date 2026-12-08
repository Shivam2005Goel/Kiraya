-- Phase 13: live dashboard updates through Supabase Realtime. RLS still decides who gets each change.
-- Source of truth: specs/13-realtime-alerts.md

do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return; -- not on Supabase (e.g. local tests)
  end if;
  foreach t in array array['rent_cycles', 'payments', 'promises', 'issues', 'interactions', 'payment_links'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end
$$;
