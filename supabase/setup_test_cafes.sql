-- =============================================================================
-- Regulars — One-Shot SQL Script: Create 2 Test Cafes & Link Their Owners
--
-- Before running: create two users in Supabase Dashboard ->
--   Authentication -> Users -> Add user (Auto Confirm User checked).
-- Replace the two email strings below, then paste & Run this in SQL Editor.
-- =============================================================================

do $$
declare
  v_owner_a_email text := 'owner-a@test.local';
  v_owner_b_email text := 'owner-b@test.local';

  v_owner_a uuid;
  v_owner_b uuid;
  v_cafe_a  uuid;
  v_cafe_b  uuid;
begin
  select id into v_owner_a from auth.users where lower(email) = lower(v_owner_a_email);
  if v_owner_a is null then
    raise exception 'Create auth user % first in Authentication -> Users', v_owner_a_email;
  end if;

  select id into v_owner_b from auth.users where lower(email) = lower(v_owner_b_email);
  if v_owner_b is null then
    raise exception 'Create auth user % first in Authentication -> Users', v_owner_b_email;
  end if;

  insert into public.cafes (name, slug, address, status, plan, trial_ends_at, renews_at)
  values (
    'Test Cafe A - Hauz Khas',
    'test-hauz-khas-roast',
    '12A Hauz Khas Village, New Delhi',
    'active',
    'standard',
    null,
    now() + interval '30 days'
  )
  on conflict (slug) do update set name = excluded.name
  returning id into v_cafe_a;

  insert into public.cafes (name, slug, address, status, plan, trial_ends_at, renews_at)
  values (
    'Test Cafe B - Khan Market',
    'test-khan-market-brew',
    '44 Middle Lane, Khan Market, New Delhi',
    'trial',
    'starter',
    now() + interval '14 days',
    null
  )
  on conflict (slug) do update set name = excluded.name
  returning id into v_cafe_b;

  insert into public.memberships (user_id, cafe_id, role)
  values
    (v_owner_a, v_cafe_a, 'owner'),
    (v_owner_b, v_cafe_b, 'owner')
  on conflict (user_id, cafe_id) do nothing;
end;
$$;

select c.name, c.slug, c.status, c.plan, u.email, m.role
from public.memberships m
join public.cafes c on c.id = m.cafe_id
join auth.users u on u.id = m.user_id
where c.slug in ('test-hauz-khas-roast', 'test-khan-market-brew')
order by c.slug, m.role;
