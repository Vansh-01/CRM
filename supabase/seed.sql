-- =============================================================================
-- Regulars — Labelled Demo Data for Two Delhi Cafes (Local Dev / Testing)
-- NOTE: Safe demo records only. Replace/skip in production.
-- Demo credentials created below (local dev only!):
--   owner-a@demo.regulars.local  / DemoPass123!  ([DEMO] Hauz Khas Roast - Owner)
--   staff-a@demo.regulars.local  / DemoPass123!  ([DEMO] Hauz Khas Roast - Staff)
--   owner-b@demo.regulars.local  / DemoPass123!  ([DEMO] Khan Market Brew - Owner)
--   admin@demo.regulars.local    / DemoPass123!  ([DEMO] Super Admin)
-- =============================================================================

do $$
declare
  v_cafe_a uuid := '11111111-1111-4111-8111-111111111101';
  v_cafe_b uuid := '22222222-2222-4222-8222-222222222202';

  v_owner_a uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
  v_staff_a uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
  v_owner_b uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  v_admin   uuid := '99999999-9999-4999-8999-999999999999';

  v_cust_a1 uuid := 'c1111111-1111-4111-8111-111111111101';
  v_cust_a2 uuid := 'c1111111-1111-4111-8111-111111111102';
  v_cust_a3 uuid := 'c1111111-1111-4111-8111-111111111103';
  v_cust_b1 uuid := 'c2222222-2222-4222-8222-222222222201';
  v_cust_b2 uuid := 'c2222222-2222-4222-8222-222222222202';
begin
  -- Demo auth users (idempotent)
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  values
    (v_owner_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'owner-a@demo.regulars.local', crypt('DemoPass123!', gen_salt('bf')),
     now(), '{"provider":"email","providers":["email"]}', '{"name":"[DEMO] Owner A"}', now(), now()),
    (v_staff_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'staff-a@demo.regulars.local', crypt('DemoPass123!', gen_salt('bf')),
     now(), '{"provider":"email","providers":["email"]}', '{"name":"[DEMO] Staff A"}', now(), now()),
    (v_owner_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'owner-b@demo.regulars.local', crypt('DemoPass123!', gen_salt('bf')),
     now(), '{"provider":"email","providers":["email"]}', '{"name":"[DEMO] Owner B"}', now(), now()),
    (v_admin, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'admin@demo.regulars.local', crypt('DemoPass123!', gen_salt('bf')),
     now(), '{"provider":"email","providers":["email"]}', '{"name":"[DEMO] Super Admin"}', now(), now())
  on conflict (id) do nothing;

  -- Two demo Delhi cafes
  insert into public.cafes (id, name, slug, address, status, plan, trial_ends_at, renews_at)
  values
    (v_cafe_a, '[DEMO] Hauz Khas Roast', 'demo-hauz-khas-roast',
     '12A Hauz Khas Village, New Delhi', 'active', 'standard', null, now() + interval '25 days'),
    (v_cafe_b, '[DEMO] Khan Market Brew', 'demo-khan-market-brew',
     '44 Middle Lane, Khan Market, New Delhi', 'trial', 'starter', now() + interval '10 days', null)
  on conflict (id) do nothing;

  -- Platform admin
  insert into public.platform_admins (user_id)
  values (v_admin)
  on conflict (user_id) do nothing;

  -- Memberships
  insert into public.memberships (user_id, cafe_id, role)
  values
    (v_owner_a, v_cafe_a, 'owner'),
    (v_staff_a, v_cafe_a, 'staff'),
    (v_owner_b, v_cafe_b, 'owner')
  on conflict (user_id, cafe_id) do nothing;

  -- Customers for Cafe A
  insert into public.customers (id, cafe_id, name, phone, birth_day, birth_month, tags, notes)
  values
    (v_cust_a1, v_cafe_a, '[DEMO] Ananya Sharma', '+919810000101', 24, 12, array['oat-milk'], 'Prefers iced americano'),
    (v_cust_a2, v_cafe_a, '[DEMO] Rohan Verma',   '+919810000102', 14, 5,  array['morning'], ''),
    (v_cust_a3, v_cafe_a, '[DEMO] Meera Kapoor',  '+919810000103', null, null, '{}', '')
  on conflict (id) do nothing;

  -- Customers for Cafe B
  insert into public.customers (id, cafe_id, name, phone, birth_day, birth_month, tags, notes)
  values
    (v_cust_b1, v_cafe_b, '[DEMO] Kabir Malhotra', '+919820000201', 22, 12, array['espresso'], ''),
    (v_cust_b2, v_cafe_b, '[DEMO] Diya Nair',      '+919820000202', null, null, '{}', '')
  on conflict (id) do nothing;

  -- Initial consent rows
  insert into public.consents (cafe_id, customer_id, marketing_opt_in, source, recorded_by, recorded_at)
  values
    (v_cafe_a, v_cust_a1, true,  'public_qr',   null,      now() - interval '20 days'),
    (v_cafe_a, v_cust_a2, true,  'staff_entry', v_staff_a, now() - interval '15 days'),
    (v_cafe_a, v_cust_a3, false, 'public_qr',   null,      now() - interval '40 days'),
    (v_cafe_b, v_cust_b1, true,  'public_qr',   null,      now() - interval '12 days'),
    (v_cafe_b, v_cust_b2, false, 'staff_entry', v_owner_b, now() - interval '5 days')
  on conflict do nothing;

  -- Sample visits (one per IST day)
  insert into public.visits (cafe_id, customer_id, visited_at, bill_amount_inr, logged_by)
  values
    (v_cafe_a, v_cust_a1, now() - interval '10 days', 380, v_staff_a),
    (v_cafe_a, v_cust_a1, now() - interval '6 days',  420, v_staff_a),
    (v_cafe_a, v_cust_a1, now() - interval '2 days',  350, v_owner_a),
    (v_cafe_a, v_cust_a2, now() - interval '4 days',  290, v_staff_a),
    (v_cafe_a, v_cust_a3, now() - interval '38 days', 510, v_owner_a),
    (v_cafe_b, v_cust_b1, now() - interval '3 days',  460, v_owner_b)
  on conflict do nothing;
end;
$$;
