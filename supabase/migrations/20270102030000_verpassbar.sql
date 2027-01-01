-- Verpassbare Achievements laut Guides der Steam-Community, und der eigene Widerspruch dazu.
alter table app.games add column hints text, add column hints_at double precision not null default 0, add column hints_try double precision not null default 0;
alter table app.missable add column no boolean not null default false;
