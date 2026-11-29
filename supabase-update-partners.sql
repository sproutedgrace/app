-- Sprouted Grace: Friends & Cedars update. Run once in Supabase > SQL Editor
-- (after supabase-run-this-once.sql).
--
--   Guests   = anyone, no account
--   Seedlings = free account
--   Cedars = $7 a month, OR 90 days with The Seven Seeds, OR Covenant Members (always free)

alter table public.profiles add column if not exists premium_until timestamptz;      -- time-limited Cedar (Seven Seeds, gifts)
alter table public.profiles add column if not exists partner_monthly boolean not null default false;  -- paying $7 a month

-- Cedar access: admin, Covenant Member (is_partner), monthly Cedar, or time left on premium_until.
create or replace function public.is_partner() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin or is_partner or partner_monthly or coalesce(premium_until > now(), false)
                     from public.profiles where id = auth.uid()), false);
$$;

-- The Seven Seeds in the app: buyers keep it, and every Cedar can open it too.
create or replace function public.has_seeds() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select has_seeds from public.profiles where id = auth.uid()), false) or public.is_partner();
$$;

-- Redeeming a Seven Seeds code also gives 90 days as a Cedar.
create or replace function public.redeem_seeds_code(p_code text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  update public.seeds_codes set redeemed_by = auth.uid(), redeemed_at = now()
   where code = upper(trim(p_code)) and redeemed_by is null returning code into v;
  if v is null then return false; end if;
  update public.profiles
     set has_seeds = true,
         premium_until = greatest(coalesce(premium_until, now()), now()) + interval '90 days'
   where id = auth.uid();
  return true;
end $$;

-- Admin turning on The Seven Seeds by hand also gives the 90 days (once).
create or replace function public.admin_set_seeds(p_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only.'; end if;
  update public.profiles
     set premium_until = case when p_on and not has_seeds
                              then greatest(coalesce(premium_until, now()), now()) + interval '90 days'
                              else premium_until end,
         has_seeds = p_on
   where id = p_id;
end $$;

-- Admin: add Cedar days (30, 90 …). 0 clears the time.
create or replace function public.admin_add_partner_days(p_id uuid, p_days int) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v timestamptz;
begin
  if not public.is_admin() then raise exception 'Admins only.'; end if;
  if p_days < 0 or p_days > 3660 then raise exception 'Pick between 0 and 3660 days.'; end if;
  update public.profiles
     set premium_until = case when p_days = 0 then null
                              else greatest(coalesce(premium_until, now()), now()) + make_interval(days => p_days) end
   where id = p_id returning premium_until into v;
  return v;
end $$;

-- Admin: monthly Cedar on or off (turn off when they cancel in Stripe).
create or replace function public.admin_set_monthly(p_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only.'; end if;
  update public.profiles set partner_monthly = p_on where id = p_id;
end $$;

revoke all on function public.redeem_seeds_code(text), public.admin_set_seeds(uuid,boolean),
  public.admin_add_partner_days(uuid,int), public.admin_set_monthly(uuid,boolean) from public, anon;
grant execute on function public.redeem_seeds_code(text), public.admin_set_seeds(uuid,boolean),
  public.admin_add_partner_days(uuid,int), public.admin_set_monthly(uuid,boolean) to authenticated;

-- Members list: shows Seedling / Cedar / Covenant / Admin and Cedar dates.
drop function if exists public.admin_members();
create function public.admin_members()
returns table (id uuid, email text, display_name text, username text, role text, joined timestamptz,
               email_confirmed boolean, opted_in boolean, list_added_at timestamptz, seeds boolean,
               monthly boolean, partner_until timestamptz, covenant boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only.'; end if;
  return query
    select p.id, u.email::text, p.display_name, p.username,
           case when p.is_admin then 'Admin'
                when p.is_partner then 'Covenant'
                when p.partner_monthly or coalesce(p.premium_until > now(), false) then 'Cedar'
                else 'Seedling' end,
           p.created_at, u.email_confirmed_at is not null, p.marketing_opt_in, p.list_added_at, p.has_seeds,
           p.partner_monthly, p.premium_until, p.is_partner
      from public.profiles p join auth.users u on u.id = p.id
     order by p.created_at desc;
end $$;
revoke all on function public.admin_members() from public, anon;
grant execute on function public.admin_members() to authenticated;

-- The private room is now for all Cedars.
update public.forum_rooms set name = 'The Upper Room' where kind = 'covenant';

-- ===== Tools (Nov 29, 2026) =====
-- Each member's saved state for a tool (Moon Garden Fast, and more later). Only the owner can see it.
create table if not exists public.tool_state (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tool text not null check (tool ~ '^[a-z]{2,20}$'),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, tool)
);
alter table public.tool_state enable row level security;
alter table public.tool_state drop constraint if exists tool_state_size;
alter table public.tool_state add constraint tool_state_size check (pg_column_size(data) < 64000);
drop policy if exists tool_own_select on public.tool_state;
drop policy if exists tool_own_insert on public.tool_state;
drop policy if exists tool_own_update on public.tool_state;
drop policy if exists tool_own_delete on public.tool_state;
create policy tool_own_select on public.tool_state for select using (user_id = auth.uid());
create policy tool_own_insert on public.tool_state for insert with check (user_id = auth.uid());
create policy tool_own_update on public.tool_state for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy tool_own_delete on public.tool_state for delete using (user_id = auth.uid());

-- The free part of The Seven Seeds: each seed's name, feeling, picture, and the message inside.
-- (The full guide stays locked to buyers and Cedars.)
create or replace function public.seeds_preview() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'n', s->'n', 'name', s->'name', 'feeling', s->'feeling', 'scene', s->'scene',
           'message', s->'message', 'short', s->'short', 'words', s->'words') order by o), '[]'::jsonb)
    from public.seeds_content c, jsonb_array_elements(c.data->'seeds') with ordinality as t(s, o)
   where c.id = 1;
$$;
grant execute on function public.seeds_preview() to anon, authenticated;
