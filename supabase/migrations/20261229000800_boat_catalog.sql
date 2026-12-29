-- Register the new cosmetic speedboat without changing historic results.
insert into public.vehicle_catalog(id,name,active) values ('boat','Atlântico GT',true)
on conflict(id) do nothing;