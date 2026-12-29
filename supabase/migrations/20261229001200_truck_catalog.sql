insert into public.vehicle_catalog(id,name,active) values ('truck','Titan Cab',true)
on conflict(id) do nothing;
