-- Plattformen zur Auswahl und wann zuletzt nach einem Hochkant-Cover gesucht wurde.
alter table app.games add column platforms text, add column cover_at double precision not null default 0;
