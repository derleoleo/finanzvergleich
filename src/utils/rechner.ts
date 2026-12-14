// src/utils/rechner.ts
// Einzige Quelle für die Liste der Rechner und ihrer Einzeiler.
//
// Die Liste stand als Inline-Array mitten im JSX der Landingpage. Dort ist sie
// nur zu lesen, wenn JavaScript läuft — und genau das tun die Abrufer der
// KI-Assistenten nicht (siehe `vorabInhalt.ts`). Wer die Namen für den
// Vorabtext oder für `llms.txt` braucht, hätte sie abschreiben müssen, und
// eine zweite Fassung dieser sechs Zeilen läuft bei der ersten Umbenennung
// auseinander.
//
// Hier steht nur, was die Namen und Einzeiler sind — und seit es die
// Beispielrechnungen gibt, auch die Adresse der bezahlten Rechner, weil die
// Landingpage ohne sie keinen Weg dorthin kennt. Welches Symbol daneben
// steht, ist eine Frage der Oberfläche und bleibt in `Landing.tsx`.

export type Rechner = {
  /** Der Name, wie ihn Oberfläche, Vorabtext und `llms.txt` nennen. */
  name: string;
  /** Ein Halbsatz, was er rechnet. */
  desc: string;
  /** Im kostenlosen Plan enthalten? */
  free: boolean;
  /**
   * Die Adresse des Rechners, wenn sie ohne Anmeldung etwas zeigt.
   *
   * Steht hier als Zeichenkette und nicht als Schlüssel aus `routes`: Diese
   * Datei wird auch beim Bauen gelesen (`vorabInhalt.ts`, `llmsTxt.ts`), und
   * ein Import aus `utils/index.ts` zöge dort die halbe Anwendung mit. Dass
   * die Adresse wirklich existiert, prüft `rechner.test.ts` gegen `routes`.
   */
  pfad?: string;
};

export const RECHNER: Rechner[] = [
  { name: "Fonds-Sparvertrag", desc: "LV vs. Direktanlage (monatliche Sparrate)", free: true },
  { name: "Fonds-Einmalanlage", desc: "LV vs. Direktanlage (Einmalbetrag)", free: true },
  {
    name: "BestAdvice",
    desc: "Bestandsvertrag vs. Umschichtung in Fonds-LV",
    free: false,
    pfad: "/best-advice",
  },
  {
    name: "Rentenlücke",
    desc: "Versorgungslücke im Ruhestand berechnen",
    free: false,
    pfad: "/pension-gap",
  },
  {
    name: "Entnahmeplan",
    desc: "Kapitalverzehr im Ruhestand simulieren",
    free: false,
    pfad: "/withdrawal-plan",
  },
  {
    name: "Altersvorsorgedepot",
    desc: "Förderung ab 2027 – inkl. Vergleich mit Riester und freiem Depot",
    free: false,
    pfad: "/altersvorsorgedepot",
  },
];
