-- Alles liegt in einem eigenen Schema, das die öffentliche Supabase-Schnittstelle nicht ausliefert.
-- Zugriff hat nur die Funktion "api", die Anmeldung und Rechte selbst prüft.
create schema if not exists app;
revoke all on schema app from public;

create table app.config (key text primary key, value text not null);
insert into app.config values
  ('secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')),
  ('invite', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));

create table app.users (
  id integer primary key generated always as identity,
  email text not null, username text not null, pw_hash text not null,
  steam_id text, steam_key text, ra_user text, ra_key text,
  share_backlog boolean not null default true, share_done boolean not null default true, share_wishlist boolean not null default true,
  created_at double precision not null
);
create unique index users_email on app.users (lower(email));
create unique index users_username on app.users (lower(username));

create table app.sessions (
  token_hash text primary key,
  user_id integer not null references app.users on delete cascade,
  expires_at double precision not null
);
create index sessions_user on app.sessions (user_id);
create table app.attempts (key text primary key, n integer not null, until double precision not null);

create table app.games (
  id integer primary key generated always as identity,
  source text not null check (source in ('steam', 'ra', 'manual')),
  ext_id text not null,
  owner_id integer references app.users on delete set null,
  title text not null, cover text, header text, description text, description_source text,
  genres text not null default '[]', trailer text, platform text, developer text, released text, guide_url text,
  price text, price_at double precision not null default 0, meta_at double precision not null default 0,
  unique (source, ext_id)
);
create index games_owner on app.games (owner_id);

create table app.entries (
  id integer primary key generated always as identity,
  user_id integer not null references app.users on delete cascade,
  game_id integer not null references app.games on delete cascade,
  status text not null check (status in ('backlog', 'playing', 'done', 'dropped', 'wishlist')),
  rating double precision check (rating between 0.5 and 5 and rating * 2 = floor(rating * 2)),
  notes text not null default '', tags text not null default '[]', guides text not null default '[]',
  trailer_url text, description text,
  created_at double precision not null, finished_at double precision,
  unique (user_id, game_id)
);
create index entries_game on app.entries (game_id);

create table app.achievement_cache (
  game_id integer primary key references app.games on delete cascade,
  items text not null, fetched_at double precision not null
);
create table app.missable (
  user_id integer not null references app.users on delete cascade,
  game_id integer not null references app.games on delete cascade,
  ach_id text not null,
  primary key (user_id, game_id, ach_id)
);
create index missable_game on app.missable (game_id);

create table app.friendships (
  from_id integer not null references app.users on delete cascade,
  to_id integer not null references app.users on delete cascade,
  accepted boolean not null default false, created_at double precision not null,
  primary key (from_id, to_id), check (from_id <> to_id)
);
create index friendships_to on app.friendships (to_id);

create table app.recommendations (
  id integer primary key generated always as identity,
  from_id integer not null references app.users on delete cascade,
  to_id integer not null references app.users on delete cascade,
  game_id integer not null references app.games on delete cascade,
  message text not null default '',
  state text not null default 'new' check (state in ('new', 'accepted', 'dismissed')),
  created_at double precision not null,
  unique (from_id, to_id, game_id)
);
create index recommendations_to on app.recommendations (to_id, state);
create index recommendations_game on app.recommendations (game_id);

-- Zweite Absicherung: Ohne Regeln kommt über die öffentlichen Rollen niemand an die Daten.
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'app' loop
    execute format('alter table app.%I enable row level security', t);
  end loop;
end $$;
