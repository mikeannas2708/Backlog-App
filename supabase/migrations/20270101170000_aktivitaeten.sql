-- Was Nutzer eintragen und ändern, für den Feed ihrer Freunde. Ob ein Eintrag sichtbar ist, entscheidet sich erst beim Lesen.
create table app.activity (
  id integer primary key generated always as identity,
  user_id integer not null references app.users on delete cascade,
  game_id integer references app.games on delete cascade,
  kind text not null check (kind in ('added', 'status', 'rating', 'import')),
  status text, count integer,
  created_at double precision not null
);
create index activity_user on app.activity (user_id, created_at desc);
create index activity_game on app.activity (game_id);
alter table app.activity enable row level security;

-- Bisherige Einträge übernehmen, damit der Feed nicht leer beginnt. Gleicher Zeitpunkt heißt: gemeinsam importiert.
insert into app.activity (user_id, game_id, kind, status, count, created_at)
select user_id, case when count(*) = 1 then min(game_id) end, case when count(*) = 1 then 'added' else 'import' end, status, count(*), created_at
from app.entries group by user_id, status, created_at order by created_at;
