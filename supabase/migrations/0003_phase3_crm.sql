-- =============================================================================
-- Regulars — Phase 3: CRM Segments, Customer Profile & Owner Dashboard (IST)
-- Security:
--   - list_customers_segmented(): active/trial cafe members only, scoped strictly
--     to the caller's server-resolved cafe_id (never trusts client cafe_id).
--   - get_cafe_dashboard(): OWNER ONLY (staff, super admin, anon, and other cafes
--     are blocked).
-- =============================================================================

-- Check whether a (birth_day, birth_month) falls in [p_today_ist, p_today_ist + p_days]
-- Handles Dec->Jan year wraparound and Feb 29 in non-leap years (treated as Feb 28).
create or replace function public.is_birthday_in_next_days(
  p_birth_day smallint,
  p_birth_month smallint,
  p_today_ist date default public.to_ist_date(now()),
  p_days integer default 7
)
returns boolean
language plpgsql
immutable
as $$
declare
  v_year integer;
  v_candidate date;
  v_day smallint;
begin
  if p_birth_day is null or p_birth_month is null then
    return false;
  end if;

  for v_year in extract(year from p_today_ist)::integer .. (extract(year from p_today_ist)::integer + 1) loop
    v_day := p_birth_day;
    -- Map Feb 29 to Feb 28 in non-leap years so make_date never throws
    if p_birth_month = 2 and p_birth_day = 29 then
      if not ((v_year % 4 = 0 and v_year % 100 <> 0) or (v_year % 400 = 0)) then
        v_day := 28;
      end if;
    end if;

    v_candidate := make_date(v_year, p_birth_month, v_day);
    if v_candidate >= p_today_ist and v_candidate <= (p_today_ist + p_days) then
      return true;
    end if;
  end loop;

  return false;
end;
$$;

-- 1. Member-only segmented customer list (strictly scoped to caller's active/trial cafe)
create or replace function public.list_customers_segmented(
  p_segment text default 'all',
  p_search text default ''
)
returns table (
  id uuid,
  cafe_id uuid,
  name text,
  phone text,
  birth_day smallint,
  birth_month smallint,
  tags text[],
  notes text,
  created_at timestamptz,
  updated_at timestamptz,
  total_visits integer,
  available_visits integer,
  visits_30d integer,
  last_visit_at timestamptz,
  redeemed_count integer,
  latest_marketing_opt_in boolean,
  is_new boolean,
  is_regular boolean,
  is_lapsed boolean,
  is_birthday_soon boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_cafe_id uuid;
  v_today_ist date := public.to_ist_date(now());
  v_window_start_ist date := public.to_ist_date(now()) - 29;
  v_segment text := lower(trim(coalesce(p_segment, 'all')));
  v_search text := trim(coalesce(p_search, ''));
  v_digits text := regexp_replace(v_search, '\D', '', 'g');
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if v_segment not in ('all', 'new', 'regular', 'lapsed', 'birthday') then
    raise exception 'Invalid segment filter.' using errcode = '22023';
  end if;

  select m.cafe_id into v_cafe_id
  from public.memberships m
  join public.cafes c on c.id = m.cafe_id
  where m.user_id = v_user_id
    and c.status in ('trial', 'active')
  limit 1;

  if v_cafe_id is null then
    raise exception 'Active cafe membership required.' using errcode = '42501';
  end if;

  return query
  with base as (
    select
      c.*,
      coalesce((
        select count(*)::integer
        from public.visits v
        where v.cafe_id = v_cafe_id
          and v.customer_id = c.id
          and v.voided_at is null
      ), 0) as total_visits,
      coalesce((
        select count(*)::integer
        from public.visits v
        where v.cafe_id = v_cafe_id
          and v.customer_id = c.id
          and v.voided_at is null
          and not exists (
            select 1 from public.redemption_visits rv where rv.visit_id = v.id
          )
      ), 0) as available_visits,
      coalesce((
        select count(*)::integer
        from public.visits v
        where v.cafe_id = v_cafe_id
          and v.customer_id = c.id
          and v.voided_at is null
          and v.visit_date_ist >= v_window_start_ist
      ), 0) as visits_30d,
      (
        select max(v.visited_at)
        from public.visits v
        where v.cafe_id = v_cafe_id
          and v.customer_id = c.id
          and v.voided_at is null
      ) as last_visit_at,
      coalesce((
        select count(*)::integer
        from public.redemptions r
        where r.cafe_id = v_cafe_id
          and r.customer_id = c.id
      ), 0) as redeemed_count,
      coalesce((
        select cn.marketing_opt_in
        from public.consents cn
        where cn.cafe_id = v_cafe_id
          and cn.customer_id = c.id
        order by cn.recorded_at desc, cn.id desc
        limit 1
      ), false) as latest_marketing_opt_in,
      (c.created_at >= now() - interval '30 days') as is_new,
      public.is_birthday_in_next_days(c.birth_day, c.birth_month, v_today_ist, 7) as is_birthday_soon
    from public.customers c
    where c.cafe_id = v_cafe_id
      and (
        v_search = ''
        or (length(v_digits) >= 2 and c.phone ilike '%' || v_digits || '%')
        or c.name ilike '%' || v_search || '%'
      )
  )
  select
    b.id,
    b.cafe_id,
    b.name,
    b.phone,
    b.birth_day,
    b.birth_month,
    b.tags,
    b.notes,
    b.created_at,
    b.updated_at,
    b.total_visits,
    b.available_visits,
    b.visits_30d,
    b.last_visit_at,
    b.redeemed_count,
    b.latest_marketing_opt_in,
    b.is_new,
    (b.visits_30d >= 4) as is_regular,
    (b.visits_30d = 0) as is_lapsed,
    b.is_birthday_soon
  from base b
  where case v_segment
    when 'new' then b.is_new
    when 'regular' then b.visits_30d >= 4
    when 'lapsed' then b.visits_30d = 0
    when 'birthday' then b.is_birthday_soon
    else true
  end
  order by b.last_visit_at desc nulls last, b.created_at desc
  limit 200;
end;
$$;

-- 2. Owner-only dashboard analytics (Asia/Kolkata day & hour buckets)
create or replace function public.get_cafe_dashboard(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_cafe_id uuid;
  v_days integer := greatest(7, least(coalesce(p_days, 30), 365));
  v_today_ist date := public.to_ist_date(now());
  v_start_ist date := public.to_ist_date(now()) - (v_days - 1);
  v_total_customers integer;
  v_new_customers integer;
  v_active_visitors integer;
  v_returning_customers integer;
  v_repeat_rate numeric(5, 1);
  v_total_visits integer;
  v_rewards_redeemed integer;
  v_busiest_days jsonb;
  v_busiest_hours jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select m.cafe_id into v_cafe_id
  from public.memberships m
  join public.cafes c on c.id = m.cafe_id
  where m.user_id = v_user_id
    and m.role = 'owner'
    and c.status in ('trial', 'active')
  limit 1;

  if v_cafe_id is null then
    raise exception 'Owner permission required to view analytics.' using errcode = '42501';
  end if;

  select count(*)::integer into v_total_customers
  from public.customers
  where cafe_id = v_cafe_id;

  select count(*)::integer into v_new_customers
  from public.customers
  where cafe_id = v_cafe_id
    and public.to_ist_date(created_at) >= v_start_ist;

  select count(*)::integer into v_total_visits
  from public.visits
  where cafe_id = v_cafe_id
    and voided_at is null
    and visit_date_ist >= v_start_ist
    and visit_date_ist <= v_today_ist;

  select count(*)::integer into v_rewards_redeemed
  from public.redemptions
  where cafe_id = v_cafe_id
    and public.to_ist_date(redeemed_at) >= v_start_ist;

  -- Active visitors in window, and how many of them are returning (2+ lifetime visits)
  with window_visitors as (
    select distinct v.customer_id
    from public.visits v
    where v.cafe_id = v_cafe_id
      and v.voided_at is null
      and v.visit_date_ist >= v_start_ist
      and v.visit_date_ist <= v_today_ist
  ),
  with_lifetime as (
    select
      wv.customer_id,
      (
        select count(*)
        from public.visits v2
        where v2.cafe_id = v_cafe_id
          and v2.customer_id = wv.customer_id
          and v2.voided_at is null
      ) as lifetime_visits
    from window_visitors wv
  )
  select
    count(*)::integer,
    count(*) filter (where lifetime_visits >= 2)::integer
  into v_active_visitors, v_returning_customers
  from with_lifetime;

  v_repeat_rate := case
    when v_active_visitors = 0 then 0
    else round((v_returning_customers::numeric / v_active_visitors::numeric) * 100, 1)
  end;

  -- Busiest days of week in IST (0 = Sun .. 6 = Sat)
  select jsonb_agg(
    jsonb_build_object(
      'dow', d.dow,
      'label', d.label,
      'count', coalesce(counts.cnt, 0)
    )
    order by d.sort_order
  )
  into v_busiest_days
  from (
    values
      (1, 'Mon', 1),
      (2, 'Tue', 2),
      (3, 'Wed', 3),
      (4, 'Thu', 4),
      (5, 'Fri', 5),
      (6, 'Sat', 6),
      (0, 'Sun', 7)
  ) as d(dow, label, sort_order)
  left join (
    select extract(dow from (v.visited_at at time zone 'Asia/Kolkata'))::integer as dow,
           count(*)::integer as cnt
    from public.visits v
    where v.cafe_id = v_cafe_id
      and v.voided_at is null
      and v.visit_date_ist >= v_start_ist
      and v.visit_date_ist <= v_today_ist
    group by 1
  ) counts on counts.dow = d.dow;

  -- Busiest hours of day in IST (0..23)
  select jsonb_agg(
    jsonb_build_object(
      'hour', h.hour,
      'label', to_char(make_time(h.hour, 0, 0), 'FMHH12 AM'),
      'count', coalesce(counts.cnt, 0)
    )
    order by h.hour
  )
  into v_busiest_hours
  from generate_series(0, 23) as h(hour)
  left join (
    select extract(hour from (v.visited_at at time zone 'Asia/Kolkata'))::integer as hour,
           count(*)::integer as cnt
    from public.visits v
    where v.cafe_id = v_cafe_id
      and v.voided_at is null
      and v.visit_date_ist >= v_start_ist
      and v.visit_date_ist <= v_today_ist
    group by 1
  ) counts on counts.hour = h.hour;

  return jsonb_build_object(
    'days', v_days,
    'total_customers', v_total_customers,
    'new_customers', v_new_customers,
    'active_visitors', v_active_visitors,
    'returning_customers', v_returning_customers,
    'repeat_rate_pct', v_repeat_rate,
    'total_visits', v_total_visits,
    'rewards_redeemed', v_rewards_redeemed,
    'busiest_days', v_busiest_days,
    'busiest_hours', v_busiest_hours
  );
end;
$$;

-- Restrict RPC execution permissions
revoke all on function public.list_customers_segmented(text, text) from public, anon;
grant execute on function public.list_customers_segmented(text, text) to authenticated;

revoke all on function public.get_cafe_dashboard(integer) from public, anon;
grant execute on function public.get_cafe_dashboard(integer) to authenticated;
