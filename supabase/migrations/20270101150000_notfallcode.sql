-- Prüfwert des Notfallcodes, mit dem sich ein vergessenes Passwort zurücksetzen lässt.
alter table app.users add column recovery_hash text;
