-- Nur eine über die Steam-Anmeldung bestätigte Steam-ID darf ein Passwort zurücksetzen, keine von Hand eingetragene.
alter table app.users add column steam_verified boolean not null default false;
-- Die bisherigen Verknüpfungen stammen laut Protokoll aus bestätigten Steam-Anmeldungen.
update app.users set steam_verified = true where steam_id is not null;
