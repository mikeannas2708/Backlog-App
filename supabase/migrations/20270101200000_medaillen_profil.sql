-- Achievement-Fortschritt je Eintrag, damit Übersichten Medaillen zeigen können, ohne Steam für jedes Spiel zu fragen.
alter table app.entries add column ach_unlocked integer, add column ach_total integer, add column ach_at double precision not null default 0;
-- Kurzer Text auf der Profilseite.
alter table app.users add column bio text not null default '';
