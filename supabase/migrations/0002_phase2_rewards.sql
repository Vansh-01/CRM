-- =============================================================================
-- Regulars — Phase 2: Rewards, Atomic Redemptions & Owner Visit Voiding
-- Key guarantee:
--   Each redemption consumes exact visit IDs in `redemption_visits`, where
--   `visit_id` is the PRIMARY KEY. Changing a reward rule (e.g. 6 -> 4 visits)
--   can NEVER let already-redeemed visits earn again.
-- =============================================================================

-- Composite unique key on visits so redemption_visits can enforce tenant match via FK
alter table public.visits
  add constraint visits_id_cafe_id_key unique (id, cafe_id);

-- 1. Reward rules (one active rule per cafe at a time)
create table public.reward_rules (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null references public.cafes(id) on delete cascade,
  visits_required integer not null check (visits_required between 1 and 100),
  reward_text text not null check (char_length(trim(reward_text)) between 2 and 160),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, cafe_id)
);

create unique index reward_rules_one_active_per_cafe_idx
  on public.reward_rules (cafe_id)
  where active = true;

create index reward_rules_cafe_idx on public.reward_rules (cafe_id);

create trigger reward_rules_set_updated_at
  before update on public.reward_rules
  for each row execute function public.set_updated_at();

-- 2. Redemptions (immutable record of every unlocked reward redeemed)
create table public.redemptions (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null,
  customer_id uuid not null,
  rule_id uuid not null,
  reward_text_snapshot text not null,
  visits_consumed integer not null check (visits_consumed >= 1),
  milestone_number integer not null check (milestone_number >= 1),
  redeemed_by uuid references auth.users(id) on delete set null,
  redeemed_at timestamptz not null default now(),
  unique (id, cafe_id),
  unique (cafe_id, customer_id, milestone_number),
  foreign key (customer_id, cafe_id) references public.customers(id, cafe_id) on delete cascade,
  foreign key (rule_id, cafe_id) references public.reward_rules(id, cafe_id)
);

create index redemptions_customer_idx
  on public.redemptions (cafe_id, customer_id, redeemed_at desc);

-- 3. Redemption-to-visit ledger (PRIMARY KEY visit_id guarantees each visit earns at most once)
create table public.redemption_visits (
  visit_id uuid primary key,
  redemption_id uuid not null,
  cafe_id uuid not null,
  foreign key (visit_id, cafe_id) references public.visits(id, cafe_id) on delete cascade,
  foreign key (redemption_id, cafe_id) references public.redemptions(id, cafe_id) on delete cascade
);

create index redemption_visits_redemption_idx on public.redemption_visits (redemption_id);

-- =============================================================================
-- ROW LEVEL SECURITY (default deny)
-- =============================================================================

alter table public.reward_rules enable row level security;
alter table public.redemptions enable row level security;
alter table public.redemption_visits enable row level security;

-- reward_rules: members read own cafe rules; mutations go through set_reward_rule() RPC
create policy reward_rules_select_member on public.reward_rules
  for select to authenticated
  using (public.is_cafe_member(cafe_id));

-- redemptions: members read own cafe redemptions; NO super admin PII; inserts ONLY via redeem_reward() RPC
create policy redemptions_select_member on public.redemptions
  for select to authenticated
  using (public.is_cafe_member(cafe_id));

-- redemption_visits: members read own cafe ledger; inserts ONLY via redeem_reward() RPC
create policy redemption_visits_select_member on public.redemption_visits
  for select to authenticated
  using (public.is_cafe_member(cafe_id));

-- =============================================================================
-- SERVER-SIDE RPCS (SECURITY DEFINER)
-- =============================================================================

-- 1. Owner-only: set or replace the cafe's active reward rule.
-- Deactivates previous active rule (history preserved). Already-consumed visits
-- stay locked in `redemption_visits` and can never earn again under the new rule.
create or replace function public.set_reward_rule(
  p_visits_required integer,
  p_reward_text text
)
returns public.reward_rules
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_cafe_id uuid;
  v_rule public.reward_rules;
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
    raise exception 'Owner permission required.' using errcode = '42501';
  end if;

  if p_visits_required is null or p_visits_required < 1 or p_visits_required > 100 then
    raise exception 'Visits required must be between 1 and 100.' using errcode = '22023';
  end if;

  if char_length(trim(coalesce(p_reward_text, ''))) < 2 then
    raise exception 'Reward description must be at least 2 characters.' using errcode = '22023';
  end if;

  update public.reward_rules
  set active = false
  where cafe_id = v_cafe_id and active = true;

  insert into public.reward_rules (cafe_id, visits_required, reward_text, active)
  values (v_cafe_id, p_visits_required, trim(p_reward_text), true)
  returning * into v_rule;

  return v_rule;
end;
$$;

-- 2. Member-only: atomically redeem ONE unlocked reward for a customer.
-- Locks the customer row `FOR UPDATE`, selects the oldest `visits_required`
-- unconsumed non-voided visits, and permanently marks them consumed in
-- `redemption_visits`. Concurrent double-taps cannot redeem twice.
create or replace function public.redeem_reward(
  p_customer_id uuid,
  p_rule_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_cafe_id uuid;
  v_rule public.reward_rules;
  v_visit_ids uuid[];
  v_available integer;
  v_next_milestone integer;
  v_redemption public.redemptions;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  -- Lock customer row first to serialize concurrent redemption attempts
  select c.cafe_id into v_cafe_id
  from public.customers c
  where c.id = p_customer_id
  for update;

  if v_cafe_id is null or not public.is_cafe_member(v_cafe_id) then
    raise exception 'Customer not found or access denied.' using errcode = '42501';
  end if;

  select * into v_rule
  from public.reward_rules
  where id = p_rule_id
    and cafe_id = v_cafe_id
    and active = true;

  if not found then
    raise exception 'Active reward rule not found. Refresh and try again.' using errcode = '22023';
  end if;

  -- Select oldest unconsumed, non-voided visits for this customer
  select array_agg(v.id order by v.visited_at asc, v.id asc)
  into v_visit_ids
  from (
    select v_inner.id, v_inner.visited_at
    from public.visits v_inner
    where v_inner.cafe_id = v_cafe_id
      and v_inner.customer_id = p_customer_id
      and v_inner.voided_at is null
      and not exists (
        select 1
        from public.redemption_visits rv
        where rv.visit_id = v_inner.id
      )
    order by v_inner.visited_at asc, v_inner.id asc
    limit v_rule.visits_required
  ) v;

  v_available := coalesce(array_length(v_visit_ids, 1), 0);

  if v_available < v_rule.visits_required then
    return jsonb_build_object(
      'status', 'insufficient_visits',
      'available_visits', v_available,
      'visits_required', v_rule.visits_required
    );
  end if;

  select coalesce(max(r.milestone_number), 0) + 1
  into v_next_milestone
  from public.redemptions r
  where r.cafe_id = v_cafe_id
    and r.customer_id = p_customer_id;

  insert into public.redemptions (
    cafe_id,
    customer_id,
    rule_id,
    reward_text_snapshot,
    visits_consumed,
    milestone_number,
    redeemed_by
  )
  values (
    v_cafe_id,
    p_customer_id,
    v_rule.id,
    v_rule.reward_text,
    v_rule.visits_required,
    v_next_milestone,
    v_user_id
  )
  returning * into v_redemption;

  insert into public.redemption_visits (visit_id, redemption_id, cafe_id)
  select unnest(v_visit_ids), v_redemption.id, v_cafe_id;

  return jsonb_build_object(
    'status', 'redeemed',
    'redemption', to_jsonb(v_redemption)
  );
end;
$$;

-- 3. Owner-only: void a mistaken visit (row is kept with audit fields).
-- Refuses voiding a visit that was already consumed by a redeemed reward.
create or replace function public.void_visit(
  p_visit_id uuid,
  p_reason text default ''
)
returns public.visits
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_visit public.visits;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select * into v_visit
  from public.visits
  where id = p_visit_id
  for update;

  if not found or not public.is_cafe_owner(v_visit.cafe_id) then
    raise exception 'Owner permission required to void a visit.' using errcode = '42501';
  end if;

  if v_visit.voided_at is not null then
    raise exception 'This visit is already voided.' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.redemption_visits rv where rv.visit_id = v_visit.id
  ) then
    raise exception 'Cannot void a visit that was already redeemed for a reward.' using errcode = '22023';
  end if;

  update public.visits
  set
    voided_at = now(),
    voided_by = v_user_id,
    void_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = p_visit_id
  returning * into v_visit;

  return v_visit;
end;
$$;

-- 4. Member-only: bulk visit & reward progress stats for the check-in screen.
-- Uses `redemption_visits` so unredeemed visits reflect the exact balance remaining
-- after prior redemptions (even across reward rule changes).
create or replace function public.get_customer_reward_stats(p_customer_ids uuid[])
returns table (
  customer_id uuid,
  total_visits integer,
  available_visits integer,
  redeemed_count integer,
  today_visited_at timestamptz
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
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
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
  select
    c.id as customer_id,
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
      from public.redemptions r
      where r.cafe_id = v_cafe_id
        and r.customer_id = c.id
    ), 0) as redeemed_count,
    (
      select v.visited_at
      from public.visits v
      where v.cafe_id = v_cafe_id
        and v.customer_id = c.id
        and v.voided_at is null
        and v.visit_date_ist = v_today_ist
      limit 1
    ) as today_visited_at
  from public.customers c
  where c.cafe_id = v_cafe_id
    and c.id = any(p_customer_ids);
end;
$$;

-- Restrict RPC permissions
revoke all on function public.set_reward_rule(integer, text) from public, anon;
grant execute on function public.set_reward_rule(integer, text) to authenticated;

revoke all on function public.redeem_reward(uuid, uuid) from public, anon;
grant execute on function public.redeem_reward(uuid, uuid) to authenticated;

revoke all on function public.void_visit(uuid, text) from public, anon;
grant execute on function public.void_visit(uuid, text) to authenticated;

revoke all on function public.get_customer_reward_stats(uuid[]) from public, anon;
grant execute on function public.get_customer_reward_stats(uuid[]) to authenticated;
