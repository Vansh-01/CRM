-- =============================================================================
-- Regulars — Phase 1: Core Schema, Security Helpers, RLS & Core RPCs
-- Multi-tenant loyalty CRM for Delhi cafes (INR, Asia/Kolkata time)
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- Utility: updated_at trigger
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Utility: validate optional birthday day/month pair (allows Feb 29)
-- -----------------------------------------------------------------------------
create or replace function public.is_valid_birthday_pair(p_day smallint, p_month smallint)
returns boolean
language plpgsql
immutable
as $$
declare
  v_max_day smallint;
begin
  if p_day is null and p_month is null then
    return true;
  end if;

  if p_day is null or p_month is null then
    return false;
  end if;

  if p_month < 1 or p_month > 12 or p_day < 1 then
    return false;
  end if;

  v_max_day := case p_month
    when 2 then 29
    when 4 then 30
    when 6 then 30
    when 9 then 30
    when 11 then 30
    else 31
  end;

  return p_day <= v_max_day;
end;
$$;

-- -----------------------------------------------------------------------------
-- Utility: compute IST calendar date for a timestamp
-- -----------------------------------------------------------------------------
create or replace function public.to_ist_date(p_ts timestamptz)
returns date
language sql
immutable
as $$
  select (p_ts at time zone 'Asia/Kolkata')::date;
$$;

-- =============================================================================
-- TABLES
-- =============================================================================

-- 1. Cafes (tenants)
create table public.cafes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and char_length(slug) between 2 and 80),
  logo_url text check (logo_url is null or logo_url ~ '^https://'),
  address text not null default '' check (char_length(address) <= 300),
  status text not null default 'trial' check (status in ('trial', 'active', 'suspended')),
  plan text not null default 'standard' check (plan in ('starter', 'standard')),
  trial_ends_at timestamptz default (now() + interval '14 days'),
  renews_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger cafes_set_updated_at
  before update on public.cafes
  for each row execute function public.set_updated_at();

-- 2. Platform admins (separate from cafe memberships; zero client writes)
create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- 3. Cafe memberships (users cannot edit their own role)
create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  cafe_id uuid not null references public.cafes(id) on delete cascade,
  role text not null check (role in ('owner', 'staff')),
  created_at timestamptz not null default now(),
  unique (user_id, cafe_id)
);

create index memberships_user_id_idx on public.memberships (user_id);
create index memberships_cafe_id_idx on public.memberships (cafe_id);

-- 4. Pending staff invites (created only via owner-verified Edge Function)
create table public.staff_invites (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null references public.cafes(id) on delete cascade,
  email text not null check (position('@' in email) > 1),
  role text not null default 'staff' check (role in ('owner', 'staff')),
  invited_by uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index staff_invites_pending_unique_idx
  on public.staff_invites (cafe_id, lower(email))
  where accepted_at is null;

-- 5. Customers (phone unique per cafe; composite unique (id, cafe_id) for FK tenant safety)
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null references public.cafes(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  phone text not null check (phone ~ '^\+91[6-9][0-9]{9}$'),
  birth_day smallint,
  birth_month smallint,
  tags text[] not null default '{}',
  notes text not null default '' check (char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cafe_id, phone),
  unique (id, cafe_id),
  check (public.is_valid_birthday_pair(birth_day, birth_month))
);

create index customers_cafe_id_idx on public.customers (cafe_id);
create index customers_cafe_created_idx on public.customers (cafe_id, created_at desc);

create trigger customers_set_updated_at
  before update on public.customers
  for each row execute function public.set_updated_at();

-- 6. Consents (append-only history; composite FK prevents cross-cafe linkage)
create table public.consents (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null,
  customer_id uuid not null,
  marketing_opt_in boolean not null,
  source text not null check (source in ('public_qr', 'staff_entry', 'owner_opt_out', 'owner_update')),
  recorded_by uuid references auth.users(id) on delete set null,
  recorded_at timestamptz not null default now(),
  foreign key (customer_id, cafe_id) references public.customers(id, cafe_id) on delete cascade
);

create index consents_customer_recorded_idx
  on public.consents (cafe_id, customer_id, recorded_at desc);

-- 7. Visits (one non-voided counted visit per customer per IST calendar day)
create table public.visits (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null,
  customer_id uuid not null,
  visited_at timestamptz not null default now(),
  visit_date_ist date not null,
  bill_amount_inr numeric(10, 2) check (bill_amount_inr is null or bill_amount_inr >= 0),
  logged_by uuid references auth.users(id) on delete set null,
  voided_at timestamptz,
  voided_by uuid references auth.users(id) on delete set null,
  void_reason text check (void_reason is null or char_length(void_reason) <= 300),
  foreign key (customer_id, cafe_id) references public.customers(id, cafe_id) on delete cascade
);

-- Always compute visit_date_ist in Postgres so the browser cannot spoof dates
create or replace function public.set_visit_date_ist()
returns trigger
language plpgsql
as $$
begin
  if new.visited_at is null then
    new.visited_at := now();
  end if;
  new.visit_date_ist := public.to_ist_date(new.visited_at);
  return new;
end;
$$;

create trigger visits_set_ist_date
  before insert or update of visited_at on public.visits
  for each row execute function public.set_visit_date_ist();

-- Partial unique index: at most ONE active (non-voided) visit per customer per IST day.
-- Voided rows are excluded so an owner can void a mistaken visit and allow a valid re-log.
create unique index visits_one_active_per_ist_day_idx
  on public.visits (cafe_id, customer_id, visit_date_ist)
  where voided_at is null;

create index visits_cafe_date_idx
  on public.visits (cafe_id, visit_date_ist desc)
  where voided_at is null;

-- 8. Rate limiting table for public QR signup Edge Function (service_role only)
create table public.signup_rate_limits (
  bucket_key text primary key,
  window_start timestamptz not null default now(),
  request_count integer not null default 1 check (request_count >= 1)
);

-- =============================================================================
-- SECURITY HELPER FUNCTIONS
-- =============================================================================

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.platform_admins pa
    where pa.user_id = auth.uid()
  );
$$;

-- Checks membership regardless of suspension (ONLY used on cafes SELECT so
-- suspended members see a clean "Account suspended" screen).
create or replace function public.has_any_membership(p_cafe_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.memberships m
    where m.user_id = auth.uid()
      and m.cafe_id = p_cafe_id
  );
$$;

-- Active/trial member check — suspended cafes immediately lose access to all data
create or replace function public.is_cafe_member(p_cafe_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.memberships m
    join public.cafes c on c.id = m.cafe_id
    where m.user_id = auth.uid()
      and m.cafe_id = p_cafe_id
      and c.status in ('trial', 'active')
  );
$$;

-- Active/trial owner check
create or replace function public.is_cafe_owner(p_cafe_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.memberships m
    join public.cafes c on c.id = m.cafe_id
    where m.user_id = auth.uid()
      and m.cafe_id = p_cafe_id
      and m.role = 'owner'
      and c.status in ('trial', 'active')
  );
$$;

-- Trigger guard: cafe owners cannot change their own billing/subscription/status fields
create or replace function public.protect_cafe_billing_fields()
returns trigger
language plpgsql
as $$
begin
  if current_setting('role', true) = 'service_role' then
    return new;
  end if;

  if not public.is_platform_admin() then
    if new.status is distinct from old.status
      or new.plan is distinct from old.plan
      or new.trial_ends_at is distinct from old.trial_ends_at
      or new.renews_at is distinct from old.renews_at
    then
      raise exception 'Only a platform admin can change cafe status, plan, trial, or renewal dates.'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create trigger cafes_protect_billing_fields
  before update on public.cafes
  for each row execute function public.protect_cafe_billing_fields();

-- =============================================================================
-- ROW LEVEL SECURITY (default deny on EVERY table)
-- =============================================================================

alter table public.cafes enable row level security;
alter table public.platform_admins enable row level security;
alter table public.memberships enable row level security;
alter table public.staff_invites enable row level security;
alter table public.customers enable row level security;
alter table public.consents enable row level security;
alter table public.visits enable row level security;
alter table public.signup_rate_limits enable row level security;

-- cafes
create policy cafes_select_member_or_admin on public.cafes
  for select to authenticated
  using (public.has_any_membership(id) or public.is_platform_admin());

create policy cafes_update_owner on public.cafes
  for update to authenticated
  using (public.is_cafe_owner(id))
  with check (public.is_cafe_owner(id));

create policy cafes_update_admin on public.cafes
  for update to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

-- platform_admins (read self only; NO client writes)
create policy platform_admins_select_self on public.platform_admins
  for select to authenticated
  using (user_id = auth.uid());

-- memberships (read self, or owner reads own cafe team; NO direct client writes)
create policy memberships_select_self on public.memberships
  for select to authenticated
  using (user_id = auth.uid());

create policy memberships_select_owner_team on public.memberships
  for select to authenticated
  using (public.is_cafe_owner(cafe_id));

-- staff_invites (owner reads/cancels own cafe invites; creation happens via Edge Function)
create policy staff_invites_select_owner on public.staff_invites
  for select to authenticated
  using (public.is_cafe_owner(cafe_id));

create policy staff_invites_delete_owner on public.staff_invites
  for delete to authenticated
  using (public.is_cafe_owner(cafe_id));

-- customers (NO anon, NO super admin PII access, NO suspended access)
create policy customers_select_member on public.customers
  for select to authenticated
  using (public.is_cafe_member(cafe_id));

create policy customers_insert_member on public.customers
  for insert to authenticated
  with check (public.is_cafe_member(cafe_id));

create policy customers_update_owner on public.customers
  for update to authenticated
  using (public.is_cafe_owner(cafe_id))
  with check (public.is_cafe_owner(cafe_id));

create policy customers_delete_owner on public.customers
  for delete to authenticated
  using (public.is_cafe_owner(cafe_id));

-- consents (append-only; NO updates, NO anon, NO super admin)
create policy consents_select_member on public.consents
  for select to authenticated
  using (public.is_cafe_member(cafe_id));

create policy consents_insert_staff_entry on public.consents
  for insert to authenticated
  with check (
    public.is_cafe_member(cafe_id)
    and recorded_by = auth.uid()
    and source = 'staff_entry'
  );

create policy consents_insert_owner_updates on public.consents
  for insert to authenticated
  with check (
    public.is_cafe_owner(cafe_id)
    and recorded_by = auth.uid()
    and source in ('owner_opt_out', 'owner_update')
  );

-- visits (read only for active members; inserts & voids happen ONLY via RPCs)
create policy visits_select_member on public.visits
  for select to authenticated
  using (public.is_cafe_member(cafe_id));

-- signup_rate_limits: ZERO policies (service_role bypasses RLS automatically)

-- =============================================================================
-- SERVER-SIDE RPCS (SECURITY DEFINER)
-- =============================================================================

-- 1. First-time cafe setup (creates cafe on 14-day trial + assigns caller as owner)
create or replace function public.setup_cafe(
  p_name text,
  p_slug text,
  p_address text default ''
)
returns public.cafes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_slug text := lower(trim(p_slug));
  v_cafe public.cafes;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if exists (select 1 from public.memberships where user_id = v_user_id) then
    raise exception 'Account is already assigned to a cafe.' using errcode = '23505';
  end if;

  if char_length(trim(p_name)) < 2 then
    raise exception 'Cafe name must be at least 2 characters.' using errcode = '22023';
  end if;

  if v_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' then
    raise exception 'Slug can only contain lowercase letters, numbers, and hyphens.' using errcode = '22023';
  end if;

  insert into public.cafes (name, slug, address, status, plan, trial_ends_at)
  values (trim(p_name), v_slug, coalesce(trim(p_address), ''), 'trial', 'standard', now() + interval '14 days')
  returning * into v_cafe;

  insert into public.memberships (user_id, cafe_id, role)
  values (v_user_id, v_cafe.id, 'owner');

  return v_cafe;
end;
$$;

-- 2. Accept a pending staff/owner invite matching the signed-in user's verified email
create or replace function public.accept_pending_invite()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_invite public.staff_invites;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select lower(email) into v_email
  from auth.users
  where id = v_user_id;

  if v_email is null then
    return jsonb_build_object('accepted', false);
  end if;

  select * into v_invite
  from public.staff_invites
  where lower(email) = v_email
    and accepted_at is null
    and expires_at > now()
  order by created_at desc
  limit 1
  for update;

  if not found then
    return jsonb_build_object('accepted', false);
  end if;

  insert into public.memberships (user_id, cafe_id, role)
  values (v_user_id, v_invite.cafe_id, v_invite.role)
  on conflict (user_id, cafe_id) do nothing;

  update public.staff_invites
  set accepted_at = now()
  where id = v_invite.id;

  return jsonb_build_object(
    'accepted', true,
    'cafe_id', v_invite.cafe_id,
    'role', v_invite.role
  );
end;
$$;

-- 3. Staff-entered customer creation (atomic customer + initial consent history row)
create or replace function public.add_customer(
  p_name text,
  p_phone text,
  p_birth_day smallint default null,
  p_birth_month smallint default null,
  p_marketing_opt_in boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_cafe_id uuid;
  v_existing public.customers;
  v_customer public.customers;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  -- Derive cafe_id from server-side membership (never trust browser cafe_id)
  select m.cafe_id into v_cafe_id
  from public.memberships m
  join public.cafes c on c.id = m.cafe_id
  where m.user_id = v_user_id
    and c.status in ('trial', 'active')
  limit 1;

  if v_cafe_id is null then
    raise exception 'No active cafe membership found.' using errcode = '42501';
  end if;

  select * into v_existing
  from public.customers
  where cafe_id = v_cafe_id and phone = p_phone;

  if found then
    return jsonb_build_object(
      'status', 'exists',
      'customer', to_jsonb(v_existing)
    );
  end if;

  insert into public.customers (cafe_id, name, phone, birth_day, birth_month)
  values (v_cafe_id, trim(p_name), p_phone, p_birth_day, p_birth_month)
  returning * into v_customer;

  insert into public.consents (cafe_id, customer_id, marketing_opt_in, source, recorded_by)
  values (v_cafe_id, v_customer.id, coalesce(p_marketing_opt_in, false), 'staff_entry', v_user_id);

  return jsonb_build_object(
    'status', 'created',
    'customer', to_jsonb(v_customer)
  );
end;
$$;

-- 4. One-tap visit logging (strictly 1 counted visit per customer per IST day)
create or replace function public.log_visit(
  p_customer_id uuid,
  p_bill_amount_inr numeric default null,
  p_visited_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_cafe_id uuid;
  v_effective_ts timestamptz := coalesce(p_visited_at, now());
  v_ist_date date := public.to_ist_date(v_effective_ts);
  v_visit public.visits;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  -- Verify customer belongs to a cafe where caller is an active/trial member
  select c.cafe_id into v_cafe_id
  from public.customers c
  where c.id = p_customer_id;

  if v_cafe_id is null or not public.is_cafe_member(v_cafe_id) then
    raise exception 'Customer not found or access denied.' using errcode = '42501';
  end if;

  if p_bill_amount_inr is not null and p_bill_amount_inr < 0 then
    raise exception 'Bill amount cannot be negative.' using errcode = '22023';
  end if;

  -- Check if already counted on this IST day
  select * into v_visit
  from public.visits
  where cafe_id = v_cafe_id
    and customer_id = p_customer_id
    and visit_date_ist = v_ist_date
    and voided_at is null;

  if found then
    return jsonb_build_object(
      'status', 'already_counted',
      'visit', to_jsonb(v_visit)
    );
  end if;

  -- Insert; catch race condition on the partial unique index cleanly
  begin
    insert into public.visits (cafe_id, customer_id, visited_at, bill_amount_inr, logged_by)
    values (v_cafe_id, p_customer_id, v_effective_ts, p_bill_amount_inr, v_user_id)
    returning * into v_visit;

    return jsonb_build_object(
      'status', 'logged',
      'visit', to_jsonb(v_visit)
    );
  exception when unique_violation then
    select * into v_visit
    from public.visits
    where cafe_id = v_cafe_id
      and customer_id = p_customer_id
      and visit_date_ist = v_ist_date
      and voided_at is null;

    return jsonb_build_object(
      'status', 'already_counted',
      'visit', to_jsonb(v_visit)
    );
  end;
end;
$$;

-- 5. Owner-only remove staff member (cannot remove self as last owner)
create or replace function public.remove_staff_member(p_membership_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target public.memberships;
begin
  select * into v_target
  from public.memberships
  where id = p_membership_id;

  if not found or not public.is_cafe_owner(v_target.cafe_id) then
    raise exception 'Permission denied.' using errcode = '42501';
  end if;

  if v_target.user_id = auth.uid() then
    raise exception 'Owners cannot remove themselves.' using errcode = '22023';
  end if;

  if v_target.role = 'owner' then
    raise exception 'Cannot remove another owner.' using errcode = '42501';
  end if;

  delete from public.memberships where id = p_membership_id;
end;
$$;

-- 6. Owner-only team list with email (safe projection from auth.users)
create or replace function public.list_cafe_team()
returns table (
  membership_id uuid,
  user_id uuid,
  email text,
  role text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_cafe_id uuid;
begin
  select m.cafe_id into v_cafe_id
  from public.memberships m
  join public.cafes c on c.id = m.cafe_id
  where m.user_id = auth.uid()
    and m.role = 'owner'
    and c.status in ('trial', 'active')
  limit 1;

  if v_cafe_id is null then
    raise exception 'Owner permission required.' using errcode = '42501';
  end if;

  return query
  select m.id, m.user_id, u.email::text, m.role, m.created_at
  from public.memberships m
  join auth.users u on u.id = m.user_id
  where m.cafe_id = v_cafe_id
  order by m.created_at asc;
end;
$$;

-- 7. Rate-limit helper callable ONLY by service_role inside public-signup Edge Function
create or replace function public.check_signup_rate_limit(
  p_bucket_key text,
  p_max_requests integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.signup_rate_limits;
  v_now timestamptz := now();
begin
  insert into public.signup_rate_limits (bucket_key, window_start, request_count)
  values (p_bucket_key, v_now, 1)
  on conflict (bucket_key) do update
    set
      request_count = case
        when public.signup_rate_limits.window_start + make_interval(secs => p_window_seconds) <= v_now
          then 1
        else public.signup_rate_limits.request_count + 1
      end,
      window_start = case
        when public.signup_rate_limits.window_start + make_interval(secs => p_window_seconds) <= v_now
          then v_now
        else public.signup_rate_limits.window_start
      end
  returning * into v_row;

  return v_row.request_count <= p_max_requests;
end;
$$;

-- Restrict sensitive function execution permissions
revoke all on function public.check_signup_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_signup_rate_limit(text, integer, integer) to service_role;

revoke all on function public.setup_cafe(text, text, text) from public, anon;
grant execute on function public.setup_cafe(text, text, text) to authenticated;

revoke all on function public.accept_pending_invite() from public, anon;
grant execute on function public.accept_pending_invite() to authenticated;

revoke all on function public.add_customer(text, text, smallint, smallint, boolean) from public, anon;
grant execute on function public.add_customer(text, text, smallint, smallint, boolean) to authenticated;

revoke all on function public.log_visit(uuid, numeric, timestamptz) from public, anon;
grant execute on function public.log_visit(uuid, numeric, timestamptz) to authenticated;

revoke all on function public.remove_staff_member(uuid) from public, anon;
grant execute on function public.remove_staff_member(uuid) to authenticated;

revoke all on function public.list_cafe_team() from public, anon;
grant execute on function public.list_cafe_team() to authenticated;
