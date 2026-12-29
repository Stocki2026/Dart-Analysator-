# Dartwurf-Analysator

## [⬇ Dartwurf-Analysator.exe herunterladen](https://github.com/Stocki2026/Dart-Analysator-/raw/main/Dartwurf-Analysator.exe)

Für Windows 10 und 11, 48 MB. Herunterladen, doppelklicken, werfen. Windows warnt beim Herunterladen und beim ersten Start, weil die Datei keine gekaufte Signatur hat. Im Browser wählst du „Beibehalten“, danach „Weitere Informationen“ und „Trotzdem ausführen“.

### Windows blockiert die EXE? [Fassung ohne EXE herunterladen](https://github.com/Stocki2026/Dart-Analysator-/raw/main/Dartwurf-Analysator-Browser.zip)
Smart App Control in Windows 11 lässt Programme ohne gekaufte Signatur oft nicht zu. Diese ZIP (42 MB) enthält dasselbe Programm als eine Datei für den Browser: ZIP entpacken, `Dartwurf-Analysator.html` doppelklicken, mit Edge oder Chrome öffnen und den Kamerazugriff erlauben. Lass die Datei immer am selben Ort liegen, denn der Browser merkt sich deine Würfe zu diesem Ort. Würfe aus der EXE übernimmt sie nicht.

Das Programm beobachtet deinen Dartwurf mit einer Kamera, zeigt dir deine Armbewegung und sagt dir, woran Fehler liegen können. Es öffnet sich in einem eigenen Fenster von Microsoft Edge, das in Windows schon enthalten ist, oder von Google Chrome. Es gibt keine Installation und keine Anmeldung.

Kamerabilder, Videos und Messwerte bleiben auf deinem Gerät. Nur wenn du einen Scolia-Automaten verbindest, gehen dessen Seriennummer und dein Zugangsschlüssel an Scolia.

![Startseite](bilder/start.png)

## So geht es
1. Programm starten und ein Profil mit Name, Wurfarm und Körpergröße anlegen. Die Sprachausgabe stellst du unter **Einstellungen** ein.
2. Den Laptop seitlich neben den Wurfarm stellen, etwa 2 m entfernt und auf Schulterhöhe. Kopf, Hüfte und der ganze gestreckte Arm müssen im Bild sein. Für gutes Licht sorgen.
3. **Kameras starten**, den Kamerazugriff erlauben und werfen. Würfe werden von selbst erkannt.
4. Auf der gezeichneten Scheibe anklicken, wo der Dart steckt, oder die Treffer automatisch eintragen lassen.

## Nach dem Wurf
Die Bewegung deiner Wurfhand bleibt als farbiger Bogen im Bild stehen, vom Heben des Arms bis zum Ende: Wurf 1 blau, Wurf 2 orange, Wurf 3 pink. 3 Sekunden nach dem dritten Bogen verschwinden sie. Mit **Vollbild** oben rechts im Bild, der Taste F oder einem Doppelklick füllt die Kamera den ganzen Bildschirm. Dazu läuft die Armbewegung in Zeitlupe. Wann und wie lange, stellst du unter **Einstellungen** ein, dort lässt sich die Wiederholung auch ganz abschalten.

Jeder erkannte Wurf wird eingetragen, auch wenn der Arm kurz schlecht zu sehen war. Dann fehlen nur einzelne Messwerte, und das Programm sagt es dir. Winken, Darts reichen oder ziehen sortiert es meist aus. Nach drei Würfen merkt es sich auch, wo du stehst, und zählt Bewegungen weit daneben nicht. War es doch ein Wurf, klickst du innerhalb von 20 Sekunden auf **Doch ein Wurf**. Zählt etwas als Wurf, das keiner war, klickst du auf **War kein Wurf**. Ab 15 Würfen und 3 markierten Fehlwürfen sortiert das Programm ähnliche Bewegungen von selbst aus. Das Gelernte bleibt auf deinem Gerät und lässt sich unter **Personen** zurücksetzen.

## Tagesanalyse
Tipps bekommst du nur, wenn du die **Tagesanalyse** öffnest. Ab 9 Würfen und 20 Treffern vergleicht sie dich mit deinen eigenen besten Würfen, ab 30 Treffern prüft sie, welche Abweichung mit deinen Fehlwürfen zusammenhängt.

![Tagesanalyse mit Beispielwerten](bilder/tag.png)

## Mehrere Personen
Unter **Personen** legst du für alle, die mitwerfen, ein Profil an. Oben wählst du aus, wer gerade wirft. Jede Person hat eigene Würfe, Ziele und Auswertungen. Eine falsche Zuordnung lässt sich beim Wurf ändern.

## Mitschnitt
Während die Kameras laufen, speichert das Programm das Bild der Seitenkamera ohne Ton auf deinem Laptop, höchstens 5 GB. Unter **Mitschnitte** siehst du die Aufnahmen an, löschst sie oder schaltest das Mitschneiden ab. Sag allen Bescheid, die im Bild zu sehen sind.

## Treffer automatisch eintragen
Unter **Treffer** wählst du, woher die Treffer kommen. Korrigieren von Hand geht immer.

- **Scolia-Automat:** Du brauchst einen eigenen Zugangsschlüssel von Scolia. Er wird nur in deinem Browser gespeichert. Das Programm empfängt nur Treffer und ändert nichts am Automaten.
- **Kamera an der Scheibe:** Eine zusätzliche Webcam schräg vor der Scheibe erkennt, wo der Dart steckt.
- **Kamera auf den Scolia-Bildschirm:** Eine zweite Webcam filmt den Bildschirm, auf dem Scolia die Scheibe mit den Treffern zeigt. In der Browser-Fassung kannst du auch das Fenster freigeben. Das Programm wertet nur das sichtbare Bild auf deinem Gerät aus und fragt nichts bei Scolia ab. Wichtig: Scolia verbietet in seinen Nutzungsbedingungen (Abschnitt 7.1) das automatische Auslesen und kann dein Konto einschränken.
- **Von Hand:** Du klickst den Treffer an.

![Trefferquellen](bilder/treffer.png)

## Fortschritt
**Fortschritt** zeigt über Tage und Wochen, ob du genauer und gleichmäßiger wirst. Mit **Vergleich** legst du einen Wurf über deinen besten.

![Fortschritt mit Beispielwerten](bilder/fortschritt.png)

## Mehr Kameras und Handy-Zeitlupe
Unter **Kameras** kannst du beliebig viele hinzufügen und für jede die Position wählen. Die Seitenkamera ist Pflicht, das kann auch ein Handy sein, das als Webcam verbunden ist. Bricht seine Verbindung ab, verbindet sich das Programm von selbst neu. Eine zweite hinter dir zeigt, ob der Ellbogen zur Seite ausweicht.

![Kameras und Positionen](bilder/kameras.png)

Tempo und Wurfrichtung misst das Programm erst ab 100 Bildern pro Sekunde. Dafür ein Zeitlupenvideo vom Handy, von der Seite gefilmt, mit **Video öffnen** auswerten.

## Stand und Grenzen
- Geprüft mit Google Chrome unter Linux, mit echten Dartvideos und simulierten Kameras, auch mit einer nachgestellten Handykamera, die über WLAN stockt. Die EXE lief dort in einer Windows-Nachbildung (Wine). **Auf einem echten Windows-Rechner ist sie noch nicht getestet.**
- Die automatischen Treffer sind noch nicht mit einem echten Scolia-Automaten und nicht mit einer echten Webcam an der Scheibe oder vor dem Scolia-Bildschirm geprüft.
- Der Abgleich mehrerer Kameras ist nur mit künstlichen Daten geprüft.
- Winkel sind Schätzungen aus dem Bild. Die Grenzwerte sind Startwerte.
- Den genauen Moment des Loslassens und den Griffdruck misst das Programm nicht.
- Die Tipps stammen aus Studien und von Trainern. Die Quellen stehen im Programm unter **Hilfe**.

## Für Entwickler
`npm install`, `npm start` (Fenster mit Electron), `npm test`, `npm run exe` (Windows-EXE, braucht Go und go-winres). Der Programmcode liegt in `src`, das Startprogramm in `starter`.

Die Körpererkennung ist [MediaPipe](https://github.com/google-ai-edge/mediapipe) von Google, Apache-Lizenz 2.0 (`src/vendor`).
