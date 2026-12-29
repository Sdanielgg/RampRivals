-- Register the new cosmetic roadster without altering old competition data.
insert into public.vehicle_catalog(id,name,active) values ('roadster','Maré Roadster',true)
on conflict(id) do nothing;