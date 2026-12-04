// Die Einzelseiten unter `/` – „Was ist Vorsorgewaage?" und was noch kommt.
//
// Zwei Dinge hält dieser Test fest.
//
// Erstens: Der Text steht im ausgelieferten HTML. Genau das war der Grund für
// die Umstellung — als React-Seite lieferte sie null Wörter ohne JavaScript.
// Ein Test auf „enthält den Text" ist hier also kein Selbstzweck, sondern die
// Zusage, um derentwillen die Seite existiert.
//
// Zweitens: Die Preise stehen im Markdown wörtlich. Das verletzt die Regel,
// dass `preise.ts` die einzige Quelle ist — es sei denn, ein Test hält beide
// zusammen. Dasselbe Muster wie bei den Zahlen der Ratgeberbeiträge: Der Text
// darf Zahlen nennen, solange sie nachgerechnet werden.

import { describe, expect, it } from "vitest";
import { DOMAIN, beitragLesen, einzelseite } from "./ratgeber";
import { FREI_BERECHNUNGEN_PRO_MONAT, PREIS_JAHR, PREIS_MONAT, eur } from "./preise";
import SITEMAP from "../../public/sitemap.xml?raw";

const ROH = import.meta.glob("../../seiten/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const SEITEN = Object.entries(ROH).map(([pfad, text]) => ({
  datei: pfad.split("/").pop() as string,
  text,
}));

/**
 * Alles, worin ein interner Verweis stehen kann: die Texte, die Navigation
 * und der Vorab-Inhalt. Für den Verwaisungs-Test weiter unten.
 */
const QUELLEN = {
  ...ROH,
  ...(import.meta.glob("../../ratgeber/*.md", {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>),
  ...(import.meta.glob("../pages/*.tsx", {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>),
  ...(import.meta.glob("../components/*.tsx", {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>),
  ...(import.meta.glob("./vorabInhalt.ts", {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>),
};

describe("Einzelseiten", () => {
  it("es gibt mindestens eine", () => {
    expect(SEITEN.length).toBeGreaterThan(0);
  });

  for (const { datei, text } of SEITEN) {
    const b = beitragLesen(datei, text);
    const html = einzelseite(b);

    it(`${datei} wird zu einer vollständigen Seite`, () => {
      expect(html).toContain('<html lang="de">');
      expect(html).toContain("</html>");
      expect(html).toContain(`<h1>${b.titel}</h1>`);
      expect(html).toContain(
        `<link rel="canonical" href="${DOMAIN}/${b.slug}">`,
      );
      // Produktseite, kein Artikel.
      expect(html).toContain('<meta property="og:type" content="website">');
      expect(html).not.toContain('"@type":"Article"');
      expect(html).toContain('"@type":"BreadcrumbList"');
      // Der Title steht allein und bekommt kein "– Vorsorgewaage" angehängt.
      expect(html).toContain(`<title>${b.kurztitel ?? b.titel}</title>`);
    });

    it(`${datei} liefert seinen Text ohne JavaScript`, () => {
      // Der Grund für die ganze Umstellung. Als React-Seite standen im
      // ausgelieferten HTML null Wörter.
      const koerper = /<body[\s\S]*?>([\s\S]*)<\/body>/.exec(html)?.[1] ?? "";
      const woerter = koerper
        .replace(/<script[\s\S]*?<\/script>/g, " ")
        .replace(/<style[\s\S]*?<\/style>/g, " ")
        .replace(/<[^>]*>/g, " ")
        .split(/\s+/)
        .filter(Boolean).length;
      expect(woerter, `${datei} hat zu wenig Text im HTML`).toBeGreaterThan(500);
      expect(html).not.toContain('<div id="root">');
    });

    it(`${datei} ist nach § 5 DDG vom Impressum aus erreichbar`, () => {
      expect(html).toContain(`href="${DOMAIN}/impressum"`);
    });

    it(`${datei} steht in der Sitemap`, () => {
      expect(SITEMAP).toContain(`<loc>${DOMAIN}/${b.slug}</loc>`);
    });

    it(`${datei} passt in die Trefferliste`, () => {
      const titel = b.kurztitel ?? b.titel;
      expect(titel.length, `Title zu lang: "${titel}"`).toBeLessThanOrEqual(60);
      expect(b.beschreibung.length, `Description zu lang in ${datei}`).toBeLessThanOrEqual(155);
      expect(b.beschreibung.length, `Description zu kurz in ${datei}`).toBeGreaterThan(80);
    });
  }

  it("die genannten Preise stimmen mit preise.ts überein", () => {
    // Der Text nennt die Beträge wörtlich, weil er Markdown ist und nichts
    // einsetzen kann. Dann muss ein Test sie zusammenhalten.
    //
    // Gilt für JEDE Seite, die einen Betrag nennt - nicht mehr nur für
    // "Was ist Vorsorgewaage?". Mit "Was kostet eine Beratungssoftware?" kam
    // eine zweite Seite mit Preisen dazu; eine Regel, die nur eine Datei
    // kennt, haette die neue stillschweigend durchgelassen.
    // Wortgrenze davor: "59 €" steckt sonst auch in "5.259 €" und
    // "19.759 €", und fondspolice-oder-depot.md fiel prompt darauf herein.
    // Doppelte Backslashes: Im Template-Literal waere `\d` nur ein `d`.
    const preisRegex = new RegExp(`(^|[^\\d.])${eur(PREIS_MONAT).replace(" ", "\\s")}`);
    const mitPreis = SEITEN.filter((s) => preisRegex.test(s.text));
    expect(mitPreis.length, "keine Seite nennt den Monatspreis").toBeGreaterThan(0);
    for (const s of mitPreis) {
      expect(s.text, `${s.datei}: Jahrespreis ${eur(PREIS_JAHR)} fehlt`).toContain(
        eur(PREIS_JAHR),
      );
      // Endpreise, Kleinunternehmer - keine Umsatzsteuer ausweisen.
      // Der Punkt MUSS escaped sein: `USt.` traefe sonst das `UStG` im
      // Kleinunternehmer-Hinweis, der auf genau diesen Seiten steht.
      // `netto` mit Wortgrenzen, damit „Nettopolice" als Produktbegriff
      // durchgeht.
      expect(s.text, `${s.datei}: Hinweis auf § 19 UStG fehlt`).toContain("§ 19 UStG");
      expect(s.text, `${s.datei}: weist Umsatzsteuer aus`).not.toMatch(
        /zzgl|\bnetto\b|MwSt|USt\./,
      );
    }

    const seite = SEITEN.find((s) => s.datei === "was-ist-vorsorgewaage.md");
    expect(seite, "was-ist-vorsorgewaage.md fehlt").toBeDefined();
    const text = seite!.text;

    expect(text, `Monatspreis ${eur(PREIS_MONAT)} fehlt`).toContain(eur(PREIS_MONAT));
    expect(text, `Jahrespreis ${eur(PREIS_JAHR)} fehlt`).toContain(eur(PREIS_JAHR));
    expect(FREI_BERECHNUNGEN_PRO_MONAT).toBe(3);
    expect(text, "die Zahl der freien Berechnungen fehlt").toContain("drei\nBerechnungen");
    // Endpreise, Kleinunternehmer - keine Umsatzsteuer ausweisen.
    expect(text).toContain("§ 19 UStG");
    expect(text).not.toMatch(/zzgl|netto|MwSt|USt\./);
  });

  it("nennt die Bezeichnungen, unter denen gesucht wird", () => {
    // Gemessen am gebauten HTML stand im Dezember nur „Beratungssoftware"
    // drin - „Beratungstool", „Beratungsrechner" und „Altersvorsorgeplaner"
    // kamen auf keiner Seite vor, obwohl das Produkt auch so geführt werden
    // soll. Title und h1 sind belegt und bleiben es: vier Selbstbezeichnungen
    // im Kopf wären Keyword-Stuffing. Im Fließtext tragen sie dagegen je eine
    // eigene Aussage - siehe docs/benennung-startseite.md.
    const html = einzelseite(
      beitragLesen(
        "was-ist-vorsorgewaage.md",
        SEITEN.find((s) => s.datei === "was-ist-vorsorgewaage.md")!.text,
      ),
    );
    for (const wort of ["Beratungssoftware", "Beratungstool", "Beratungsrechner", "Altersvorsorgeplaner"]) {
      expect(html, `die Bezeichnung "${wort}" fehlt`).toContain(wort);
    }
    // Obergrenze gegen Stuffing. Zwei, nicht eins: „Beratungstool" steht in
    // der Zwischenueberschrift und im Satz darunter, und das ist normale
    // Textfuehrung. Ab drei Nennungen desselben Begriffs auf einer Seite
    // schreibt jemand fuer die Suchmaschine und nicht fuer den Leser.
    for (const wort of ["Beratungstool", "Beratungsrechner", "Altersvorsorgeplaner"]) {
      const n = html.split(wort).length - 1;
      expect(n, `"${wort}" steht ${n}-mal im HTML`).toBeLessThanOrEqual(2);
    }
  });

  it("nennt die Grenzen des Werkzeugs, nicht nur die Fähigkeiten", () => {
    // Drei der ersten sieben Suchanfragen zielten auf Dinge, die die Software
    // nicht kann. Wer danach sucht, soll das hier lesen und nicht erst nach
    // der Anmeldung merken.
    const text = SEITEN.find((s) => s.datei === "was-ist-vorsorgewaage.md")!.text;
    for (const grenze of [
      "Keine Anlageberatung",
      "Pensionsrückstellungen",
      "Pensionskassen",
      "Fondsanalyse-Werkzeug",
      "Nicht für Endkunden",
    ]) {
      expect(text, `Die Grenze "${grenze}" fehlt`).toContain(grenze);
    }
  });

  it("keine Seite ist verwaist", () => {
    // Der Anlass, 04.12.2026: `/was-kostet-beratungssoftware` stand in der
    // Sitemap, war bei Bing indexiert — und kein einziger Link auf der
    // gesamten Website zeigte darauf. Erreichbar nur für einen Crawler, der
    // die Sitemap liest. Gesucht wurde die Seite deshalb nicht ausgespielt;
    // stattdessen erschienen Startseite und Überblick, die verlinkt sind.
    //
    // Dass das wochenlang niemandem auffiel, ist der eigentliche Mangel: Eine
    // neue Seite kommt in die Sitemap, weil ein Test das verlangt — aber
    // niemand verlangte, dass auch ein Weg zu ihr führt.
    //
    // Gezählt werden nur echte Verweise: `href="/slug"`, `](/slug)` oder
    // `"/slug"` im Quellcode. Ein Kommentar, der den Pfad nur erwähnt, ist
    // kein Weg dorthin.
    const slugs = SEITEN.map((s) => s.datei.replace(/\.md$/, ""));
    for (const slug of slugs) {
      const verweise = Object.entries(QUELLEN).filter(([pfad, text]) => {
        if (pfad.endsWith(`/seiten/${slug}.md`)) return false; // sich selbst nicht
        return new RegExp(`(?:href="|\\]\\(|")/${slug}(?:"|\\)|/)`).test(text);
      });
      expect(
        verweise.length,
        `/${slug} wird von nichts verlinkt — nur über die Sitemap erreichbar`,
      ).toBeGreaterThan(0);
    }
  });
});
