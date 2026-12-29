begin;

-- Catalogue is append-only for historical results. New appearances use the
-- same physics and can be registered without rewriting four CHECK lists.
create table public.vehicle_catalog (
  id text primary key check(id ~ '^[a-z][a-z0-9_-]{1,39}$'),
  name text not null,
  active boolean not null default true
);
insert into public.vehicle_catalog(id,name,active) values
 ('jeep','Serra 4x4',false),('gt3','Serra GT3',false),
 ('rally','Vale Rally',true),('crawler','Rocha Crawler',true),('cart','Teddy Turbo',true);

alter table public.vehicle_catalog enable row level security;
revoke all on public.vehicle_catalog from public,anon,authenticated;
grant select on public.vehicle_catalog to authenticated,service_role;
create policy vehicle_catalog_read on public.vehicle_catalog for select to authenticated using(true);

alter table public.competition_results drop constraint competition_results_vehicle_id_check;
alter table public.competition_results add constraint competition_results_vehicle_id_fkey foreign key(vehicle_id) references public.vehicle_catalog(id);
alter table public.competition_participants drop constraint competition_participants_vehicle_id_check;
alter table public.competition_participants add constraint competition_participants_vehicle_id_fkey foreign key(vehicle_id) references public.vehicle_catalog(id);
alter table public.vehicle_upgrades drop constraint vehicle_upgrades_vehicle_id_check;
alter table public.vehicle_upgrades add constraint vehicle_upgrades_vehicle_id_fkey foreign key(vehicle_id) references public.vehicle_catalog(id);
alter table public.money_movements drop constraint money_movements_vehicle_id_check;
alter table public.money_movements add constraint money_movements_vehicle_id_fkey foreign key(vehicle_id) references public.vehicle_catalog(id);

-- Same identity check, balances, historic levels and grants. Archived vehicle
-- IDs remain valid for reading old competitions; the current server admits
-- only active IDs from its local catalogue.
create or replace function public.garage_state(match_id uuid,target_user uuid,chosen_vehicle text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare levels jsonb; money bigint;
begin
 if not exists(select 1 from public.competition_participants where competition_id=match_id and user_id=target_user) then raise exception 'Not a participant'; end if;
 if not exists(select 1 from public.vehicle_catalog where id=chosen_vehicle) then raise exception 'Invalid vehicle'; end if;
 select jsonb_build_object('engine',engine,'tank',tank,'air',air) into levels from public.vehicle_upgrades where competition_id=match_id and user_id=target_user and vehicle_id=chosen_vehicle;
 select balance into money from public.player_state where user_id=target_user;
 return jsonb_build_object('balance',money,'levels',coalesce(levels,'{"engine":0,"tank":0,"air":0}'::jsonb));
end $$;
revoke all on function public.garage_state(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.garage_state(uuid,uuid,text) to service_role;
commit;
