// scripts/seo-kopfzeilen.mjs
// Misst Title, Description und Vorschauangaben jeder gebauten Seite.
//
// Warum ein Skript und kein Test: Ob ein Title zu lang ist, entscheidet sich
// nicht an einer Zahl, die der Bau erzwingen darf — der Beispielfall darf
// anders aussehen als eine Rechtsseite. Ein Test müsste also eine Grenze
// setzen, die es inhaltlich nicht gibt. Gemessen gehört es trotzdem: Die vier
// Ratgeberbeiträge trugen 77 bis 100 Zeichen im Title und bis 206 in der
// Description, wurden in der Trefferliste also abgeschnitten dargestellt —
// und das fiel niemandem auf, weil niemand nachgezählt hat.
//
// Die Schwellen sind keine Vorschrift von Google. Google kürzt nach
// Pixelbreite, nicht nach Zeichen; 60 und 155 sind die üblichen
// Erfahrungswerte für deutsche Texte in lateinischer Schrift. Sie stehen hier
// als Wegweiser, nicht als Urteil.
//
// Ausführen:
//   npm run build
//   node scripts/seo-kopfzeilen.mjs
//
// Weitere Schalter:
//   --nur-lange            nur Seiten zeigen, die eine Schwelle reißen
//   --ordner=dist          anderes Ausgabeverzeichnis

import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, dirname, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const wurzel = join(dirname(fileURLToPath(import.meta.url)), "..");
const schalter = process.argv.slice(2);
const nurLange = schalter.includes("--nur-lange");
const ordner = join(
  wurzel,
  schalter.find((s) => s.startsWith("--ordner="))?.slice("--ordner=".length) ?? "dist",
);

/** Erfahrungswerte, keine Vorschrift — siehe Kopf der Datei. */
const GRENZE = { titel: 60, beschreibung: 155 };

if (!existsSync(ordner)) {
  console.error(`Kein Ausgabeverzeichnis unter ${ordner}. Erst "npm run build" laufen lassen.`);
  process.exit(1);
}

/** Alle `index.html` unter dem Ausgabeverzeichnis, verschachtelt. */
function seiten(verzeichnis) {
  return readdirSync(verzeichnis, { withFileTypes: true }).flatMap((eintrag) => {
    const pfad = join(verzeichnis, eintrag.name);
    if (eintrag.isDirectory()) return seiten(pfad);
    return eintrag.name === "index.html" ? [pfad] : [];
  });
}

function ersterTreffer(html, muster) {
  return muster.exec(html)?.[1] ?? "";
}

/**
 * Was eine Adresse in der Trefferliste und in einer geteilten Nachricht zeigt.
 *
 * Entities werden zurückgerechnet, sonst zählt `&quot;` als sechs Zeichen —
 * der Leser sieht eines.
 */
function kopfzeilen(datei) {
  const html = readFileSync(datei, "utf8");
  const entschaerft = (text) =>
    text
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&");

  const koerper = ersterTreffer(html, /<body[\s\S]*?>([\s\S]*)<\/body>/);
  // Der Vorabtext aus `vorabInhalt.ts` steht im `<body>` – also zaehlt eine
  // schlichte Suche im Rumpf seine `<h1>` mit. Genau das hat dieses Skript am
  // 04.12.2026 getan: Fuer die acht indexierbaren React-Adressen meldete es
  // „genau eine H1", obwohl im Rohtext keine Ueberschrift steht. Bings
  // Pruefbericht fuehrte sieben davon als „H1 tag missing" – dazu `/login`,
  // das hier als `noindex` uebergangen wird, und ohne `/legal/avv`.
  const ohneVorab = koerper.replace(/<noscript>[\s\S]*?<\/noscript>/g, "");

  return {
    adresse: "/" + relative(ordner, dirname(datei)).split(sep).join("/"),
    // Seiten hinter der Anmeldung tragen `noindex` (siehe `kopfSperren` in
    // src/utils/seitenkoepfe.ts). Ohne diese Unterscheidung sieht die Liste
    // nach 39 doppelten Titles aus — und genau darauf bin ich am 04.12.2026
    // hereingefallen. Eine Seite mit `noindex` kann keine Dublette im Index
    // sein; sie trägt den Rumpf der Startseite und darf das auch.
    gesperrt: /<meta name="robots" content="[^"]*noindex/.test(html),
    h1: (ohneVorab.match(/<h1[\s>]/g) ?? []).length,
    h1Vorab:
      (koerper.match(/<h1[\s>]/g) ?? []).length -
      (ohneVorab.match(/<h1[\s>]/g) ?? []).length,
    // Bewusst am ganzen Rumpf: Ein Bild ohne `alt` ist auch im Vorabtext
    // eines. Was dieser Zaehler fuer die React-Adressen NICHT leistet, steht
    // unten bei „Was hier nicht messbar ist".
    bilderOhneAlt: [...koerper.matchAll(/<img\b[^>]*>/g)].filter(
      (treffer) => !/\salt=/.test(treffer[0]),
    ).length,
    titel: entschaerft(ersterTreffer(html, /<title>([\s\S]*?)<\/title>/)),
    beschreibung: entschaerft(
      ersterTreffer(html, /<meta name="description" content="([^"]*)"/),
    ),
    canonical: ersterTreffer(html, /<link rel="canonical" href="([^"]*)"/),
    vorschaubild: /property="og:image"/.test(html),
    karte: ersterTreffer(html, /name="twitter:card" content="([^"]*)"/),
    daten: [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .map((t) => {
        try {
          return JSON.parse(t[1])["@type"];
        } catch {
          return "UNLESBAR";
        }
      })
      .join(", "),
  };
}

const alle = seiten(ordner).map(kopfzeilen).sort((a, b) => a.adresse.localeCompare(b.adresse));

/** Nur diese Seiten können überhaupt in einer Trefferliste erscheinen. */
const offen = alle.filter((s) => !s.gesperrt);

const auffaellig = offen.filter(
  (s) =>
    s.titel.length > GRENZE.titel ||
    s.beschreibung.length > GRENZE.beschreibung ||
    !s.titel ||
    !s.beschreibung ||
    !s.canonical ||
    !s.vorschaubild ||
    // Ein Mangel ist: gar keine H1, oder mehr als eine ausserhalb des
    // Vorabtexts. „Genau eine, aber nur im `<noscript>`" ist keiner – das
    // ist die bekannte Eigenschaft jeder React-Adresse und steht weiter
    // unten als eigene Zeile. Stuende es hier, meldete das Skript bei jedem
    // Lauf dieselben acht Adressen und „Heute alles sauber." erschiene nie.
    s.h1 > 1 ||
    (!s.h1 && !s.h1Vorab) ||
    s.bilderOhneAlt > 0 ||
    s.daten.includes("UNLESBAR"),
);

const zeilen = nurLange ? auffaellig : offen;
const marke = (laenge, grenze) => (laenge > grenze ? "!" : laenge ? " " : "?");

console.log(
  `\n${zeilen.length} von ${offen.length} indexierbaren Seiten aus ` +
    `${relative(wurzel, ordner)} (${alle.length - offen.length} mit noindex ` +
    `übergangen)\n`,
);
console.log("Adresse".padEnd(52) + "Titel  Desc  Bild  Strukturierte Daten");
console.log("-".repeat(100));
for (const s of zeilen) {
  console.log(
    (s.adresse === "/" ? "/ (Startseite)" : s.adresse).padEnd(52) +
      `${String(s.titel.length).padStart(4)}${marke(s.titel.length, GRENZE.titel)} ` +
      `${String(s.beschreibung.length).padStart(4)}${marke(s.beschreibung.length, GRENZE.beschreibung)} ` +
      `${(s.vorschaubild ? " ja " : "NEIN").padEnd(5)} ` +
      (s.daten || "(keine)"),
  );
}

console.log(
  `\n! = über ${GRENZE.titel} bzw. ${GRENZE.beschreibung} Zeichen, wird in der Trefferliste ` +
    `vermutlich gekürzt\n? = fehlt ganz\n`,
);

for (const s of offen) {
  if (!s.canonical) console.log(`Ohne Canonical: ${s.adresse}`);
  if (s.daten.includes("UNLESBAR")) console.log(`Kaputtes JSON-LD: ${s.adresse}`);
  if (s.h1 > 1) console.log(`${s.h1} H1 statt einer: ${s.adresse}`);
  if (!s.h1 && !s.h1Vorab) console.log(`Keine H1, auch nicht im Vorabtext: ${s.adresse}`);
  if (s.bilderOhneAlt) console.log(`${s.bilderOhneAlt} Bild(er) ohne alt: ${s.adresse}`);
}

/**
 * Was hier nicht messbar ist.
 *
 * Bei den React-Adressen enthaelt die ausgelieferte Datei nur den Kopf und
 * den `<noscript>`-Block; der sichtbare Inhalt entsteht erst beim Rendern.
 * Fuer sie sagt dieses Skript also nichts darueber, ob die Seite eine
 * Ueberschrift zeigt oder ob ihre Bilder ein `alt` tragen – es kann es nicht
 * wissen. Wer das pruefen will, braucht einen Browser: Der Abschnitt
 * „zeigt gerendert genau eine H1" in e2e/oeffentliche-seiten.spec.ts geht
 * diese Adressen durch und misst beides am gerenderten Baum.
 */
const nurVorab = offen.filter((s) => !s.h1 && s.h1Vorab);
if (nurVorab.length) {
  console.log(
    `\nH1 nur im Vorabtext (React-Adressen, im Rohtext ohne Ueberschrift): ` +
      nurVorab.map((s) => s.adresse).join(", "),
  );
}

/**
 * Dubletten — nur unter den indexierbaren Seiten.
 *
 * Zwei Adressen mit demselben Title konkurrieren in der Trefferliste
 * gegeneinander, und die Suchmaschine wählt. Genau das war am 04.12.2026 die
 * Lage bei der Preisseite: Sie war indexiert, aber nichts verlinkte sie, und
 * zwei andere eigene Seiten beantworteten dieselbe Frage.
 */
function dubletten(feld, bezeichnung) {
  const nach = new Map();
  for (const s of offen) {
    if (!s[feld]) continue;
    nach.set(s[feld], [...(nach.get(s[feld]) ?? []), s.adresse]);
  }
  for (const [wert, adressen] of nach) {
    if (adressen.length < 2) continue;
    console.log(`Doppelte ${bezeichnung} auf ${adressen.join(", ")}: "${wert.slice(0, 70)}"`);
  }
}

dubletten("titel", "Title");
dubletten("beschreibung", "Description");

if (!auffaellig.length) console.log("Heute alles sauber.");

// Kein Abbruch mit Fehlercode: Das Skript misst, es urteilt nicht. Eine
// Schwelle, die den Bau anhält, gehört in einen Test — und dort nur, wenn die
// Grenze inhaltlich wirklich für alle Seiten gilt.
