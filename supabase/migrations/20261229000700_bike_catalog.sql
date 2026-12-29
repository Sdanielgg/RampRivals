-- Register the new cosmetic racing motorcycle without altering results.
insert into public.vehicle_catalog(id,name,active) values ('bike','Falcão R',true)
on conflict(id) do nothing;