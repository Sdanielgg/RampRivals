insert into public.vehicle_catalog(id,name,active) values ('spy','Phantom GT',true)
on conflict(id) do nothing;
