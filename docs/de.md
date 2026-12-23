# iOS-Kurzbefehle

Starte Gladys-Szenen aus der App **Kurzbefehle** auf iPhone, iPad, Mac und Apple Watch, und damit
mit **Siri** („Hey Siri, GuteNacht“), vom Home-Bildschirm, aus dem Kontrollzentrum oder aus einer
Automation von iOS (Wecker gestoppt, CarPlay verbunden, NFC-Tag…). Der Kurzbefehl ruft Gladys mit
der Aktion „Inhalte von URL abrufen“ auf; Gladys löst den Szenenauslöser „Kurzbefehl empfangen“
aus, mit dem Namen des Kurzbefehls, einem Text und einer Zahl. Eine Szene kann sogar antworten:
Der Kurzbefehl bekommt den Text zurück, und Siri sagt ihn.

> Ohne die Hardware entwickelt: Rückmeldungen willkommen. Die Integration wurde gegen die
> Anfragen geschrieben und getestet, die die App Kurzbefehle sendet, ohne iPhone zur Hand. Erzähl
> uns auf [GitHub](https://github.com/guim31/gladys-raccourcis-ios/issues), wie es läuft.

## Was du brauchst

- Gladys 5.2 oder neuer.
- Ein iPhone, iPad, einen Mac oder eine Apple Watch mit der App Kurzbefehle (seit iOS 13
  eingebaut).
- Zu Hause: das Telefon im selben Netz wie Gladys (WLAN des Hauses). Unterwegs: Gladys Plus, ein
  VPN oder ein Reverse-Proxy (siehe „Unterwegs“ weiter unten).

## Erste Schritte

### 1. Die Integration installieren

Integrationen → nach „iOS Shortcuts“ suchen → Installieren. Die Integration startet einen
zweiten kleinen Container, `receiver`, der auf einem von Gladys gewählten Port auf die
Kurzbefehle hört.

### 2. Ein Token wählen

Wähle in der Konfiguration der Integration ein **geheimes Token** mit mindestens 12 Zeichen
(Buchstaben und Ziffern, ohne Leerzeichen: Es steht in einer URL) und speichere. Jeder
Kurzbefehl sendet es; eine Anfrage ohne es wird abgelehnt.

### 3. Den Kurzbefehl erstellen

Der Konfigurationsbildschirm zeigt die zu verwendende URL mit Adresse und Port deines Gladys, zum
Beispiel `http://192.168.1.20:41235/shortcut`. In der App Kurzbefehle:

1. Tippe auf **+** (neuer Kurzbefehl) und benenne ihn, zum Beispiel **GuteNacht**.
2. **Aktion hinzufügen** → suche **Inhalte von URL abrufen** (Get Contents of URL).
3. Gib im Feld URL die URL des Konfigurationsbildschirms ein, gefolgt von
   `?shortcut=GuteNacht&token=` und deinem Token.

Das ist ein vollständiger Kurzbefehl: Starte ihn, und die Szenen mit dem Auslöser „Kurzbefehl
empfangen“ und dem Namen `GuteNacht` starten. Die Aktion zeigt die URL in Blau, und „Mehr
anzeigen“ klappt Methode, Header und Anfragetext auf.

Um einen Text oder eine Zahl zu senden, klappe **Mehr anzeigen** auf:

1. **Methode**: POST.
2. **Anfragetext** (Request Body): JSON.
3. **Neues Feld hinzufügen** → Text, Schlüssel `shortcut`, Wert `GuteNacht`; ebenso für `text`
   (zum Beispiel die Variable einer vorher platzierten Aktion „Text diktieren“) und, als Zahl,
   `number`.

Das Token kann dann in der URL bleiben (`?token=…`), in ein Textfeld `token` gehen oder in einen
Header `Authorization` mit dem Wert `Bearer`, gefolgt von einem Leerzeichen und dem Token.

### 4. Siri fragen

Siri startet einen Kurzbefehl über seinen Namen: „Hey Siri, GuteNacht“. Der Kurzbefehl erscheint
auch im Kurzbefehle-Widget, auf der Apple Watch und in den Automationen der App Kurzbefehle (Tab
Automation → +), die ihn bei einem Ereignis des Telefons starten.

## Parameter

| Parameter  | Wo                        | Was                                                                 |
| ---------- | ------------------------- | ------------------------------------------------------------------- |
| `shortcut` | Query, JSON oder Formular | Name des Kurzbefehls, Pflicht, höchstens 100 Zeichen                |
| `text`     | Query, JSON oder Formular | Freier Text (ein diktierter Satz…), bei 1000 Zeichen abgeschnitten  |
| `number`   | Query, JSON oder Formular | Eine Zahl; `21.5` und `21,5` werden beide gelesen                   |
| `sender`   | Query, JSON oder Formular | Wer ihn startet (eine Person, ein Telefon), höchstens 64 Zeichen    |
| `wait`     | Query, JSON oder Formular | Sekunden Wartezeit auf die Antwort einer Szene: 0 (Standard) bis 25 |
| `token`    | Query, JSON oder Formular | Das geheime Token (oder der Header `Authorization: Bearer <Token>`) |

Ein Name mit Leerzeichen oder Akzenten geht im JSON-Text leichter als in der URL.

## Die Antwort

Gladys antwortet immer in JSON, zum Beispiel:

```json
{ "ok": true, "shortcut": "GuteNacht", "text": "An Gladys gesendet.", "answered": false }
```

`text` ist das, was der Kurzbefehl anzeigen oder Siri sagen lassen kann: Füge **Wörterbuchwert
abrufen** (Schlüssel `text`) hinzu, dann **Text sprechen** oder **Ergebnis anzeigen**. Ohne
`wait` kommt die Antwort sofort mit dem Standardtext. Mit `wait` (zum Beispiel 5 im JSON) hält
Gladys die Anfrage offen, bis eine Szene sie mit der Aktion „Dem Kurzbefehl antworten“
beantwortet, und `text` ist diese Antwort (`answered` ist dann `true`). Ohne Antwort innerhalb
von `wait` Sekunden kommt der Standardtext zurück.

Bei einem Fehler ist `ok` gleich `false`, `error` nennt den Code und `text` die Erklärung, in der
Sprache der Konfiguration: Token fehlt (401), `shortcut` fehlt oder `number` unlesbar (400), zu
viele Kurzbefehle auf einmal (429), Integration nicht bereit (503).

## Unterwegs

Die URL des Konfigurationsbildschirms funktioniert nur im Netz des Hauses.

- **Gladys Plus**: Erstelle in Gladys Plus einen Open-API-Schlüssel (Einstellungen → Open API) und füge ihn in den Block „Gladys-Plus-Webhooks“ unten auf dem Konfigurationsbildschirm ein. Der Block zeigt dann eine öffentliche URL (sie enthält deinen Open-API-Schlüssel von Gladys Plus: Behalte sie für
  dich). Nimm sie im Kurzbefehl, gefolgt von `?token=` und deinem Token. Die Parameter sind
  dieselben; Gladys wartet dort höchstens 4 Sekunden auf die Antwort einer Szene (`wait` ist auf
  4 begrenzt). Eine Antwort, die Gladys nicht geben konnte, kommt mit dem Status 424 zurück.
- **VPN** (WireGuard, Tailscale…): Die URL des Hauses funktioniert unverändert.
- **Reverse-Proxy**: Gib den Port des Empfängers nur über HTTPS frei (das Token reist in der Anfrage mit). Alle Anfragen kommen dann von der Adresse des Proxys: Falsche Tokens, die dorthin gesendet werden (etwa eines pro Sekunde), bremsen auch deine Telefone.

Die Adresse auf dem Konfigurationsbildschirm ist die, mit der dein Browser Gladys erreicht: Öffne
ihn aus dem Netz des Hauses, um die lokale Adresse zu bekommen.

## Das Gerät

Die Integration bietet ein Gerät an, **iOS-Kurzbefehle**, im Tab Entdecken. Zu Gladys
hinzugefügt, zeigt es:

- **Letzter Kurzbefehl**: den Namen des zuletzt empfangenen Kurzbefehls, mit seinem Absender,
  falls er einen sendet;
- **Zuletzt empfangener Text**: den `text` des letzten Kurzbefehls, der einen gesendet hat (bei
  200 Zeichen abgeschnitten).

Die Szenen brauchen das Gerät nicht: Der Auslöser trägt alles.

## Dashboard

Das Widget **Letzte Kurzbefehle** listet die fünf zuletzt empfangenen Kurzbefehle auf, die
neuesten zuerst: Name, Uhrzeit und Absender, und ein grünes Abzeichen, wenn eine Szene
geantwortet hat. Ein Tippen zeigt Text und Zahl. Die Einstellung „Text und Zahl anzeigen“ blendet
sie auf einem Dashboard aus, das andere sehen.

## Szenen

### Auslöser

**Kurzbefehl empfangen**: Ein Kurzbefehl hat Gladys aufgerufen. Filter: der Name des
Kurzbefehls und der Absender, genau (Groß- und Kleinschreibung zählt), leer für alle. Variablen
für die Aktionen: Name des Kurzbefehls, empfangener Text, empfangene Zahl, Absender und Uhrzeit.

### Aktion

**Dem Kurzbefehl antworten**: der Text, den der Kurzbefehl zurückbekommt, damit Siri ihn sagt.
Der Text nimmt die Variablen der Szene an, zum Beispiel `Im Wohnzimmer sind es
{{0.0.last_value}} °C` nach einer Aktion, die den Temperatursensor liest. Die Aktion antwortet dem
ältesten noch wartenden Kurzbefehl oder dem, dessen Name angegeben ist: Setze in dieses Feld die Variable „Name des Kurzbefehls“ des Auslösers, um genau dem Kurzbefehl zu antworten, der die Szene gestartet hat. Der Kurzbefehl muss
`wait` senden, sonst wartet niemand und die Aktion schlägt fehl.

### Szenenideen

- „Hey Siri, GuteNacht“: Lichter aus, Rollläden zu, Alarm scharf.
- „Hey Siri, Temperatur“: den Temperatursensor lesen, dann „Dem Kurzbefehl antworten“ mit dem
  Wert; der Kurzbefehl sagt ihn.
- Eine iOS-Automation „wenn ich den Wecker stoppe“ startet einen Kurzbefehl `Aufwachen`: Heizung
  und Kaffeemaschine.
- Ein Kurzbefehl „Notiz fürs Haus“ diktiert einen Satz (Text diktieren) und sendet ihn als
  `text`: Die Szene schickt ihn als Nachricht an die Familie, mit der Variable „Empfangener
  Text“.

## Ohne Telefon testen

In der Konfiguration der Integration löst die Aktion **Kurzbefehl simulieren** „Kurzbefehl
empfangen“ aus, als hätte das Telefon ihn gesendet (Absender „Gladys“): genug, um eine Szene zu
testen. Von einem Computer im Netz macht
`curl "http://<gladys>:<port>/shortcut?shortcut=Test&token=<Token>"` dasselbe über den
Empfänger.

## Fehlerbehebung

- **Der Kurzbefehl zeigt „Token fehlt oder ist falsch.“**: Das Token der URL ist nicht das der
  Konfiguration (Groß- und Kleinschreibung zählt).
- **„Die Kurzbefehle-Integration … ist nicht bereit“**: Die Integration startet oder ist
  gestoppt; prüfe unter Integrationen, ob sie läuft.
- **Nichts passiert und der Kurzbefehl wartet**: Das Telefon ist nicht im Netz des Hauses, oder
  der Port ist falsch (der Konfigurationsbildschirm zeigt den richtigen, sobald die Integration
  läuft).
- **Die Szene startet nicht**: Der Name im Auslöser muss genau der gesendete `shortcut` sein;
  sieh im Widget nach, das den empfangenen Namen zeigt.
- **Siri sagt „An Gladys gesendet.“ statt der Antwort**: Füge dem Kurzbefehl `wait` hinzu und
  prüfe, dass die Szene „Dem Kurzbefehl antworten“ in dieser Zeit erreicht.

## Grenzen

- Zwei Kurzbefehle pro Sekunde und Telefon (höchstens zehn auf einmal); höchstens 25 Sekunden
  Wartezeit (4 über Gladys Plus).
- Der Name des Kurzbefehls wird genau verglichen (Groß- und Kleinschreibung und Akzente zählen).
- Nichts wird gepuffert: Ist Gladys nicht erreichbar, bekommt der Kurzbefehl einen Fehler, und
  seine Szenen starten nicht später.
- Die Integration sieht nicht, wer einen Kurzbefehl startet: Sende `sender`, wenn es wichtig ist.
- Der Verlauf (die letzten 20 Kurzbefehle mit ihrem Text) wird unter `/data` der Integration
  gespeichert.
