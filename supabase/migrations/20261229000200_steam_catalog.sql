-- Register the new cosmetic locomotive; leave existing history untouched.
insert into public.vehicle_catalog(id,name,active) values ('steam','Expresso a Vapor',true)
on conflict(id) do nothing;