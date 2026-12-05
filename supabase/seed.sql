-- Kiraya demo data. See specs/02-database.md ("Seed data").
-- 20 made-up tenants (is_demo = true). Phone numbers are fictional placeholders:
-- demo tenants must never be called or messaged (phases 5 and 10 enforce this).
-- Re-runnable: deletes existing demo tenants (and their data) first. Real tenants are never touched.

do $$
declare
  v_today date := public.kiraya_today();
  v_this date := date_trunc('month', v_today)::date;
  v_prev1 date := (date_trunc('month', v_today) - interval '1 month')::date;
  v_prev2 date := (date_trunc('month', v_today) - interval '2 months')::date;
  v_landlord uuid;
  r record;
  v_cycle uuid;
  v_call uuid;
begin
  delete from public.tenants where is_demo;

  -- Landlord row, linked to the first auth user if one exists (phase 3 handles first login).
  select id into v_landlord from auth.users order by created_at nulls last limit 1;
  if v_landlord is not null and not exists (select 1 from public.landlord) then
    insert into public.landlord (id, name) values (v_landlord, 'Demo Landlord');
  end if;

  -- n, name, unit, rent (rupees), due day, language, scenario for the current month
  create temp table demo (
    n int, name text, unit text, rent int, due_day int, lang public.tenant_language, scenario text
  ) on commit drop;

  insert into demo values
    ( 1, 'Aarav Sharma',     'Flat 101', 18000,  5, 'hinglish', 'paid'),
    ( 2, 'Priya Iyer',       'Flat 102', 22000,  1, 'en',       'paid'),
    ( 3, 'Rohit Verma',      'Flat 103', 12500,  7, 'hi',       'paid'),
    ( 4, 'Sneha Kulkarni',   'Flat 104', 15000, 10, 'hinglish', 'partly_paid'),
    ( 5, 'Imran Qureshi',    'Flat 201', 9500,   5, 'hi',       'partly_paid'),
    ( 6, 'Kavya Reddy',      'Flat 202', 28000,  1, 'en',       'promised'),
    ( 7, 'Manoj Yadav',      'Flat 203', 8000,   5, 'hi',       'promised'),
    ( 8, 'Neha Kapoor',      'Flat 204', 19500,  7, 'hinglish', 'promised'),
    ( 9, 'Arjun Nair',       'Flat 301', 16000, 10, 'en',       'pending'),
    (10, 'Pooja Gupta',      'Flat 302', 13500,  5, 'hinglish', 'pending'),
    (11, 'Suresh Patel',     'Flat 303', 11000,  7, 'hi',       'pending'),
    (12, 'Anjali Mishra',    'Flat 304', 21000,  1, 'hinglish', 'overdue'),
    (13, 'Vikram Singh',     'Flat 401', 35000,  5, 'en',       'overdue_partial'),
    (14, 'Farah Khan',       'Flat 402', 14500,  1, 'hinglish', 'overdue_broken_promise'),
    (15, 'Deepak Joshi',     'Flat 403', 10500, 10, 'hi',       'overdue'),
    (16, 'Ritu Agarwal',     'Flat 404', 17500,  5, 'hinglish', 'needs_check_claim'),
    (17, 'Karan Malhotra',   'Flat 501', 24000,  7, 'en',       'needs_check_dispute'),
    (18, 'Lakshmi Menon',    'Flat 502', 12000,  1, 'en',       'needs_check_manual'),
    (19, 'Gaurav Chauhan',   'Flat 503', 9000,  10, 'hi',       'paid_cash'),
    (20, 'Meera Bhat',       'Flat 504', 26000,  5, 'hinglish', 'paid_cash');

  insert into public.tenants (name, phone, unit, monthly_rent_paise, due_day, language, move_in_date, is_demo)
  select name, '+9190000000' || lpad(n::text, 2, '0'), unit, rent * 100, due_day, lang, v_prev2 - 90, true
    from demo;

  perform public.create_rent_cycles(v_prev2);
  perform public.create_rent_cycles(v_prev1);
  perform public.create_rent_cycles(v_this);

  -- Previous two months: fully paid through Razorpay.
  insert into public.payments (rent_cycle_id, tenant_id, amount_paise, source, razorpay_payment_id, paid_at)
  select c.id, c.tenant_id, c.amount_due_paise, 'razorpay',
         'pay_demo_' || replace(left(c.id::text, 13), '-', ''), c.due_date + time '11:00'
    from public.rent_cycles c join public.tenants t on t.id = c.tenant_id
   where t.is_demo and c.period in (v_prev2, v_prev1);

  -- Current month: set each scenario up relative to today, so every status appears whatever the date.
  for r in
    select d.*, t.id as tenant_id, c.id as cycle_id, c.amount_due_paise as due
      from demo d
      join public.tenants t on t.is_demo and t.unit = d.unit
      join public.rent_cycles c on c.tenant_id = t.id and c.period = v_this
     order by d.n
  loop
    v_cycle := r.cycle_id;

    -- Due date relative to today: future for pending / partly paid, past for the rest.
    update public.rent_cycles
       set due_date = case
             when r.scenario in ('pending', 'partly_paid') then v_today + 2 + (r.n % 4)
             else v_today - 2 - (r.n % 6)
           end
     where id = v_cycle;

    if r.scenario = 'paid' then
      insert into public.payments (rent_cycle_id, tenant_id, amount_paise, source, razorpay_payment_id, paid_at)
      values (v_cycle, r.tenant_id, r.due, 'razorpay', 'pay_demo_now_' || r.n, now() - interval '1 day');

    elsif r.scenario = 'paid_cash' then
      insert into public.payments (rent_cycle_id, tenant_id, amount_paise, source, note, paid_at)
      values (v_cycle, r.tenant_id, r.due, 'manual', 'Cash, received by landlord', now() - interval '2 days');

    elsif r.scenario in ('partly_paid', 'overdue_partial') then
      insert into public.payments (rent_cycle_id, tenant_id, amount_paise, source, razorpay_payment_id, paid_at)
      values (v_cycle, r.tenant_id, r.due / 2, 'razorpay', 'pay_demo_part_' || r.n, now() - interval '1 day');

    elsif r.scenario = 'promised' then
      insert into public.interactions (tenant_id, rent_cycle_id, channel, direction, status, started_at, ended_at, language, summary)
      values (r.tenant_id, v_cycle, 'call', 'outbound', 'completed', now() - interval '1 day',
              now() - interval '1 day' + interval '95 seconds', r.lang,
              'Tenant confirmed the amount and promised to pay the full rent in a few days.')
      returning id into v_call;
      insert into public.promises (tenant_id, rent_cycle_id, amount_paise, promised_date, interaction_id)
      values (r.tenant_id, v_cycle, r.due, v_today + 1 + (r.n % 3), v_call);

    elsif r.scenario = 'overdue_broken_promise' then
      insert into public.interactions (tenant_id, rent_cycle_id, channel, direction, status, started_at, ended_at, language, summary)
      values (r.tenant_id, v_cycle, 'call', 'outbound', 'completed', now() - interval '4 days',
              now() - interval '4 days' + interval '80 seconds', r.lang,
              'Tenant said salary was delayed and promised to pay two days later.')
      returning id into v_call;
      insert into public.promises (tenant_id, rent_cycle_id, amount_paise, promised_date, status, interaction_id)
      values (r.tenant_id, v_cycle, r.due, v_today - 2, 'broken', v_call);

    elsif r.scenario = 'needs_check_claim' then
      insert into public.interactions (tenant_id, rent_cycle_id, channel, direction, status, started_at, ended_at, language, summary)
      values (r.tenant_id, v_cycle, 'call', 'outbound', 'completed', now() - interval '6 hours',
              now() - interval '6 hours' + interval '60 seconds', r.lang,
              'Tenant says rent was paid by UPI directly to the landlord yesterday.')
      returning id into v_call;
      insert into public.issues (tenant_id, rent_cycle_id, interaction_id, kind, description)
      values (r.tenant_id, v_cycle, v_call, 'payment_claim', 'Says full rent was sent by UPI to the landlord yesterday.');

    elsif r.scenario = 'needs_check_dispute' then
      insert into public.issues (tenant_id, rent_cycle_id, kind, description)
      values (r.tenant_id, v_cycle, 'dispute', 'Says the agreed rent is ₹22,000, not ₹24,000.');

    elsif r.scenario = 'needs_check_manual' then
      update public.rent_cycles set needs_check_reason = 'Tenant moving out; confirm the deposit adjustment.'
       where id = v_cycle;
    end if;
  end loop;

  -- An open maintenance issue (doesn't change rent status) and a WhatsApp reminder.
  insert into public.issues (tenant_id, kind, description)
  select id, 'maintenance', 'Bathroom tap leaking since last week.' from public.tenants where is_demo and unit = 'Flat 301';

  insert into public.interactions (tenant_id, rent_cycle_id, channel, direction, status, started_at, body)
  select c.tenant_id, c.id, 'whatsapp', 'outbound', 'completed', now() - interval '2 days',
         'Namaste! A reminder that this month''s rent is due soon.'
    from public.rent_cycles c join public.tenants t on t.id = c.tenant_id
   where t.is_demo and c.period = v_this and t.unit in ('Flat 301', 'Flat 302', 'Flat 303');

  perform public.refresh_all_rent_cycles();
end
$$;
