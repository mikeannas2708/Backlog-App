-- Spielelisten von RetroAchievements für die gemeinsame Suche.
create table app.ra_consoles (id integer primary key, name text not null, listed_at double precision not null default 0, fetched_at double precision not null default 0);
create table app.ra_games (id integer primary key, console_id integer not null references app.ra_consoles on delete cascade, title text not null, icon text, words text not null);
create index ra_games_console on app.ra_games (console_id);
alter table app.ra_consoles enable row level security;
alter table app.ra_games enable row level security;
-- Die Auswahl kennt jetzt mehr Plattformen. Die App lädt sie beim nächsten Öffnen des Spiels neu.
update app.games set platforms = null where source = 'igdb';
