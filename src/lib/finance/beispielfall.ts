// src/lib/finance/beispielfall.ts
// Die Eingaben der Vorschau-Beispiele – ein fester Satz je bezahltem Rechner.
//
// Wer kein Premium hat, sieht in den bezahlten Rechnern nicht mehr eine leere
// Schranke, sondern den Rechner selbst mit einem durchgerechneten Beispielfall
// (siehe `src/components/vorschau/`). Hier stehen **nur die Eingaben**. Die
// Zahlen darunter rechnet dieselbe Engine, die der Rechner auch sonst
// benutzt – die Vorschau kann also gar nicht etwas anderes zeigen als das
// Produkt.
//
// Abgeschriebene Ergebniszahlen wären der Fehler, den diese Datei verhindert:
// Sie würden beim nächsten Modellstand veralten, ohne dass es jemand merkt.
// Dieselbe Entscheidung wie auf `/beispiel` (src/pages/Beispiel.tsx).
//
// **Unabhängig vom Besucher.** Die Rechner leiten ihre Vorgaben sonst aus
// `UserDefaults.load()` und dem aktuellen Kalenderjahr ab. Täten sie das in
// der Vorschau auch, sähe jeder Nutzer einen anderen Beispielfall, und der
// Test hier rechnete etwas anderes als die Seite. Deshalb steht jeder Wert
// fest; wo die Rechner Voreinstellungen brauchen, bekommen sie
// `BEISPIEL_VOREINSTELLUNGEN`.
//
// Die Fälle sind bewusst unauffällige Normalfälle. Keine Zahlen, die eine
// Seite künstlich gewinnen lassen – wer nachrechnet, soll auf dasselbe kommen.

import { SYSTEM_DEFAULTS, type UserDefaultsData } from "@/entities/UserDefaults";
import { GESETZ, ANNAHMEN } from "@/lib/finance/avd/config";
import type { FormData as AvdFormular } from "@/pages/AvdCalculator";
import type { FormData as NettopoliceFormular } from "@/pages/NetPolicyCalculator";
import type { FormData as RentenlueckeFormular } from "@/pages/PensionGapCalculator";
import type { FormData as BestAdviceFormular } from "@/pages/BestAdviceCalculator";

/**
 * Die Voreinstellungen, mit denen die Vorschau rechnet.
 *
 * Die Systemvorgaben, nicht die des Besuchers – und keine zweite Fassung
 * davon: Was dort steht, gilt auch hier. Zwei Abweichungen, beide notwendig:
 * Die Honorarberatung muss an sein, sonst wäre der Netto-/Bruttopolicen-Rechner
 * gar nicht vorzeigbar; die Wechselanalyse bleibt aus, weil sie einen
 * Riester-Bestandsvertrag voraussetzt, den dieser Beispielfall nicht hat.
 */
export const BEISPIEL_VOREINSTELLUNGEN: UserDefaultsData = {
  ...SYSTEM_DEFAULTS,
  honorarberatung_enabled: true,
  handlungsoptionen_enabled: false,
};

/**
 * Altersvorsorgedepot: 37 Jahre alt, ein Kind, 150 € im Monat.
 *
 * 150 € sind genau der geförderte Höchstbeitrag (1.800 € im Jahr, § 10a
 * Abs. 1 S. 1 EStG) – der Fall zeigt die volle Förderung, ohne in den
 * ungeförderten Teil zu laufen. Beitragsbeginn ist das erste Beitragsjahr der
 * neuen Förderung; dass es in der Vergangenheit liegen kann, wenn der
 * Kalender weiterläuft, ändert an der Rechnung nichts – gefördert wird nach
 * Beitragsjahr, nicht nach Lebensalter.
 */
export const BEISPIEL_AVD: AvdFormular = {
  geburtsjahr: 1990,
  beitragsjahrStart: GESETZ.ERSTES_BEITRAGSJAHR,
  auszahlungsbeginnAlter: 67,
  berechtigung: "unmittelbar",

  splitting: false,
  kinder: 1,
  // Mit Enddatum, sonst rechnet die Prognose die Kinderzulage bis zum
  // Auszahlungsbeginn weiter und weist darauf hin (Audit C01). Ein 2027
  // geborenes Kind hat bis 2045 Anspruch auf Kindergeld.
  kinderKindergeldBisJahr: [2045],
  ehegatteMittelbarBerechtigt: false,
  eigenbeitragEhegatteUnmittelbar: 0,

  eigenbeitragMonatlich: GESETZ.GEFOERDERTER_EIGENBEITRAG_MAX / 12,
  beitragsdynamikPaJahr: 0,

  zvEJahr: 48000,
  kirchensteuersatz: 0,
  soliBeruecksichtigen: true,
  steuersatzImAlter: 0.3,

  effektivkostenPaJahr: 0.005,
  fixkostenProJahr: 0,
  renditeBruttoPaJahr: 0.06,

  auszahlform: "auszahlplan",
  teilkapitalAnteil: 0,
  auszahlplanEndalter: GESETZ.AUSZAHLPLAN_ENDALTER_MIN,
  rentenfaktorProZehntausend: ANNAHMEN.RENTENFAKTOR_PRO_10K,
  rentengarantiezeitJahre: 0,
  steuersatzHinterbliebene: undefined,
  kvStatusImAlter: "pflicht",

  vergleichspartner: "depot",
  depotKostenPaJahr: 0.0025,
  vergleichsmodus: "gleicher_nettoaufwand",
  sparerpauschbetrag: ANNAHMEN.SPARERPAUSCHBETRAG,
  riester: {
    beitragspflEinnahmenVorjahr: 45000,
    kinderGeborenVor2008: 0,
    effektivkostenPaJahr: 0.02,
    renditeBruttoPaJahr: 0.03,
  },
  bestandsvertrag: {
    aktuellerVertragswert: 0,
    summeBeitraegeUndZulagenBisher: 0,
    garantiertesKapitalZuRentenbeginn: 0,
    wechselgebuehr: 150,
    ruhendStellenKostenProJahr: 0,
    fruehesterZugriffAlter: 62,
  },
  fondsLv: {
    renditeBruttoPaJahr: 0.06,
    terPaJahr: 0.003,
    kostenart: "prozent",
    abschlusskostenGesamt: 0,
    verwaltungProMonat: 0,
    effektivkostenPaJahr: 0.012,
  },

  inflationPaJahr: 0.02,
  zulagenZuflussVerzoegerungJahre: 1,
  erstattungReinvestieren: false,

  // Seiteneigene Felder (kein Teil der Engine-Eingabe)
  aufteilungMonatlich: undefined,
  zweitvertrag: "depot",
  todesfallAlter: [50, 67, 75],
};

/**
 * Netto- gegen Bruttopolice: 250 € im Monat über 30 Jahre, 1.500 € Honorar.
 *
 * Geburtsjahr 1985 mit 30 Jahren Laufzeit: Das Auszahlungsalter liegt sicher
 * über 62 und die Laufzeit über zwölf Jahren, das Halbeinkünfteverfahren
 * greift also – auch wenn der Kalender weiterläuft (das Auszahlungsalter
 * rechnet sich aus dem laufenden Jahr, siehe `calculateAgeAtPayout`).
 */
export const BEISPIEL_NETTOPOLICE: NettopoliceFormular = {
  birth_year: 1985,
  monthly_contribution: 250,
  contract_duration_years: 30,
  assumed_annual_return: 6,
  dynamik_percent: 0,
  lv_fund_ongoing_costs_percent: 0.3,

  // 2,5 % der Beitragssumme (250 € × 360 Monate) – der übliche Satz einer
  // gezillmerten Bruttopolice.
  brutto_acquisition_costs_eur: 2250,
  brutto_admin_monthly_eur: 6,

  netto_admin_monthly_eur: 2,
  honorar_eur: 1500,
};

/** Entnahmeplan: 400.000 € ab 67, 24.000 € im Jahr, bis 90. */
export const BEISPIEL_ENTNAHMEPLAN = {
  startkapital: 400000,
  entnahmeProJahr: 24000,
  renditePaProzent: 4,
  startAlter: 67,
  endAlter: 90,
  aufschubJahre: 0,
  komplettEntnahme: false,
} as const;

/**
 * Rentenlücke: 46 Jahre alt, 3.000 € gewünscht, 1.500 € gesetzliche Rente.
 *
 * Mit 11 % Abzug auf die gesetzliche Rente – ohne ihn rechnet der Fall mit
 * einer Bruttorente, die so nie ankommt (Audit C04).
 */
export const BEISPIEL_RENTENLUECKE: RentenlueckeFormular = {
  name: "Beispielfall",
  birth_year: 1980,
  retirement_age: 67,
  withdrawal_end_age: 90,
  desired_monthly_income: 3000,
  expected_statutory_pension: 1500,
  occupational_pension_bav: 200,
  basis_rente: 0,
  rental_income: 0,
  existing_capital: 20000,
  assumed_annual_return: 5,
  einnahmen_basis: "heute",
  abzuege_gesetzliche_rente_percent: 11,
};

/**
 * BestAdvice: klassischer Bestandsvertrag von 2010 gegen eine Fonds-LV.
 *
 * Klassisch und nicht fondsgebunden – genau deshalb steht ein garantiertes
 * Endkapital daneben, und genau deshalb gibt es keine Teilfreistellung
 * (Audit C02).
 */
export const BEISPIEL_BESTADVICE: BestAdviceFormular = {
  name: "Beispielfall",
  current_monthly_contribution: 200,
  current_product_tax_free: false,
  current_fondsgebunden: false,
  current_rueckkaufswert_ist_netto: false,
  contract_duration_years: 20,
  current_capital: 25000,
  // Eine auskömmliche Garantie, kein Strohmann: 73.000 € fließen in den
  // Bestand (25.000 € Rückkaufswert plus 200 € über 20 Jahre), garantiert
  // sind 95.000 €. Ein künstlich schwacher Bestand ließe die Umschichtung
  // gewinnen, ohne dass die Rechnung etwas dazu beigetragen hätte.
  guaranteed_end_capital: 95000,
  current_contract_start_year: 2010,
  current_eingezahlt_bisher: 30000,
  current_wechselkosten: 0,
  extra_lvs: [],
  birth_year: 1980,
  // Die Systemvorgabe, nicht die optimistischere Annahme des AVD-Falls: Auf
  // der Fonds-Seite steht hier die Prognose gegen eine Garantie, und dann
  // entscheidet die Renditeannahme den Vergleich fast allein.
  assumed_annual_return: 5,
  lv_cost_type: "percent",
  life_insurance_acquisition_costs_eur: 0,
  lv_admin_costs_monthly_eur: 0,
  lv_effective_costs_percent: 1.2,
  lv_fund_ongoing_costs_percent: 0.3,
  fonds_lv_monthly_override: null,
  fonds_lv_capital_override: null,
};
