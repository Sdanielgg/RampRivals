-- Register the new cosmetic racing single-seater without rewriting old results.
insert into public.vehicle_catalog(id,name,active) values ('formula','Apex F1',true)
on conflict(id) do nothing;