-- Eigenes Hintergrundbild, getrennt vom Konto wie das Profilbild. Die Kennung im Konto ändert sich mit jedem Bild, damit Geräte ihre Kopie nur bei Bedarf erneuern.
alter table app.users add column background text;
create table app.backgrounds (
  user_id integer primary key references app.users on delete cascade,
  image text not null check (length(image) <= 900000)
);
alter table app.backgrounds enable row level security;
