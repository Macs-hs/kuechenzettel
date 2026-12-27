# Küchenzettel

Private Einkaufsliste mit Rezepten und Menüs. Hier liegt nur der Programmcode. Die Daten liegen in Firebase und sind nur nach Anmeldung mit einem freigeschalteten Google-Konto lesbar.

- `index.html`: die App
- `kz.js`: Anmeldung, Daten und Bilder über Firebase
- `config.js`: Zugangsdaten des Firebase-Projekts (nicht geheim)
- `rezept.js`: liest Zutaten, Schritte und Zeiten aus einer Rezeptseite
- `cloudflare-worker.js`: kleiner Dienst bei Cloudflare, der Rezeptseiten abholt und bei abgelaufenen Timern weckt (läuft nicht hier)
- `sw.js`, `manifest.webmanifest`: Installation und Start ohne Netz
- `firestore.rules`: Vorlage für die Zugriffsregeln, ohne echte Adressen
