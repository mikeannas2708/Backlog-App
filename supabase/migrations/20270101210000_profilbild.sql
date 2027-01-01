-- Profilbilder liegen getrennt von den Konten, damit nicht jede Abfrage sie mitlädt.
create table app.avatars (
  user_id integer primary key references app.users on delete cascade,
  image text not null check (length(image) <= 90000)
);
alter table app.avatars enable row level security;
