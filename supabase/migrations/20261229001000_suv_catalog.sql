insert into public.vehicle_catalog(id,name,active) values ('suv','Atlas Sport',true)
on conflict(id) do nothing;
