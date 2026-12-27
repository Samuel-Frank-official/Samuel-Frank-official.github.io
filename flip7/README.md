# Flipbuch

Punkte-Tracker für Flip 7 (normale Edition und „Voll fies“) mit Codes, festen Runden und Statistik.
Läuft als reine Webseite auf GitHub Pages, die Daten liegen in Firebase (kostenloser Spark-Tarif, keine Zahlungsdaten nötig).

Zum Anschauen ohne Einrichten: `…/flip7/?demo`

## Einrichten (etwa 10 Minuten, nur einmal)

1. **Projekt anlegen:** <https://console.firebase.google.com> öffnen, neues Projekt, Google Analytics ausschalten.
   Im Spark-Tarif bleiben, nicht auf Blaze wechseln.
2. **Anonyme Anmeldung einschalten:** Authentication, „Jetzt starten“, Anmeldemethode „Anonym“ aktivieren.
   Niemand braucht ein Konto, jedes Gerät bekommt nur eine zufällige Kennung.
3. **Datenbank anlegen:** Firestore Database, Datenbank erstellen, Standort `europe-west3` (Frankfurt), **Produktionsmodus**.
4. **Regeln einspielen:** Firestore Database, Reiter „Regeln“. Alles löschen, den Inhalt von [`firestore.rules`](firestore.rules) einfügen, „Veröffentlichen“.
   Ohne diesen Schritt geht nichts, denn hier steht, wer was darf.
5. **Web-App registrieren:** Projekteinstellungen, Meine Apps, Symbol `</>`, Name egal, ohne Hosting.
   Die vier Werte `apiKey`, `authDomain`, `projectId` und `appId` in [`js/config.js`](js/config.js) eintragen und committen.
6. **Gleich danach die Seite öffnen und einrichten.** Wer als Erster einrichtet, ist Admin. Den Admin-Code sofort in den Passwortmanager.
7. **Kontrolle:** Zahnrad, „Rechte testen“. Alle Punkte müssen einen Haken haben.

Die Werte in `config.js` sind kein Passwort und dürfen öffentlich sein. Der Schutz steckt in den Regeln.

## Wer darf was

| Code | Sieht | Darf ändern |
|---|---|---|
| Admin-Code | alles | alles |
| Familien-Code (Zuschauer) | alles | nichts |
| Sitzungscode (Gast) | nur diese eine Sitzung | nichts |

- Unter „Zugänge“ kann jeder Admin weitere Admin- und Zuschauer-Codes anlegen, am besten einen pro Person. Einen Code löschen sperrt alle aus, die ihn benutzen.
- Codes kann man auch als Link oder QR-Code teilen: `…/flip7/#CODE`

## Begriffe

- **Runde:** feste Gruppe, die oft zusammen spielt
- **Sitzung:** ein Spieleabend mit eigenem Code, kann mehrere Spiele enthalten
- **Durchgang:** einmal Karten ziehen, bis alle fertig sind

## Gut zu wissen

- **Admin-Code verloren?** Firebase-Konsole, Firestore, Sammlung `codes`: Das Dokument mit `role: admin` heißt wie der Code.
- **Am iPhone** hat die App am Home-Bildschirm einen eigenen Speicher, dort den Code einmal neu eingeben.
- **Kein Empfang?** Eintragen geht weiter und wird nachgeschickt, sobald wieder Netz da ist.
- **Gratis-Grenzen:** 50.000 Lese- und 20.000 Schreibvorgänge pro Tag. Wird es zu viel, pausiert die App bis zum nächsten Tag, es kostet nichts.

## Dateien

| Datei | Inhalt |
|---|---|
| `js/rules.js` | Wertung beider Editionen, Spielstand |
| `js/stats.js` | Statistik |
| `js/store-firebase.js` | Speicher über Firebase |
| `js/store-demo.js` | Speicher für die Demo, nur im Browser |
| `js/app.js`, `js/ui.js`, `css/app.css` | Oberfläche |
| `firestore.rules` | Rechte |

Schriften: Boldonse und Outfit (SIL Open Font License, siehe `fonts/`). Privates Fanprojekt, nicht vom Verlag.
