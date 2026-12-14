// src/lib/finance/beispielfall.test.ts
// Die Vorschau-Beispiele gehen durch die echte Engine – und bleiben dabei
// rechenbar.
//
// Was dieser Test absichert, ist nicht eine Zahl, sondern eine Eigenschaft:
// Jeder Beispielfall ist vollständig, verletzt keine gesetzliche Grenze und
// liefert ein Ergebnis, das man einem Interessenten zeigen kann. Nimmt jemand
// der Engine eine Eingabe weg oder zieht eine Grenze enger, wird er hier rot,
// bevor die Vorschau im Netz Unsinn zeigt.
//
// Bewusst **keine** festgenagelten Eurobeträge: Die Rechner leiten das
// Auszahlungsalter aus dem laufenden Jahr ab, ein solcher Test wäre am
// 1. Januar ohne Zutun rot. Dieselbe Überlegung wie in
// `produktseiten-zahlen.test.ts`, wo das feste Datum dort hilft, wo die
// Engine eines entgegennimmt.

import { describe, expect, it } from "vitest";
import {
  BEISPIEL_AVD,
  BEISPIEL_BESTADVICE,
  BEISPIEL_ENTNAHMEPLAN,
  BEISPIEL_NETTOPOLICE,
  BEISPIEL_RENTENLUECKE,
  BEISPIEL_VOREINSTELLUNGEN,
} from "./beispielfall";
import { simuliereAvd, pruefeEingabe } from "./avd/simulation";
import { GESETZ, RECHTS_FLAGS_DEFAULT } from "./avd/config";
import { simulateLv } from "./simulation";
import { baueEntnahmeplan } from "./entnahmeplan";
import { berechneRentenluecke } from "./rentenluecke";
import { SYSTEM_DEFAULTS } from "@/entities/UserDefaults";
import { calculateLifeInsuranceTax } from "@/components/shared/TaxCalculations";

describe("Beispielfälle der Vorschau", () => {
  it("rechnen mit den Systemvorgaben, nicht mit denen des Besuchers", () => {
    // Der Kern der Sache: Zwei Nutzer müssen dieselbe Vorschau sehen. Die
    // Vorgaben sind deshalb die des Systems – mit genau zwei begründeten
    // Abweichungen, und jede weitere soll hier auffallen.
    const abweichungen = (
      Object.keys(SYSTEM_DEFAULTS) as (keyof typeof SYSTEM_DEFAULTS)[]
    ).filter((schlüssel) => BEISPIEL_VOREINSTELLUNGEN[schlüssel] !== SYSTEM_DEFAULTS[schlüssel]);
    expect(abweichungen.sort()).toEqual(["honorarberatung_enabled"]);
    expect(BEISPIEL_VOREINSTELLUNGEN.honorarberatung_enabled).toBe(true);
  });
});

describe("Beispielfall Altersvorsorgedepot", () => {
  const eingabe = { ...BEISPIEL_AVD, flags: RECHTS_FLAGS_DEFAULT };
  const ergebnis = simuliereAvd(eingabe);

  it("verletzt keine gesetzliche Grenze", () => {
    const fehler = pruefeEingabe(eingabe).filter((h) => h.art === "fehler");
    expect(fehler.map((h) => h.text)).toEqual([]);
    expect(ergebnis.hinweise.filter((h) => h.art === "fehler")).toEqual([]);
  });

  it("schöpft die Förderung aus, ohne in den ungeförderten Teil zu laufen", () => {
    // Genau am Höchstbetrag: Der Fall zeigt die volle Förderung, und zwar
    // ohne die Warnung „darüber gibt es keine Förderung mehr".
    expect(BEISPIEL_AVD.eigenbeitragMonatlich * 12).toBe(
      GESETZ.GEFOERDERTER_EIGENBEITRAG_MAX,
    );
    expect(ergebnis.hinweise.filter((h) => h.art === "warnung")).toEqual([]);
    expect(ergebnis.summeFoerderung).toBeGreaterThan(0);
  });

  it("liefert beide Seiten des Vergleichs nach Steuern", () => {
    expect(ergebnis.endkapitalNachSteuer).toBeGreaterThan(0);
    expect(ergebnis.depot?.endkapitalNetto).toBeGreaterThan(0);
  });

  it("rechnet zweimal dasselbe", () => {
    // Keine versteckte Abhängigkeit von Uhrzeit, Zufall oder Browserzustand.
    expect(simuliereAvd(eingabe).endkapitalNachSteuer).toBe(
      ergebnis.endkapitalNachSteuer,
    );
  });
});

describe("Beispielfall Netto- vs. Bruttopolice", () => {
  // Derselbe Aufbau wie in `NetPolicyCalculator`: zwei Läufe über dieselbe
  // Engine, identische Beiträge und Fonds, unterschiedliche Kosten.
  const f = BEISPIEL_NETTOPOLICE;
  const gemeinsam = {
    months: f.contract_duration_years * 12,
    annual_return_percent: f.assumed_annual_return,
    monthly_contribution: f.monthly_contribution,
    dynamik_percent: f.dynamik_percent,
    funds: [
      {
        allocation_eur: f.monthly_contribution,
        ongoing_costs_percent: f.lv_fund_ongoing_costs_percent,
      },
    ],
  };
  const brutto = simulateLv({
    ...gemeinsam,
    cost: {
      type: "eur",
      acquisition_costs_eur: f.brutto_acquisition_costs_eur,
      admin_costs_monthly_eur: f.brutto_admin_monthly_eur,
    },
  });
  const netto = simulateLv({
    ...gemeinsam,
    cost: {
      type: "eur",
      acquisition_costs_eur: 0,
      admin_costs_monthly_eur: f.netto_admin_monthly_eur,
    },
  });

  it("beide Seiten tragen", () => {
    expect(brutto.gross_capital).toBeGreaterThan(0);
    expect(netto.gross_capital).toBeGreaterThan(0);
    expect(brutto.total_contributions).toBe(netto.total_contributions);
  });

  it("der Nettotarif kostet weniger als der Bruttotarif – das Honorar steht daneben", () => {
    // Die Aussage des Rechners: Im Vertrag ist der Nettotarif günstiger, das
    // Honorar wird separat gezahlt. Ohne dieses Gefälle zeigte das Beispiel
    // nichts.
    expect(netto.costs.total).toBeLessThan(brutto.costs.total);
    expect(f.honorar_eur).toBeGreaterThan(0);
  });

  it("die Police erreicht das Halbeinkünfteverfahren – auch im nächsten Jahr", () => {
    // Das Auszahlungsalter wandert mit dem Kalender. Der Fall ist so gewählt,
    // dass er die Altersgrenze von 62 auch dann noch klar übertrifft.
    const alterBeiAuszahlung =
      new Date().getFullYear() - f.birth_year + f.contract_duration_years;
    expect(alterBeiAuszahlung).toBeGreaterThan(62);
    expect(f.contract_duration_years).toBeGreaterThanOrEqual(12);
    const steuer = calculateLifeInsuranceTax(
      netto.gross_capital - netto.total_contributions,
      f.contract_duration_years,
      alterBeiAuszahlung,
      {
        personalIncomeTaxRate: BEISPIEL_VOREINSTELLUNGEN.lv_personal_income_tax_rate / 100,
        solidaritaetszuschlag: BEISPIEL_VOREINSTELLUNGEN.apply_solidaritaetszuschlag,
        kirchensteuer_percent: BEISPIEL_VOREINSTELLUNGEN.kirchensteuer_percent,
      },
    );
    expect(steuer).toBeGreaterThan(0);
    expect(steuer).toBeLessThan(netto.gross_capital);
  });
});

describe("Beispielfall Entnahmeplan", () => {
  const plan = baueEntnahmeplan({
    startCapital: BEISPIEL_ENTNAHMEPLAN.startkapital,
    annualWithdrawal: BEISPIEL_ENTNAHMEPLAN.entnahmeProJahr,
    annualReturnPercent: BEISPIEL_ENTNAHMEPLAN.renditePaProzent,
    startAge: BEISPIEL_ENTNAHMEPLAN.startAlter,
    endAge: BEISPIEL_ENTNAHMEPLAN.endAlter,
    aufschubJahre: BEISPIEL_ENTNAHMEPLAN.aufschubJahre,
    komplettentnahmeAmEnde: BEISPIEL_ENTNAHMEPLAN.komplettEntnahme,
  });

  it("deckt die gewählten Jahre ab – das Endalter einschließlich", () => {
    expect(plan).toHaveLength(
      BEISPIEL_ENTNAHMEPLAN.endAlter - BEISPIEL_ENTNAHMEPLAN.startAlter + 1,
    );
    expect(plan[plan.length - 1].age).toBe(BEISPIEL_ENTNAHMEPLAN.endAlter);
  });

  it("trägt bis zum Ende, ohne vorher auf null zu fallen", () => {
    // Ein Beispiel, in dem das Kapital mitten im Plan ausgeht, zeigt den
    // Rechner nicht von seiner nützlichen Seite – es zeigt einen Fehler.
    expect(plan.every((zeile) => zeile.endCapital > 0)).toBe(true);
  });
});

describe("Beispielfall Rentenlücke", () => {
  const r = berechneRentenluecke(
    {
      ...BEISPIEL_RENTENLUECKE,
      inflation_percent: BEISPIEL_VOREINSTELLUNGEN.inflation_percent,
    } as Parameters<typeof berechneRentenluecke>[0],
    // Festes Datum: Sonst wandert das Alter mit dem Kalenderjahr.
    new Date("2026-12-14"),
  );

  it("es gibt überhaupt eine Lücke – sonst zeigt der Fall nichts", () => {
    expect(r.monthly_gap).toBeGreaterThan(0);
    expect(r.monthly_gap_at_retirement).toBeGreaterThan(r.monthly_gap);
  });

  it("Kapitalbedarf und Sparrate stehen", () => {
    expect(r.capital_needed_at_retirement).toBeGreaterThan(0);
    expect(r.monthly_savings_needed).toBeGreaterThan(0);
    expect(r.entnahmemonate).toBe(
      (BEISPIEL_RENTENLUECKE.withdrawal_end_age - BEISPIEL_RENTENLUECKE.retirement_age) * 12,
    );
  });

  it("der Abzug auf die gesetzliche Rente wirkt", () => {
    // Ohne ihn rechnete der Fall mit einer Bruttorente, die so nie ankommt.
    expect(BEISPIEL_RENTENLUECKE.abzuege_gesetzliche_rente_percent).toBeGreaterThan(0);
    expect(r.einnahmen_monatlich).toBeLessThan(
      BEISPIEL_RENTENLUECKE.expected_statutory_pension +
        BEISPIEL_RENTENLUECKE.occupational_pension_bav,
    );
  });
});

describe("Beispielfall BestAdvice", () => {
  // Die Fonds-LV-Seite, so wie der Rechner sie speist: Übertrag des
  // Bestandswerts als Startkapital, Prozentmodus bei den Kosten.
  const f = BEISPIEL_BESTADVICE;
  const lv = simulateLv({
    months: f.contract_duration_years * 12,
    annual_return_percent: f.assumed_annual_return,
    monthly_contribution: f.current_monthly_contribution,
    initial_capital: f.current_capital,
    funds: [
      {
        allocation_eur: f.current_monthly_contribution,
        ongoing_costs_percent: f.lv_fund_ongoing_costs_percent,
      },
    ],
    cost: { type: "percent", effective_costs_percent: f.lv_effective_costs_percent },
  });

  it("die Fonds-LV-Seite rechnet", () => {
    expect(lv.gross_capital).toBeGreaterThan(0);
    expect(lv.total_contributions).toBeGreaterThan(0);
  });

  it("der Bestand ist klassisch – mit garantiertem Endkapital als Gegenstück", () => {
    // Audit C02: Klassisch heißt keine Teilfreistellung. Ein Beispiel mit
    // garantiertem Endkapital, aber als fondsgebunden markiert, wäre in sich
    // widersprüchlich.
    expect(f.current_fondsgebunden).toBe(false);
    expect(f.guaranteed_end_capital).toBeGreaterThan(0);
  });

  it("im Prozentmodus bleibt der Abschlusskostenbetrag null", () => {
    // Hausregel (Audit C05): Im Prozentmodus beschreiben die Effektivkosten
    // den Vertrag; ein zusätzlicher Eurobetrag wäre doppelt gezählt.
    expect(f.lv_cost_type).toBe("percent");
    expect(f.life_insurance_acquisition_costs_eur).toBe(0);
    expect(lv.costs.acquisition).toBe(0);
  });
});
