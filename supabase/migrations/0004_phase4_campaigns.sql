-- =============================================================================
-- Regulars — Phase 4: Campaigns (Templates, wa.me Opened Log & Opt-Outs)
-- Security & compliance guarantees:
--   - OWNER ONLY for templates, message logs, opening messages, and opt-outs.
--   - Server verifies the customer's LATEST consent row is opted in before
--     recording an opened message or returning a wa.me link.
--   - Every rendered message is guaranteed to contain opt-out instructions.
--   - Strictly labelled "opened" (no automated sending, no delivery claim).
-- =============================================================================

-- 1. Editable message templates per cafe
create table public.message_templates (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null references public.cafes(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 80),
  body text not null check (char_length(trim(body)) between 5 and 1000),
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index message_templates_cafe_idx on public.message_templates (cafe_id);

create trigger message_templates_set_updated_at
  before update on public.message_templates
  for each row execute function public.set_updated_at();

-- 2. Log of manually opened WhatsApp messages (append-only via RPC)
create table public.message_logs (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null,
  customer_id uuid not null,
  template_id uuid references public.message_templates(id) on delete set null,
  template_name text not null,
  template_body text not null,
  opened_by uuid references auth.users(id) on delete set null,
  opened_at timestamptz not null default now(),
  foreign key (customer_id, cafe_id) references public.customers(id, cafe_id) on delete cascade
);

create index message_logs_cafe_opened_idx
  on public.message_logs (cafe_id, opened_at desc);

create index message_logs_customer_opened_idx
  on public.message_logs (cafe_id, customer_id, opened_at desc);

-- =============================================================================
-- ROW LEVEL SECURITY (default deny — OWNER ONLY)
-- =============================================================================

alter table public.message_templates enable row level security;
alter table public.message_logs enable row level security;

create policy message_templates_select_owner on public.message_templates
  for select to authenticated
  using (public.is_cafe_owner(cafe_id));

create policy message_templates_insert_owner on public.message_templates
  for insert to authenticated
  with check (public.is_cafe_owner(cafe_id) and updated_by = auth.uid());

create policy message_templates_update_owner on public.message_templates
  for update to authenticated
  using (public.is_cafe_owner(cafe_id))
  with check (public.is_cafe_owner(cafe_id) and updated_by = auth.uid());

create policy message_templates_delete_owner on public.message_templates
  for delete to authenticated
  using (public.is_cafe_owner(cafe_id));

-- message_logs: owners read own cafe logs; inserts go ONLY through log_message_opened() RPC
create policy message_logs_select_owner on public.message_logs
  for select to authenticated
  using (public.is_cafe_owner(cafe_id));

-- =============================================================================
-- SERVER-SIDE RPCS (SECURITY DEFINER)
-- =============================================================================

-- 1. Owner-only: record marketing opt-out (appends to consent history)
create or replace function public.record_opt_out(p_customer_id uuid)
returns public.consents
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_cafe_id uuid;
  v_row public.consents;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select c.cafe_id into v_cafe_id
  from public.customers c
  where c.id = p_customer_id;

  if v_cafe_id is null or not public.is_cafe_owner(v_cafe_id) then
    raise exception 'Owner permission required to record opt-out.' using errcode = '42501';
  end if;

  insert into public.consents (cafe_id, customer_id, marketing_opt_in, source, recorded_by)
  values (v_cafe_id, p_customer_id, false, 'owner_opt_out', v_user_id)
  returning * into v_row;

  return v_row;
end;
$$;

-- 2. Owner-only: verify consent, render template with opt-out footer, and log "opened"
create or replace function public.log_message_opened(
  p_customer_id uuid,
  p_template_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_customer public.customers;
  v_cafe_name text;
  v_template public.message_templates;
  v_latest_opt_in boolean;
  v_rendered text;
  v_log public.message_logs;
  v_phone_digits text;
begin
  if v_user_id is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select * into v_customer
  from public.customers
  where id = p_customer_id;

  if not found or not public.is_cafe_owner(v_customer.cafe_id) then
    raise exception 'Owner permission required to open campaign messages.' using errcode = '42501';
  end if;

  select name into v_cafe_name
  from public.cafes
  where id = v_customer.cafe_id;

  select * into v_template
  from public.message_templates
  where id = p_template_id
    and cafe_id = v_customer.cafe_id;

  if not found then
    raise exception 'Template not found for your cafe.' using errcode = '22023';
  end if;

  -- Strictly check the customer's LATEST consent row
  select cn.marketing_opt_in into v_latest_opt_in
  from public.consents cn
  where cn.cafe_id = v_customer.cafe_id
    and cn.customer_id = v_customer.id
  order by cn.recorded_at desc, cn.id desc
  limit 1;

  if coalesce(v_latest_opt_in, false) is not true then
    raise exception 'Customer has not opted in to marketing messages.' using errcode = '22023';
  end if;

  -- Interpolate {customer_name} and {cafe_name}
  v_rendered := replace(
    replace(v_template.body, '{customer_name}', v_customer.name),
    '{cafe_name}',
    coalesce(v_cafe_name, 'our cafe')
  );

  -- Enforce opt-out instructions on every message (\y = Postgres word boundary)
  if v_rendered !~* '(opt[\s-]?out|\ystop\y)' then
    v_rendered := rtrim(v_rendered) || E'\n\nReply STOP to opt out.';
  end if;

  insert into public.message_logs (
    cafe_id,
    customer_id,
    template_id,
    template_name,
    template_body,
    opened_by
  )
  values (
    v_customer.cafe_id,
    v_customer.id,
    v_template.id,
    v_template.name,
    v_rendered,
    v_user_id
  )
  returning * into v_log;

  v_phone_digits := regexp_replace(v_customer.phone, '\D', '', 'g');

  return jsonb_build_object(
    'log_id', v_log.id,
    'opened_at', v_log.opened_at,
    'phone_digits', v_phone_digits,
    'rendered_message', v_rendered
  );
end;
$$;

-- 3. Owner-only: list opened message logs with 14-day return visit tracking
create or replace function public.list_message_logs(p_limit integer default 100)
returns table (
  id uuid,
  customer_id uuid,
  customer_name text,
  customer_phone text,
  template_name text,
  template_body text,
  opened_at timestamptz,
  returned_within_14d boolean,
  return_visit_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_cafe_id uuid;
  v_safe_limit integer := greatest(1, least(coalesce(p_limit, 100), 500));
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
    raise exception 'Owner permission required to view message logs.' using errcode = '42501';
  end if;

  return query
  select
    ml.id,
    ml.customer_id,
    c.name as customer_name,
    c.phone as customer_phone,
    ml.template_name,
    ml.template_body,
    ml.opened_at,
    (rv.first_return is not null) as returned_within_14d,
    rv.first_return as return_visit_at
  from public.message_logs ml
  join public.customers c on c.id = ml.customer_id and c.cafe_id = ml.cafe_id
  left join lateral (
    select min(v.visited_at) as first_return
    from public.visits v
    where v.cafe_id = ml.cafe_id
      and v.customer_id = ml.customer_id
      and v.voided_at is null
      and v.visited_at > ml.opened_at
      and v.visited_at <= ml.opened_at + interval '14 days'
  ) rv on true
  where ml.cafe_id = v_cafe_id
  order by ml.opened_at desc
  limit v_safe_limit;
end;
$$;

-- Restrict RPC permissions
revoke all on function public.record_opt_out(uuid) from public, anon;
grant execute on function public.record_opt_out(uuid) to authenticated;

revoke all on function public.log_message_opened(uuid, uuid) from public, anon;
grant execute on function public.log_message_opened(uuid, uuid) to authenticated;

revoke all on function public.list_message_logs(integer) from public, anon;
grant execute on function public.list_message_logs(integer) to authenticated;
