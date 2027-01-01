-- Preise weiterer Shops. Der Steam-Preis bleibt in price.
alter table app.games add column offers text, add column offers_at double precision not null default 0;
