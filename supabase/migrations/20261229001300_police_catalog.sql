insert into public.vehicle_catalog(id,name,active) values ('police','Patrulha Azul',true)
on conflict(id) do nothing;
