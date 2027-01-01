-- Lieblingsspiele stehen auf der Profilseite, die Freunde sehen, ganz oben.
alter table app.entries add column favorite boolean not null default false;
