// src/pages/AvdCalculator.tsx
// Altersvorsorgedepot-Rechner (gefördert, ab Beitragsjahr 2027).
// Rechtsstand: Altersvorsorgereformgesetz, BGBl. 2026 I Nr. 156 v. 29.05.2026.
//
// Aufbau nach dem Beratungsnutzen: erst Förderberechtigung, dann der
// förderoptimale Beitrag mit Grenzförderquoten-Kurve, dann der Nettovergleich
// gegen ein freies Depot, zuletzt die Auszahlphase.
// v1 ohne Supabase-Persistenz: localStorage-Draft + PDF-Export.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { UserDefaults } from '@/entities/UserDefaults';
import AvdEinstieg from '@/components/calculator/AvdEinstieg';
import Abschnitt from '@/components/ui/abschnitt';
import {
  simuliereAvd,
  foerderquotenKurve,
  deflatorFuer,
  type AvdEingabe,
} from '@/lib/finance/avd/simulation';
import { GESETZ, RECHTS_FLAGS_DEFAULT, ANNAHMEN } from '@/lib/finance/avd/config';
import { baueAvdVerlauf } from '@/lib/finance/avd/verlauf';
import {
  berechneStrategien,
  type ZweitvertragArt,
} from '@/lib/finance/avd/strategien';
import { besteOption, zillmerungsverlust } from '@/lib/finance/avd/optionen';
import { berechneTodesfallSzenarien } from '@/lib/finance/avd/todesfall';
import HinterbliebeneVergleich from '@/components/results/HinterbliebeneVergleich';

import { BEISPIEL_AVD, BEISPIEL_VOREINSTELLUNGEN } from '@/lib/finance/beispielfall';
import VorschauProvider from '@/components/vorschau/VorschauProvider';
import VorschauHinweis from '@/components/vorschau/VorschauHinweis';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { NumericInput } from '@/components/ui/numeric-input';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { AvdCalculation } from '@/entities/AvdCalculation';
import { modellStempel, type ModellStempel } from '@/lib/finance/modell';
import Versionsverlauf from '@/components/results/Versionsverlauf';
import FassungFehltHinweis from '@/components/results/FassungFehltHinweis';
import { fassungFesthalten, type FassungStand } from '@/utils/fassungSpeichern';
import GespeicherteAuswertung, {
  type GespeicherteKennzahl,
} from '@/components/results/GespeicherteAuswertung';
import { speicherFehlerText } from '@/utils/speicherFehler';
import { Switch } from '@/components/ui/switch';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { formatCurrency, formatChartAxis } from '@/components/shared/CurrencyDisplay';
import Vorsorgewaage from '@/components/results/Vorsorgewaage';
import { usePDFExport } from '@/utils/usePDFExport';
import PDFSectionDialog from '@/components/pdf/PDFSectionDialog';
import {
  PiggyBank, FileDown, ArrowLeft, AlertTriangle, Info, CheckCircle2, Save,
} from 'lucide-react';
import {
  ComposedChart, Line, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Legend, ReferenceLine,
} from 'recharts';

const DRAFT_KEY = 'fv_avd_draft_v1';
const inputClass = 'bg-slate-50 border-slate-200 focus:border-blue-500 focus:bg-white';
const selectClass = `${inputClass} w-full rounded-md border px-3 py-2 text-sm`;

export type FormData = Omit<AvdEingabe, 'flags'> & {
  /**
   * Kombinationsstrategie: monatlicher Betrag in den AVD.
   * undefined heißt „dem berechneten Vorschlag folgen" – ein gespiegelter
   * Wert würde beim nächsten Kinder- oder Einkommenswechsel still veralten.
   */
  aufteilungMonatlich?: number;
  /** Wohin der Betrag oberhalb des Aufteilungspunkts fließt. */
  zweitvertrag: ZweitvertragArt;
  /**
   * Alter, zu denen der Todesfall gerechnet wird. Drei Spalten, frei
   * eingebbar - 50/67/75 ist die Vorgabe, nicht die Vorschrift.
   */
  todesfallAlter: number[];
};

/**
 * Abschnitte, die beim ersten Öffnen offen stehen.
 *
 * Es sind die drei, die die Spezifikation als Kern nennt: Förderberechtigung,
 * Beitrag mit Grenzförderquote, Vergleich. Alles Weitere ist zugeklappt – es
 * bleibt an seinem Platz, nimmt aber keine Aufmerksamkeit mehr weg.
 *
 * Bewusst **kein** Teil von `FormData`: `update()` schreibt den ganzen Zustand
 * in den Entwurf, und `speichern()` legt ihn als `form` in die Datenbank. Ob
 * jemand einen Abschnitt aufgeklappt hat, gehört in keine gespeicherte
 * Berechnung.
 */
const OFFEN_AM_ANFANG = ['berechtigung', 'foerderung', 'vergleich', 'optionen'];

/**
 * Die beiden Fördersystematiken, nach denen ein Riester-Bestandsvertrag
 * rechnen kann (§ 52 Abs. 50a S. 1 bzw. S. 4 EStG).
 */
const FOERDERREGIME = [
  { value: 'alt', label: 'alte Förderung' },
  { value: 'neu', label: 'neue Förderung (ab 2027)' },
] as const;

function makeDefaults(d = UserDefaults.load()): FormData {
  const jetzt = new Date().getFullYear();
  return {
    geburtsjahr: d.birth_year,
    beitragsjahrStart: Math.max(GESETZ.ERSTES_BEITRAGSJAHR, jetzt),
    auszahlungsbeginnAlter: 67,
    berechtigung: 'unmittelbar',
    splitting: false,
    kinder: 0,
    kinderKindergeldBisJahr: [],
    ehegatteMittelbarBerechtigt: false,
    eigenbeitragEhegatteUnmittelbar: 0,
    eigenbeitragMonatlich: 150,
    beitragsdynamikPaJahr: d.dynamik_percent / 100,
    zvEJahr: 48000,
    kirchensteuersatz: d.kirchensteuer_percent / 100,
    soliBeruecksichtigen: d.apply_solidaritaetszuschlag,
    steuersatzImAlter: d.lv_personal_income_tax_rate / 100,
    effektivkostenPaJahr: 0.005,
    fixkostenProJahr: 0,
    renditeBruttoPaJahr: d.assumed_annual_return / 100,
    auszahlform: 'auszahlplan',
    teilkapitalAnteil: 0,
    auszahlplanEndalter: 85,
    rentenfaktorProZehntausend: ANNAHMEN.RENTENFAKTOR_PRO_10K,
    rentengarantiezeitJahre: 0,
    steuersatzHinterbliebene: undefined,
    kvStatusImAlter: 'pflicht',
    vergleichspartner: 'depot',
    depotKostenPaJahr: d.depot_costs_annual / 100,
    // Jung, Rentenbeginn, deutlich danach - drei Zeitpunkte, an denen sich die
    // Antwort unterscheidet.
    todesfallAlter: [50, 67, 75],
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
      // Startet mit derselben Rendite wie das AVD – so ist der Unterschied
      // zunächst rein kosten- und steuergetrieben.
      renditeBruttoPaJahr: d.assumed_annual_return / 100,
      terPaJahr: d.lv_fund_ongoing_costs_percent / 100,
      kostenart: d.lv_cost_type === 'percent' ? 'prozent' : 'eur',
      abschlusskostenGesamt: d.life_insurance_acquisition_costs_eur,
      verwaltungProMonat: d.lv_admin_costs_monthly_eur,
      effektivkostenPaJahr: d.lv_effective_costs_percent / 100,
    },
    vergleichsmodus: 'gleicher_nettoaufwand',
    sparerpauschbetrag: ANNAHMEN.SPARERPAUSCHBETRAG,
    zweitvertrag: 'depot',
    inflationPaJahr: d.inflation_percent / 100,
    zulagenZuflussVerzoegerungJahre: 1,
    erstattungReinvestieren: false,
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

const pct = (v: number, digits = 0) =>
  `${(v * 100).toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits })} %`;

/**
 * @param beispiel Vorschau ohne Premium: fester Beispielfall, gesperrte
 *   Eingaben, kein Speichern und kein Entwurf. Siehe
 *   `src/lib/finance/beispielfall.ts`.
 */
export default function AvdCalculator({ beispiel = false }: { beispiel?: boolean } = {}) {
  const navigate = useNavigate();
  // In der Vorschau steht der feste Beispielfall – nicht der Entwurf des
  // Besuchers. Sonst zeigte die Vorschau jedem etwas anderes, und ein
  // angemeldeter Nutzer ohne Premium bekäme seine eigenen halbfertigen
  // Eingaben als „Beispiel" vorgesetzt.
  const [formData, setFormData] = useState<FormData>(() =>
    beispiel ? BEISPIEL_AVD : loadDraft()
  );
  const [showReal, setShowReal] = useState(false);

  // Speichern (Audit F14): ohne ?id= neu anlegen, mit ?id= aktualisieren
  const [name, setName] = useState(
    () => `Altersvorsorgedepot ${new Date().toLocaleDateString('de-DE')}`
  );
  const [gespeicherteId, setGespeicherteId] = useState<string | null>(null);
  const [speichertGerade, setSpeichertGerade] = useState(false);
  const [speicherHinweis, setSpeicherHinweis] = useState<string | null>(null);
  // Audit N03: Bisher wurden beim Öffnen nur die Eingaben geladen und alles neu
  // gerechnet. Die damals gezeigten Zahlen lagen gespeichert vor, waren aber
  // nicht sichtbar – ein Modellwechsel blieb damit unbemerkt.
  const [gespeicherteErgebnisse, setGespeicherteErgebnisse] =
    useState<Record<string, unknown> | null>(null);
  // Hochzählen nach dem Speichern, damit der Verlauf die neue Fassung lädt
  const [fassungFehlt, setFassungFehlt] =
    useState<Extract<FassungStand, { stand: 'fehlt' }> | null>(null);
  const [versionenStand, setVersionenStand] = useState(0);

  useEffect(() => {
    // Die Vorschau lädt nichts nach: Gäste haben keine Sitzung, und ein
    // gespeicherter Fall gehört niemandem, der hier nur zusieht.
    if (beispiel) return;
    const id = new URLSearchParams(window.location.search).get('id');
    if (!id) return;
    AvdCalculation.get(id).then((eintrag) => {
      if (!eintrag) return;
      setFormData((prev) => ({ ...prev, ...(eintrag.form as Partial<FormData>) }));
      setName(eintrag.name);
      setGespeicherteId(eintrag.id);
      setGespeicherteErgebnisse((eintrag.results ?? null) as Record<string, unknown> | null);
    });
  }, [beispiel]);
  /**
   * Welche Abschnitte offen stehen. Oberflaechenzustand, deshalb neben
   * `formData`: `update()` schreibt den gesamten Formularzustand in den
   * Entwurf, und `speichern()` legt ihn als `form` in die Datenbank.
   */
  const [offeneAbschnitte, setOffeneAbschnitte] = useState<Set<string>>(
    () => new Set(OFFEN_AM_ANFANG)
  );
  const istOffen = (id: string) => offeneAbschnitte.has(id);
  const umschalten = (id: string) =>
    setOffeneAbschnitte((vorher) => {
      const naechste = new Set(vorher);
      if (naechste.has(id)) naechste.delete(id);
      else naechste.add(id);
      return naechste;
    });

  /**
   * Oeffnet einen Abschnitt und springt hin.
   *
   * Zugeklappte Abschnitte verbergen Stellschrauben, auf die andere Stellen
   * verweisen - der Zulagenknick am Beitragsfeld etwa nennt eine Zahl, deren
   * Stellschraube zwei Abschnitte tiefer liegt. Ein Verweis, der nur den Namen
   * nennt, laesst den Leser suchen.
   */
  const abschnittOeffnen = (id: string) => {
    setOffeneAbschnitte((vorher) => new Set(vorher).add(id));
    // Erst nach dem Aufklappen steht die Zielhoehe fest.
    requestAnimationFrame(() => {
      document
        .querySelector(`[data-pdf-section="${id}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { isExporting, dialogOpen, openDialog, closeDialog, doExport } = usePDFExport();

  const update = <K extends keyof FormData>(field: K, value: FormData[K]) => {
    // Gesperrt heißt gesperrt – und zwar im Zustand, nicht nur im DOM. Ein
    // bloß ausgegrautes Feld schützt den Entwurf nicht davor, mit
    // Beispielwerten überschrieben zu werden.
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

  // Wechselanalyse wird in den Voreinstellungen freigeschaltet
  const optionenAktiv = useMemo(
    () =>
      (beispiel ? BEISPIEL_VOREINSTELLUNGEN : UserDefaults.load())
        .handlungsoptionen_enabled,
    [beispiel]
  );

  const ergebnis = useMemo(
    () =>
      simuliereAvd({
        ...formData,
        bestandsvertrag: optionenAktiv ? formData.bestandsvertrag : undefined,
        flags: RECHTS_FLAGS_DEFAULT,
      }),
    [formData, optionenAktiv]
  );

  const szenarien = useMemo(
    () =>
      berechneTodesfallSzenarien({
        basis: { ...formData, flags: RECHTS_FLAGS_DEFAULT },
        ergebnis,
        alter: formData.todesfallAlter,
        rentengarantiezeitJahre: formData.rentengarantiezeitJahre,
        flags: RECHTS_FLAGS_DEFAULT,
      }),
    [formData, ergebnis]
  );

  /**
   * Dieselbe Rechnung über alle Alter – für die Kurve in der Fassung.
   *
   * Drei Spalten zeigen, wo die Antwort kippt; die Kurve zeigt, wann. Teuer
   * ist das nicht: Die Ansparphase liest nur Jahreszeilen, die Auszahlphase
   * rechnet eine Monatsschleife je Alter.
   */
  const todesfallKurve = useMemo(() => {
    const alterBeiStart = formData.beitragsjahrStart - formData.geburtsjahr;
    const bis = Math.max(formData.auszahlungsbeginnAlter, formData.auszahlplanEndalter);
    const alter: number[] = [];
    for (let a = alterBeiStart + 1; a <= bis; a++) alter.push(a);
    return berechneTodesfallSzenarien({
      basis: { ...formData, flags: RECHTS_FLAGS_DEFAULT },
      ergebnis,
      alter,
      rentengarantiezeitJahre: formData.rentengarantiezeitJahre,
      flags: RECHTS_FLAGS_DEFAULT,
    });
  }, [formData, ergebnis]);

  const strategien = useMemo(
    () =>
      berechneStrategien({
        basis: { ...formData, bestandsvertrag: undefined, flags: RECHTS_FLAGS_DEFAULT },
        aufteilungMonatlich: formData.aufteilungMonatlich,
        zweitvertrag: formData.zweitvertrag,
      }),
    [formData]
  );

  const kurve = useMemo(
    () =>
      foerderquotenKurve({
        kinder: formData.kinder,
        zvE: formData.zvEJahr,
        splitting: formData.splitting,
        berechtigung: formData.berechtigung,
        zuschlaege: {
          soli: formData.soliBeruecksichtigen,
          kirchensteuersatz: formData.kirchensteuersatz,
        },
        maxBeitrag: 3600,
        schritt: 60,
      }),
    [formData]
  );

  const updateRiester = <K extends keyof NonNullable<FormData['riester']>>(
    field: K,
    value: NonNullable<FormData['riester']>[K]
  ) => {
    const aktuell = formData.riester ?? {
      beitragspflEinnahmenVorjahr: 45000,
      kinderGeborenVor2008: 0,
      effektivkostenPaJahr: 0.02,
      renditeBruttoPaJahr: 0.03,
    };
    update('riester', { ...aktuell, [field]: value });
  };

  const jahresbeitrag = formData.eigenbeitragMonatlich * 12;
  const hatFehler = ergebnis.hinweise.some((h) => h.art === 'fehler');
  /**
   * Monatsbeitrag, bis zu dem die Förderung überhaupt noch wächst.
   *
   * Nicht der Zulagenknick: Der liegt tiefer und gehört zur Frage, wie ein
   * gegebener Beitrag aufgeteilt wird. Hier geht es um den Gesamtbeitrag.
   */
  const foerdergrenzeMonat = strategien.aufteilungspunkt.foerdergrenzeJahresbeitrag / 12;

  const gegenRiester = formData.vergleichspartner === 'riester_alt';
  /** Vorgabe 'alt': Ohne ausdrückliche Erklärung gilt der Bestandsschutz. */
  const riesterRegime = formData.riester?.foerderregime ?? 'alt';
  const bestand = formData.bestandsvertrag;
  const optionen = ergebnis.handlungsoptionen;
  const updateBestand = <K extends keyof NonNullable<FormData['bestandsvertrag']>>(
    field: K,
    value: NonNullable<FormData['bestandsvertrag']>[K]
  ) => {
    const aktuell = formData.bestandsvertrag ?? {
      aktuellerVertragswert: 0,
      summeBeitraegeUndZulagenBisher: 0,
      garantiertesKapitalZuRentenbeginn: 0,
      wechselgebuehr: 150,
      ruhendStellenKostenProJahr: 0,
      fruehesterZugriffAlter: 62,
    };
    update('bestandsvertrag', { ...aktuell, [field]: value });
  };
  const riester = formData.riester;
  const fondsLv = formData.fondsLv;
  const gegenFondsLv = formData.vergleichspartner === 'fonds_lv';

  const updateLv = <K extends keyof NonNullable<FormData['fondsLv']>>(
    field: K,
    value: NonNullable<FormData['fondsLv']>[K]
  ) => {
    const aktuell = formData.fondsLv ?? {
      renditeBruttoPaJahr: 0.07,
      terPaJahr: 0.003,
      kostenart: 'eur' as const,
      abschlusskostenGesamt: 2000,
      verwaltungProMonat: 6,
      effektivkostenPaJahr: 0.007,
    };
    update('fondsLv', { ...aktuell, [field]: value });
  };

  // Ein Ort für die Bezeichnungen des Vergleichspartners – vorher standen sie
  // als Ja/Nein-Abfragen an sechs Stellen und wären beim dritten Partner
  // einzeln auseinandergelaufen.
  const VERGLEICH_META = {
    depot: {
      name: 'Freies Depot',
      imSatz: 'dem freien Depot',
      titel: 'dem freien Depot',
    },
    riester_alt: {
      name: 'Riester-Bestandsvertrag',
      imSatz: 'dem Riester-Bestandsvertrag',
      titel: 'dem Riester-Bestandsvertrag',
    },
    fonds_lv: {
      name: 'Fondspolice',
      imSatz: 'der Fondspolice',
      titel: 'der fondsgebundenen Lebensversicherung',
    },
  } as const;
  const meta = VERGLEICH_META[formData.vergleichspartner ?? 'depot'];
  const vergleichName = meta.name;

  /** Die Kombination „30 + x" – dritte Moeglichkeit neben den beiden reinen Wegen. */
  const kombination = strategien.strategien[2];
  /*
   * Die Reihen fuer den Verlauf - gebaut in `avd/verlauf.ts`.
   *
   * Zwei Dinge sind gegenueber der frueheren Fassung neu:
   *
   * **Das Kapital kommt zerlegt.** `gefoerdert` und `ungefoerdert` werden im
   * Diagramm gestapelt, die Oberkante ist also dasselbe Gesamtkapital wie
   * vorher - nur sieht man jetzt, woraus es besteht. Die Trennung ist nicht
   * Beiwerk: An ihr haengt die Besteuerung der Auszahlung (§ 22 Nr. 5 EStG
   * fuer den gefoerderten Topf, Abgeltungsteuer fuer den ungefoerderten), und
   * genau sie unterscheidet das AVD von einem Depot.
   *
   * **Der Aufwand steht netto und brutto.** Die Linie hiess "Eigenbeitraege"
   * und zeigte Bruttobeitraege - also gerade nicht, was die Vorsorge gekostet
   * hat. Der Abstand zwischen den beiden Linien ist die Foerderung, und die
   * ist der Punkt des AVD.
   */
  const verlaufsdaten = baueAvdVerlauf(ergebnis, formData.inflationPaJahr, showReal);

  /**
   * Was in die Fassung geht (Audit A05).
   *
   * Zwei Unterschiede zu `verlaufsdaten`: Es wird immer nominal gerechnet,
   * und die Beschriftungen reisen mit.
   *
   * Nominal, weil `showReal` ein Anzeigeschalter ist. Eine im Real-Modus
   * gespeicherte Fassung trug bisher reale Kurven neben nominalen Kennzahlen,
   * ohne dass das irgendwo stand. Ein Schalter darf das Archivformat nicht
   * unbemerkt veraendern.
   *
   * Die Beschriftungen, weil die zweite Kurve immer `depot` heisst - auch
   * wenn sie eine Fondspolice oder einen Riester-Vertrag abbildet. Der
   * allgemeine Renderer schrieb darueber "Depot".
   */
  const fassungsReihen = {
    punkte: ergebnis.jahre.map((j, i) => ({
      jahr: j.jahr,
      alter: j.alter,
      avd: Math.round(j.kapitalGesamt),
      depot: Math.round(
        ergebnis.riesterAlt?.kapitalProJahr[i] ??
          ergebnis.fondsLv?.kapitalProJahr[i] ??
          j.depotKapital
      ),
      eingezahlt: Math.round(
        ergebnis.jahre
          .slice(0, j.jahr - ergebnis.jahre[0].jahr + 1)
          .reduce((s, x) => s + x.eigenbeitrag, 0)
      ),
    })),
    beschriftungen: {
      avd: 'Altersvorsorgedepot (vor Steuern)',
      depot: `${vergleichName} (vor Steuern)`,
      eingezahlt: 'Eigenbeiträge',
    },
    titel: 'Verlauf',
    hinweis: 'Nominale Werte vor der abschließenden Besteuerung.',
  };

  /**
   * Was im Todesfall bleibt, über alle Alter.
   *
   * Eigener Block, weil hier nicht Kapital gezeigt wird, sondern was nach
   * Rückforderung und Steuer bei den Hinterbliebenen ankommt – mit dem
   * Verlauf oben wäre das nicht dieselbe Größe.
   */
  const todesfallReihen = {
    titel: 'Was im Todesfall bleibt',
    punkte: todesfallKurve.map((sz) => ({
      alter: sz.alter,
      an_ehegatten: Math.round(sz.ehegatte.verfuegbar),
      an_sonstige_erben: Math.round(sz.sonstige.verfuegbar),
      freies_depot: Math.round(sz.freiesDepot?.verfuegbar ?? 0),
      ...(sz.fondsLv ? { fondspolice: Math.round(sz.fondsLv.verfuegbar) } : {}),
      ...(sz.riesterAlt ? { riester_alt: Math.round(sz.riesterAlt.verfuegbar) } : {}),
    })),
    beschriftungen: {
      an_ehegatten: 'Übertragung auf einen Vertrag des Ehegatten',
      an_sonstige_erben: 'Auszahlung an sonstige Erben',
      freies_depot: 'Freies Depot nach Abgeltungsteuer',
      fondspolice: 'Fondspolice, Todesfallleistung',
      riester_alt: 'Riester-Altvertrag, an sonstige Erben',
    },
    hinweis:
      'Nach Rückforderung der Förderung (§ 93 Abs. 1 EStG) und Steuer auf die ' +
      'Erträge. Ohne Erbschaftsteuer. Der Knick nach dem Rentenbeginn ist das ' +
      'Ende der Rentengarantiezeit: Danach geht aus dem geförderten Vertrag ' +
      'nichts mehr an die Hinterbliebenen, während freies Kapital vollständig ' +
      'vererbt wird.',
  };

  /**
   * Die drei Strategien als eigener Reihenblock.
   *
   * Bewusst getrennt vom Hauptverlauf: Der Strategievergleich rechnet ohne
   * Beitragsdynamik und auf gleichem Bruttobeitrag, der Hauptverlauf folgt
   * den Eingaben. In einem Diagramm ließen sich die Kurven nicht
   * auseinanderhalten, und wer sie vergleicht, verglich Ungleiches.
   */
  const strategieReihen = {
    titel: 'Strategien im Vergleich',
    punkte: ergebnis.jahre.map((j, i) => ({
      jahr: j.jahr,
      alter: j.alter,
      nur_avd: Math.round(strategien.strategien[0].kapitalProJahr[i] ?? 0),
      nur_vergleich: Math.round(strategien.strategien[1].kapitalProJahr[i] ?? 0),
      kombination: Math.round(strategien.strategien[2].kapitalProJahr[i] ?? 0),
    })),
    beschriftungen: {
      nur_avd: strategien.strategien[0].bezeichnung,
      nur_vergleich: strategien.strategien[1].bezeichnung,
      kombination: strategien.kombinationEntfaellt
        ? 'Aufteilung (entfällt – Beitrag unter dem Aufteilungspunkt)'
        : `Aufteilung: ${strategien.strategien[2].aufteilungText}`,
    },
    hinweis:
      'Nominale Werte vor der abschließenden Besteuerung, ohne Beitragsdynamik ' +
      'und auf gleichem Bruttobeitrag – deshalb nicht mit dem Verlauf oben ' +
      'vergleichbar.',
  };

  const endAvd = showReal ? ergebnis.endkapitalNachSteuerReal : ergebnis.endkapitalNachSteuer;
  const endVergleichNominal = ergebnis.riesterAlt
    ? ergebnis.riesterAlt.endkapitalNachSteuer
    : ergebnis.fondsLv
      ? ergebnis.fondsLv.endkapitalNachSteuer
      : ergebnis.depot.endkapitalNetto;
  const endDepot = showReal
    ? endVergleichNominal /
      deflatorFuer(formData.inflationPaJahr, ergebnis.jahreBisAuszahlung)
    : endVergleichNominal;

  /**
   * Welcher der beiden Nachsteuer-Werte oben liegt.
   *
   * Entscheidet im Verlaufsdiagramm, auf welcher Seite der jeweiligen Linie
   * ihre Beschriftung sitzt. Feste Positionen legten die beiden Texte
   * uebereinander, sobald die Reihenfolge kippte - und sie kippt, das ist ja
   * die Frage, um die es auf dieser Seite geht.
   */
  const avdObenAn = endAvd >= endDepot;

  /**
   * Steht die Dreierzeile auf einer anderen Annahme als die Waage darueber?
   *
   * Seit die Vergleichsbasis auch fuer den Strategievergleich gilt, bleibt
   * genau ein Unterschied: Die drei Wege rechnen ohne Beitragsdynamik, weil
   * der foerderoptimale Betrag eine feste Grenze im Gesetz ist und nicht
   * mitwaechst.
   */
  const andereAnnahmeAlsOben = formData.beitragsdynamikPaJahr > 0;

  // Audit N03: gespeicherte Kennzahlen gegen die heutige Rechnung stellen.
  // Verglichen wird nominal, damit der Real-Schalter keinen Unterschied
  // vortäuscht, den es nicht gibt.
  const gespeicherteKennzahlen = useMemo<GespeicherteKennzahl[]>(() => {
    if (!gespeicherteErgebnisse) return [];
    const g = gespeicherteErgebnisse;
    const zahl = (v: unknown) => (typeof v === 'number' ? v : undefined);
    const eintraege: GespeicherteKennzahl[] = [];
    const avd = zahl(g.endkapital_nach_steuer);
    if (avd !== undefined)
      eintraege.push({
        label: 'Altersvorsorgedepot nach Steuern',
        gespeichert: avd,
        aktuell: Math.round(ergebnis.endkapitalNachSteuer),
      });
    const vergleich = zahl(g.vergleich_nach_steuer);
    if (vergleich !== undefined)
      eintraege.push({
        label: `${typeof g.vergleich_name === 'string' ? g.vergleich_name : 'Vergleich'} nach Steuern`,
        gespeichert: vergleich,
        aktuell: Math.round(endVergleichNominal),
      });
    const foerderung = zahl(g.summe_foerderung);
    if (foerderung !== undefined)
      eintraege.push({
        label: 'Summe Förderung',
        gespeichert: foerderung,
        aktuell: Math.round(ergebnis.summeFoerderung),
      });
    return eintraege;
  }, [gespeicherteErgebnisse, ergebnis, endVergleichNominal]);

  const speichern = async () => {
    setSpeichertGerade(true);
    setSpeicherHinweis(null);
    try {
      const nutzlast = {
        name: name.trim() || 'Altersvorsorgedepot',
        form: formData as unknown as Record<string, unknown>,
        // Gespeichert werden immer die nominalen Werte. Vorher hing es am
        // Real-Schalter, ob in der Übersicht kaufkraftbereinigte Zahlen unter
        // demselben Feldnamen landeten.
        results: {
          endkapital_nach_steuer: Math.round(ergebnis.endkapitalNachSteuer),
          vergleich_nach_steuer: Math.round(endVergleichNominal),
          vergleich_name: vergleichName,
          summe_foerderung: Math.round(ergebnis.summeFoerderung),
          kombination_nach_steuer: strategien.kombinationEntfaellt
            ? null
            : Math.round(strategien.strategien[2].endkapitalNachSteuer),
          aufteilung_monatlich: strategien.aufteilungMonatlich,
          zweitvertrag: formData.zweitvertrag,
          // Audit B06: Der Vorschlag gehoert in die Fassung, samt dem, worauf
          // er beruht. Ohne Uebernahme liesse sich sonst spaeter nicht mehr
          // ablesen, was dem Berater angezeigt wurde; nach Uebernahme fehlte
          // die Begruendung. Gesucht wird das hoechste Endkapital nach Steuern
          // bei gleichem Bruttobeitrag - nicht die beste Strategie bei
          // gleichem Netto-Aufwand.
          zulagenknick_monatlich: strategien.aufteilungspunkt.monatsbeitrag,
          ...(strategien.optimum
            ? {
                optimum_monatlich: strategien.optimum.monatsbeitrag,
                optimum_vorteil: Math.round(strategien.optimum.vorteilGegenVorschlag),
                optimum_spanne_von: strategien.optimum.plateauVon,
                optimum_spanne_bis: strategien.optimum.plateauBis,
                optimum_toleranz: Math.round(strategien.optimum.plateauToleranz),
                optimum_zielgroesse:
                  'hoechstes Endkapital nach Steuern bei gleichem Bruttobeitrag',
              }
            : {}),
          // Was am Ende tatsaechlich ausgezahlt wird. Ohne diese Zahlen zeigte
          // die Fassung nur das Endkapital - die Rente, von der die Beratung
          // handelt, fehlte.
          auszahlform: ergebnis.auszahlung.form,
          monatsrente_brutto: Math.round(ergebnis.auszahlung.monatsrenteBrutto),
          monatsrente_netto: Math.round(ergebnis.auszahlung.monatsrenteNetto),
          auszahlung_steuer_monat: Math.round(ergebnis.auszahlung.steuerProMonat),
          auszahlung_kv_monat: Math.round(ergebnis.auszahlung.kvBeitrag),
          teilkapital: Math.round(ergebnis.auszahlung.teilkapital),
          teilkapital_steuer: Math.round(ergebnis.auszahlung.teilkapitalSteuer),
          ...(ergebnis.auszahlung.gesetzlicheMindestrate !== undefined
            ? {
                gesetzliche_mindestrate: Math.round(
                  ergebnis.auszahlung.gesetzlicheMindestrate
                ),
              }
            : {}),
          // Die Gegenseite - sonst steht die Rente ohne Vergleich da.
          //
          // Audit B05: Der Name muss das Produkt nennen. Diese Entnahme stammt
          // immer aus der Depot-Auswertung, auch wenn als Vergleichspartner
          // Fondspolice oder Riester gewaehlt ist. "vergleich_..." liess sich
          // als Auszahlung des gewaehlten Partners lesen.
          freies_depot_entnahme_netto: Math.round(ergebnis.depot.monatsentnahmeNetto),
          // Todesfall: flach je Szenario, weil die Fassungsansicht nur
          // Zahlen und Texte liest - verschachtelte Objekte fallen dort durch.
          ...Object.fromEntries(
            szenarien.flatMap((sz, i) => [
              [`szenario_tod_${i + 1}_alter`, sz.alter],
              [`szenario_tod_${i + 1}_ehegatte`, Math.round(sz.ehegatte.verfuegbar)],
              [`szenario_tod_${i + 1}_sonstige`, Math.round(sz.sonstige.verfuegbar)],
              [
                `szenario_tod_${i + 1}_rueckforderung`,
                Math.round(sz.sonstige.rueckforderung),
              ],
              [
                `szenario_tod_${i + 1}_vergleich`,
                Math.round(sz.freiesDepot?.verfuegbar ?? 0),
              ],
              [
                `szenario_tod_${i + 1}_fondspolice`,
                Math.round(sz.fondsLv?.verfuegbar ?? 0),
              ],
            ])
          ),
          ...modellStempel(),
        },
      };
      let fallId = gespeicherteId;
      if (gespeicherteId) {
        await AvdCalculation.update(gespeicherteId, nutzlast);
        setSpeicherHinweis('Gespeichert.');
      } else {
        const neu = await AvdCalculation.create(nutzlast);
        fallId = neu.id;
        setGespeicherteId(neu.id);
        window.history.replaceState(null, '', `?id=${neu.id}`);
        setSpeicherHinweis('Gespeichert – jetzt unter „Alle Ergebnisse“ zu finden.');
      }
      // Fassung festschreiben (Audit O08): Die Kurven entstehen beim Öffnen
      // sonst aus dem heutigen Modell und können von denen abweichen, die
      // der Kunde gesehen hat.
      if (fallId) {
        // Audit A02: Der Ausgang wird ausgewertet. Scheitert das Festhalten,
        // sieht der Nutzer das und kann es gezielt nachholen - ein erneutes
        // Speichern legte dagegen einen zweiten Datensatz an.
        const stand = await fassungFesthalten({
          fallTabelle: 'avd_calculations',
          fallId,
          name: nutzlast.name,
          form: nutzlast.form,
          results: nutzlast.results as unknown as Record<string, unknown>,
          reihen: [fassungsReihen, strategieReihen, todesfallReihen],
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
            rechner="Altersvorsorgedepot"
            annahmen={`${formData.eigenbeitragMonatlich.toLocaleString("de-DE")} € im Monat ab Beitragsjahr ${formData.beitragsjahrStart}, Auszahlung ab ${formData.auszahlungsbeginnAlter}`}
          />
        )}
        {/* Kopf. `flex-wrap`: Überschrift links, „Speichern" und „PDF"
            rechts - auf einem schmalen Telefon passt das nicht in eine
            Zeile, und die beiden Knöpfe standen aus dem Bild. */}
        <div className="flex flex-wrap items-center justify-between gap-3" data-pdf-hide>
          <div className="flex items-center gap-4">
            <Button variant="outline" onClick={() => navigate(createPageUrl('Home'))}>
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <div>
              <h1 className="text-3xl font-bold text-slate-900">Altersvorsorgedepot</h1>
              <p className="text-slate-600 mt-1">
                Geförderte Altersvorsorge ab Beitragsjahr {GESETZ.ERSTES_BEITRAGSJAHR} – Zulagen,
                Steuervorteil und Vergleich mit dem freien Depot
              </p>
            </div>
          </div>
          {/* Nicht nur ausgegraut, sondern weg: Ein Knopf, der nichts tun
              darf, ist ein Versprechen, das die Seite nicht halten kann. */}
          {!beispiel && (
            <div className="flex items-center gap-2">
              <Button onClick={speichern} disabled={speichertGerade} variant="outline">
                <Save className="w-4 h-4 mr-2" />
                {speichertGerade ? 'Speichere…' : gespeicherteId ? 'Aktualisieren' : 'Speichern'}
              </Button>
              <Button onClick={openDialog} disabled={isExporting} className="bg-slate-800 hover:bg-slate-700 text-white">
                <FileDown className="w-4 h-4 mr-2" />
                {isExporting ? 'Exportiere…' : 'PDF'}
              </Button>
            </div>
          )}
        </div>

        {!beispiel && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-3" data-pdf-hide>
            <Label htmlFor="avd-name" className="text-sm font-medium text-slate-700 shrink-0">
              Name der Berechnung
            </Label>
            <Input
              id="avd-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Bitte keine Klarnamen"
              className={`${inputClass} sm:max-w-md`}
            />
            {speicherHinweis && <span className="text-sm text-slate-600">{speicherHinweis}</span>}
          </div>
        )}

        {/* Gespeicherter Stand (Audit N03) */}
        {gespeicherteKennzahlen.length > 0 && (
          <GespeicherteAuswertung
            stempel={gespeicherteErgebnisse as Partial<ModellStempel>}
            kennzahlen={gespeicherteKennzahlen}
          />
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
            fallTabelle="avd_calculations"
            fallId={gespeicherteId}
            neuLadenAb={versionenStand}
          />
        )}

        {/* Vergleichspartner – bestimmt, wogegen das AVD gerechnet wird */}
        {/*
          Die Weichenstellung steht oben und bleibt stehen. Vorher war sie eine
          Knopfreihe zwischen Kopf und erstem Abschnitt - und 18 der 24
          bedingten Felder hingen daran, ohne dass man das sah.
        */}
        <div data-pdf-section="vergleichspartner" className="sticky top-0 z-30">
          <AvdEinstieg
            vergleichspartner={formData.vergleichspartner ?? 'depot'}
            onVergleichspartner={(wert) => update('vergleichspartner', wert)}
            auszahlform={formData.auszahlform}
            onAuszahlform={(wert) => update('auszahlform', wert)}
            beitragsbasis={formData.vergleichsmodus}
            onBeitragsbasis={(wert) => update('vergleichsmodus', wert)}
            erlaeuterung={
              gegenRiester
                ? 'Beide Seiten sind gefördert und werden in der Auszahlphase identisch besteuert – es entscheiden Förderhöhe, Kosten und Rendite.'
                : gegenFondsLv
                  ? 'Ungeförderter Versicherungsmantel: Ab zwölf Jahren Laufzeit und Auszahlung ab Alter 62 werden nur 42,5 % der Erträge zum persönlichen Satz besteuert.'
                  : 'Ungefördertes Depot mit Abgeltungsteuer, Teilfreistellung und Vorabpauschale.'
            }
          />
        </div>

        {/* Schritt 1: Förderberechtigung */}
        <div data-pdf-section="berechtigung">
          <Card className="border-0 shadow-lg bg-white">
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-3 text-lg font-bold text-slate-900">
                <div className="w-9 h-9 bg-blue-100 rounded-xl flex items-center justify-center">
                  <PiggyBank className="w-4 h-4 text-blue-600" />
                </div>
                1. Förderberechtigung und Person
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-slate-700">Förderberechtigung</Label>
                  <select
                    value={formData.berechtigung}
                    onChange={(e) => update('berechtigung', e.target.value as FormData['berechtigung'])}
                    className={selectClass}
                    disabled={beispiel}
                  >
                    <option value="unmittelbar">unmittelbar (§ 79 S. 1)</option>
                    <option value="mittelbar">mittelbar über Ehegatten</option>
                    <option value="keine">keine</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-slate-700">Geburtsjahr</Label>
                  <NumericInput value={formData.geburtsjahr} onChange={(v) => update('geburtsjahr', v)} className={inputClass} />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-slate-700">Beitragsjahr Start</Label>
                  <NumericInput value={formData.beitragsjahrStart} onChange={(v) => update('beitragsjahrStart', v)} className={inputClass} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="avd-kinder" className="text-sm font-medium text-slate-700">
                    Kinder (Kindergeld)
                  </Label>
                  <NumericInput
                    id="avd-kinder"
                    value={formData.kinder}
                    onChange={(v) => {
                      const anzahl = Math.max(0, Math.round(v));
                      setFormData((vorher) => ({
                        ...vorher,
                        kinder: anzahl,
                        // Mehr Endjahre als Kinder wuerden stillschweigend
                        // mitzaehlen - die Liste folgt der Anzahl.
                        kinderKindergeldBisJahr: (vorher.kinderKindergeldBisJahr ?? []).slice(
                          0,
                          anzahl
                        ),
                      }));
                    }}
                    className={inputClass}
                  />
                </div>
              </div>

              {/*
                Audit C01: Die Kinderzulage haengt an der Kindergeldfestsetzung
                und endet mit ihr (§ 85 EStG). Ohne diese Angabe rechnet die
                Prognose sie bis zum Rentenbeginn weiter - das ueberschaetzt die
                Foerderung um Jahrzehnte.
              */}
              {formData.kinder > 0 && (
                <div className="space-y-2">
                  <p className="text-sm font-medium text-slate-700">
                    Letztes Jahr mit Kindergeld
                  </p>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {Array.from({ length: formData.kinder }, (_, i) => (
                      <div className="space-y-2" key={i}>
                        <Label
                          htmlFor={`avd-kindergeld-bis-${i + 1}`}
                          className="text-xs text-slate-500"
                        >
                          Kind {i + 1}
                        </Label>
                        <NumericInput
                          id={`avd-kindergeld-bis-${i + 1}`}
                          value={formData.kinderKindergeldBisJahr?.[i] ?? 0}
                          onChange={(v) => {
                            const jahr = Math.max(0, Math.round(v));
                            setFormData((vorher) => {
                              const liste = [
                                ...(vorher.kinderKindergeldBisJahr ?? []),
                              ];
                              while (liste.length < vorher.kinder) liste.push(0);
                              liste[i] = jahr;
                              return {
                                ...vorher,
                                kinderKindergeldBisJahr: liste.slice(0, vorher.kinder),
                              };
                            });
                          }}
                          className={inputClass}
                        />
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-slate-500">
                    Jahr der letzten Kindergeldfestsetzung – in der Regel das Jahr des
                    18. Geburtstags, bei Ausbildung oder Studium bis zum 25. Danach
                    entfällt die Kinderzulage, die Grundzulage bleibt. 0 bedeutet
                    unbekannt; dann wird die Zulage bis zum Rentenbeginn weitergerechnet
                    und der Rechner weist darauf hin.
                  </p>
                </div>
              )}
              {formData.berechtigung === 'mittelbar' && (
                <div className="space-y-2 max-w-sm">
                  <Label className="text-sm font-medium text-slate-700">Eigenbeitrag des Ehegatten p.a. (€)</Label>
                  <NumericInput
                    value={formData.eigenbeitragEhegatteUnmittelbar ?? 0}
                    onChange={(v) => update('eigenbeitragEhegatteUnmittelbar', v)}
                    className={inputClass}
                  />
                  <p className="text-xs text-slate-400">
                    Die Zulage bemisst sich nach den Beiträgen des unmittelbar Berechtigten, gedeckelt bei {GESETZ.GZ_MAX_MITTELBAR} € (§ 84 S. 3, 4).
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Schritt 2: Beitrag und Förderung */}
        <div data-pdf-section="foerderung">
          <Card className="border-0 shadow-lg bg-white">
            <CardHeader className="pb-4">
              <CardTitle className="text-lg font-bold text-slate-900">2. Beitrag und Förderung</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-slate-700">Eigenbeitrag (€/Monat)</Label>
                  <NumericInput value={formData.eigenbeitragMonatlich} onChange={(v) => update('eigenbeitragMonatlich', v)} className={inputClass} />
                  <p className="text-xs text-slate-400">= {formatCurrency(jahresbeitrag)} pro Jahr</p>
                  {/*
                    Schritt 2 der Spezifikation: den foerderoptimalen Beitrag
                    nennen, statt nur nach einer Wunschsparrate zu fragen. Die
                    massgebliche Zahl ist die Foerdergrenze, nicht der
                    Zulagenknick - oberhalb von 1.800 EUR im Jahr waechst weder
                    Zulage noch Sonderausgaben-Volumen (§ 10a Abs. 1 S. 1).
                    Der Knick darunter wird genannt, aber nicht als Ziel: Er
                    gehoert zur Aufteilung, nicht zum Gesamtbeitrag.
                  */}
                  {formData.berechtigung === 'keine' ? (
                    <p className="text-xs text-amber-700">
                      Ohne Zulageberechtigung bringt kein Beitrag Förderung.
                    </p>
                  ) : (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-700">
                          Förderoptimal: {formatCurrency(foerdergrenzeMonat)} im Monat
                        </span>
                        {!beispiel &&
                          Math.round(formData.eigenbeitragMonatlich) !==
                            Math.round(foerdergrenzeMonat) && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              update('eigenbeitragMonatlich', Math.round(foerdergrenzeMonat))
                            }
                          >
                            Übernehmen
                          </Button>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        Bis {formatCurrency(strategien.aufteilungspunkt.foerdergrenzeJahresbeitrag)} im
                        Jahr wächst die Förderung mit jedem Euro, darüber nicht mehr. Ab{' '}
                        {formatCurrency(strategien.aufteilungspunkt.monatsbeitrag)} im Monat sinkt die
                        Zulagen-Grenzquote von 50 auf 25 Prozent.{' '}
                        {/*
                          Der Knick nennt eine Zahl, deren Stellschraube zwei
                          Abschnitte tiefer liegt. Dass der Weg dorthin benannt
                          wird, ist kein Komfort - sonst bleibt die Aufteilung
                          eine Zahl im Text statt eine Moeglichkeit.
                        */}
                        {!strategien.kombinationEntfaellt && (
                          <button
                            type="button"
                            onClick={() => abschnittOeffnen('strategien')}
                            className="underline underline-offset-2 text-blue-700 hover:text-blue-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
                          >
                            Was das für die Aufteilung heißt
                          </button>
                        )}
                      </p>
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-slate-700">zu versteuerndes Einkommen (€)</Label>
                  <NumericInput value={formData.zvEJahr} onChange={(v) => update('zvEJahr', v)} className={inputClass} />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-slate-700">Beitragsdynamik p.a. (%)</Label>
                  <NumericInput step={0.5} value={formData.beitragsdynamikPaJahr * 100} onChange={(v) => update('beitragsdynamikPaJahr', v / 100)} className={inputClass} />
                </div>
                <div className="space-y-2 flex flex-col justify-end">
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2">
                    <span className="text-sm font-medium text-slate-700">Splitting</span>
                    <Switch checked={formData.splitting} onCheckedChange={(v) => update('splitting', v)} />
                  </div>
                </div>
              </div>

              {/* Förderkennzahlen */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-2">
                <div className="rounded-xl border border-slate-200 p-4">
                  <div className="text-xs text-slate-500 mb-1">Zulagen p.a.</div>
                  <div className="text-xl font-bold text-slate-900">
                    {formatCurrency(ergebnis.jahre[0]?.zulage ?? 0)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 p-4">
                  <div className="text-xs text-slate-500 mb-1">Steuererstattung p.a.</div>
                  <div className="text-xl font-bold text-slate-900">
                    {formatCurrency(ergebnis.jahre[0]?.steuererstattung ?? 0)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 p-4 bg-green-50">
                  <div className="text-xs text-slate-500 mb-1">Förderquote</div>
                  <div className="text-xl font-bold text-green-700">
                    {pct(ergebnis.jahre[0]?.foerderquote ?? 0)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 p-4">
                  <div className="text-xs text-slate-500 mb-1">Netto-Aufwand p.a.</div>
                  <div className="text-xl font-bold text-slate-900">
                    {formatCurrency(ergebnis.jahre[0]?.nettoAufwand ?? 0)}
                  </div>
                </div>
              </div>

              {/* Grenzförderquoten-Kurve */}
              <div className="pt-2">
                <p className="text-sm font-semibold text-slate-900 mb-2">
                  Wie viel Förderung bringt der nächste Euro?
                </p>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={kurve} margin={{ top: 10, right: 20, left: 10, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="beitrag" tick={{ fontSize: 12 }} tickFormatter={(v) => `${v} €`} />
                      <YAxis tick={{ fontSize: 12 }} tickFormatter={(v) => `${Math.round(v * 100)} %`} />
                      <Tooltip
                        formatter={(value: unknown, name: unknown) => [
                          pct(Number(value || 0), 1),
                          String(name),
                        ]}
                        labelFormatter={(b: unknown) => `Jahresbeitrag ${b} €`}
                      />
                      <Legend />
                      {/*
                        * Die Schwelle als Schwelle, nicht als Balken.
                        *
                        * Unter dem Mindesteigenbeitrag gibt es null Zulage, ab
                        * ihm den vollen Anspruch (§ 86 EStG n.F.) - ein Sprung.
                        * Vorher las die Kurve ihn als Steigung und zeigte je
                        * nach Raster 250 bis 2.610 %: eine Zahl, die das
                        * Diagramm selbst erzeugt hat. Jetzt liefert die Engine
                        * dort `null`, die Flaeche bekommt eine Luecke, und die
                        * Kante steht hier.
                        */}
                      <ReferenceLine
                        x={GESETZ.MINDESTEIGENBEITRAG}
                        stroke="#dc2626"
                        strokeDasharray="4 3"
                        label={{
                          value: `${GESETZ.MINDESTEIGENBEITRAG} €`,
                          position: 'top',
                          fontSize: 11,
                          fill: '#dc2626',
                        }}
                      />
                      <Area
                        type="stepAfter"
                        dataKey="grenzfoerderquote"
                        name="Grenzförderquote"
                        connectNulls={false}
                        stroke="#2563eb"
                        fill="#2563eb"
                        fillOpacity={0.12}
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="foerderquote"
                        name="Förderquote gesamt"
                        stroke="#16a34a"
                        strokeWidth={3}
                        dot={false}
                        isAnimationActive={false}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
                <p className="text-xs text-slate-500 mt-2">
                  <strong className="text-slate-700">
                    Unter {GESETZ.MINDESTEIGENBEITRAG} € im Jahr entsteht gar kein
                    Zulagenanspruch
                  </strong>{' '}
                  (§ 86 EStG n.F.) – an dieser Kante hat die Grenzquote keinen Wert,
                  daher die Lücke. Danach: Knick bei {GESETZ.GZ_STUFE1_GRENZE} €
                  (Grundzulage sinkt von 50 % auf 25 %)
                  {formData.kinder > 0 && `, volle Kinderzulage ab ${GESETZ.KZ_MAX_PRO_KIND} €`}
                  , ab {GESETZ.GEFOERDERTER_EIGENBEITRAG_MAX} € keine Grenzförderung mehr.
                </p>
              </div>

              {/* Hinweise */}
              {ergebnis.hinweise.length > 0 && (
                <div className="space-y-2 pt-2">
                  {ergebnis.hinweise.map((h, i) => (
                    <div
                      key={i}
                      className={`flex gap-2 rounded-xl border px-4 py-3 text-sm ${
                        h.art === 'fehler'
                          ? 'border-red-200 bg-red-50 text-red-800'
                          : h.art === 'warnung'
                            ? 'border-amber-200 bg-amber-50 text-amber-800'
                            : 'border-slate-200 bg-slate-50 text-slate-600'
                      }`}
                    >
                      {h.art === 'fehler' ? (
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      ) : h.art === 'warnung' ? (
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      ) : (
                        <Info className="w-4 h-4 shrink-0 mt-0.5" />
                      )}
                      <span>{h.text}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Schritt 3: Produkt und Vergleich */}
        <div data-pdf-section="vergleich">
          <Card className="border-0 shadow-lg bg-white">
            <CardHeader className="pb-4">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <CardTitle className="text-lg font-bold text-slate-900">
                  3. Vergleich mit {meta.titel}
                </CardTitle>
                <div className="flex flex-wrap gap-2" data-pdf-hide>
                  <Button
                    variant={showReal ? 'default' : 'outline'}
                    className={showReal ? 'bg-slate-800 hover:bg-slate-700' : ''}
                    onClick={() => setShowReal((v) => !v)}
                  >
                    Real
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-slate-700">Rendite p.a. (%)</Label>
                  <NumericInput step={0.1} value={formData.renditeBruttoPaJahr * 100} onChange={(v) => update('renditeBruttoPaJahr', v / 100)} className={inputClass} />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-slate-700">Effektivkosten AVD p.a. (%)</Label>
                  <NumericInput step={0.05} value={formData.effektivkostenPaJahr * 100} onChange={(v) => update('effektivkostenPaJahr', v / 100)} className={inputClass} />
                </div>
                {gegenFondsLv ? (
                  <div className="space-y-2">
                    <Label className="text-sm font-medium text-slate-700">Rendite Police p.a. (%)</Label>
                    <NumericInput
                      step={0.1}
                      value={(fondsLv?.renditeBruttoPaJahr ?? 0.07) * 100}
                      onChange={(v) => updateLv('renditeBruttoPaJahr', v / 100)}
                      className={inputClass}
                    />
                    <p className="text-xs text-slate-400">Fondsauswahl im Versicherungsmantel</p>
                  </div>
                ) : gegenRiester ? (
                  <div className="space-y-2">
                    <Label className="text-sm font-medium text-slate-700">Kosten Altvertrag p.a. (%)</Label>
                    <NumericInput
                      step={0.05}
                      value={(riester?.effektivkostenPaJahr ?? 0.02) * 100}
                      onChange={(v) => updateRiester('effektivkostenPaJahr', v / 100)}
                      className={inputClass}
                    />
                    <p className="text-xs text-slate-400">Versicherungsmantel typisch 1,5–2,5 %</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Label className="text-sm font-medium text-slate-700">Kosten freies Depot p.a. (%)</Label>
                    <NumericInput step={0.05} value={formData.depotKostenPaJahr * 100} onChange={(v) => update('depotKostenPaJahr', v / 100)} className={inputClass} />
                  </div>
                )}
                {gegenFondsLv ? (
                  <div className="space-y-2">
                    <Label className="text-sm font-medium text-slate-700">Fondskosten TER p.a. (%)</Label>
                    <NumericInput
                      step={0.05}
                      value={(fondsLv?.terPaJahr ?? 0.003) * 100}
                      onChange={(v) => updateLv('terPaJahr', v / 100)}
                      className={inputClass}
                    />
                    <p className="text-xs text-slate-400">läuft zusätzlich zu den Vertragskosten</p>
                  </div>
                ) : gegenRiester ? (
                  <div className="space-y-2">
                    <Label className="text-sm font-medium text-slate-700">Rendite Altvertrag p.a. (%)</Label>
                    <NumericInput
                      step={0.1}
                      value={(riester?.renditeBruttoPaJahr ?? 0.03) * 100}
                      onChange={(v) => updateRiester('renditeBruttoPaJahr', v / 100)}
                      className={inputClass}
                    />
                    <p className="text-xs text-slate-400">Beitragsgarantie begrenzt die Aktienquote</p>
                  </div>
                ) : null}
              </div>

              {/*
                Die Umschaltung selbst steht oben in der Leiste, bei den
                anderen beiden Weichenstellungen. Hier steht, was sie fuer
                diesen Abschnitt bedeutet - die Erklaerung gehoert zu den
                Zahlen, der Schalter zu den Fragen.

                Vorher war es umgekehrt und schlimmer: Das Auswahlfeld sass
                im vierten Feld einer Wenn-Dann-Kette und war damit nur beim
                freien Depot zu sehen, weil Fondspolice und Riester-Bestand
                den Platz fuer eigene Felder brauchen.
              */}
              <p className="text-xs text-slate-500">
                {gegenRiester ? (
                  <>
                    Der Riester-Bestandsvertrag bekommt immer den vollen Beitrag: Er ist
                    selbst gefördert und bringt eine eigene Erstattung mit. Die Auswahl
                    oben wirkt hier nur auf den Zweitvertrag der Aufteilung.
                  </>
                ) : formData.vergleichsmodus === 'gleicher_nettoaufwand' ? (
                  <>
                    <strong>Nettobeiträge:</strong> {vergleichName} bekommt den um die
                    Steuererstattung verminderten Betrag – beide Seiten kosten dann
                    dasselbe aus eigener Tasche. Umstellbar oben in der Leiste.
                  </>
                ) : (
                  <>
                    <strong>Bruttobeiträge:</strong> Beide Seiten bekommen denselben
                    Beitrag. Der geförderte Vertrag kostet dann weniger, weil die
                    Steuererstattung zurückfließt. Umstellbar oben in der Leiste.
                  </>
                )}
              </p>

              {gegenFondsLv && (
                <div className="rounded-xl border border-slate-200 p-4 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Kosten der Police</p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Aus einem Angebot übernehmen oder als Effektivkosten angeben
                      </p>
                    </div>
                    <SegmentedToggle
                      value={fondsLv?.kostenart ?? 'eur'}
                      onChange={(v) => updateLv('kostenart', v)}
                      ariaLabel="Kostenart der Police"
                      options={[
                        { value: 'eur', label: 'Tatsächliche Kosten (€)' },
                        { value: 'prozent', label: 'Effektivkosten (%)' },
                      ]}
                    />
                  </div>
                  {(fondsLv?.kostenart ?? 'eur') === 'eur' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label className="text-sm font-medium text-slate-700">
                          Abschluss- und Vertriebskosten gesamt (€)
                        </Label>
                        <NumericInput
                          step={100}
                          value={fondsLv?.abschlusskostenGesamt ?? 0}
                          onChange={(v) => updateLv('abschlusskostenGesamt', v)}
                          className={inputClass}
                        />
                        <p className="text-xs text-slate-400">
                          über die ersten 60 Monate gezillmert
                        </p>
                      </div>
                      <div className="space-y-2">
                        <Label className="text-sm font-medium text-slate-700">
                          Verwaltungskosten (€ pro Monat)
                        </Label>
                        <NumericInput
                          step={1}
                          value={fondsLv?.verwaltungProMonat ?? 0}
                          onChange={(v) => updateLv('verwaltungProMonat', v)}
                          className={inputClass}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label className="text-sm font-medium text-slate-700">
                          Effektivkosten p.a. (%)
                        </Label>
                        <NumericInput
                          step={0.05}
                          value={(fondsLv?.effektivkostenPaJahr ?? 0.007) * 100}
                          onChange={(v) => updateLv('effektivkostenPaJahr', v / 100)}
                          className={inputClass}
                        />
                        <p className="text-xs text-slate-400">
                          wirkt als Renditeminderung, ohne Fondskosten
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {gegenRiester && (
                <div className="space-y-2">
                  <Label className="block text-sm font-medium text-slate-700">
                    Fördersystematik des Altvertrags
                  </Label>
                  <SegmentedToggle
                    value={riesterRegime}
                    onChange={(w) => updateRiester('foerderregime', w)}
                    options={FOERDERREGIME}
                    ariaLabel="Fördersystematik des Altvertrags"
                  />
                  <p className="text-xs text-slate-500">
                    Ein Bestandsvertrag kann die Systematik wechseln, ohne das Produkt zu
                    wechseln: Kosten, Rendite und Garantien bleiben, nur die Förderung
                    rechnet neu. Die Erklärung ist unwiderruflich und gilt für alle
                    Altersvorsorgeverträge des Berechtigten (§ 52 Abs. 50a S. 4 EStG).
                  </p>
                </div>
              )}

              {gegenRiester && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {riesterRegime === 'alt' ? (
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label className="text-sm font-medium text-slate-700">Beitragspfl. Einnahmen Vorjahr (€)</Label>
                        <NumericInput
                          value={riester?.beitragspflEinnahmenVorjahr ?? 0}
                          onChange={(v) => updateRiester('beitragspflEinnahmenVorjahr', v)}
                          className={inputClass}
                        />
                        <p className="text-xs text-slate-400">Basis des Mindesteigenbeitrags (4 %, § 86 a.F.)</p>
                      </div>
                      <div className="space-y-2">
                        <Label className="text-sm font-medium text-slate-700">davon Kinder vor 2008</Label>
                        <NumericInput
                          value={riester?.kinderGeborenVor2008 ?? 0}
                          onChange={(v) =>
                            updateRiester(
                              'kinderGeborenVor2008',
                              Math.max(0, Math.min(Math.round(v), formData.kinder))
                            )
                          }
                          className={inputClass}
                        />
                        <p className="text-xs text-slate-400">Nur 185 € statt 300 € Zulage</p>
                      </div>
                    </div>
                  ) : (
                    /*
                      Beide Felder wirken nur im alten Recht. Sie hier stehen zu
                      lassen, hieße Eingaben anzubieten, die nichts ändern - die
                      Angabe bleibt gespeichert und kommt beim Zurückschalten wieder.
                    */
                    <div className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">
                      In der neuen Systematik gibt es keinen Mindesteigenbeitrag nach
                      Vorjahreseinnahmen und keinen Jahrgangsunterschied bei der
                      Kinderzulage. Die beiden Angaben des alten Rechts bleiben
                      gespeichert und wirken wieder, sobald Sie zurückschalten.
                    </div>
                  )}
                  <div className="rounded-xl border border-slate-200 p-4">
                    <div className="text-xs text-slate-500">Förderung im ersten Jahr</div>
                    <div className="text-sm text-slate-900 mt-1">
                      {riesterRegime === 'alt'
                        ? 'Altvertrag (alte Förderung)'
                        : 'Altvertrag (neue Förderung)'}{' '}
                      <span className="font-semibold">
                        {formatCurrency(ergebnis.riesterAlt?.zulageJahr1 ?? 0)}
                      </span>
                      {ergebnis.riesterAlt?.gekuerztJahr1 && (
                        <span className="text-amber-700">
                          {' '}– anteilig gekürzt, Mindesteigenbeitrag{' '}
                          {formatCurrency(ergebnis.riesterAlt.mindesteigenbeitragJahr1)}
                        </span>
                      )}
                    </div>
                    <div className="text-sm text-slate-900 mt-1">
                      Altersvorsorgedepot{' '}
                      <span className="font-semibold">
                        {formatCurrency(ergebnis.jahre[0]?.zulage ?? 0)}
                      </span>{' '}
                      Zulage
                      {(ergebnis.jahre[0]?.steuererstattung ?? 0) > 0 &&
                        ` + ${formatCurrency(ergebnis.jahre[0].steuererstattung)} Erstattung`}
                    </div>
                  </div>
                </div>
              )}

              <Vorsorgewaage
                basis={`Altersvorsorgedepot vs. ${vergleichName} · nach Steuern${showReal ? ' · real (inflationsbereinigt)' : ''}`}
                links={{
                  name: 'Altersvorsorgedepot',
                  imSatz: 'dem Altersvorsorgedepot',
                  wert: endAvd,
                  detail: `brutto ${formatCurrency(showReal ? ergebnis.endkapitalReal : ergebnis.endkapitalNominal)} · Förderung gesamt ${formatCurrency(ergebnis.summeFoerderung)}`,
                }}
                rechts={{
                  name: vergleichName,
                  /*
                   * Beide Zeilen kannten die Fondspolice nicht: Der Satz
                   * sagte bei gewaehlter Police „als mit dem freien Depot“,
                   * und darunter stand eine Vorabpauschale, die es im
                   * Versicherungsmantel gar nicht gibt (§ 16 Abs. 1 InvStG
                   * trifft das Depot, nicht die Police).
                   */
                  imSatz: gegenRiester
                    ? 'dem Riester-Bestandsvertrag'
                    : gegenFondsLv
                      ? 'der Fondspolice'
                      : 'dem freien Depot',
                  wert: endDepot,
                  detail: ergebnis.riesterAlt
                    ? `Förderung gesamt ${formatCurrency(ergebnis.riesterAlt.summeFoerderung)}`
                    : ergebnis.fondsLv
                      ? `eingezahlt ${formatCurrency(ergebnis.fondsLv.eingezahlt)} · ${
                          ergebnis.fondsLv.halbeinkuenfte
                            ? 'Halbeinkünfteverfahren'
                            : 'Abgeltungsteuer'
                        }`
                      : `inkl. Vorabpauschale ${formatCurrency(ergebnis.depot.summeVorabpauschaleSteuer)}`,
                }}
              />

              {/*
                Die dritte Moeglichkeit. Die Waage hat zwei Seiten - das ist ihr
                Wesen, nicht ihre Grenze -, deshalb steht die Kombination als
                Zeile darunter und nicht als drittes Waagschalen-Ende.

                Alle drei Zahlen hier stammen aus `berechneStrategien` und
                stehen damit auf einer Annahme: gleicher Bruttobeitrag, keine
                Beitragsdynamik. Weicht die Eingabe davon ab, steht es dabei -
                sonst wuerden die Zahlen stillschweigend mit den Kacheln oben
                gemischt, die der Eingabe folgen.
              */}
              {!strategien.kombinationEntfaellt && !kombination.unzulaessig && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-slate-900">
                        Es muss nicht alles auf eine Karte
                      </div>
                      <p className="text-xs text-slate-500">
                        {kombination.aufteilungText} – der hoch geförderte Teil in den
                        geförderten Vertrag, der Rest frei verfügbar daneben.
                      </p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => abschnittOeffnen('strategien')}>
                      Aufteilung anpassen
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" data-pdf-single-col>
                    {strategien.strategien.map((st) => {
                      const beste = st.id === strategien.beste;
                      return (
                        <div
                          key={st.id}
                          className={`rounded-lg border p-3 ${
                            beste
                              ? 'border-green-200 bg-green-50'
                              : st.unzulaessig
                                ? 'border-amber-200 bg-amber-50/40'
                                : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div className="text-xs font-semibold text-slate-500">
                            {st.bezeichnung}
                            {beste && <span className="text-green-700 ml-1">★</span>}
                          </div>
                          <div className="text-lg font-bold text-slate-900 mt-0.5">
                            {formatCurrency(
                              showReal ? st.endkapitalNachSteuerReal : st.endkapitalNachSteuer
                            )}
                          </div>
                          {st.unzulaessig ? (
                            <p className="text-xs text-amber-700 mt-1">{st.unzulaessig}</p>
                          ) : (
                            <div className="text-xs text-slate-500 mt-0.5">
                              nach Steuern{showReal ? ' · real' : ''}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/*
                    Was noch abweicht, steht ueber den Kacheln statt darunter.
                    Darunter war es eine Fussnote zu einem Widerspruch, den der
                    Leser da laengst gezogen hatte.
                  */}
                  {andereAnnahmeAlsOben && (
                    <p className="text-xs text-slate-600 border-l-2 border-slate-300 pl-3">
                      Ohne Beitragsdynamik gerechnet – anders als die Waage oben. Der
                      förderoptimale Betrag ist eine feste Grenze im Gesetz und wächst
                      nicht mit dem Beitrag. Die Vergleichsbasis „
                      {formData.vergleichsmodus === 'gleicher_nettoaufwand'
                        ? 'gleicher Netto-Aufwand'
                        : 'gleicher Bruttobeitrag'}
                      “ gilt hier wie oben.
                    </p>
                  )}
                </div>
              )}

              {/*
                Auf dem Telefon hoeher.

                Die Legende hat jetzt fuenf Eintraege und bricht dort auf
                fuenf Zeilen um. In 20 rem blieb davon so wenig Zeichenflaeche
                uebrig, dass die obere Nachsteuer-Linie samt Beschriftung aus
                dem Bild fiel - gemessen bei 390 px.
              */}
              <div className="h-[26rem] sm:h-80 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={verlaufsdaten} margin={{ top: 10, right: 20, left: 10, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="jahr" tick={{ fontSize: 12 }} />
                    <YAxis tickFormatter={formatChartAxis} tick={{ fontSize: 12 }} />
                    <Tooltip
                      formatter={(value: unknown, name: unknown) => [formatCurrency(Number(value || 0)), String(name)]}
                      labelFormatter={(jahr: unknown) => {
                        const p = verlaufsdaten.find((x) => x.jahr === Number(jahr));
                        // Die Gesamtsumme in die Kopfzeile, nicht als eigene
                        // Reihe: Sie ist die Oberkante des Stapels und waere
                        // als sechster Legendeneintrag nur eine Dublette.
                        return p
                          ? `${jahr} (Alter ${p.alter}) · AVD gesamt ${formatCurrency(p.avd)}`
                          : `${jahr}`;
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12, lineHeight: '18px' }} />
                    {/*
                      Gestapelt, nicht nebeneinander: Die Oberkante ist das
                      Gesamtkapital des AVD - dieselbe Kurve wie vorher. Was
                      dazukommt, ist die Trennlinie zwischen dem gefoerderten
                      Topf (nachgelagert voll besteuert) und dem ungefoerderten
                      (Abgeltungsteuer). Ohne sie sah das AVD im Bild aus wie
                      ein Depot mit anderer Rendite.
                    */}
                    <Area type="monotone" dataKey="gefoerdert" name="AVD: geförderter Topf" stackId="avd" stroke="#1d4ed8" strokeWidth={1} fill="#1d4ed8" fillOpacity={0.3} isAnimationActive={false} />
                    <Area type="monotone" dataKey="ungefoerdert" name="AVD: ungeförderter Topf" stackId="avd" stroke="#60a5fa" strokeWidth={1} fill="#93c5fd" fillOpacity={0.55} isAnimationActive={false} />
                    <Line type="monotone" dataKey="depot" name={vergleichName} stroke="#16a34a" strokeWidth={3} dot={false} isAnimationActive={false} />
                    {/*
                      Zwei Beitragslinien, und der Abstand dazwischen ist die
                      Foerderung. Vorher stand hier eine einzige Linie
                      "Eigenbeitraege" mit Bruttobeitraegen - also gerade
                      nicht, was die Vorsorge gekostet hat, und ohne jede Spur
                      davon, dass der Staat mitzahlt. Das ist der Punkt des
                      AVD, und er war im Bild nicht zu sehen.
                    */}
                    {/*
                      Beide Linien laufen ueber der blauen Flaeche. Grau ging
                      darin unter - deshalb Bernstein und Fast-Schwarz, die
                      auf Blau beide tragen.
                    */}
                    <Line type="monotone" dataKey="eingeflossen" name="In den Vertrag geflossen" stroke="#b45309" strokeWidth={2} strokeDasharray="2 3" dot={false} isAnimationActive={false} />
                    <Line type="monotone" dataKey="aufwandNetto" name="Ihr Aufwand nach Förderung" stroke="#0f172a" strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
                    {/*
                      Die beiden Endwerte nach Steuern als Linie ins Bild.

                      Hier stand bisher eine Fussnote, die einen Widerspruch
                      einraeumte: Die Kurven laufen vor Steuern, Waage und
                      Kacheln stehen nach Steuern, und wer die rechte Kante
                      liest, liest die falsche Zahl. Zwei waagerechte Linien
                      loesen das im Bild statt im Text - man sieht, wo der
                      Verlauf endet und was davon bleibt.

                      Die Beschriftungen stehen nach aussen: die obere Linie
                      beschriftet sich darueber, die untere darunter. Anders
                      herum - jede Beschriftung in den Zwischenraum - standen
                      sie uebereinander, sobald die beiden Werte nahe
                      beieinander lagen. Und sie liegen oft nahe beieinander;
                      das ist ja die Frage, um die es auf dieser Seite geht.

                      In Recharts zeichnet `insideTopLeft` die Beschriftung
                      *unter* die waagerechte Linie und `insideBottomLeft`
                      *darueber*. Deshalb bekommt die obere Linie
                      `insideBottomLeft`.
                    */}
                    <ReferenceLine
                      y={Math.round(endAvd)}
                      stroke="#1d4ed8"
                      strokeDasharray="6 4"
                      label={{
                        value: `AVD nach Steuern: ${formatCurrency(endAvd)}`,
                        position: avdObenAn ? 'insideBottomLeft' : 'insideTopLeft',
                        fontSize: 11,
                        fill: '#1d4ed8',
                      }}
                    />
                    <ReferenceLine
                      y={Math.round(endDepot)}
                      stroke="#15803d"
                      strokeDasharray="6 4"
                      label={{
                        value: `${vergleichName} nach Steuern: ${formatCurrency(endDepot)}`,
                        position: avdObenAn ? 'insideTopLeft' : 'insideBottomLeft',
                        fontSize: 11,
                        fill: '#15803d',
                      }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <p className="text-xs text-slate-500">
                <strong>Die Flächen zeigen das laufende Kapital vor der abschließenden
                Besteuerung, die beiden waagerechten Linien das Ergebnis danach</strong> – also
                die Zahlen, auf denen Waage und Kacheln oben stehen. Der Abstand am rechten
                Rand der Flächen ist größer als der Unterschied nach Steuern; wie viel davon
                bleibt, sagen die waagerechten Linien. Die Trennung in geförderten und
                ungeförderten Topf ist der Grund dafür: Nur der geförderte wird nachgelagert
                voll besteuert. Der Abstand zwischen den beiden gestrichelten Linien unten ist
                die Förderung – was in den Vertrag geflossen ist (Eigenbeiträge plus
                gutgeschriebene Zulagen) gegen das, was Sie nach der Steuererstattung
                tatsächlich aufgewendet haben.{' '}
                {gegenRiester
                  ? 'Steuerlich sind AVD und Riester-Altvertrag identisch: in der Ansparphase steuerfrei, in der Auszahlphase voll nachgelagert besteuert (§ 22 Nr. 5 EStG), beide ohne Teilfreistellung. Der Unterschied entsteht allein aus Förderhöhe, Kosten und Renditepotenzial – bereits gezahlte Zulagen und Steuervorteile bleiben beim Wechsel erhalten (§ 3 Nr. 55c EStG).'
                  : gegenFondsLv
                    ? 'Besteuert wird danach das AVD nachgelagert voll (§ 22 Nr. 5 EStG, keine Teilfreistellung), die Fondspolice bei mindestens zwölf Jahren Laufzeit und Auszahlung ab Alter 62 mit 42,5 % der Erträge zum persönlichen Satz (§ 20 Abs. 1 Nr. 6 S. 2 EStG). Die Police wird hier zu Rentenbeginn vollständig besteuert; eine Verrentung über den Ertragsanteil wäre milder.'
                    : 'Besteuert wird danach das AVD nachgelagert voll (§ 22 Nr. 5 EStG, keine Teilfreistellung), das freie Depot mit Abgeltungsteuer, 30 % Teilfreistellung und jährlicher Vorabpauschale – in der Auszahlphase auf die realisierten Gewinne jeder Entnahme. Kein Sparerpauschbetrag angesetzt (kann anderweitig verbraucht sein).'}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Kombinationsstrategie: geförderter Teil ins AVD, Rest daneben */}
        <Abschnitt
          pdfSection="strategien"
          titel="Aufteilen statt alles auf eine Karte"
          untertitel={`Vorschlag: ${formatCurrency(strategien.aufteilungspunkt.monatsbeitrag)} im Monat in den geförderten Vertrag`}
          offen={istOffen('strategien')}
          onToggle={() => umschalten('strategien')}
        >
          <div className="space-y-5">
              <p className="text-xs text-slate-500">
                Die Förderung ist gestaffelt. Wer nur den hoch geförderten Teil in den
                Altersvorsorgedepot-Vertrag legt, bleibt mit dem Rest frei verfügbar.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4" data-pdf-hide>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-slate-700">
                    Monatlich ins Altersvorsorgedepot (€)
                  </Label>
                  <div className="flex gap-2">
                    <NumericInput
                      step={5}
                      value={strategien.aufteilungMonatlich}
                      onChange={(v) => update('aufteilungMonatlich', Math.max(0, v))}
                      className={inputClass}
                    />
                    {!beispiel && formData.aufteilungMonatlich !== undefined && (
                      <Button
                        variant="outline"
                        onClick={() => update('aufteilungMonatlich', undefined)}
                      >
                        Vorschlag
                      </Button>
                    )}
                  </div>
                  <p className="text-xs text-slate-400">
                    Zulagenknick bei{' '}
                    {formatCurrency(strategien.aufteilungspunkt.monatsbeitrag)} im Monat.{' '}
                    {strategien.aufteilungspunkt.begruendung} Der Punkt folgt allein der
                    Zulagenstaffel – Kosten, Laufzeit und spätere Besteuerung gehen nicht ein.
                  </p>

                  {/* Das rechnerische Optimum daneben, nicht an seiner Stelle:
                      Der Zulagenknick ist Gesetz, das Optimum eine Prognose auf
                      Rendite-, Kosten- und Steuerannahmen. Welche Zahl gilt, ist
                      eine Beratungsentscheidung. */}
                  {strategien.optimum && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-medium text-slate-700">
                          Rechnerisch am besten:{' '}
                          {formatCurrency(strategien.optimum.monatsbeitrag)} im Monat
                        </span>
                        {!beispiel &&
                          strategien.optimum.monatsbeitrag !== strategien.aufteilungMonatlich && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              update('aufteilungMonatlich', strategien.optimum!.monatsbeitrag)
                            }
                          >
                            Übernehmen
                          </Button>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        {strategien.optimum.weitgehendGleichgueltig ? (
                          <>
                            Zwischen{' '}
                            {formatCurrency(strategien.optimum.plateauVon)} und{' '}
                            {formatCurrency(strategien.optimum.plateauBis)} macht die Aufteilung
                            kaum einen Unterschied – eine genaue Zahl wäre hier
                            Scheingenauigkeit.
                          </>
                        ) : strategien.optimum.vorteilGegenVorschlag > 0 ? (
                          <>
                            {formatCurrency(strategien.optimum.vorteilGegenVorschlag)} mehr
                            Endkapital nach Steuern als beim Zulagenknick. Gleichwertig bleibt es
                            zwischen {formatCurrency(strategien.optimum.plateauVon)} und{' '}
                            {formatCurrency(strategien.optimum.plateauBis)}.
                          </>
                        ) : (
                          <>Der Zulagenknick ist hier zugleich der beste Punkt.</>
                        )}
                      </p>
                      <p className="text-xs text-slate-400">
                        Diese Zahl hängt an Rendite, Kosten, Laufzeit und vor allem am
                        Steuersatz im Alter – sie ist nur so belastbar wie diese Annahmen.
                      </p>
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-slate-700">Rest anlegen in</Label>
                  <select
                    value={formData.zweitvertrag}
                    onChange={(e) => update('zweitvertrag', e.target.value as ZweitvertragArt)}
                    className={selectClass}
                    disabled={beispiel}
                  >
                    <option value="depot">Freies Depot</option>
                    <option value="fonds_lv">Fondspolice</option>
                  </select>
                  <p className="text-xs text-slate-400">
                    Kosten und Rendite stellen Sie in Abschnitt 3 ein.
                  </p>
                </div>
              </div>

              <div
                className="grid grid-cols-1 sm:grid-cols-3 gap-4"
                data-pdf-single-col
              >
                {strategien.strategien.map((st) => {
                  const beste = st.id === strategien.beste;
                  const entfaellt = st.id === 'kombination' && strategien.kombinationEntfaellt;
                  return (
                    <div
                      key={st.id}
                      className={`rounded-xl border p-4 ${
                        beste && !entfaellt
                          ? 'border-green-200 bg-green-50'
                          : st.unzulaessig
                            ? 'border-amber-200 bg-amber-50/40'
                            : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="text-xs font-semibold text-slate-500">
                        {st.bezeichnung}
                        {beste && !entfaellt && <span className="text-green-700 ml-1">★</span>}
                      </div>
                      {st.unzulaessig && (
                        <p className="text-xs text-amber-700 mt-1">{st.unzulaessig}</p>
                      )}
                      {entfaellt ? (
                        <p className="text-sm text-slate-500 mt-2">
                          Entfällt – der gesamte Beitrag liegt bereits im förderoptimalen
                          Bereich.
                        </p>
                      ) : (
                        <>
                          <div className="text-2xl font-bold text-slate-900 mt-1">
                            {formatCurrency(
                              showReal ? st.endkapitalNachSteuerReal : st.endkapitalNachSteuer
                            )}
                          </div>
                          <div className="text-xs text-slate-500 mt-1">
                            nach Steuern{showReal ? ' · real' : ''}
                          </div>
                          <div className="text-xs text-slate-600 mt-3">{st.aufteilungText}</div>
                          <div className="text-xs text-slate-500 mt-1">
                            Förderung gesamt {formatCurrency(st.summeFoerderung)}
                          </div>
                          <div className="text-xs text-slate-500">
                            Eigenaufwand {formatCurrency(st.summeNettoaufwand)}
                            {st.summeNettoaufwand < st.summeEigenbeitraege && (
                              <> (Beiträge {formatCurrency(st.summeEigenbeitraege)})</>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Die Waage vergleicht nur, was auch geht. Sind eine oder beide
                  Seiten gesetzlich ausgeschlossen, waere der Ausschlag eine
                  Aussage ueber eine Variante, die es nicht geben darf. */}
              {!strategien.kombinationEntfaellt &&
                !strategien.strategien[0].unzulaessig &&
                !strategien.strategien[2].unzulaessig && (
                <Vorsorgewaage
                  basis={`Alles ins Altersvorsorgedepot vs. Aufteilung · nach Steuern${
                    showReal ? ' · real (inflationsbereinigt)' : ''
                  }`}
                  links={{
                    name: 'Alles ins AVD',
                    imSatz: 'dem reinen Altersvorsorgedepot',
                    wert: showReal
                      ? strategien.strategien[0].endkapitalNachSteuerReal
                      : strategien.strategien[0].endkapitalNachSteuer,
                    detail: strategien.strategien[0].aufteilungText,
                  }}
                  rechts={{
                    name: 'Aufteilung',
                    imSatz: 'der Aufteilung',
                    wert: showReal
                      ? strategien.strategien[2].endkapitalNachSteuerReal
                      : strategien.strategien[2].endkapitalNachSteuer,
                    detail: strategien.strategien[2].aufteilungText,
                  }}
                />
              )}

              {strategien.hinweise.map((h, i) => (
                <p
                  key={i}
                  className={`text-xs flex items-start gap-2 ${
                    h.art === 'warnung' ? 'text-amber-700' : 'text-slate-500'
                  }`}
                >
                  <Info className="w-4 h-4 shrink-0 mt-0.5" />
                  {h.text}
                </p>
              ))}
          </div>
        </Abschnitt>

        {/* Wechselanalyse: vier Handlungsoptionen (per Voreinstellung freigeschaltet) */}
        {optionenAktiv && gegenRiester && (
          <Abschnitt
            pdfSection="optionen"
            titel="Wechselanalyse: vier Handlungsoptionen"
            untertitel="Behalten, Förderung wechseln, ruhen lassen oder übertragen"
            offen={istOffen('optionen')}
            onToggle={() => umschalten('optionen')}
          >
            <div className="space-y-4">
                <p className="text-xs text-slate-500">
                  Förderregime und Produktmantel sind unabhängig wählbar. Daraus ergeben
                  sich vier Wege – nicht nur „behalten oder wechseln".
                </p>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="space-y-2">
                    <Label className="text-sm font-medium text-slate-700">
                      Aktueller Vertragswert (€)
                    </Label>
                    <NumericInput
                      value={bestand?.aktuellerVertragswert ?? 0}
                      onChange={(v) => updateBestand('aktuellerVertragswert', v)}
                      className={inputClass}
                    />
                    <p className="text-xs text-slate-400">
                      Übertragungswert laut Standmitteilung – bitte nicht schätzen
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm font-medium text-slate-700">
                      Beiträge + Zulagen bisher (€)
                    </Label>
                    <NumericInput
                      value={bestand?.summeBeitraegeUndZulagenBisher ?? 0}
                      onChange={(v) => updateBestand('summeBeitraegeUndZulagenBisher', v)}
                      className={inputClass}
                    />
                    <p className="text-xs text-slate-400">
                      {zillmerungsverlust(
                        bestand ?? {
                          aktuellerVertragswert: 0,
                          summeBeitraegeUndZulagenBisher: 0,
                          garantiertesKapitalZuRentenbeginn: 0,
                          wechselgebuehr: 0,
                          ruhendStellenKostenProJahr: 0,
                          fruehesterZugriffAlter: 62,
                        }
                      ) > 0
                        ? `Zillmerungsverlust bereits eingetreten: ${formatCurrency(
                            zillmerungsverlust(bestand!)
                          )}`
                        : 'Für den Ausweis des bereits eingetretenen Verlusts'}
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm font-medium text-slate-700">
                      Garantiertes Kapital (€)
                    </Label>
                    <NumericInput
                      value={bestand?.garantiertesKapitalZuRentenbeginn ?? 0}
                      onChange={(v) => updateBestand('garantiertesKapitalZuRentenbeginn', v)}
                      className={inputClass}
                    />
                    <p className="text-xs text-slate-400">zu Rentenbeginn, laut Standmitteilung</p>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm font-medium text-slate-700">
                      Frühester Zugriff (Alter)
                    </Label>
                    <NumericInput
                      value={bestand?.fruehesterZugriffAlter ?? 62}
                      onChange={(v) => updateBestand('fruehesterZugriffAlter', v)}
                      className={inputClass}
                    />
                    <p className="text-xs text-slate-400">60 bei Abschluss bis 2011, sonst 62</p>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm font-medium text-slate-700">Wechselgebühr (€)</Label>
                    <NumericInput
                      value={bestand?.wechselgebuehr ?? 150}
                      onChange={(v) => updateBestand('wechselgebuehr', v)}
                      className={inputClass}
                    />
                    <p className="text-xs text-slate-400">max. 150 € (§ 1 Abs. 1 S. 3 AltZertG)</p>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm font-medium text-slate-700">
                      Kosten ruhender Vertrag (€/Jahr)
                    </Label>
                    <NumericInput
                      value={bestand?.ruhendStellenKostenProJahr ?? 0}
                      onChange={(v) => updateBestand('ruhendStellenKostenProJahr', v)}
                      className={inputClass}
                    />
                    <p className="text-xs text-slate-400">Stückkosten bei Beitragsfreistellung</p>
                  </div>
                </div>

                {optionen && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-200">
                          <th className="text-left py-2 pr-3 font-medium text-slate-500 text-xs">
                            &nbsp;
                          </th>
                          {optionen.map((o) => (
                            <th key={o.id} className="text-left py-2 px-3 min-w-[150px]">
                              <div className="font-bold text-slate-900">
                                {o.id}: {o.bezeichnung}
                              </div>
                              <div className="text-xs font-normal text-slate-500 mt-0.5">
                                {o.kurzbeschreibung}
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="border-b border-slate-100">
                          <td className="py-2 pr-3 text-slate-500 text-xs">Förderregime</td>
                          {optionen.map((o) => (
                            <td key={o.id} className="py-2 px-3 text-slate-900">
                              {o.foerderregime === 'alt' ? 'alt (Riester)' : 'neu (ab 2027)'}
                            </td>
                          ))}
                        </tr>
                        <tr className="border-b border-slate-100">
                          <td className="py-2 pr-3 text-slate-500 text-xs">Förderung gesamt</td>
                          {optionen.map((o) => (
                            <td key={o.id} className="py-2 px-3 text-slate-900">
                              {formatCurrency(o.summeFoerderung)}
                            </td>
                          ))}
                        </tr>
                        <tr className="border-b border-slate-100 bg-slate-50">
                          <td className="py-2 pr-3 text-slate-500 text-xs">
                            Endkapital nach Steuern
                          </td>
                          {optionen.map((o) => {
                            const beste = besteOption(optionen).id === o.id;
                            return (
                              <td
                                key={o.id}
                                className={`py-2 px-3 font-bold ${beste ? 'text-green-700' : 'text-slate-900'}`}
                              >
                                {formatCurrency(o.endkapitalNachSteuer)}
                                {beste && <span className="ml-1 text-xs font-normal">★</span>}
                              </td>
                            );
                          })}
                        </tr>
                        <tr className="border-b border-slate-100">
                          <td className="py-2 pr-3 text-slate-500 text-xs">
                            garantiert mindestens
                          </td>
                          {optionen.map((o) => (
                            <td key={o.id} className="py-2 px-3 text-slate-900">
                              {o.garantiertMindestens > 0
                                ? formatCurrency(o.garantiertMindestens)
                                : '– keine Garantie'}
                            </td>
                          ))}
                        </tr>
                        <tr className="border-b border-slate-100">
                          <td className="py-2 pr-3 text-slate-500 text-xs">Einmalkosten</td>
                          {optionen.map((o) => (
                            <td key={o.id} className="py-2 px-3 text-slate-900">
                              {formatCurrency(o.einmalkosten)}
                            </td>
                          ))}
                        </tr>
                        <tr className="border-b border-slate-100">
                          <td className="py-2 pr-3 text-slate-500 text-xs">frühester Zugriff</td>
                          {optionen.map((o) => (
                            <td key={o.id} className="py-2 px-3 text-slate-900">
                              mit {o.fruehesterZugriffAlter}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="py-2 pr-3 text-slate-500 text-xs">umkehrbar?</td>
                          {optionen.map((o) => (
                            <td
                              key={o.id}
                              className={`py-2 px-3 font-medium ${o.umkehrbar ? 'text-slate-900' : 'text-amber-700'}`}
                            >
                              {o.umkehrbar ? 'ja' : 'nein'}
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}

                <p className="text-xs text-slate-500">
                  Option B wird am häufigsten übersehen: Sie kostet nichts, lässt Produkt und
                  Garantien unangetastet und hebt trotzdem die Förderung. Der bereits
                  eingetretene Zillmerungsverlust ist gegenüber allen vier Optionen versunken
                  und damit kein Argument gegen einen Wechsel – was bei einer Übertragung
                  tatsächlich verloren geht, ist die Beitragsgarantie plus die Wechselgebühr.
                </p>
            </div>
          </Abschnitt>
        )}

        {/* Schritt 4: Auszahlphase */}
        <Abschnitt
          pdfSection="auszahlung"
          titel="4. Auszahlphase"
          untertitel={
            formData.auszahlform === 'leibrente'
              ? `Leibrente ab ${formData.auszahlungsbeginnAlter}`
              : `Auszahlplan von ${formData.auszahlungsbeginnAlter} bis ${formData.auszahlplanEndalter}`
          }
          offen={istOffen('auszahlung')}
          onToggle={() => umschalten('auszahlung')}
        >
          <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-slate-700">Auszahlform</Label>
                  <select
                    value={formData.auszahlform}
                    onChange={(e) => update('auszahlform', e.target.value as FormData['auszahlform'])}
                    className={selectClass}
                    disabled={beispiel}
                  >
                    <option value="auszahlplan">Auszahlungsplan</option>
                    <option value="leibrente">lebenslange Leibrente</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-slate-700">Beginn (Alter {GESETZ.AUSZAHLUNG_ALTER_MIN}–{GESETZ.AUSZAHLUNG_ALTER_MAX})</Label>
                  <NumericInput value={formData.auszahlungsbeginnAlter} onChange={(v) => update('auszahlungsbeginnAlter', v)} className={inputClass} />
                </div>
                {formData.auszahlform === 'auszahlplan' ? (
                  <div className="space-y-2">
                    <Label className="text-sm font-medium text-slate-700">Planende (Alter ≥ {GESETZ.AUSZAHLPLAN_ENDALTER_MIN})</Label>
                    <NumericInput value={formData.auszahlplanEndalter} onChange={(v) => update('auszahlplanEndalter', v)} className={inputClass} />
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Label className="text-sm font-medium text-slate-700">Rentenfaktor je 10.000 €</Label>
                    <NumericInput step={0.5} value={formData.rentenfaktorProZehntausend} onChange={(v) => update('rentenfaktorProZehntausend', v)} className={inputClass} />
                  </div>
                )}
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-slate-700">Teilkapital (max. 30 %)</Label>
                  <NumericInput step={5} value={formData.teilkapitalAnteil * 100} onChange={(v) => update('teilkapitalAnteil', Math.min(0.3, Math.max(0, v / 100)))} className={inputClass} />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-slate-700">Steuersatz im Alter (%)</Label>
                  <NumericInput value={formData.steuersatzImAlter * 100} onChange={(v) => update('steuersatzImAlter', v / 100)} className={inputClass} />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-slate-700">Krankenversicherung im Alter</Label>
                  <select
                    value={formData.kvStatusImAlter}
                    onChange={(e) => update('kvStatusImAlter', e.target.value as FormData['kvStatusImAlter'])}
                    className={selectClass}
                    disabled={beispiel}
                  >
                    <option value="pflicht">pflichtversichert (KVdR)</option>
                    <option value="freiwillig">freiwillig gesetzlich</option>
                    <option value="privat">privat versichert</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-xl border border-slate-200 p-4">
                  <div className="text-xs text-slate-500 mb-1">Monatsrente brutto</div>
                  <div className="text-2xl font-bold text-slate-900">
                    {formatCurrency(ergebnis.auszahlung.monatsrenteBrutto)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 p-4">
                  <div className="text-xs text-slate-500 mb-1">Monatsrente netto</div>
                  <div className="text-2xl font-bold text-slate-900">
                    {formatCurrency(ergebnis.auszahlung.monatsrenteNetto)}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    Steuer {formatCurrency(ergebnis.auszahlung.steuerProMonat)}
                    {ergebnis.auszahlung.kvBeitrag > 0 && ` · KV/PV ${formatCurrency(ergebnis.auszahlung.kvBeitrag)}`}
                  </div>
                </div>
                {/*
                  Die Gegenseite folgt der Auswahl oben. Vorher stand hier
                  immer das freie Depot - auch wenn Fondspolice oder
                  Riester-Bestand gewaehlt war. Die Engine kannte fuer die
                  beiden anderen Seiten gar keine Monatsleistung.
                */}
                <div className="rounded-xl border border-slate-200 p-4">
                  <div className="text-xs text-slate-500 mb-1">
                    {formData.teilkapitalAnteil > 0
                      ? 'Teilkapital zu Beginn'
                      : `${ergebnis.vergleichAuszahlung.name}: Entnahme netto`}
                  </div>
                  <div className="text-2xl font-bold text-slate-900">
                    {formatCurrency(
                      formData.teilkapitalAnteil > 0
                        ? ergebnis.auszahlung.teilkapital
                        : ergebnis.vergleichAuszahlung.monatlichNetto
                    )}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {formData.teilkapitalAnteil > 0
                      ? `davon Steuer ${formatCurrency(ergebnis.auszahlung.teilkapitalSteuer)}`
                      : ergebnis.vergleichAuszahlung.steuerAuszahlphase != null
                        ? `brutto ${formatCurrency(ergebnis.vergleichAuszahlung.monatlichBrutto)} · monatlich bis zum gleichen Endalter`
                        : 'monatlich bis zum gleichen Endalter'}
                  </div>
                </div>
              </div>

              {formData.teilkapitalAnteil === 0 &&
                ergebnis.vergleichAuszahlung.monatlichNetto > 0 && (
                  <p className="text-xs text-slate-500 flex items-start gap-2">
                    <Info className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
                    Beide Leistungen sind nach Steuern und laufen bis zum gleichen Endalter.{' '}
                    {ergebnis.vergleichAuszahlung.annahme}
                    {ergebnis.vergleichAuszahlung.steuerAuszahlphase != null && (
                      <>
                        {' '}Über die gesamte Auszahlphase sind das{' '}
                        {formatCurrency(ergebnis.vergleichAuszahlung.steuerAuszahlphase)}{' '}
                        Abgeltungsteuer. Das Endkapital nach Steuern oben unterstellt dagegen den
                        vollständigen Verkauf zum Rentenbeginn.
                      </>
                    )}
                  </p>
                )}
              {ergebnis.auszahlung.gesetzlicheMindestrate != null && (
                <p className="text-xs text-slate-500 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
                  Gesetzliche Mindestrate zu Beginn:{' '}
                  {formatCurrency(ergebnis.auszahlung.gesetzlicheMindestrate)} pro Monat
                  (80 % des Restkapitals verteilt auf die Restlaufzeit, § 1 Abs. 1 Nr. 4b AltZertG).
                </p>
              )}
              {ergebnis.auszahlung.kleinbetragsrenteMoeglich && (
                <p className="text-xs text-amber-700 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  Die Rente liegt unter der Kleinbetragsgrenze von{' '}
                  {formatCurrency(GESETZ.BEZUGSGROESSE_MONAT_2026 * GESETZ.KLEINBETRAGSRENTE_ANTEIL_BEZUGSGROESSE)} –
                  eine Abfindung wäre förderunschädlich, aber voll steuerpflichtig im Zuflussjahr.
                </p>
              )}
          </div>
        </Abschnitt>

        {/* 5. Todesfall-Szenarien */}
        <Abschnitt
          pdfSection="szenarien"
          titel="5. Wenn der Kunde stirbt"
          untertitel={`Gerechnet für Tod mit ${formData.todesfallAlter.join(', ')}`}
          offen={istOffen('szenarien')}
          onToggle={() => umschalten('szenarien')}
        >
          <div className="space-y-4">
              <p className="text-sm text-slate-500">
                Bis hierher rechnet alles mit einem langen Leben. Stirbt der Kunde, ist die
                Förderung grundsätzlich zurückzuzahlen (§ 93 Abs. 1 EStG) – außer das
                Vermögen geht auf einen Altersvorsorgevertrag des Ehegatten über.
              </p>
              {/* Eingaben */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4" data-pdf-hide>
                {formData.todesfallAlter.map((alter, i) => (
                  <div className="space-y-2" key={i}>
                    <Label
                      htmlFor={`avd-todesfall-alter-${i + 1}`}
                      className="text-sm font-medium text-slate-700"
                    >
                      Alter bei Tod {i + 1}
                    </Label>
                    <NumericInput
                      id={`avd-todesfall-alter-${i + 1}`}
                      value={alter}
                      onChange={(v) =>
                        update(
                          'todesfallAlter',
                          formData.todesfallAlter.map((a, j) =>
                            j === i ? Math.max(0, Math.round(v)) : a
                          )
                        )
                      }
                      className={inputClass}
                    />
                  </div>
                ))}
                {formData.auszahlform === 'leibrente' && (
                  <div className="space-y-2">
                    <Label
                      htmlFor="avd-rentengarantiezeit"
                      className="text-sm font-medium text-slate-700"
                    >
                      Rentengarantiezeit
                    </Label>
                    <select
                      id="avd-rentengarantiezeit"
                      className={selectClass}
                    disabled={beispiel}
                      value={formData.rentengarantiezeitJahre ?? 0}
                      onChange={(ev) =>
                        update('rentengarantiezeitJahre', Number(ev.target.value))
                      }
                    >
                      <option value={0}>keine</option>
                      <option value={10}>10 Jahre</option>
                      <option value={20}>20 Jahre</option>
                    </select>
                  </div>
                )}
                {formData.auszahlform === 'leibrente' &&
                  (formData.rentengarantiezeitJahre ?? 0) > 0 && (
                    <div className="space-y-2">
                      <Label
                        htmlFor="avd-steuersatz-hinterbliebene"
                        className="text-sm font-medium text-slate-700"
                      >
                        Steuersatz der Hinterbliebenen (%)
                      </Label>
                      <NumericInput
                        id="avd-steuersatz-hinterbliebene"
                        value={(formData.steuersatzHinterbliebene ?? 0) * 100}
                        onChange={(v) =>
                          update(
                            'steuersatzHinterbliebene',
                            v > 0 ? Math.min(100, v) / 100 : undefined
                          )
                        }
                        className={inputClass}
                      />
                      <p className="text-xs text-slate-500">
                        0 = unbekannt; dann rechnet der Rechner mit dem Satz des
                        Sparers und weist das als Annahme aus. Die Rente versteuert
                        aber der Empfänger.
                      </p>
                    </div>
                  )}
              </div>

              {/* Tabelle: Spalten sind die drei Zeitpunkte */}
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-slate-500">
                      <th className="py-2 pr-4 font-medium">Zum Todeszeitpunkt</th>
                      {szenarien.map((sz, i) => (
                        <th key={i} className="py-2 px-3 font-medium text-right">
                          Tod mit {sz.alter}
                          <span className="block text-xs font-normal text-slate-400">
                            {sz.phase === 'vor_beginn'
                              ? 'vor Vertragsbeginn'
                              : sz.phase === 'anspar'
                                ? `Ansparphase, ${sz.jahr}`
                                : sz.phase === 'auszahl'
                                  ? `Auszahlphase, ${sz.jahr}`
                                  : 'nach Planende'}
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="text-slate-700">
                    <tr className="border-t border-slate-100">
                      <td className="py-2 pr-4">Im Vertrag vorhanden</td>
                      {szenarien.map((sz, i) => (
                        <td key={i} className="py-2 px-3 text-right">
                          {formatCurrency(sz.ehegatte.kapitalGesamt)}
                        </td>
                      ))}
                    </tr>
                    <tr className="border-t border-slate-100">
                      <td className="py-2 pr-4">
                        − Rückforderung der Förderung
                        <span className="block text-xs text-slate-400">
                          Zulagen und festgestellte Steuerermäßigung
                        </span>
                      </td>
                      {szenarien.map((sz, i) => (
                        <td key={i} className="py-2 px-3 text-right text-amber-700">
                          {sz.sonstige.rueckforderung > 0
                            ? `− ${formatCurrency(sz.sonstige.rueckforderung)}`
                            : '–'}
                        </td>
                      ))}
                    </tr>
                    <tr className="border-t border-slate-100">
                      <td className="py-2 pr-4">− Steuer auf die Erträge</td>
                      {szenarien.map((sz, i) => (
                        <td key={i} className="py-2 px-3 text-right text-amber-700">
                          {sz.sonstige.steuer > 0
                            ? `− ${formatCurrency(sz.sonstige.steuer)}`
                            : '–'}
                        </td>
                      ))}
                    </tr>
                    <tr className="border-t border-slate-200 bg-slate-50 font-semibold">
                      <td className="py-2 pr-4">= an sonstige Erben</td>
                      {szenarien.map((sz, i) => (
                        <td key={i} className="py-2 px-3 text-right">
                          {formatCurrency(sz.sonstige.verfuegbar)}
                        </td>
                      ))}
                    </tr>
                    <tr className="border-t border-slate-200 bg-blue-50 font-semibold">
                      <td className="py-2 pr-4">
                        = auf einen Vertrag des Ehegatten
                        <span className="block text-xs font-normal text-slate-500">
                          förderunschädlich, Steuer erst bei dessen Auszahlung
                        </span>
                      </td>
                      {szenarien.map((sz, i) => (
                        <td key={i} className="py-2 px-3 text-right">
                          {formatCurrency(sz.ehegatte.verfuegbar)}
                        </td>
                      ))}
                    </tr>
                    {szenarien.some((sz) => sz.teilkapitalBereitsAusgezahlt > 0) && (
                      <tr className="border-t border-slate-100">
                        <td className="py-2 pr-4">
                          + bereits ausgezahltes Teilkapital
                          <span className="block text-xs text-slate-400">
                            privates Vermögen, netto
                          </span>
                        </td>
                        {szenarien.map((sz, i) => (
                          <td key={i} className="py-2 px-3 text-right">
                            {sz.teilkapitalBereitsAusgezahlt > 0
                              ? formatCurrency(sz.teilkapitalBereitsAusgezahlt)
                              : '–'}
                          </td>
                        ))}
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/*
                Der eigentliche Vergleich. Er stand vorher als drei weitere
                Zeilen in derselben Tabelle - und ging dort unter, obwohl er
                die Entscheidung traegt.
              */}
              <div>
                <h3 className="font-semibold text-slate-900 mb-1">
                  Was bei den Hinterbliebenen ankommt
                </h3>
                <p className="text-sm text-slate-500 mb-4">
                  Gefördertes Kapital ist ab dem Rentenbeginn verrentet. Freies Kapital
                  nicht – das ist im Todesfall der Unterschied.
                </p>
                <HinterbliebeneVergleich szenarien={szenarien} />
              </div>

              {/* Hinweise, ohne Wiederholungen über die drei Spalten */}
              <div className="space-y-2">
                {[
                  ...new Set(
                    szenarien.flatMap((sz) => sz.hinweise.map((h) => `${h.art}|${h.text}`))
                  ),
                ].map((eintrag, i) => {
                  const trenner = eintrag.indexOf('|');
                  const art = eintrag.slice(0, trenner);
                  const text = eintrag.slice(trenner + 1);
                  return (
                    <p
                      key={i}
                      className={`text-xs flex items-start gap-2 ${
                        art === 'warnung' ? 'text-amber-700' : 'text-slate-500'
                      }`}
                    >
                      {art === 'warnung' ? (
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      ) : (
                        <Info className="w-4 h-4 shrink-0 mt-0.5" />
                      )}
                      {text}
                    </p>
                  );
                })}
              </div>
          </div>
        </Abschnitt>

        {/* Rechtsstand */}
        <Abschnitt
          titel="Rechtsstand und Annahmen"
          untertitel="Fundstellen, Modellfassung und offene Punkte"
          offen={istOffen('rechtsstand')}
          onToggle={() => umschalten('rechtsstand')}
        >
          <div className="space-y-2">
            <p className="text-xs text-slate-500">
              Rechtsstand: Altersvorsorgereformgesetz, BGBl. 2026 I Nr. 156 v. 29.05.2026;
              Förderregeln anwendbar ab Beitragsjahr {GESETZ.ERSTES_BEITRAGSJAHR}. Einkommensteuertarif
              2026 nach § 32a EStG.
            </p>
            <p className="text-xs text-slate-500">
              Modellannahmen und offene Punkte: Die Kinderzulage wird je Kind unabhängig auf den
              Eigenbeitrag bemessen (Wortlaut § 85 Abs. 1 S. 1), die Kinderzulage erhöht das
              Sonderausgaben-Volumen (§ 10a Abs. 1 S. 1), der ungeförderte Vertragsteil wird mit dem
              Ertragsanteil besteuert. Im Todesfall wird die Förderung nur anteilig zum
              noch nicht ausgezahlten Kapital zurückgefordert, und beantragte, aber noch
              nicht gutgeschriebene Zulagen bleiben außen vor. Diese Punkte stehen unter
              dem Vorbehalt des BMF-Anwendungsschreibens. Zulagen fließen mit einem Jahr
              Verzögerung zu.
              Keine Rechts-, Steuer- oder Anlageberatung.
            </p>
          </div>
        </Abschnitt>

        {/*
          Die Fehlerzeile bleibt ausserhalb jedes zusammenklappbaren
          Abschnitts: Eine Warnung, die man zuklappen kann, ist keine.
        */}
        {hatFehler && (
          <p className="text-xs text-red-700 font-medium px-1">
            Die Eingaben verletzen mindestens eine gesetzliche Grenze – die Ergebnisse sind
            insoweit nicht belastbar.
          </p>
        )}
      </div>

      {dialogOpen && (
        <PDFSectionDialog
          sections={[
            ...(gespeicherteKennzahlen.length > 0
              ? [{ id: 'gespeichert', label: 'Gespeicherte Auswertung' }]
              : []),
            { id: 'vergleichspartner', label: 'Vergleichspartner' },
            { id: 'berechtigung', label: 'Förderberechtigung' },
            { id: 'foerderung', label: 'Beitrag und Förderung' },
            { id: 'vergleich', label: 'Vergleich & Vorsorgewaage' },
            { id: 'strategien', label: 'Aufteilung (30 + 1)' },
            ...(optionenAktiv && gegenRiester
              ? [{ id: 'optionen', label: 'Wechselanalyse (4 Optionen)' }]
              : []),
            { id: 'auszahlung', label: 'Auszahlphase' },
            { id: 'szenarien', label: 'Todesfall und Hinterbliebene' },
          ]}
          isExporting={isExporting}
          onExport={(ids) => doExport(ids, 'altersvorsorgedepot', 'Altersvorsorgedepot')}
          onClose={closeDialog}
        />
      )}
    </div>
    </VorschauProvider>
  );
}
