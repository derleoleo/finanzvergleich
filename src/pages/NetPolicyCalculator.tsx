// src/pages/NetPolicyCalculator.tsx
// Netto- vs. Bruttopolice (Honorarberatung): zwei LV-Läufe über die gemeinsame
// Engine mit identischen Beiträgen/Fonds. Nettotarif ohne Abschlusskosten und
// mit reduzierter Verwaltung, dafür einmaliges Beratungshonorar.
//
// Das Honorar wird separat gezahlt (nicht aus dem Vertrag entnommen) und mit
// seinem Endwert vom Netto-Endwert abgezogen - also einschließlich der
// Rendite, die dieses Geld bis zum Ablauf erwirtschaftet hätte. Nur so
// vergleichen beide Seiten denselben Gesamtaufwand. Dieser Kommentar
// behauptete bis zum 04.11.2026 das Gegenteil ("ohne Verzinsungseffekt") und
// stand damit im Widerspruch zur Rechnung weiter unten und zur Waage, die den
// Posten korrekt "Honorar mit entgangener Rendite" nennt.
// Berechnungen lassen sich speichern (Tabelle net_policy_calculations) und
// über "Alle Ergebnisse" wieder öffnen; ungespeichertes bleibt als Draft lokal.
// Nur sichtbar, wenn in den Voreinstellungen "Honorarberatung" aktiviert ist.

import { useEffect, useMemo, useRef, useState } from "react";
import EndalterHinweis from "@/components/calculator/EndalterHinweis";
import { useNavigate } from "react-router-dom";
import { createPageUrl, toNum } from "@/utils";
import { UserDefaults, lvTaxOptionsFromDefaults } from "@/entities/UserDefaults";
import { simulateLv } from "@/lib/finance/simulation";
import {
  calculateAgeAtPayout,
  calculateLifeInsuranceTax,
} from "@/components/shared/TaxCalculations";
import { reductionInYield } from "@/lib/finance/riy";

import { BEISPIEL_NETTOPOLICE, BEISPIEL_VOREINSTELLUNGEN } from "@/lib/finance/beispielfall";
import VorschauProvider from "@/components/vorschau/VorschauProvider";
import VorschauHinweis from "@/components/vorschau/VorschauHinweis";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { formatCurrency, formatChartAxis } from "@/components/shared/CurrencyDisplay";
import Vorsorgewaage from "@/components/results/Vorsorgewaage";
import { usePDFExport } from "@/utils/usePDFExport";
import { NetPolicyCalculation } from "@/entities/NetPolicyCalculation";
import { modellStempel, type ModellStempel } from "@/lib/finance/modell";
import GespeicherteAuswertung, {
  type GespeicherteKennzahl,
} from "@/components/results/GespeicherteAuswertung";
import { speicherFehlerText } from "@/utils/speicherFehler";
import Versionsverlauf from "@/components/results/Versionsverlauf";
import FassungFehltHinweis from "@/components/results/FassungFehltHinweis";
import { fassungFesthalten, type FassungStand } from "@/utils/fassungSpeichern";
import { Input } from "@/components/ui/input";
import PDFSectionDialog from "@/components/pdf/PDFSectionDialog";
import { Handshake, FileDown, ArrowLeft, Save } from "lucide-react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Legend,
} from "recharts";

const DRAFT_KEY = "fv_netpolicy_draft_v1";

const inputClass =
  "bg-slate-50 border-slate-200 focus:border-blue-500 focus:bg-white";

export type FormData = {
  birth_year: number;
  monthly_contribution: number;
  contract_duration_years: number;
  assumed_annual_return: number;
  dynamik_percent: number;
  lv_fund_ongoing_costs_percent: number;

  brutto_acquisition_costs_eur: number;
  brutto_admin_monthly_eur: number;

  netto_admin_monthly_eur: number;
  honorar_eur: number;
};

function makeDefaults(): FormData {
  const d = UserDefaults.load();
  return {
    birth_year: d.birth_year,
    monthly_contribution: d.monthly_contribution,
    contract_duration_years: d.contract_duration_years,
    assumed_annual_return: d.assumed_annual_return,
    dynamik_percent: d.dynamik_percent,
    lv_fund_ongoing_costs_percent: d.lv_fund_ongoing_costs_percent,

    brutto_acquisition_costs_eur: d.life_insurance_acquisition_costs_eur,
    brutto_admin_monthly_eur: d.lv_admin_costs_monthly_eur,

    netto_admin_monthly_eur: 2,
    honorar_eur: 1500,
  };
}

function loadDraft(): FormData {
  const defaults = makeDefaults();
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...(JSON.parse(raw) as Partial<FormData>) };
  } catch {
    return defaults;
  }
}

/**
 * @param beispiel Vorschau ohne Premium: fester Beispielfall, gesperrte
 *   Eingaben, kein Speichern und kein Entwurf.
 */
export default function NetPolicyCalculator({ beispiel = false }: { beispiel?: boolean } = {}) {
  const navigate = useNavigate();
  const [formData, setFormData] = useState<FormData>(() =>
    beispiel ? BEISPIEL_NETTOPOLICE : loadDraft()
  );
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { isExporting, dialogOpen, openDialog, closeDialog, doExport } = usePDFExport();

  // Speichern (Audit F14): ohne ?id= wird neu angelegt, mit ?id= aktualisiert
  const [name, setName] = useState(
    () => `Netto- vs. Bruttopolice ${new Date().toLocaleDateString("de-DE")}`
  );
  const [gespeicherteId, setGespeicherteId] = useState<string | null>(null);
  const [speichertGerade, setSpeichertGerade] = useState(false);
  const [speicherHinweis, setSpeicherHinweis] = useState<string | null>(null);
  // Hochzählen nach dem Speichern, damit der Verlauf die neue Fassung lädt
  const [fassungFehlt, setFassungFehlt] =
    useState<Extract<FassungStand, { stand: 'fehlt' }> | null>(null);
  const [versionenStand, setVersionenStand] = useState(0);
  // Audit N03: Beim Öffnen wurden nur die Eingaben geladen und neu gerechnet.
  // Die damals gezeigten Zahlen blieben unsichtbar im Datensatz liegen.
  const [gespeicherteErgebnisse, setGespeicherteErgebnisse] =
    useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    // Die Vorschau lädt nichts nach: Gäste haben keine Sitzung.
    if (beispiel) return;
    const id = new URLSearchParams(window.location.search).get("id");
    if (!id) return;
    NetPolicyCalculation.get(id).then((eintrag) => {
      if (!eintrag) return;
      setFormData((prev) => ({ ...prev, ...(eintrag.form as Partial<FormData>) }));
      setName(eintrag.name);
      setGespeicherteId(eintrag.id);
      setGespeicherteErgebnisse((eintrag.results ?? null) as Record<string, unknown> | null);
    });
  }, [beispiel]);

  const updateFormData = (field: keyof FormData, value: number) => {
    // Gesperrt heißt gesperrt – im Zustand, nicht nur im DOM. Sonst
    // überschriebe der Beispielfall den Entwurf des Nutzers.
    if (beispiel) return;
    setFormData((prev) => {
      const next = { ...prev, [field]: value };
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        try {
          localStorage.setItem(DRAFT_KEY, JSON.stringify(next));
        } catch { /* ignore */ }
      }, 250);
      return next;
    });
  };

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
  }, []);

  const results = useMemo(() => {
    const years = Math.max(1, toNum(formData.contract_duration_years));
    const months = years * 12;
    const monthly = toNum(formData.monthly_contribution);
    const honorar = Math.max(0, toNum(formData.honorar_eur));
    const annualReturn = toNum(formData.assumed_annual_return);
    // In der Vorschau zählen die Systemvorgaben, nicht die des Besuchers –
    // sonst zeigte derselbe Beispielfall jedem andere Zahlen.
    const lvTaxOptions = lvTaxOptionsFromDefaults(
      beispiel ? BEISPIEL_VOREINSTELLUNGEN : undefined
    );
    const ageAtPayout = calculateAgeAtPayout(toNum(formData.birth_year), years);

    const common = {
      months,
      annual_return_percent: annualReturn,
      monthly_contribution: monthly,
      dynamik_percent: toNum(formData.dynamik_percent),
      funds: [
        {
          allocation_eur: monthly,
          ongoing_costs_percent: toNum(formData.lv_fund_ongoing_costs_percent),
        },
      ],
    };

    const brutto = simulateLv({
      ...common,
      cost: {
        type: "eur",
        acquisition_costs_eur: toNum(formData.brutto_acquisition_costs_eur),
        admin_costs_monthly_eur: toNum(formData.brutto_admin_monthly_eur),
      },
    });
    const netto = simulateLv({
      ...common,
      cost: {
        type: "eur",
        acquisition_costs_eur: 0,
        admin_costs_monthly_eur: toNum(formData.netto_admin_monthly_eur),
      },
    });

    const taxOf = (grossCapital: number, contributions: number) =>
      calculateLifeInsuranceTax(
        grossCapital - contributions,
        years,
        ageAtPayout,
        lvTaxOptions
      );

    const bruttoTax = taxOf(brutto.gross_capital, brutto.total_contributions);
    const nettoTax = taxOf(netto.gross_capital, netto.total_contributions);
    const bruttoNet = brutto.gross_capital - bruttoTax;
    // Das Honorar wird zu Beginn zusätzlich gezahlt. Für einen Vergleich bei
    // gleichem Gesamtaufwand zählt nicht nur der Betrag, sondern auch die
    // Rendite, die dieses Geld bis zum Ablauf erwirtschaftet hätte.
    const honorarEndwert = honorar * Math.pow(1 + annualReturn / 100, years);
    const nettoNet = netto.gross_capital - nettoTax - honorarEndwert;

    const stream = {
      monthly_contribution: monthly,
      months,
      dynamik_percent: toNum(formData.dynamik_percent),
    };
    // Aufwandsseite der Nettopolice: Beiträge plus Honorar zu Beginn
    const streamNetto = { ...stream, initial_capital: honorar };

    // Jahres-Serie (netto nach Steuern; Nettopolice inkl. Honorar-Abzug)
    const series: { year: number; age: number; brutto: number; netto: number }[] = [];
    for (let m = 12; m <= months; m += 12) {
      const year = m / 12;
      const age = calculateAgeAtPayout(toNum(formData.birth_year), year);
      const b = brutto.series[m - 1];
      const n = netto.series[m - 1];
      const honorarBisHier = honorar * Math.pow(1 + annualReturn / 100, year);
      const bTax = calculateLifeInsuranceTax(
        b.capital - b.contributions_cum, year, age, lvTaxOptions
      );
      const nTax = calculateLifeInsuranceTax(
        n.capital - n.contributions_cum, year, age, lvTaxOptions
      );
      series.push({
        year,
        age,
        brutto: Math.round(b.capital - bTax),
        netto: Math.round(n.capital - nTax - honorarBisHier),
      });
    }

    return {
      years,
      total_contributions: Math.round(brutto.total_contributions),
      honorar,
      brutto_gross: Math.round(brutto.gross_capital),
      brutto_net: Math.round(bruttoNet),
      brutto_costs: Math.round(brutto.costs.total),
      brutto_riy:
        Math.round(reductionInYield(brutto.gross_capital, annualReturn, stream) * 100) / 100,
      netto_gross: Math.round(netto.gross_capital),
      netto_net: Math.round(nettoNet),
      netto_costs: Math.round(netto.costs.total + honorar),
      honorar_endwert: Math.round(honorarEndwert),
      // Honorar zählt zum Aufwand und verschlechtert damit auch die Effektivkosten
      netto_riy:
        Math.round(reductionInYield(netto.gross_capital, annualReturn, streamNetto) * 100) / 100,
      advantage: Math.round(nettoNet - bruttoNet),
      series,
    };
  }, [formData, beispiel]);

  // Audit N03: die gespeicherten Kennzahlen neben der heutigen Rechnung
  const gespeicherteKennzahlen = useMemo<GespeicherteKennzahl[]>(() => {
    if (!gespeicherteErgebnisse) return [];
    const g = gespeicherteErgebnisse;
    const zahl = (v: unknown) => (typeof v === "number" ? v : undefined);
    const eintraege: GespeicherteKennzahl[] = [];
    const netto = zahl(g.netto_net);
    if (netto !== undefined)
      eintraege.push({ label: "Nettopolice nach Steuern", gespeichert: netto, aktuell: results.netto_net });
    const brutto = zahl(g.brutto_net);
    if (brutto !== undefined)
      eintraege.push({ label: "Bruttopolice nach Steuern", gespeichert: brutto, aktuell: results.brutto_net });
    const vorteil = zahl(g.vorteil_nettopolice);
    if (vorteil !== undefined)
      eintraege.push({ label: "Unterschied", gespeichert: vorteil, aktuell: results.advantage });
    return eintraege;
  }, [gespeicherteErgebnisse, results]);

  const speichern = async () => {
    setSpeichertGerade(true);
    setSpeicherHinweis(null);
    try {
      const nutzlast = {
        name: name.trim() || "Netto- vs. Bruttopolice",
        form: formData as unknown as Record<string, unknown>,
        results: {
          brutto_net: results.brutto_net,
          netto_net: results.netto_net,
          vorteil_nettopolice: results.advantage,
          honorar: results.honorar,
          ...modellStempel(),
        },
      };
      let fallId = gespeicherteId;
      if (gespeicherteId) {
        await NetPolicyCalculation.update(gespeicherteId, nutzlast);
        setSpeicherHinweis("Gespeichert.");
      } else {
        const neu = await NetPolicyCalculation.create(nutzlast);
        fallId = neu.id;
        setGespeicherteId(neu.id);
        window.history.replaceState(null, "", `?id=${neu.id}`);
        setSpeicherHinweis("Gespeichert – jetzt unter „Alle Ergebnisse“ zu finden.");
      }
      // Fassung festschreiben (Audit O08)
      if (fallId) {
        // Audit A02: Der Ausgang wird ausgewertet. Scheitert das Festhalten,
        // sieht der Nutzer das und kann es gezielt nachholen - ein erneutes
        // Speichern legte dagegen einen zweiten Datensatz an.
        const stand = await fassungFesthalten({
          fallTabelle: "net_policy_calculations",
          fallId,
          name: nutzlast.name,
          form: nutzlast.form,
          results: nutzlast.results as unknown as Record<string, unknown>,
          reihen: results.series,
        });
        setFassungFehlt(stand.stand === 'fehlt' ? stand : null);
        setVersionenStand((n) => n + 1);
      }
      setGespeicherteErgebnisse(nutzlast.results as Record<string, unknown>);
    } catch (e) {
      console.error(e);
      setSpeicherHinweis(speicherFehlerText(e));
    }
    setSpeichertGerade(false);
  };

  return (
    <VorschauProvider gesperrt={beispiel}>
    <div className="min-h-screen bg-linear-to-br from-slate-50 to-slate-100 p-4 md:p-8">
      <div id="pdf-content" className="max-w-5xl mx-auto space-y-6" data-pdf-root>
        {beispiel && (
          <VorschauHinweis
            rechner="Netto- vs. Bruttopolice"
            annahmen={`${formData.monthly_contribution.toLocaleString("de-DE")} € im Monat über ${formData.contract_duration_years} Jahre, ${formData.honorar_eur.toLocaleString("de-DE")} € Honorar`}
          />
        )}
        {/* Header */}
        <div className="flex items-center justify-between" data-pdf-hide>
          <div className="flex items-center gap-4">
            <Button variant="outline" onClick={() => navigate(createPageUrl("Home"))}>
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <div>
              <h1 className="text-3xl font-bold text-slate-900">Netto- vs. Bruttopolice</h1>
              <p className="text-slate-600 mt-1">
                Honorarberatung: Nettotarif + Beratungshonorar gegen klassischen Courtagetarif
              </p>
            </div>
          </div>
          {/* Nicht ausgegraut, sondern weg: Ein Knopf, der nichts tun darf,
              ist ein Versprechen, das die Seite nicht halten kann. */}
          {!beispiel && (
            <div className="flex items-center gap-2">
              <Button onClick={speichern} disabled={speichertGerade} variant="outline">
                <Save className="w-4 h-4 mr-2" />
                {speichertGerade ? "Speichere…" : gespeicherteId ? "Aktualisieren" : "Speichern"}
              </Button>
              <Button
                onClick={openDialog}
                disabled={isExporting}
                className="bg-slate-800 hover:bg-slate-700 text-white"
              >
                <FileDown className="w-4 h-4 mr-2" />
                {isExporting ? "Exportiere…" : "PDF"}
              </Button>
            </div>
          )}
        </div>

        {!beispiel && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-3" data-pdf-hide>
            <Label htmlFor="np-name" className="text-sm font-medium text-slate-700 shrink-0">
              Name der Berechnung
            </Label>
            <Input
              id="np-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Bitte keine Klarnamen"
              className={`${inputClass} sm:max-w-md`}
            />
            {speicherHinweis && (
              <span className="text-sm text-slate-600">{speicherHinweis}</span>
            )}
          </div>
        )}

{fassungFehlt && (
  <FassungFehltHinweis
    nachtrag={fassungFehlt.nachtrag}
    grund={fassungFehlt.grund}
    onNachgetragen={() => setVersionenStand((n) => n + 1)}
  />
)}
{!beispiel && (
  <Versionsverlauf
          fallTabelle="net_policy_calculations"
          fallId={gespeicherteId}
          neuLadenAb={versionenStand}
        />
)}

        {/* Gespeicherter Stand (Audit N03) */}
        {gespeicherteKennzahlen.length > 0 && (
          <GespeicherteAuswertung
            stempel={gespeicherteErgebnisse as Partial<ModellStempel>}
            kennzahlen={gespeicherteKennzahlen}
          />
        )}

        {/* Eingaben */}
        <div data-pdf-section="eingaben">
          <Card className="border-0 shadow-lg bg-white">
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-3 text-lg font-bold text-slate-900">
                <div className="w-9 h-9 bg-blue-100 rounded-xl flex items-center justify-center">
                  <Handshake className="w-4 h-4 text-blue-600" />
                </div>
                Eingaben
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-slate-700">Geburtsjahr</Label>
                  <NumericInput value={formData.birth_year}
                    onChange={(v) => updateFormData("birth_year", v)} className={inputClass} />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-slate-700">Monatlicher Beitrag (€)</Label>
                  <NumericInput value={formData.monthly_contribution}
                    onChange={(v) => updateFormData("monthly_contribution", v)} className={inputClass} />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-slate-700">Laufzeit (Jahre)</Label>
                  <NumericInput value={formData.contract_duration_years}
                    onChange={(v) => updateFormData("contract_duration_years", v)} className={inputClass} />
                  <EndalterHinweis
                    geburtsjahr={formData.birth_year}
                    laufzeitJahre={formData.contract_duration_years}
                    onLaufzeitChange={(jahre) => updateFormData("contract_duration_years", jahre)}
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-slate-700">Rendite p.a. (%)</Label>
                  <NumericInput step={0.1} value={formData.assumed_annual_return}
                    onChange={(v) => updateFormData("assumed_annual_return", v)} className={inputClass} />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-slate-700">Beitragsdynamik p.a. (%)</Label>
                  <NumericInput step={0.5} value={formData.dynamik_percent}
                    onChange={(v) => updateFormData("dynamik_percent", v)} className={inputClass} />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-slate-700">Fondskosten TER p.a. (%)</Label>
                  <NumericInput step={0.05} value={formData.lv_fund_ongoing_costs_percent}
                    onChange={(v) => updateFormData("lv_fund_ongoing_costs_percent", v)} className={inputClass} />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <div className="rounded-xl border border-slate-200 p-4 space-y-4">
                  <p className="text-sm font-semibold text-slate-900">Bruttopolice (Courtagetarif)</p>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label className="text-sm font-medium text-slate-700">Abschlusskosten (€)</Label>
                      <NumericInput value={formData.brutto_acquisition_costs_eur}
                        onChange={(v) => updateFormData("brutto_acquisition_costs_eur", v)} className={inputClass} />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-sm font-medium text-slate-700">Verwaltung (€/Monat)</Label>
                      <NumericInput step={0.5} value={formData.brutto_admin_monthly_eur}
                        onChange={(v) => updateFormData("brutto_admin_monthly_eur", v)} className={inputClass} />
                    </div>
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 p-4 space-y-4">
                  <p className="text-sm font-semibold text-slate-900">Nettopolice (Honorartarif)</p>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label className="text-sm font-medium text-slate-700">Beratungshonorar (€, einmalig)</Label>
                      <NumericInput value={formData.honorar_eur}
                        onChange={(v) => updateFormData("honorar_eur", v)} className={inputClass} />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-sm font-medium text-slate-700">Verwaltung (€/Monat)</Label>
                      <NumericInput step={0.5} value={formData.netto_admin_monthly_eur}
                        onChange={(v) => updateFormData("netto_admin_monthly_eur", v)} className={inputClass} />
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Ergebnis */}
        <div data-pdf-section="ergebnis">
          <Vorsorgewaage
            alsKarte
            basis="Bruttopolice vs. Nettopolice · netto nach Steuern"
            links={{
              name: "Bruttopolice",
              imSatz: "der Bruttopolice",
              wert: results.brutto_net,
              eingezahlt: results.total_contributions,
              detail: `Kosten ${formatCurrency(results.brutto_costs)} · Effektivkosten ${results.brutto_riy.toLocaleString("de-DE", { minimumFractionDigits: 2 })} %-Pkt. p.a.`,
            }}
            rechts={{
              name: "Nettopolice",
              imSatz: "der Nettopolice (inkl. Honorar)",
              wert: results.netto_net,
              eingezahlt: results.total_contributions,
              detail: `Kosten inkl. Honorar ${formatCurrency(results.netto_costs)} · Effektivkosten ${results.netto_riy.toLocaleString("de-DE", { minimumFractionDigits: 2 })} %-Pkt. p.a. · Honorar mit entgangener Rendite ${formatCurrency(results.honorar_endwert)}`,
            }}
          />
        </div>

        {/* Verlauf */}
        <div data-pdf-section="verlauf">
          <Card className="border-0 shadow-lg bg-white">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg font-bold text-slate-900">
                Verlauf (netto nach Steuern)
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-90 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={results.series} margin={{ top: 10, right: 20, left: 10, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="year" tick={{ fontSize: 12 }} />
                    <YAxis tickFormatter={formatChartAxis} tick={{ fontSize: 12 }} />
                    <Tooltip
                      formatter={(value: any, name: any) => [
                        formatCurrency(Number(value || 0)),
                        String(name),
                      ]}
                      labelFormatter={(year: any) => {
                        const p = results.series.find((x) => x.year === Number(year));
                        return p ? `Jahr ${year} (Alter ${p.age})` : `Jahr ${year}`;
                      }}
                    />
                    <Legend />
                    <Line type="monotone" dataKey="netto" name="Nettopolice" stroke="#2563eb"
                      strokeWidth={3} dot={false} isAnimationActive={false} />
                    <Line type="monotone" dataKey="brutto" name="Bruttopolice" stroke="#f59e0b"
                      strokeWidth={3} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              {/*
                Dieser Satz sagte bis zum 04.11.2026 „ohne Verzinsungseffekt"
                und beschrieb damit etwas anderes, als gerechnet wird. Er ist
                der Satz, den ein Berater liest und im Gespräch weitergibt -
                er muss die Rechnung treffen, nicht eine frühere Fassung
                davon.
              */}
              <p className="text-sm text-slate-600 mt-3">
                Beide Läufe mit identischen Beiträgen, Fonds und Steuerregeln (Halbeinkünfte-Qualifikation
                je Laufzeitjahr geprüft). Das Beratungshonorar wird separat gezahlt – nicht dem Vertrag
                entnommen – und mit seinem Endwert von der Nettopolice abgezogen, also einschließlich
                der Rendite, die dieses Geld bis zum Ablauf erwirtschaftet hätte. Nur so stehen beide
                Seiten bei gleichem Gesamtaufwand nebeneinander.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      {dialogOpen && (
        <PDFSectionDialog
          sections={[
            ...(gespeicherteKennzahlen.length > 0
              ? [{ id: "gespeichert", label: "Gespeicherte Auswertung" }]
              : []),
            { id: "eingaben", label: "Eingaben" },
            { id: "ergebnis", label: "Ergebnis (Vorsorgewaage)" },
            { id: "verlauf", label: "Verlauf" },
          ]}
          isExporting={isExporting}
          onExport={(ids) =>
            doExport(ids, "netto-vs-bruttopolice", "Netto- vs. Bruttopolice")
          }
          onClose={closeDialog}
        />
      )}
    </div>
    </VorschauProvider>
  );
}
