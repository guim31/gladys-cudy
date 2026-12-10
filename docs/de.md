# Cudy

Verfolge deinen **Cudy**-Router in Gladys Assistant: wer zu Hause ist, der Zustand von WAN und
Internet, die verbundenen Geräte und ihre Raten und, bei den 4G/5G-Routern, das Mobilfunknetz, sein
Anbieter und sein Signal. Alles bleibt in deinem lokalen Netz: Die Integration liest die
Weboberfläche des Routers wie dein Browser und ändert dort nie etwas.

Ohne die Hardware entwickelt: Rückmeldungen sind willkommen, in
[den Issues des Projekts](https://github.com/guim31/gladys-cudy/issues). Diese Integration ist nicht
mit Cudy verbunden.

## Überblick

- **Anwesenheit**: Jedes gewählte Gerät (ein Handy, ein Laptop, ein NAS am Kabel) wird ein
  Anwesenheitssensor, anwesend, solange der Router es als verbunden zeigt, im WLAN, im Mesh oder
  am Kabel.
- **Router**: WAN verbunden, die Zahl der verbundenen Geräte, die summierten Download- und
  Upload-Raten der Geräte, die Firmware-Version.
- **4G/5G** (Serien LT und P): 4G/5G verbunden, der Typ des Mobilfunknetzes, der Anbieter, das
  Signal in Balken, RSRP und SINR.
- **Szenen**: Ein verfolgtes Gerät ist angekommen oder gegangen, Internet ausgefallen und
  wiederhergestellt, eine neue öffentliche IP-Adresse; eine Aktion, die den Router abfragt und
  seine Werte an die nächsten Schritte weitergibt.
- **Widgets**: der Cudy-Router und die Geräte zu Hause.
- **Nur lesend**: kein Befehl, am Router wird nie etwas geschrieben.

## Voraussetzungen

- Ein Cudy-Router, Mesh-System oder 4G/5G-Router mit der **Cudy-Firmware** (die Weboberfläche mit
  dem Cudy-Logo, standardmäßig unter `http://192.168.10.1`). Die drei Anmeldeverfahren dieser
  Firmware werden unterstützt: das ältere einfache Formular, das gesalzene Formular der Serien LT
  und P und das verschlüsselte Formular der Firmware 2.5 und neuer.
- Das **Passwort** der Weboberfläche (der Benutzer ist `admin`).
- Gladys Assistant **5.1.0** oder neuer.
- Ein Cudy-Router mit **offiziellem OpenWrt** hat keine Cudy-Firmware mehr: Nutze dann die
  [OpenWrt-Integration](https://github.com/guim31/gladys-openwrt).

## Konfiguration

- **Adresse des Routers**: die IP-Adresse der Weboberfläche, `192.168.10.1`, falls du sie nicht
  geändert hast. Bei Bedarf mit `:Port`, oder `https://`, wenn du HTTPS aktiviert hast (das
  selbstsignierte Zertifikat des Routers wird akzeptiert).
- **Benutzername**: `admin`.
- **Passwort**: das Passwort der Weboberfläche.
- **Aktualisierungsintervall**: 30 Sekunden bis 5 Minuten (standardmäßig 1 Minute).
- **Abwesenheitsverzögerung (Minuten)**: Ein nicht mehr gesehenes Gerät gilt erst nach dieser
  Verzögerung als abwesend (standardmäßig 5 Minuten): Ein schlafendes Handy verlässt das WLAN für
  ein paar Minuten, ohne das Haus zu verlassen.
- **Sprache der Namen**: Sprache der Geräte- und Funktionsnamen, festgelegt, wenn ein Gerät
  hinzugefügt wird (standardmäßig Französisch).

Klicke nach dem Speichern auf **Verbindung testen**: Der Bericht nennt Modell, Firmware, WAN,
öffentliche Adresse, Mobilfunknetz und die Zahl der Geräte.

## Geräte

Öffne den Tab **Entdecken** der Integration und füge den Router und die zu verfolgenden Geräte hinzu.

### Der Router

Jede Funktion erscheint, sobald der Router ihren Wert geliefert hat:

| Funktion                 | Wert                                                |
| ------------------------ | --------------------------------------------------- |
| WAN verbunden            | 1, solange die WAN-Verbindung steht                 |
| 4G/5G verbunden          | 1, solange die Mobilfunkverbindung steht (LT und P) |
| Verbundene Geräte        | Geräte in der Geräteliste des Routers               |
| Download-Rate der Geräte | Summe der Download-Raten der Geräte, in Mbit/s      |
| Upload-Rate der Geräte   | Summe der Upload-Raten der Geräte, in Mbit/s        |
| Mobilfunknetz-Typ        | 4G, 5G-NSA, 5G-SA…                                  |
| Mobilfunkanbieter        | wie das Modem ihn liefert                           |
| Mobilfunksignal (Balken) | 0 bis 4, wie in der Weboberfläche                   |
| RSRP (dBm)               | Empfangsleistung des Mobilfunksignals               |
| SINR (dB)                | Qualität des Mobilfunksignals                       |
| Firmware-Version         | Version der Cudy-Firmware                           |

### Netzwerkgeräte (Anwesenheit)

Jedes Gerät, das der Router auflistet, wird im Tab Entdecken angeboten, mit seinem Namen im Router.
Jedes, das du hinzufügst, wird ein Gerät mit einer Funktion, **Anwesenheit**: 1, solange der Router
es auflistet, 0, sobald es während der Abwesenheitsverzögerung nicht mehr gesehen wurde. Ein
Ausfall des Routers macht nie jemanden abwesend: Die Verzögerung beginnt neu, sobald der Router
wieder antwortet.

## Widgets

- **Cudy-Router**: die verbundenen Geräte, ihre Download- und Upload-Raten, Internet, das WAN (bei
  einem Router mit Modem), das Mobilfunknetz mit seinem Signal, die öffentliche IP-Adresse, die
  Onlinezeit und die Firmware. Einstellungen: _Verbundene Geräte anzeigen_, _Raten der Geräte
  anzeigen_, _Mobilfunk anzeigen_, _Öffentliche IP, Onlinezeit und Firmware anzeigen_.
- **Geräte zu Hause**: die verfolgten Geräte, anwesende zuerst, mit den Namen, die du ihnen in
  Gladys gegeben hast, und seit wann sie abwesend sind. Einstellung: _Anzeigen_ alle oder nur die
  anwesenden.

## Szenen-Auslöser

- **Ein verfolgtes Gerät ist angekommen** und **Ein verfolgtes Gerät ist gegangen**: Die Variablen
  sind das Gerät, sein Name, seine MAC-Adresse und seine IP-Adresse.
- **Internet ausgefallen**: Die WAN-Verbindung ist weg, bei einem Router mit Modem auch die
  Mobilfunkverbindung.
- **Internet wiederhergestellt**: mit der Dauer des Ausfalls in Minuten.
- **Öffentliche IP-Adresse geändert**: die neue und die vorherige Adresse, um einen DNS-Eintrag zu
  aktualisieren oder informiert zu werden.

## Szenen-Aktionen

- **Cudy-Router abfragen**: Fragt den Router sofort ab und gibt den nächsten Schritten die Zahl der
  verbundenen Geräte, Internet (1 oder 0), die öffentliche IP-Adresse, den Mobilfunkanbieter und
  das Signal in Balken. Ein nicht lesbarer Router stoppt die Szene mit einem Fehler, statt alte
  Werte weiterzugeben.

## Konfigurationsaktionen

- **Verbindung testen**: meldet sich an, liest den Router und zeigt, was gefunden wurde, oder
  warum es fehlgeschlagen ist.

## Szenen-Beispiele

- Wenn _Ein verfolgtes Gerät ist gegangen_ und es das letzte Handy im Haushalt war, das Licht
  ausschalten.
- Wenn _Internet ausgefallen_, bei _Internet wiederhergestellt_ eine Nachricht mit der Dauer
  senden.
- Wenn _Öffentliche IP-Adresse geändert_, dir die neue Adresse schicken.
- Jeden Morgen _Cudy-Router abfragen_ und dir das Signal des 4G-Routers schicken.

## Netzwerknutzung

Jede Abfrage lädt in einer Sitzung, die zwischen den Abfragen bestehen bleibt, die Geräteliste,
den WAN-Status und, bei Routern mit Modem, den Modem-Status: drei oder vier kleine Seiten der
Weboberfläche. Das Passwort wird nur bei der Anmeldung gesendet (auf neuer Firmware gehasht und
verschlüsselt). Ein abgelehntes Passwort wird erst 30 Minuten später erneut versucht, damit der
Router seine Anmeldung nicht sperrt; Speichern der Konfiguration oder **Verbindung testen**
versucht es sofort. Nichts geht ins Internet.

## Fehlerbehebung

- _Der Router antwortet unter dieser Adresse nicht_: Prüfe die Adresse in einem Browser, aus dem
  Netz von Gladys.
- _Keine Cudy-Weboberfläche unter dieser Adresse_: Die Adresse antwortet, aber nicht mit der
  Cudy-Anmeldeseite (ein anderes Gerät oder OpenWrt: siehe Voraussetzungen).
- _Benutzername oder Passwort vom Router abgelehnt_: Prüfe sie in der Weboberfläche. Die
  Integration wartet 30 Minuten vor einem neuen Versuch, außer du speicherst die Konfiguration.
- Ein Wert fehlt: Die Integration liest die Seiten auf Englisch; eine Firmware, die ein Feld anders
  nennt, verliert diesen Wert. Öffne ein Issue mit Modell und Firmware-Version.

## Grenzen

- Ohne die Hardware entwickelt, anhand der Seiten echter Router, die die Home-Assistant-Integrationen
  `cudy_router` veröffentlicht haben: Manche Modelle oder Firmware-Versionen nennen ihre Felder
  vielleicht anders.
- Die Raten sind die Summe der Raten aus der Geräteliste, nicht die Raten des WAN.
- Ein Router pro Integration. Mesh-Satelliten werden über den Hauptrouter gesehen.
- SMS, VPN, WLAN-Einstellungen und Neustart sind nicht abgedeckt: Die Integration ist absichtlich
  nur lesend.
