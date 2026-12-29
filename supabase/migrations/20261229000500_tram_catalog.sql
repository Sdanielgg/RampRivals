-- Register the new cosmetic historic tram, preserving competition history.
insert into public.vehicle_catalog(id,name,active) values ('tram','Elétrico da Ribeira',true)
on conflict(id) do nothing;