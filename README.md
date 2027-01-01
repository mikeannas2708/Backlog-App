# Backlog/Spielesammlung

Browser-App für deinen Videospiel-Backlog: Listen, Bewertungen mit halben Sternen, Achievements, Freunde und Wishlist mit Steam-Angeboten.

**App öffnen:** <https://mikeannas2708.github.io/Backlog-App/> · [Patch Notes](CHANGELOG.md)

## Aufbau

| Teil | Ordner | Läuft auf |
| --- | --- | --- |
| Oberfläche (React) | `client/` | GitHub Pages |
| Login, Freunde, Abfragen bei Steam und RetroAchievements | `supabase/functions/api/` | Supabase Edge Function |
| Datenbank | `supabase/migrations/` | Supabase Postgres |

Jede Änderung auf `main` wird getestet und die Oberfläche automatisch veröffentlicht. Änderungen an der Funktion oder der Datenbank müssen zusätzlich bei Supabase eingespielt werden.

## Gut zu wissen

- **Verpassbare Achievements:** RetroAchievements liefert diese Angabe mit. Für bekannte Steam-Spiele steht sie mit Quelle in `supabase/functions/api/listed.js`, bei den übrigen wertet die App Achievement-Guides der Community aus (`supabase/functions/api/missable.js`, je Spiel höchstens alle 60 Tage), den Rest markierst du selbst. Freunde sehen deine Markierungen.
- **DLCs:** Welche Achievements zu einem DLC gehören, kommt von Steam, sofern das Studio es eingetragen hat. Für einige Spiele steht es in `supabase/functions/api/sets.js`, sonst ordnen die Nutzer selbst zu. Welche DLCs jemand besitzt, gibt Steam nicht öffentlich heraus, deshalb lässt sich die eigene Kaufübersicht einfügen.
- **Designs:** Farben stehen als `[data-theme=…]` am Ende von `client/src/style.css`, die Auswahl und die Hintergründe in `client/src/design.tsx`. Alle Bilder in `client/src/art` sind eigens für die App gezeichnet und entstehen aus Code: `node scripts/bilder/bauen.mjs` baut sie neu.
- **Trophäen ohne Anbindung:** Für PlayStation, Xbox und PC-Spiele aus der Spieledatenbank übernimmt die App die Achievements der Steam-Fassung, der Nutzer hakt von Hand ab. Ohne Steam-Fassung fügt er eine eigene Liste ein (`handList` in `app.js`).
- **RetroAchievements** braucht deinen kostenlosen API-Schlüssel (im Konto eintragen). Steam braucht keinen: Den eigenen Fortschritt liest die App nach „Mit Steam verbinden“ aus dem öffentlichen Profil. Ändert Steam diese Seite, muss `steamUnlockedPublic` in `sources.js` angepasst werden.
- **Suche:** Sie fragt Steam, RetroAchievements und die Spieledatenbank IGDB gleichzeitig. Die Spielelisten von RetroAchievements liegen in der eigenen Datenbank und werden wöchentlich erneuert. Der Zugang zu IGDB (kostenlos, über ein Twitch-Konto) steht als `IGDB_CLIENT_ID` und `IGDB_CLIENT_SECRET` in den Secrets der Supabase-Funktion. Fehlt er, findet die Suche nur Spiele von Steam und RetroAchievements.
- **Preise:** Steam fragt die App direkt. GOG ebenfalls. Den günstigsten Preis aller offiziellen PC-Shops liefert GG.deals, dafür steht ein kostenloser Schlüssel als `GGDEALS_KEY` in den Secrets der Supabase-Funktion. Switch-Preise kommen vom Nintendo eShop.
- **Einladungscode:** Neue Konten gibt es nur mit Code. Er steht in der Tabelle `app.config`, den fertigen Link zeigt die App unter „Freunde“.
- **Passwort vergessen:** Jeder Nutzer hat einen Notfallcode, mit dem er sein Passwort zurücksetzt. Die App verschickt keine E-Mails.

## Entwickeln

`npm install`, dann `npm run api` und in einem zweiten Terminal `npm run dev`. Eine Datenbank muss nicht installiert werden.
Tests: `npm test`. Mit jeder neuen Version die Nummer in `package.json` erhöhen und oben in `CHANGELOG.md` eintragen, was neu ist.
