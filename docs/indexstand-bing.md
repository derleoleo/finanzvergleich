# Indexstand bei Bing — Ausgangswert 04.12.2026

Festgehalten, damit die nächste Messung etwas zum Vergleichen hat. Warum
gerade Bing: Perplexity setzt darauf auf, und die KI-Sichtbarkeit ist der
offene Punkt (siehe `verzeichnis-profil.md` und `stufe3-partner.md`).

## Die Lage in einem Satz

**Alle 22 Adressen sind indexiert.** Vier von ihnen tauchen in der Suche
trotzdem nicht auf — auch nicht, wenn man nach ihren eigenen Titelwörtern
fragt. Das Problem ist also nicht die Erfassung, sondern die Sichtbarkeit.

## Woher die Zahlen kommen

Zwei Quellen, von unterschiedlichem Gewicht. Das ist wichtig, weil sie sich
an diesem Tag widersprochen haben.

| Quelle | Aussage | Gewicht |
|---|---|---|
| **Bing Webmaster Tools**, 04.12.2026 | 22 Seiten gelesen und indexiert | **maßgeblich** — Bing über seinen eigenen Index |
| Abfrage über DuckDuckGo, 04.12.2026 | 13 von 22 Adressen aufgetaucht | Behelf — fremder Dienst auf demselben Index |

Die Webmaster Tools sind am 03./04.12.2026 eingerichtet und die Sitemap dort
eingereicht worden. Seitdem gibt es die maßgebliche Quelle überhaupt erst.

## Der Fehler, den diese Messung lehrt

Die Abfrage von außen hat vier Adressen nicht gefunden und ich habe daraus
geschlossen, sie seien nicht im Index. Das war falsch, und die Webmaster
Tools haben es widerlegt.

Ein Vorzeichen gab es: Zwei Ratgeberbeiträge fehlten in der ersten Liste
ebenfalls und kamen bei gezielter Frage sofort. Wer das sieht und trotzdem
von „fehlt in der Trefferliste" auf „fehlt im Index" schließt, hat die
Warnung übergangen.

**Regel daraus:** Ob eine Seite im Index ist, sagt nur die URL-Prüfung in den
Webmaster Tools. Eine Trefferliste sagt etwas anderes — nämlich, ob die Seite
gefunden *wird*. Beides ist nützlich, aber es sind zwei verschiedene Fragen,
und die Antwort auf die zweite kann man nicht als Antwort auf die erste
ausgeben.

Die daraus abgeleitete Empfehlung, die vier Adressen über „URL übermitteln"
einzeln zu melden, ist damit **zurückgenommen**. Indexierte Seiten noch
einmal einzureichen bringt nichts.

## Technische Prüfung am 04.12.2026: ohne Befund

Alles einzeln abgerufen, nicht aus der Erinnerung:

- `sitemap.xml` — HTTP 200, `application/xml`, 22 `<loc>`-Einträge,
  inhaltlich identisch mit `public/sitemap.xml` (der erste Vergleich meldete
  einen Unterschied; es waren nur die Zeilenenden).
- IndexNow-Schlüsseldatei — HTTP 200, Inhalt gleich dem Dateinamen.
- `/was-kostet-beratungssoftware` — HTTP 200, 20.901 Bytes, Canonical auf
  sich selbst, **kein** `noindex`, **kein** `X-Robots-Tag`.
- `robots.txt` — `bingbot` fällt unter `User-agent: *` mit `Allow: /`.
  Gesperrt sind nur `GPTBot`, `ClaudeBot` und `Google-Extended`, also die
  Trainings-Crawler (Entscheidung vom 02.11.2026,
  `ki-crawler-entscheidung.md`).

## Was aufgetaucht ist und was nicht

Stand der Abfrage vom 04.12.2026. **Nicht** zu lesen als „nicht indexiert" —
siehe oben. Zu lesen als: Danach wird die Seite nicht ausgespielt.

Aufgetaucht (13):

```
/                                                 /was-die-rechner-koennen
/was-ist-vorsorgewaage                            /fondspolice-oder-depot
/ratgeber/  und alle sieben Beiträge              /entnahmeplan-rechner
```

Nicht aufgetaucht (9) — fünf davon ohne Bedeutung:

| Adresse | Gewicht |
|---|---|
| `/was-kostet-beratungssoftware` | **hoch** — beantwortet eine Kauffrage |
| `/pricing` | **hoch** — die Buchungsseite |
| `/beispiel` | mittel — zeigt ein fertiges Ergebnis vor der Anmeldung |
| `/rentenluecke-berechnen` | mittel |
| `/agb`, `/datenschutz`, `/impressum`, `/compliance`, `/legal/avv` | ohne — Rechtsseiten gehören nicht in die Suche |

## Was daran der eigentliche Befund ist

`/was-kostet-beratungssoftware` ist indexiert und erscheint trotzdem nicht,
wenn man nach „vorsorgewaage was kostet beratungssoftware" fragt — also nach
fast genau ihrem Titel. Stattdessen kommen Startseite und
`/was-ist-vorsorgewaage`.

Das passt zu dem, was am 30.11.2026 schon gemessen wurde: Platz 1 bei Bing
für zwei Kernbegriffe und **0 von 25** Nennungen bei Perplexity. Indexierung
ist erreicht, Ranking teilweise, Zitierung nicht. Die drei Stufen hängen
weniger zusammen als man annimmt, und jede braucht ihre eigene Arbeit.

Für die Preisseite heißt das konkret: Sie konkurriert mit zwei eigenen Seiten
um dieselbe Frage. Ob das durch Verlinkung von innen zu lösen ist oder ob die
drei Seiten sich inhaltlich überschneiden, ist noch nicht geprüft.

## Wie man es wieder messen kann

1. **Maßgeblich:** Webmaster Tools → Site Explorer bzw. URL-Prüfung. Nur das
   beantwortet die Frage nach dem Index.
2. **Sichtbarkeit:** je Adresse eine gezielte Abfrage mit ihren Titelwörtern,
   nicht `site:` allein. Die `site:`-Liste zeigt nur zehn Treffer je Seite
   und lässt vorhandene Adressen weg — genau daraus entstand der Fehler oben.
3. Bing selbst lieferte auf die `site:`-Abfrage eine unbrauchbare Liste
   (Fahrradthemen auf Chinesisch, ohne Bezug zur Anfrage). Über
   `html.duckduckgo.com` kam eine verwertbare Liste. Wer messen will, sollte
   beides versuchen und offensichtlichen Unsinn verwerfen statt deuten.
