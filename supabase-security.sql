-- CYCLE HUB: Apply once in Supabase SQL Editor.
-- Enables RLS and provides atomic membership check-up accounting.

begin;

-- Remove older policies on these app-specific tables so no permissive policy
-- accidentally grants wider access (PostgreSQL permissive policies are OR-ed).
do $
declare
  old_policy record;
begin
  for old_policy in
    select policyname, tablename
    from pg_policies
    where schemaname = 'public'
      and tablename in ('products', 'cycle_hub_memberships', 'cycle_hub_service_visits')
  loop
    execute format('drop policy %I on public.%I', old_policy.policyname, old_policy.tablename);
  end loop;
end;
$;

alter table public.products enable row level security;
alter table public.cycle_hub_memberships enable row level security;
alter table public.cycle_hub_service_visits enable row level security;

drop policy if exists "Public can read active products" on public.products;
create policy "Public can read active products" on public.products for select to anon, authenticated using (is_active = true);

drop policy if exists "CYCLE HUB admin manages products" on public.products;
create policy "CYCLE HUB admin manages products" on public.products for all to authenticated
using ((auth.jwt() ->> 'email') = 'amankumarark2@gmail.com')
with check ((auth.jwt() ->> 'email') = 'amankumarark2@gmail.com');

drop policy if exists "CYCLE HUB admin manages memberships" on public.cycle_hub_memberships;
create policy "CYCLE HUB admin manages memberships" on public.cycle_hub_memberships for all to authenticated
using ((auth.jwt() ->> 'email') = 'amankumarark2@gmail.com')
with check ((auth.jwt() ->> 'email') = 'amankumarark2@gmail.com');

drop policy if exists "CYCLE HUB admin manages service visits" on public.cycle_hub_service_visits;
create policy "CYCLE HUB admin manages service visits" on public.cycle_hub_service_visits for all to authenticated
using ((auth.jwt() ->> 'email') = 'amankumarark2@gmail.com')
with check ((auth.jwt() ->> 'email') = 'amankumarark2@gmail.com');

insert into storage.buckets (id, name, public) values ('bicycle-photos', 'bicycle-photos', true)
on conflict (id) do update set public = true;

drop policy if exists "Public can view CYCLE HUB bicycle photos" on storage.objects;
create policy "Public can view CYCLE HUB bicycle photos" on storage.objects for select to anon, authenticated using (bucket_id = 'bicycle-photos');

drop policy if exists "CYCLE HUB admin uploads bicycle photos" on storage.objects;
create policy "CYCLE HUB admin uploads bicycle photos" on storage.objects for insert to authenticated
with check (bucket_id = 'bicycle-photos' and (auth.jwt() ->> 'email') = 'amankumarark2@gmail.com');

drop policy if exists "CYCLE HUB admin updates bicycle photos" on storage.objects;
create policy "CYCLE HUB admin updates bicycle photos" on storage.objects for update to authenticated
using (bucket_id = 'bicycle-photos' and (auth.jwt() ->> 'email') = 'amankumarark2@gmail.com')
with check (bucket_id = 'bicycle-photos' and (auth.jwt() ->> 'email') = 'amankumarark2@gmail.com');

drop policy if exists "CYCLE HUB admin deletes bicycle photos" on storage.objects;
create policy "CYCLE HUB admin deletes bicycle photos" on storage.objects for delete to authenticated
using (bucket_id = 'bicycle-photos' and (auth.jwt() ->> 'email') = 'amankumarark2@gmail.com');

-- Restrictive guards prevent older broad Storage policies from allowing
-- public writes inside this specific bucket.
drop policy if exists "CYCLE HUB restricts bicycle photo inserts" on storage.objects;
create policy "CYCLE HUB restricts bicycle photo inserts" on storage.objects as restrictive
for insert to public
with check (bucket_id <> 'bicycle-photos' or (auth.jwt() ->> 'email') = 'amankumarark2@gmail.com');

drop policy if exists "CYCLE HUB restricts bicycle photo updates" on storage.objects;
create policy "CYCLE HUB restricts bicycle photo updates" on storage.objects as restrictive
for update to public
using (bucket_id <> 'bicycle-photos' or (auth.jwt() ->> 'email') = 'amankumarark2@gmail.com')
with check (bucket_id <> 'bicycle-photos' or (auth.jwt() ->> 'email') = 'amankumarark2@gmail.com');

drop policy if exists "CYCLE HUB restricts bicycle photo deletes" on storage.objects;
create policy "CYCLE HUB restricts bicycle photo deletes" on storage.objects as restrictive
for delete to public
using (bucket_id <> 'bicycle-photos' or (auth.jwt() ->> 'email') = 'amankumarark2@gmail.com');

create or replace function public.record_cycle_hub_service_visit(
 p_membership_id uuid, p_service_date date, p_service_notes text default '',
 p_brake_inspection boolean default true, p_tyre_pressure_check boolean default true,
 p_chain_lubrication boolean default true, p_nut_bolt_check boolean default true
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
 v_member public.cycle_hub_memberships%rowtype;
 v_used integer; v_included integer; v_visit_count integer; v_is_free boolean; v_visit_id uuid;
begin
 if (auth.jwt() ->> 'email') is distinct from 'amankumarark2@gmail.com' then
   raise exception 'Not authorised to record service visits';
 end if;
 select * into v_member from public.cycle_hub_memberships where id = p_membership_id for update;
 if not found then raise exception 'Membership not found'; end if;
 v_used := greatest(coalesce(v_member.used_checkups, 0), 0);
 v_included := greatest(coalesce(v_member.included_checkups, 2), 0);
 v_is_free := v_used < v_included;
 select count(*)::integer into v_visit_count from public.cycle_hub_service_visits where membership_id = p_membership_id;
 insert into public.cycle_hub_service_visits (
  membership_id, visit_number, service_date, service_type, brake_inspection,
  tyre_pressure_check, chain_lubrication, nut_bolt_check, service_notes, recorded_by
 ) values (
  p_membership_id, coalesce(v_visit_count, 0) + 1, p_service_date,
  case when v_is_free then 'FREE BASIC CHECK-UP' else 'PAID BASIC CHECK-UP - ₹99' end,
  coalesce(p_brake_inspection, false), coalesce(p_tyre_pressure_check, false),
  coalesce(p_chain_lubrication, false), coalesce(p_nut_bolt_check, false),
  coalesce(nullif(trim(p_service_notes), ''), '') || case when v_is_free then '' else ' | Basic check-up charge: ₹99' end,
  auth.uid()
 ) returning id into v_visit_id;
 update public.cycle_hub_memberships set used_checkups = v_used + 1 where id = p_membership_id;
 return jsonb_build_object('visit_id', v_visit_id, 'is_free', v_is_free,
  'used_checkups', v_used + 1, 'included_checkups', v_included,
  'remaining_checkups', greatest(v_included - (v_used + 1), 0));
end; $$;

revoke all on function public.record_cycle_hub_service_visit(uuid, date, text, boolean, boolean, boolean, boolean) from public;
grant execute on function public.record_cycle_hub_service_visit(uuid, date, text, boolean, boolean, boolean, boolean) to authenticated;
commit;
