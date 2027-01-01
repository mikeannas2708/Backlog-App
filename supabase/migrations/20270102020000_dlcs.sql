-- DLCs eines Spiels, eigene Angaben dazu und die Zuordnung von Achievements zu DLCs.
alter table app.games add column dlcs text, add column dlcs_at double precision not null default 0;
alter table app.entries add column dlcs text not null default '{}';
create table app.steam_apps (
  user_id integer primary key references app.users on delete cascade,
  ids text not null check (length(ids) <= 120000)
);
create table app.ach_sets (
  user_id integer not null references app.users on delete cascade,
  game_id integer not null references app.games on delete cascade,
  ach_id text not null, dlc text not null,
  primary key (user_id, game_id, ach_id)
);
create index ach_sets_game on app.ach_sets (game_id);
alter table app.steam_apps enable row level security;
alter table app.ach_sets enable row level security;
