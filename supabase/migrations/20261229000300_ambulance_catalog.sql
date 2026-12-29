-- Register the new cosmetic emergency van without changing historic results.
insert into public.vehicle_catalog(id,name,active) values ('ambulance','Resgate 112',true)
on conflict(id) do nothing;