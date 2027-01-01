-- Spiele für PlayStation und Nintendo Switch kommen aus der Spieledatenbank IGDB.
alter table app.games drop constraint games_source_check;
alter table app.games add constraint games_source_check check (source in ('steam', 'ra', 'igdb', 'manual'));
