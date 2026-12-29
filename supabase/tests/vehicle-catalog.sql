begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('10000000-0000-4000-8000-000000000001','cart-a@test.invalid','{"display_name":"Alice"}'),
 ('20000000-0000-4000-8000-000000000002','cart-b@test.invalid','{"display_name":"Bob"}');
set local role service_role;
select public.sync_race_competition('{
 "match_id":"40000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","round_number":1,"room_code":"ABCDEF12","host_user_id":"10000000-0000-4000-8000-000000000001","target_points":15,"phase":"countdown",
 "members":[{"user_id":"10000000-0000-4000-8000-000000000001","vehicle_id":"cart"},{"user_id":"20000000-0000-4000-8000-000000000002","vehicle_id":"rally"}]}');
select public.settle_competition_round('{
 "id":"50000000-0000-4000-8000-000000000001","match_id":"40000000-0000-4000-8000-000000000001","round_number":1,"target_points":15,"room_code":"ABCDEF12","course_id":"serra-circuit-race-v3","winner_user_id":"10000000-0000-4000-8000-000000000001",
 "entries":[{"user_id":"10000000-0000-4000-8000-000000000001","name":"Alice","vehicle_id":"cart","elapsed_ms":50000,"recoveries":1,"rewards":[{"id":"70000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","event_key":"jump:1","kind":"stunt","amount":25}]},
 {"user_id":"20000000-0000-4000-8000-000000000002","name":"Bob","vehicle_id":"rally","elapsed_ms":null,"recoveries":0,"rewards":[]}]}');
do $$ begin
 assert (select active from public.vehicle_catalog where id='cart');
 assert (select not active from public.vehicle_catalog where id='gt3');
 assert (select vehicle_id='cart' from public.competition_results where user_id='10000000-0000-4000-8000-000000000001');
 assert (select vehicle_id='cart' and amount=25 from public.money_movements where user_id='10000000-0000-4000-8000-000000000001');
 assert (public.garage_state('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','cart')->>'balance')::integer=25;
 begin
  update public.competition_participants set vehicle_id='unknown-car' where user_id='10000000-0000-4000-8000-000000000001';
  raise exception using errcode='XX001',message='Unknown car accepted';
 exception when foreign_key_violation then null; end;
end $$;
reset role;
rollback;

begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('10000000-0000-4000-8000-000000000001','steam-a@test.invalid','{"display_name":"Alice"}'),
 ('20000000-0000-4000-8000-000000000002','steam-b@test.invalid','{"display_name":"Bob"}');
set local role service_role;
select public.sync_race_competition('{
 "match_id":"40000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","round_number":1,"room_code":"ABCDEF12","host_user_id":"10000000-0000-4000-8000-000000000001","target_points":15,"phase":"countdown",
 "members":[{"user_id":"10000000-0000-4000-8000-000000000001","vehicle_id":"steam"},{"user_id":"20000000-0000-4000-8000-000000000002","vehicle_id":"rally"}]}');
select public.settle_competition_round('{
 "id":"50000000-0000-4000-8000-000000000001","match_id":"40000000-0000-4000-8000-000000000001","round_number":1,"target_points":15,"room_code":"ABCDEF12","course_id":"serra-circuit-race-v3","winner_user_id":"10000000-0000-4000-8000-000000000001",
 "entries":[{"user_id":"10000000-0000-4000-8000-000000000001","name":"Alice","vehicle_id":"steam","elapsed_ms":50000,"recoveries":1,"rewards":[{"id":"70000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","event_key":"jump:1","kind":"stunt","amount":25}]},
 {"user_id":"20000000-0000-4000-8000-000000000002","name":"Bob","vehicle_id":"rally","elapsed_ms":null,"recoveries":0,"rewards":[]}]}');
do $$ begin
 assert (select active from public.vehicle_catalog where id='steam');
 assert (select not active from public.vehicle_catalog where id='gt3');
 assert (select vehicle_id='steam' from public.competition_results where user_id='10000000-0000-4000-8000-000000000001');
 assert (select vehicle_id='steam' and amount=25 from public.money_movements where user_id='10000000-0000-4000-8000-000000000001');
 assert (public.garage_state('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','steam')->>'balance')::integer=25;
 begin
  update public.competition_participants set vehicle_id='unknown-car' where user_id='10000000-0000-4000-8000-000000000001';
  raise exception using errcode='XX001',message='Unknown car accepted';
 exception when foreign_key_violation then null; end;
end $$;
reset role;
rollback;

begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('10000000-0000-4000-8000-000000000001','ambulance-a@test.invalid','{"display_name":"Alice"}'),
 ('20000000-0000-4000-8000-000000000002','ambulance-b@test.invalid','{"display_name":"Bob"}');
set local role service_role;
select public.sync_race_competition('{
 "match_id":"40000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","round_number":1,"room_code":"ABCDEF12","host_user_id":"10000000-0000-4000-8000-000000000001","target_points":15,"phase":"countdown",
 "members":[{"user_id":"10000000-0000-4000-8000-000000000001","vehicle_id":"ambulance"},{"user_id":"20000000-0000-4000-8000-000000000002","vehicle_id":"rally"}]}');
select public.settle_competition_round('{
 "id":"50000000-0000-4000-8000-000000000001","match_id":"40000000-0000-4000-8000-000000000001","round_number":1,"target_points":15,"room_code":"ABCDEF12","course_id":"serra-circuit-race-v3","winner_user_id":"10000000-0000-4000-8000-000000000001",
 "entries":[{"user_id":"10000000-0000-4000-8000-000000000001","name":"Alice","vehicle_id":"ambulance","elapsed_ms":50000,"recoveries":1,"rewards":[{"id":"70000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","event_key":"jump:1","kind":"stunt","amount":25}]},
 {"user_id":"20000000-0000-4000-8000-000000000002","name":"Bob","vehicle_id":"rally","elapsed_ms":null,"recoveries":0,"rewards":[]}]}');
do $$ begin
 assert (select active from public.vehicle_catalog where id='ambulance');
 assert (select not active from public.vehicle_catalog where id='gt3');
 assert (select vehicle_id='ambulance' from public.competition_results where user_id='10000000-0000-4000-8000-000000000001');
 assert (select vehicle_id='ambulance' and amount=25 from public.money_movements where user_id='10000000-0000-4000-8000-000000000001');
 assert (public.garage_state('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','ambulance')->>'balance')::integer=25;
 begin
  update public.competition_participants set vehicle_id='unknown-car' where user_id='10000000-0000-4000-8000-000000000001';
  raise exception using errcode='XX001',message='Unknown car accepted';
 exception when foreign_key_violation then null; end;
end $$;
reset role;
rollback;

begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('10000000-0000-4000-8000-000000000001','roadster-a@test.invalid','{"display_name":"Alice"}'),
 ('20000000-0000-4000-8000-000000000002','roadster-b@test.invalid','{"display_name":"Bob"}');
set local role service_role;
select public.sync_race_competition('{
 "match_id":"40000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","round_number":1,"room_code":"ABCDEF12","host_user_id":"10000000-0000-4000-8000-000000000001","target_points":15,"phase":"countdown",
 "members":[{"user_id":"10000000-0000-4000-8000-000000000001","vehicle_id":"roadster"},{"user_id":"20000000-0000-4000-8000-000000000002","vehicle_id":"rally"}]}');
select public.settle_competition_round('{
 "id":"50000000-0000-4000-8000-000000000001","match_id":"40000000-0000-4000-8000-000000000001","round_number":1,"target_points":15,"room_code":"ABCDEF12","course_id":"serra-circuit-race-v3","winner_user_id":"10000000-0000-4000-8000-000000000001",
 "entries":[{"user_id":"10000000-0000-4000-8000-000000000001","name":"Alice","vehicle_id":"roadster","elapsed_ms":50000,"recoveries":1,"rewards":[{"id":"70000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","event_key":"jump:1","kind":"stunt","amount":25}]},
 {"user_id":"20000000-0000-4000-8000-000000000002","name":"Bob","vehicle_id":"rally","elapsed_ms":null,"recoveries":0,"rewards":[]}]}');
do $$ begin
 assert (select active from public.vehicle_catalog where id='roadster');
 assert (select not active from public.vehicle_catalog where id='gt3');
 assert (select vehicle_id='roadster' from public.competition_results where user_id='10000000-0000-4000-8000-000000000001');
 assert (select vehicle_id='roadster' and amount=25 from public.money_movements where user_id='10000000-0000-4000-8000-000000000001');
 assert (public.garage_state('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','roadster')->>'balance')::integer=25;
 begin
  update public.competition_participants set vehicle_id='unknown-car' where user_id='10000000-0000-4000-8000-000000000001';
  raise exception using errcode='XX001',message='Unknown car accepted';
 exception when foreign_key_violation then null; end;
end $$;
reset role;
rollback;

begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('10000000-0000-4000-8000-000000000001','tram-a@test.invalid','{"display_name":"Alice"}'),
 ('20000000-0000-4000-8000-000000000002','tram-b@test.invalid','{"display_name":"Bob"}');
set local role service_role;
select public.sync_race_competition('{
 "match_id":"40000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","round_number":1,"room_code":"ABCDEF12","host_user_id":"10000000-0000-4000-8000-000000000001","target_points":15,"phase":"countdown",
 "members":[{"user_id":"10000000-0000-4000-8000-000000000001","vehicle_id":"tram"},{"user_id":"20000000-0000-4000-8000-000000000002","vehicle_id":"rally"}]}');
select public.settle_competition_round('{
 "id":"50000000-0000-4000-8000-000000000001","match_id":"40000000-0000-4000-8000-000000000001","round_number":1,"target_points":15,"room_code":"ABCDEF12","course_id":"serra-circuit-race-v3","winner_user_id":"10000000-0000-4000-8000-000000000001",
 "entries":[{"user_id":"10000000-0000-4000-8000-000000000001","name":"Alice","vehicle_id":"tram","elapsed_ms":50000,"recoveries":1,"rewards":[{"id":"70000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","event_key":"jump:1","kind":"stunt","amount":25}]},
 {"user_id":"20000000-0000-4000-8000-000000000002","name":"Bob","vehicle_id":"rally","elapsed_ms":null,"recoveries":0,"rewards":[]}]}');
do $$ begin
 assert (select active from public.vehicle_catalog where id='tram');
 assert (select not active from public.vehicle_catalog where id='gt3');
 assert (select vehicle_id='tram' from public.competition_results where user_id='10000000-0000-4000-8000-000000000001');
 assert (select vehicle_id='tram' and amount=25 from public.money_movements where user_id='10000000-0000-4000-8000-000000000001');
 assert (public.garage_state('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','tram')->>'balance')::integer=25;
 begin
  update public.competition_participants set vehicle_id='unknown-car' where user_id='10000000-0000-4000-8000-000000000001';
  raise exception using errcode='XX001',message='Unknown car accepted';
 exception when foreign_key_violation then null; end;
end $$;
reset role;
rollback;

begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('10000000-0000-4000-8000-000000000001','wagon-a@test.invalid','{"display_name":"Alice"}'),
 ('20000000-0000-4000-8000-000000000002','wagon-b@test.invalid','{"display_name":"Bob"}');
set local role service_role;
select public.sync_race_competition('{
 "match_id":"40000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","round_number":1,"room_code":"ABCDEF12","host_user_id":"10000000-0000-4000-8000-000000000001","target_points":15,"phase":"countdown",
 "members":[{"user_id":"10000000-0000-4000-8000-000000000001","vehicle_id":"wagon"},{"user_id":"20000000-0000-4000-8000-000000000002","vehicle_id":"rally"}]}');
select public.settle_competition_round('{
 "id":"50000000-0000-4000-8000-000000000001","match_id":"40000000-0000-4000-8000-000000000001","round_number":1,"target_points":15,"room_code":"ABCDEF12","course_id":"serra-circuit-race-v3","winner_user_id":"10000000-0000-4000-8000-000000000001",
 "entries":[{"user_id":"10000000-0000-4000-8000-000000000001","name":"Alice","vehicle_id":"wagon","elapsed_ms":50000,"recoveries":1,"rewards":[{"id":"70000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","event_key":"jump:1","kind":"stunt","amount":25}]},
 {"user_id":"20000000-0000-4000-8000-000000000002","name":"Bob","vehicle_id":"rally","elapsed_ms":null,"recoveries":0,"rewards":[]}]}');
do $$ begin
 assert (select active from public.vehicle_catalog where id='wagon');
 assert (select not active from public.vehicle_catalog where id='gt3');
 assert (select vehicle_id='wagon' from public.competition_results where user_id='10000000-0000-4000-8000-000000000001');
 assert (select vehicle_id='wagon' and amount=25 from public.money_movements where user_id='10000000-0000-4000-8000-000000000001');
 assert (public.garage_state('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','wagon')->>'balance')::integer=25;
 begin
  update public.competition_participants set vehicle_id='unknown-car' where user_id='10000000-0000-4000-8000-000000000001';
  raise exception using errcode='XX001',message='Unknown car accepted';
 exception when foreign_key_violation then null; end;
end $$;
reset role;
rollback;

begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('10000000-0000-4000-8000-000000000001','bike-a@test.invalid','{"display_name":"Alice"}'),
 ('20000000-0000-4000-8000-000000000002','bike-b@test.invalid','{"display_name":"Bob"}');
set local role service_role;
select public.sync_race_competition('{
 "match_id":"40000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","round_number":1,"room_code":"ABCDEF12","host_user_id":"10000000-0000-4000-8000-000000000001","target_points":15,"phase":"countdown",
 "members":[{"user_id":"10000000-0000-4000-8000-000000000001","vehicle_id":"bike"},{"user_id":"20000000-0000-4000-8000-000000000002","vehicle_id":"rally"}]}');
select public.settle_competition_round('{
 "id":"50000000-0000-4000-8000-000000000001","match_id":"40000000-0000-4000-8000-000000000001","round_number":1,"target_points":15,"room_code":"ABCDEF12","course_id":"serra-circuit-race-v3","winner_user_id":"10000000-0000-4000-8000-000000000001",
 "entries":[{"user_id":"10000000-0000-4000-8000-000000000001","name":"Alice","vehicle_id":"bike","elapsed_ms":50000,"recoveries":1,"rewards":[{"id":"70000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","event_key":"jump:1","kind":"stunt","amount":25}]},
 {"user_id":"20000000-0000-4000-8000-000000000002","name":"Bob","vehicle_id":"rally","elapsed_ms":null,"recoveries":0,"rewards":[]}]}');
do $$ begin
 assert (select active from public.vehicle_catalog where id='bike');
 assert (select not active from public.vehicle_catalog where id='gt3');
 assert (select vehicle_id='bike' from public.competition_results where user_id='10000000-0000-4000-8000-000000000001');
 assert (select vehicle_id='bike' and amount=25 from public.money_movements where user_id='10000000-0000-4000-8000-000000000001');
 assert (public.garage_state('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','bike')->>'balance')::integer=25;
 begin
  update public.competition_participants set vehicle_id='unknown-car' where user_id='10000000-0000-4000-8000-000000000001';
  raise exception using errcode='XX001',message='Unknown car accepted';
 exception when foreign_key_violation then null; end;
end $$;
reset role;
rollback;

begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('10000000-0000-4000-8000-000000000001','boat-a@test.invalid','{"display_name":"Alice"}'),
 ('20000000-0000-4000-8000-000000000002','boat-b@test.invalid','{"display_name":"Bob"}');
set local role service_role;
select public.sync_race_competition('{
 "match_id":"40000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","round_number":1,"room_code":"ABCDEF12","host_user_id":"10000000-0000-4000-8000-000000000001","target_points":15,"phase":"countdown",
 "members":[{"user_id":"10000000-0000-4000-8000-000000000001","vehicle_id":"boat"},{"user_id":"20000000-0000-4000-8000-000000000002","vehicle_id":"rally"}]}');
select public.settle_competition_round('{
 "id":"50000000-0000-4000-8000-000000000001","match_id":"40000000-0000-4000-8000-000000000001","round_number":1,"target_points":15,"room_code":"ABCDEF12","course_id":"serra-circuit-race-v3","winner_user_id":"10000000-0000-4000-8000-000000000001",
 "entries":[{"user_id":"10000000-0000-4000-8000-000000000001","name":"Alice","vehicle_id":"boat","elapsed_ms":50000,"recoveries":1,"rewards":[{"id":"70000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","event_key":"jump:1","kind":"stunt","amount":25}]},
 {"user_id":"20000000-0000-4000-8000-000000000002","name":"Bob","vehicle_id":"rally","elapsed_ms":null,"recoveries":0,"rewards":[]}]}');
do $$ begin
 assert (select active from public.vehicle_catalog where id='boat');
 assert (select not active from public.vehicle_catalog where id='gt3');
 assert (select vehicle_id='boat' from public.competition_results where user_id='10000000-0000-4000-8000-000000000001');
 assert (select vehicle_id='boat' and amount=25 from public.money_movements where user_id='10000000-0000-4000-8000-000000000001');
 assert (public.garage_state('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','boat')->>'balance')::integer=25;
 begin
  update public.competition_participants set vehicle_id='unknown-car' where user_id='10000000-0000-4000-8000-000000000001';
  raise exception using errcode='XX001',message='Unknown car accepted';
 exception when foreign_key_violation then null; end;
end $$;
reset role;
rollback;

begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('10000000-0000-4000-8000-000000000001','formula-a@test.invalid','{"display_name":"Alice"}'),
 ('20000000-0000-4000-8000-000000000002','formula-b@test.invalid','{"display_name":"Bob"}');
set local role service_role;
select public.sync_race_competition('{
 "match_id":"40000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","round_number":1,"room_code":"ABCDEF12","host_user_id":"10000000-0000-4000-8000-000000000001","target_points":15,"phase":"countdown",
 "members":[{"user_id":"10000000-0000-4000-8000-000000000001","vehicle_id":"formula"},{"user_id":"20000000-0000-4000-8000-000000000002","vehicle_id":"rally"}]}');
select public.settle_competition_round('{
 "id":"50000000-0000-4000-8000-000000000001","match_id":"40000000-0000-4000-8000-000000000001","round_number":1,"target_points":15,"room_code":"ABCDEF12","course_id":"serra-circuit-race-v3","winner_user_id":"10000000-0000-4000-8000-000000000001",
 "entries":[{"user_id":"10000000-0000-4000-8000-000000000001","name":"Alice","vehicle_id":"formula","elapsed_ms":50000,"recoveries":1,"rewards":[{"id":"70000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","event_key":"jump:1","kind":"stunt","amount":25}]},
 {"user_id":"20000000-0000-4000-8000-000000000002","name":"Bob","vehicle_id":"rally","elapsed_ms":null,"recoveries":0,"rewards":[]}]}');
do $$ begin
 assert (select active from public.vehicle_catalog where id='formula');
 assert (select not active from public.vehicle_catalog where id='gt3');
 assert (select vehicle_id='formula' from public.competition_results where user_id='10000000-0000-4000-8000-000000000001');
 assert (select vehicle_id='formula' and amount=25 from public.money_movements where user_id='10000000-0000-4000-8000-000000000001');
 assert (public.garage_state('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','formula')->>'balance')::integer=25;
 begin
  update public.competition_participants set vehicle_id='unknown-car' where user_id='10000000-0000-4000-8000-000000000001';
  raise exception using errcode='XX001',message='Unknown car accepted';
 exception when foreign_key_violation then null; end;
end $$;
reset role;
rollback;


begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('10000000-0000-4000-8000-000000000001','suv-a@test.invalid','{"display_name":"Alice"}'),
 ('20000000-0000-4000-8000-000000000002','suv-b@test.invalid','{"display_name":"Bob"}');
set local role service_role;
select public.sync_race_competition('{
 "match_id":"40000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","round_number":1,"room_code":"ABCDEF12","host_user_id":"10000000-0000-4000-8000-000000000001","target_points":15,"phase":"countdown",
 "members":[{"user_id":"10000000-0000-4000-8000-000000000001","vehicle_id":"suv"},{"user_id":"20000000-0000-4000-8000-000000000002","vehicle_id":"rally"}]}');
select public.settle_competition_round('{
 "id":"50000000-0000-4000-8000-000000000001","match_id":"40000000-0000-4000-8000-000000000001","round_number":1,"target_points":15,"room_code":"ABCDEF12","course_id":"serra-circuit-race-v3","winner_user_id":"10000000-0000-4000-8000-000000000001",
 "entries":[{"user_id":"10000000-0000-4000-8000-000000000001","name":"Alice","vehicle_id":"suv","elapsed_ms":50000,"recoveries":1,"rewards":[{"id":"70000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","event_key":"jump:1","kind":"stunt","amount":25}]},
 {"user_id":"20000000-0000-4000-8000-000000000002","name":"Bob","vehicle_id":"rally","elapsed_ms":null,"recoveries":0,"rewards":[]}]}');
do $$ begin
 assert (select active from public.vehicle_catalog where id='suv');
 assert (select not active from public.vehicle_catalog where id='gt3');
 assert (select vehicle_id='suv' from public.competition_results where user_id='10000000-0000-4000-8000-000000000001');
 assert (select vehicle_id='suv' and amount=25 from public.money_movements where user_id='10000000-0000-4000-8000-000000000001');
 assert (public.garage_state('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','suv')->>'balance')::integer=25;
 begin
  update public.competition_participants set vehicle_id='unknown-car' where user_id='10000000-0000-4000-8000-000000000001';
  raise exception using errcode='XX001',message='Unknown car accepted';
 exception when foreign_key_violation then null; end;
end $$;
reset role;
rollback;


begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('10000000-0000-4000-8000-000000000001','spy-a@test.invalid','{"display_name":"Alice"}'),
 ('20000000-0000-4000-8000-000000000002','spy-b@test.invalid','{"display_name":"Bob"}');
set local role service_role;
select public.sync_race_competition('{
 "match_id":"40000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","round_number":1,"room_code":"ABCDEF12","host_user_id":"10000000-0000-4000-8000-000000000001","target_points":15,"phase":"countdown",
 "members":[{"user_id":"10000000-0000-4000-8000-000000000001","vehicle_id":"spy"},{"user_id":"20000000-0000-4000-8000-000000000002","vehicle_id":"rally"}]}');
select public.settle_competition_round('{
 "id":"50000000-0000-4000-8000-000000000001","match_id":"40000000-0000-4000-8000-000000000001","round_number":1,"target_points":15,"room_code":"ABCDEF12","course_id":"serra-circuit-race-v3","winner_user_id":"10000000-0000-4000-8000-000000000001",
 "entries":[{"user_id":"10000000-0000-4000-8000-000000000001","name":"Alice","vehicle_id":"spy","elapsed_ms":50000,"recoveries":1,"rewards":[{"id":"70000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","event_key":"jump:1","kind":"stunt","amount":25}]},
 {"user_id":"20000000-0000-4000-8000-000000000002","name":"Bob","vehicle_id":"rally","elapsed_ms":null,"recoveries":0,"rewards":[]}]}');
do $$ begin
 assert (select active from public.vehicle_catalog where id='spy');
 assert (select not active from public.vehicle_catalog where id='gt3');
 assert (select vehicle_id='spy' from public.competition_results where user_id='10000000-0000-4000-8000-000000000001');
 assert (select vehicle_id='spy' and amount=25 from public.money_movements where user_id='10000000-0000-4000-8000-000000000001');
 assert (public.garage_state('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','spy')->>'balance')::integer=25;
 begin
  update public.competition_participants set vehicle_id='unknown-car' where user_id='10000000-0000-4000-8000-000000000001';
  raise exception using errcode='XX001',message='Unknown car accepted';
 exception when foreign_key_violation then null; end;
end $$;
reset role;
rollback;


begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('10000000-0000-4000-8000-000000000001','truck-a@test.invalid','{"display_name":"Alice"}'),
 ('20000000-0000-4000-8000-000000000002','truck-b@test.invalid','{"display_name":"Bob"}');
set local role service_role;
select public.sync_race_competition('{
 "match_id":"40000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","round_number":1,"room_code":"ABCDEF12","host_user_id":"10000000-0000-4000-8000-000000000001","target_points":15,"phase":"countdown",
 "members":[{"user_id":"10000000-0000-4000-8000-000000000001","vehicle_id":"truck"},{"user_id":"20000000-0000-4000-8000-000000000002","vehicle_id":"rally"}]}');
select public.settle_competition_round('{
 "id":"50000000-0000-4000-8000-000000000001","match_id":"40000000-0000-4000-8000-000000000001","round_number":1,"target_points":15,"room_code":"ABCDEF12","course_id":"serra-circuit-race-v3","winner_user_id":"10000000-0000-4000-8000-000000000001",
 "entries":[{"user_id":"10000000-0000-4000-8000-000000000001","name":"Alice","vehicle_id":"truck","elapsed_ms":50000,"recoveries":1,"rewards":[{"id":"70000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","event_key":"jump:1","kind":"stunt","amount":25}]},
 {"user_id":"20000000-0000-4000-8000-000000000002","name":"Bob","vehicle_id":"rally","elapsed_ms":null,"recoveries":0,"rewards":[]}]}');
do $$ begin
 assert (select active from public.vehicle_catalog where id='truck');
 assert (select not active from public.vehicle_catalog where id='gt3');
 assert (select vehicle_id='truck' from public.competition_results where user_id='10000000-0000-4000-8000-000000000001');
 assert (select vehicle_id='truck' and amount=25 from public.money_movements where user_id='10000000-0000-4000-8000-000000000001');
 assert (public.garage_state('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','truck')->>'balance')::integer=25;
 begin
  update public.competition_participants set vehicle_id='unknown-car' where user_id='10000000-0000-4000-8000-000000000001';
  raise exception using errcode='XX001',message='Unknown car accepted';
 exception when foreign_key_violation then null; end;
end $$;
reset role;
rollback;


begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('10000000-0000-4000-8000-000000000001','police-a@test.invalid','{"display_name":"Alice"}'),
 ('20000000-0000-4000-8000-000000000002','police-b@test.invalid','{"display_name":"Bob"}');
set local role service_role;
select public.sync_race_competition('{
 "match_id":"40000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","round_number":1,"room_code":"ABCDEF12","host_user_id":"10000000-0000-4000-8000-000000000001","target_points":15,"phase":"countdown",
 "members":[{"user_id":"10000000-0000-4000-8000-000000000001","vehicle_id":"police"},{"user_id":"20000000-0000-4000-8000-000000000002","vehicle_id":"rally"}]}');
select public.settle_competition_round('{
 "id":"50000000-0000-4000-8000-000000000001","match_id":"40000000-0000-4000-8000-000000000001","round_number":1,"target_points":15,"room_code":"ABCDEF12","course_id":"serra-circuit-race-v3","winner_user_id":"10000000-0000-4000-8000-000000000001",
 "entries":[{"user_id":"10000000-0000-4000-8000-000000000001","name":"Alice","vehicle_id":"police","elapsed_ms":50000,"recoveries":1,"rewards":[{"id":"70000000-0000-4000-8000-000000000001","round_id":"50000000-0000-4000-8000-000000000001","event_key":"jump:1","kind":"stunt","amount":25}]},
 {"user_id":"20000000-0000-4000-8000-000000000002","name":"Bob","vehicle_id":"rally","elapsed_ms":null,"recoveries":0,"rewards":[]}]}');
do $$ begin
 assert (select active from public.vehicle_catalog where id='police');
 assert (select not active from public.vehicle_catalog where id='gt3');
 assert (select vehicle_id='police' from public.competition_results where user_id='10000000-0000-4000-8000-000000000001');
 assert (select vehicle_id='police' and amount=25 from public.money_movements where user_id='10000000-0000-4000-8000-000000000001');
 assert (public.garage_state('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','police')->>'balance')::integer=25;
 begin
  update public.competition_participants set vehicle_id='unknown-car' where user_id='10000000-0000-4000-8000-000000000001';
  raise exception using errcode='XX001',message='Unknown car accepted';
 exception when foreign_key_violation then null; end;
end $$;
reset role;
rollback;
