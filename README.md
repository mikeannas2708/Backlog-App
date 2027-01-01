# Speicherstand

Web-App für deinen Videospiel-Backlog: Listen, Bewertungen mit halben Sternen, Achievements, Freunde und Wishlist mit Steam-Angeboten.

## Starten

1. [Node.js](https://nodejs.org) installieren (Version 22.13 oder neuer, „LTS“ passt).
2. Den Ordner entpacken und die Startdatei doppelklicken: `start.bat` unter Windows, `start.command` auf dem Mac. Unter Linux: `npm install --omit=dev && npm start`.
3. <http://localhost:3000> öffnen und ein Konto erstellen.

Auf dem Mac blockiert das System die Datei eventuell beim ersten Mal. Dann im Terminal in diesem Ordner `npm install --omit=dev && npm start` eingeben.

## Verbinden (im Konto)

| Dienst | Ohne Schlüssel | Mit Schlüssel |
| --- | --- | --- |
| Steam | Suche, Cover, Trailer, Preise, Achievements | zusätzlich dein eigener Fortschritt |
| RetroAchievements | nichts | Suche, Achievements, verpassbare Achievements, dein Fortschritt |

## Gut zu wissen

- **Verpassbare Achievements:** RetroAchievements liefert diese Angabe mit. Steam nicht, dort markierst du sie selbst. Freunde sehen deine Markierungen.
- **Preise** werden stündlich geprüft und höchstens alle sechs Stunden neu von Steam geholt.
- **Deine Daten** liegen im Ordner `data`. Für eine Sicherung die App beenden und den ganzen Ordner kopieren.
- **Passwort vergessen:** `npm run passwort -- name@beispiel.de neuesPasswort`. Die App verschickt keine E-Mails.

## Ins Internet stellen

Solange die App nur auf deinem Rechner läuft, kommen Freunde nicht darauf. Dafür braucht sie einen Server mit HTTPS und dauerhaftem Speicher. Ein `Dockerfile` liegt bei.

| Variable | Bedeutung | Standard |
| --- | --- | --- |
| `PORT` | Port | `3000` |
| `HOST` | `0.0.0.0`, damit andere Geräte zugreifen können | `127.0.0.1` |
| `DATA_DIR` | Ordner für die Datenbank | `./data` |
| `HTTPS_ONLY` | `1`, sobald die App hinter HTTPS läuft | aus |
| `INVITE_CODE` | Nur wer diesen Code hat, kann ein Konto erstellen | aus |
| `STEAM_COUNTRY` | Land für die Preise | `de` |

## Entwickeln

`npm install`, `npm run build`, dann `npm start` und in einem zweiten Terminal `npm run dev`. Tests: `npm test`. Nach Änderungen die Version in `package.json` erhöhen und oben in `CHANGELOG.md` eintragen, was neu ist.
Der Server liegt in `server/`, die Oberfläche in `client/src/`.
