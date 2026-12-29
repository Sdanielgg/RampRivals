-- Register the new cosmetic wooden wagon without changing old results.
insert into public.vehicle_catalog(id,name,active) values ('wagon','Carroça da Aldeia',true)
on conflict(id) do nothing;