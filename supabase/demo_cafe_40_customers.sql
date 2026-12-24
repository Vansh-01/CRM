-- =============================================================================
-- Regulars — Demo Cafe Seed (40 Realistic Fake Customers, 60 Days of Visits)
--
-- Cafe: [DEMO] Connaught Place Roasters (slug: demo-cp-roasters)
-- Contents:
--   - 40 fake Delhi customers (+919000000001 to +919000000040 — reserved fake numbers)
--       * 10 New      (joined 1–20 days ago, 1–3 visits in last 30 days)
--       * 12 Regular  (joined 35–120 days ago, 4–10 visits in last 30 days)
--       * 12 Lapsed   (joined 45–150 days ago, visits 32–59 days ago, 0 in last 30 days)
--       *  6 Casual   (joined 35–90 days ago, 1–2 visits in last 30 days)
--       *  6 of the 40 have birthdays in the next 7 days (relative to today IST)
--   - Visits spread over the last 60 IST days (max 1 per customer per IST day)
--     with realistic cafe hours (8 AM – 10 PM IST) and INR bills
--   - If Phase 2 tables exist: 1 active reward rule (6 visits = Free specialty coffee)
--     + 2 completed redemptions consuming exact visit IDs
--   - If Phase 4 tables exist: 2 message templates + 3 sample "opened" logs
--
-- OPTIONAL: Create a demo login in Authentication -> Users first (Auto Confirm User),
-- then set v_owner_email below to link that login as Owner of this demo cafe.
-- Leave it NULL to just populate the cafe data now.
-- =============================================================================

do $$
declare
  v_owner_email text := null; -- e.g. 'demo-owner@test.local'
  v_slug        text := 'demo-cp-roasters';
  v_cafe_id     uuid;
  v_owner_id    uuid;
  v_today_ist   date := (now() at time zone 'Asia/Kolkata')::date;

  v_names text[] := array[
    -- 1..10: New
    'Aarav Mehta', 'Ananya Sharma', 'Vivaan Kapoor', 'Diya Nair', 'Reyansh Gupta',
    'Ishita Verma', 'Arjun Malhotra', 'Saanvi Joshi', 'Kabir Sethi', 'Myra Khanna',
    -- 11..22: Regular
    'Rohan Bhatia', 'Priya Rao', 'Siddharth Jain', 'Neha Kulkarni', 'Aditya Bansal',
    'Kavya Iyer', 'Nikhil Arora', 'Meera Menon', 'Karan Gill', 'Tanvi Deshmukh',
    'Devansh Saxena', 'Rhea Chopra',
    -- 23..34: Lapsed
    'Vikram Thakur', 'Shreya Banerjee', 'Harsh Patel', 'Pooja Chatterjee', 'Manav Tiwari',
    'Simran Kaur', 'Varun Mishra', 'Aditi Sengupta', 'Rajat Sinha', 'Nandini Bose',
    'Akash Pandey', 'Kritika Duggal',
    -- 35..40: Casual
    'Samar Oberoi', 'Tara Bedi', 'Gaurav Chawla', 'Bhavna Reddy', 'Yash Tandon', 'Aisha Siddiqui'
  ];

  v_tag_pool text[] := array[
    'oat-milk', 'iced-coffee', 'morning-regular', 'pour-over',
    'work-from-cafe', 'pastry-lover', 'cold-brew', 'chai'
  ];

  v_cust_ids uuid[] := array[]::uuid[];
  v_cust_id  uuid;
  v_i        integer;
  v_phone    text;
  v_bday     date;
  v_b_day    smallint;
  v_b_month  smallint;
  v_joined   timestamptz;
  v_opt_in   boolean;
  v_tags     text[];
  v_notes    text;

  -- Visit generation variables
  v_d          integer;
  v_visit_date date;
  v_hour_ist   integer;
  v_min_ist    integer;
  v_visited_at timestamptz;
  v_bill       numeric(10, 2);
  v_dow        integer;
  v_target_gap integer;
  v_visit_cnt  integer;

  -- Phase 2 & 4 optional seed variables
  v_rule_id     uuid;
  v_visit_ids   uuid[];
  v_red_id      uuid;
  v_tpl_winback uuid;
  v_tpl_bday    uuid;
  v_log_time    timestamptz;
begin
  if exists (select 1 from public.cafes where slug = v_slug) then
    raise notice 'Demo cafe "%" already exists. Run the removal SQL first if you want to recreate it.', v_slug;
    return;
  end if;

  if v_owner_email is not null then
    select id into v_owner_id from auth.users where lower(email) = lower(v_owner_email);
    if v_owner_id is null then
      raise exception 'Auth user % not found. Create it first in Authentication -> Users or leave v_owner_email NULL.', v_owner_email;
    end if;
  end if;

  -- Create the demo cafe
  insert into public.cafes (name, slug, address, status, plan, trial_ends_at, renews_at)
  values (
    '[DEMO] Connaught Place Roasters',
    v_slug,
    'Block B, Inner Circle, Connaught Place, New Delhi',
    'active',
    'standard',
    null,
    now() + interval '28 days'
  )
  returning id into v_cafe_id;

  if v_owner_id is not null then
    insert into public.memberships (user_id, cafe_id, role)
    values (v_owner_id, v_cafe_id, 'owner')
    on conflict (user_id, cafe_id) do nothing;
  end if;

  -- Insert 40 customers + initial consent row
  for v_i in 1..40 loop
    v_phone := '+91900000' || lpad(v_i::text, 4, '0');

    -- Put 6 birthdays in the next 7 days (customers 3, 12, 18, 25, 31, 36)
    if v_i in (3, 12, 18, 25, 31, 36) then
      v_bday    := v_today_ist + ((v_i % 7))::integer;
      v_b_day   := extract(day from v_bday)::smallint;
      v_b_month := extract(month from v_bday)::smallint;
    elsif v_i % 3 = 0 then
      v_b_day   := null;
      v_b_month := null;
    else
      v_b_day   := ((v_i * 7) % 27 + 1)::smallint;
      v_b_month := ((v_i * 5) % 12 + 1)::smallint;
    end if;

    -- Realistic join dates matching segments
    if v_i <= 10 then
      v_joined := now() - make_interval(days => (v_i * 2 - 1));          -- 1..19 days ago (New)
    elsif v_i <= 22 then
      v_joined := now() - make_interval(days => (40 + (v_i - 10) * 6));  -- 46..112 days ago (Regular)
    elsif v_i <= 34 then
      v_joined := now() - make_interval(days => (55 + (v_i - 22) * 7));  -- 62..139 days ago (Lapsed)
    else
      v_joined := now() - make_interval(days => (36 + (v_i - 34) * 8));  -- 44..84 days ago (Casual)
    end if;

    -- ~70% opted in to WhatsApp marketing
    v_opt_in := (v_i % 10 not in (0, 3, 7));

    -- Tags & short cafe notes on some customers
    if v_i % 2 = 0 then
      v_tags := array[v_tag_pool[((v_i - 1) % array_length(v_tag_pool, 1)) + 1]];
      if v_i % 4 = 0 then
        v_tags := array_append(v_tags, v_tag_pool[((v_i + 2) % array_length(v_tag_pool, 1)) + 1]);
      end if;
    else
      v_tags := '{}';
    end if;

    v_notes := case (v_i % 8)
      when 0 then 'Prefers oat milk, less sweet.'
      when 2 then 'Usually sits near the window with a laptop.'
      when 4 then 'Likes extra-hot cappuccino.'
      when 6 then 'Often orders sourdough sandwich with coffee.'
      else ''
    end;

    insert into public.customers (
      cafe_id, name, phone, birth_day, birth_month, tags, notes, created_at, updated_at
    )
    values (
      v_cafe_id, v_names[v_i], v_phone, v_b_day, v_b_month, v_tags, v_notes, v_joined, v_joined
    )
    returning id into v_cust_id;

    v_cust_ids := array_append(v_cust_ids, v_cust_id);

    insert into public.consents (cafe_id, customer_id, marketing_opt_in, source, recorded_by, recorded_at)
    values (
      v_cafe_id,
      v_cust_id,
      v_opt_in,
      case when v_i % 3 = 0 then 'staff_entry' else 'public_qr' end,
      case when v_i % 3 = 0 then v_owner_id else null end,
      v_joined
    );
  end loop;

  -- Generate visits over the last 60 IST days (guaranteed max 1 visit per customer per IST day)
  for v_i in 1..40 loop
    v_cust_id := v_cust_ids[v_i];
    v_visit_cnt := 0;

    if v_i <= 10 then
      -- NEW: 1 to 3 visits within their join window (last 19 days)
      for v_d in 1..(v_i * 2 - 1) loop
        if (v_d = 1 or (v_d + v_i) % 7 = 0) and v_visit_cnt < 3 then
          v_visit_date := v_today_ist - v_d;
          v_hour_ist := 9 + ((v_i + v_d) % 11); -- 9 AM .. 7 PM IST
          v_min_ist  := ((v_i * 13 + v_d * 7) % 55);
          v_visited_at := (make_timestamp(
            extract(year from v_visit_date)::int,
            extract(month from v_visit_date)::int,
            extract(day from v_visit_date)::int,
            v_hour_ist, v_min_ist, 0
          ) at time zone 'Asia/Kolkata');
          v_bill := case when v_d % 4 = 0 then null else (220 + ((v_i * 37 + v_d * 29) % 580))::numeric(10, 2) end;

          insert into public.visits (cafe_id, customer_id, visited_at, bill_amount_inr, logged_by)
          values (v_cafe_id, v_cust_id, v_visited_at, v_bill, v_owner_id);
          v_visit_cnt := v_visit_cnt + 1;
        end if;
      end loop;

    elsif v_i <= 22 then
      -- REGULAR: 4 to 9 visits in last 30 days + steady visits 31..59 days ago
      v_target_gap := case when v_i <= 16 then 4 else 6 end;
      for v_d in 1..59 loop
        v_visit_date := v_today_ist - v_d;
        v_dow := extract(dow from v_visit_date)::int; -- 0 Sun, 5 Fri, 6 Sat
        -- Busier weekends & morning/evening peaks
        if ((v_d + v_i) % v_target_gap = 0)
           or (v_dow in (0, 6) and (v_d + v_i) % (v_target_gap + 1) = 1 and v_d <= 28) then
          v_hour_ist := case (v_d + v_i) % 5
            when 0 then 9
            when 1 then 10
            when 2 then 17
            when 3 then 18
            else 11 + ((v_i + v_d) % 9)
          end;
          v_min_ist := ((v_i * 11 + v_d * 17) % 55);
          v_visited_at := (make_timestamp(
            extract(year from v_visit_date)::int,
            extract(month from v_visit_date)::int,
            extract(day from v_visit_date)::int,
            v_hour_ist, v_min_ist, 0
          ) at time zone 'Asia/Kolkata');
          v_bill := case when (v_d + v_i) % 7 = 0 then null else (240 + ((v_i * 41 + v_d * 31) % 690))::numeric(10, 2) end;

          insert into public.visits (cafe_id, customer_id, visited_at, bill_amount_inr, logged_by)
          values (v_cafe_id, v_cust_id, v_visited_at, v_bill, v_owner_id);
        end if;
      end loop;

    elsif v_i <= 34 then
      -- LAPSED: visits ONLY 32..59 days ago (0 visits in last 30 days!)
      for v_d in 32..59 loop
        if (v_d + v_i) % 9 = 0 and v_visit_cnt < 4 then
          v_visit_date := v_today_ist - v_d;
          v_hour_ist := 10 + ((v_i + v_d) % 10);
          v_min_ist  := ((v_i * 19 + v_d * 3) % 55);
          v_visited_at := (make_timestamp(
            extract(year from v_visit_date)::int,
            extract(month from v_visit_date)::int,
            extract(day from v_visit_date)::int,
            v_hour_ist, v_min_ist, 0
          ) at time zone 'Asia/Kolkata');
          v_bill := (200 + ((v_i * 23 + v_d * 19) % 550))::numeric(10, 2);

          insert into public.visits (cafe_id, customer_id, visited_at, bill_amount_inr, logged_by)
          values (v_cafe_id, v_cust_id, v_visited_at, v_bill, v_owner_id);
          v_visit_cnt := v_visit_cnt + 1;
        end if;
      end loop;

    else
      -- CASUAL: 1 to 2 visits in last 30 days, plus optional older visit
      for v_d in 3..55 loop
        if (v_d = (v_i - 30) * 2) or (v_d = 24 and v_i % 2 = 0) or (v_d = 46 and v_i % 3 = 0) then
          v_visit_date := v_today_ist - v_d;
          v_hour_ist := 12 + ((v_i + v_d) % 8);
          v_min_ist  := ((v_i * 7 + v_d * 13) % 55);
          v_visited_at := (make_timestamp(
            extract(year from v_visit_date)::int,
            extract(month from v_visit_date)::int,
            extract(day from v_visit_date)::int,
            v_hour_ist, v_min_ist, 0
          ) at time zone 'Asia/Kolkata');
          v_bill := (260 + ((v_i * 31 + v_d * 17) % 480))::numeric(10, 2);

          insert into public.visits (cafe_id, customer_id, visited_at, bill_amount_inr, logged_by)
          values (v_cafe_id, v_cust_id, v_visited_at, v_bill, v_owner_id);
        end if;
      end loop;
    end if;
  end loop;

  -- Phase 2 demo reward rule & 2 sample redemptions (only if Phase 2 migration applied)
  if to_regclass('public.reward_rules') is not null then
    insert into public.reward_rules (cafe_id, visits_required, reward_text, active)
    values (v_cafe_id, 6, 'Free specialty coffee', true)
    returning id into v_rule_id;

    for v_i in 11..12 loop
      v_cust_id := v_cust_ids[v_i];
      select array_agg(v.id order by v.visited_at asc, v.id asc)
      into v_visit_ids
      from (
        select id, visited_at
        from public.visits
        where cafe_id = v_cafe_id and customer_id = v_cust_id and voided_at is null
        order by visited_at asc, id asc
        limit 6
      ) v;

      if coalesce(array_length(v_visit_ids, 1), 0) = 6 then
        insert into public.redemptions (
          cafe_id, customer_id, rule_id, reward_text_snapshot,
          visits_consumed, milestone_number, redeemed_by, redeemed_at
        )
        values (
          v_cafe_id, v_cust_id, v_rule_id, 'Free specialty coffee',
          6, 1, v_owner_id, now() - make_interval(days => (v_i - 5))
        )
        returning id into v_red_id;

        insert into public.redemption_visits (visit_id, redemption_id, cafe_id)
        select unnest(v_visit_ids), v_red_id, v_cafe_id;
      end if;
    end loop;
  end if;

  -- Phase 4 demo templates & opened message logs (only if Phase 4 migration applied)
  if to_regclass('public.message_templates') is not null then
    insert into public.message_templates (cafe_id, name, body, updated_by)
    values (
      v_cafe_id,
      'Win back lapsed regular',
      'Hi {customer_name}, we miss seeing you at {cafe_name}! Drop by this week for a fresh pour-over on us with any snack. Reply STOP to opt out.',
      v_owner_id
    )
    returning id into v_tpl_winback;

    insert into public.message_templates (cafe_id, name, body, updated_by)
    values (
      v_cafe_id,
      'Birthday treat',
      'Happy Birthday {customer_name}! Celebrate at {cafe_name} this week with a complimentary pastry with your coffee. Reply STOP to opt out.',
      v_owner_id
    )
    returning id into v_tpl_bday;

    -- Log 3 sample opened messages for opted-in regulars/lapsed guests
    v_log_time := now() - interval '10 days';
    insert into public.message_logs (cafe_id, customer_id, template_id, template_name, template_body, opened_by, opened_at)
    values
      (v_cafe_id, v_cust_ids[11], v_tpl_winback, 'Win back lapsed regular',
       'Hi Rohan Bhatia, we miss seeing you at [DEMO] Connaught Place Roasters! Drop by this week for a fresh pour-over on us with any snack. Reply STOP to opt out.',
       v_owner_id, v_log_time),
      (v_cafe_id, v_cust_ids[24], v_tpl_winback, 'Win back lapsed regular',
       'Hi Shreya Banerjee, we miss seeing you at [DEMO] Connaught Place Roasters! Drop by this week for a fresh pour-over on us with any snack. Reply STOP to opt out.',
       v_owner_id, now() - interval '5 days'),
      (v_cafe_id, v_cust_ids[12], v_tpl_bday, 'Birthday treat',
       'Happy Birthday Priya Rao! Celebrate at [DEMO] Connaught Place Roasters this week with a complimentary pastry with your coffee. Reply STOP to opt out.',
       v_owner_id, now() - interval '2 days');
  end if;

  raise notice 'Created demo cafe "%" (id: %) with 40 customers.', v_slug, v_cafe_id;
end;
$$;

-- Quick summary check
select
  c.name as cafe,
  (select count(*) from public.customers cu where cu.cafe_id = c.id) as customers,
  (select count(*) from public.visits v where v.cafe_id = c.id and v.voided_at is null) as total_visits,
  (select count(*) from public.visits v where v.cafe_id = c.id and v.voided_at is null and v.visit_date_ist >= (now() at time zone 'Asia/Kolkata')::date - 29) as visits_last_30d
from public.cafes c
where c.slug = 'demo-cp-roasters';
