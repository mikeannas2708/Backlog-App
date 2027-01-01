-- Achievements zum Abhaken von Hand, für Spiele ohne Anbindung (PlayStation, Xbox, selbst angelegte).
alter table app.games add column steam_app text;
create table app.ticks (
  user_id integer not null references app.users on delete cascade,
  game_id integer not null references app.games on delete cascade,
  ach_id text not null,
  primary key (user_id, game_id, ach_id)
);
create index ticks_game on app.ticks (game_id);
create table app.own_lists (
  user_id integer not null references app.users on delete cascade,
  game_id integer not null references app.games on delete cascade,
  items text not null check (length(items) <= 300000),
  primary key (user_id, game_id)
);
create index own_lists_game on app.own_lists (game_id);
alter table app.ticks enable row level security;
alter table app.own_lists enable row level security;
