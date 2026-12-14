import { useState } from "react";
import { Link } from "react-router-dom";
import { createPageUrl } from "@/utils";
import BrandLogo, { MARKE } from "@/components/BrandLogo";
import { FAQ as faq } from "@/utils/faq";
import { ereignis } from "@/utils/messung";
import {
  KLEINUNTERNEHMER_HINWEIS,
  FREI_BERECHNUNGEN_PRO_MONAT,
  MONATSAEQUIVALENT_JAHR,
  PREIS_JAHR,
  PREIS_MONAT,
  ersparnisEtikett,
  eur,
} from "@/utils/preise";
import { RECHNER } from "@/utils/rechner";
import {
  Shield, Check, ArrowRight, ChevronDown, FileDown, BarChart3, Users,
  Calculator, DollarSign, Target, TrendingDown, Wallet, Lock, PiggyBank,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

/**
 * Das Symbol je Rechner – die Oberflächenhälfte von `RECHNER`.
 *
 * Die Namen und Einzeiler stehen in `utils/rechner.ts`, weil der Vorabtext
 * ohne JavaScript und `llms.txt` sie ebenfalls brauchen. Ein Symbol braucht
 * dort niemand, und `lucide-react` hat in einem Modul, das beim Bauen läuft,
 * nichts zu suchen.
 */
const RECHNER_SYMBOLE: Record<string, LucideIcon> = {
  "Fonds-Sparvertrag": Calculator,
  "Fonds-Einmalanlage": DollarSign,
  BestAdvice: Target,
  "Rentenlücke": TrendingDown,
  Entnahmeplan: Wallet,
  Altersvorsorgedepot: PiggyBank,
};


function BrowserFrame({ src, alt }: { src: string; alt: string }) {
  return (
    <div className="rounded-2xl overflow-hidden shadow-2xl border border-slate-200 ring-1 ring-black/5">
      <div className="bg-slate-100 px-4 py-2.5 flex items-center gap-2 border-b border-slate-200">
        <div className="flex gap-1.5 shrink-0">
          <div className="w-3 h-3 rounded-full bg-[#ff5f57]" />
          <div className="w-3 h-3 rounded-full bg-[#febc2e]" />
          <div className="w-3 h-3 rounded-full bg-[#28c840]" />
        </div>
        <div className="flex-1 mx-3 bg-white rounded-md px-3 py-0.5 text-xs text-slate-400 text-center truncate">
          www.vorsorgewaage.de
        </div>
      </div>
      <img src={src} alt={alt} className="w-full block" />
    </div>
  );
}

export default function Landing() {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <div className="min-h-screen bg-white">

      {/* ── Navbar ───────────────────────────────────────────────── */}
      <nav className="border-b border-slate-100 bg-white/90 backdrop-blur-sm sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <BrandLogo markClassName="h-8 w-8" textClassName="text-xl text-slate-900" />
          <div className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-500">
            <a href="#funktionen" className="hover:text-slate-900 transition-colors">Funktionen</a>
            <a href="#rechner" className="hover:text-slate-900 transition-colors">Rechner</a>
            {/* Der Ratgeber liegt als statische Seite neben der Anwendung,
                deshalb ein echter Verweis statt eines Router-Links. */}
            <a href="/ratgeber/" className="hover:text-slate-900 transition-colors">Ratgeber</a>
            <Link to={createPageUrl("Pricing")} className="hover:text-slate-900 transition-colors">Preise</Link>
          </div>
          <div className="flex items-center gap-3">
            <Link to="/login"
              onClick={() => ereignis("landing_cta")} className="hidden md:block text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors">
              Anmelden
            </Link>
            <Link
              to="/login"
              onClick={() => ereignis("landing_cta")}
              className="text-sm font-semibold bg-brand-cyan hover:bg-brand-blue text-white px-4 py-2 rounded-lg transition-colors"
            >
              Kostenlos starten
            </Link>
          </div>
        </div>
      </nav>

      {/* ── Hero ─────────────────────────────────────────────────── */}
      <section className="py-20 px-6 bg-white">
        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
          <div>
            <div className="inline-flex items-center gap-2 bg-blue-50 text-brand-cyan text-xs font-semibold px-3 py-1.5 rounded-full mb-6 border border-blue-100">
              <Lock className="w-3 h-3" />
              Nur für Finanz- und Versicherungsberater
            </div>
            <h1 className="text-4xl md:text-5xl font-bold text-slate-900 leading-tight mb-6">
              {/* Hervorgehoben stand hier „Vergleichssoftware" — ausgerechnet
                  das Wort, das niemand sucht (Search Console: gesucht wird
                  „software", „rechner", „ruhestandsplanung").

                  Die Benennung lautet „Beratungssoftware für Altersvorsorge"
                  und steht im Title, in der Description, in den
                  strukturierten Daten und auf der Überblicksseite. In die
                  Überschrift passt sie nicht: Gemessen ist „Beratungssoftware"
                  bei 48 px genau 449 px breit — und die Hero-Spalte ist bei
                  einem 1009 px breiten Fenster ebenfalls 449 px. Auf den
                  Pixel. Je nach Scrollleiste kippt es in einen Bruch mitten
                  im Wort.

                  Silbentrennung hilft nicht: `hyphens: auto` ändert bei
                  diesem Wort gemessen gar nichts, die Umbrüche sind mit und
                  ohne identisch. Und an den Haltepunkten zu drehen hieße,
                  zwischen 768 und 1280 px mit 20 px Luft zu rechnen.

                  Also dieselbe Lehre wie bei „Ruhestandsplanung" vorher: Eine
                  Schauüberschrift verträgt kein 17-Zeichen-Kompositum. Die
                  Zeilen tragen die kurzen Wörter, die Benennung steht
                  woanders. */}
              Die professionelle<br />
              <span className="text-brand-cyan">Software für</span><br />
              Altersvorsorge
            </h1>
            <p className="text-lg text-slate-500 mb-8 leading-relaxed">
              Sechs Rechner für die Altersvorsorgeberatung: Fondspolice gegen Depot, Rentenlücke, Entnahmeplan, Altersvorsorgedepot — transparent, nachvollziehbar und mandantensicher.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 mb-10">
              <Link
                to="/login"
                onClick={() => ereignis("landing_cta")}
                className="inline-flex items-center justify-center gap-2 bg-brand-cyan hover:bg-brand-blue text-white font-semibold px-6 py-3 rounded-lg transition-colors text-sm"
              >
                Kostenlos starten <ArrowRight className="w-4 h-4" />
              </Link>
              {/*
                Der Beispielfall vor den Preisen: Wer das Werkzeug nicht kennt,
                will erst sehen, was dabei herauskommt. Die Seite rechnet einen
                echten Fall und verlangt keine Anmeldung.
              */}
              <Link
                to="/beispiel"
                className="inline-flex items-center justify-center gap-2 border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium px-6 py-3 rounded-lg transition-colors text-sm"
              >
                Beispielfall ansehen
              </Link>
              <Link
                to={createPageUrl("Pricing")}
                className="inline-flex items-center justify-center gap-2 text-slate-600 hover:text-slate-900 font-medium px-6 py-3 rounded-lg transition-colors text-sm"
              >
                Preise
              </Link>
            </div>
            <div className="flex flex-wrap items-center gap-5 text-xs text-slate-400">
              <span className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-green-500" /> DSGVO-konform</span>
              <span className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-green-500" /> Kostenlos starten</span>
              <span className="flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-green-500" /> Keine Kreditkarte</span>
            </div>
          </div>
          <div className="hidden lg:block">
            <BrowserFrame
              src="/screenshots/screenshot-results.png"
              alt={`${MARKE} Ergebnis-Ansicht: LV vs. Direktanlage`}
            />
          </div>
        </div>
      </section>

      {/* ── Trust Bar ────────────────────────────────────────────── */}
      <section className="border-y border-slate-100 bg-slate-50 py-5 px-6">
        <div className="max-w-6xl mx-auto flex flex-wrap justify-center gap-8 text-sm text-slate-500 font-medium">
          {[
            { icon: Shield, text: "DSGVO-konform" },
            { icon: Lock, text: "Datenhaltung in der EU (Frankfurt)" },
            { icon: Check, text: "Kein Werbe-Tracking" },
            { icon: Users, text: "Nur für zugelassene Berater" },
          ].map(({ icon: Icon, text }) => (
            <div key={text} className="flex items-center gap-2">
              <Icon className="w-4 h-4 text-brand-cyan" />
              <span>{text}</span>
            </div>
          ))}
        </div>
      </section>

      {/* ── Features ─────────────────────────────────────────────── */}
      <section id="funktionen" className="py-24 px-6 bg-white">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-16">
            <p className="text-xs font-bold text-brand-cyan uppercase tracking-widest mb-3">Funktionen</p>
            <h2 className="text-3xl font-bold text-slate-900 mb-4">Alles was Sie brauchen</h2>
            <p className="text-slate-500 max-w-xl mx-auto text-sm leading-relaxed">
              Standardisierte Berechnungslogik, transparente Kostenstrukturen und mandatsfähige Auswertungen — alles in einem Tool.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                icon: BarChart3,
                title: "Standardisierte Methodik",
                desc: "Einheitliche, nachvollziehbare Berechnungslogik für alle Vergleiche. Keine Black Box.",
              },
              {
                icon: Check,
                title: "Transparente Kosten",
                desc: "Alle Eingangsparameter und Kostenstrukturen — sichtbar und vollständig dokumentiert.",
              },
              {
                icon: FileDown,
                title: "PDF-Export mit Branding",
                desc: "Auswertungen mit Ihrem Logo und Berater-Profil für professionelle Kundenpräsentationen.",
              },
            ].map((item) => (
              <div
                key={item.title}
                className="p-6 rounded-2xl border border-slate-100 bg-white hover:border-blue-100 hover:shadow-md transition-all duration-200 group"
              >
                <div className="w-10 h-10 bg-blue-50 rounded-xl flex items-center justify-center mb-4 group-hover:bg-blue-100 transition-colors">
                  <item.icon className="w-5 h-5 text-brand-cyan" />
                </div>
                <h3 className="font-semibold text-slate-900 mb-2">{item.title}</h3>
                <p className="text-sm text-slate-500 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── App Preview ──────────────────────────────────────────── */}
      <section className="py-16 px-6 bg-slate-50">
        <div className="max-w-5xl mx-auto">
          <p className="text-center text-xs font-semibold text-slate-400 uppercase tracking-widest mb-8">
            Echtansicht der Anwendung
          </p>
          <BrowserFrame
            src="/screenshots/screenshot-results.png"
            alt={`${MARKE} Ergebnis-Ansicht: LV vs. Direktanlage Vergleich`}
          />
        </div>
      </section>

      {/* ── How it works ─────────────────────────────────────────── */}
      <section className="py-24 px-6 bg-white">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-20">
            <p className="text-xs font-bold text-brand-cyan uppercase tracking-widest mb-3">So funktioniert's</p>
            <h2 className="text-3xl font-bold text-slate-900">In drei Schritten zur Analyse</h2>
          </div>
          <div className="space-y-20">
            {[
              {
                step: "01",
                title: "Parameter eingeben",
                desc: "Produkt-Konditionen, Laufzeit und Kosten eingeben. Voreinstellungen sparen Zeit bei jedem neuen Mandat — einmal konfigurieren, dauerhaft nutzen.",
                src: "/screenshots/screenshot-calculator.png",
                alt: "Fonds-Sparvertrag Rechner: Parameter eingeben",
                reverse: false,
              },
              {
                step: "02",
                title: "Simulation berechnen",
                desc: "Monatliche Simulation mit vollständiger Kosten- und Steueranalyse. LV vs. Direktanlage — transparent, nachvollziehbar und mit Brutto-/Netto-Umschaltung.",
                src: "/screenshots/screenshot-results.png",
                alt: "Simulationsergebnis: LV vs. Direktanlage",
                reverse: true,
              },
              {
                step: "03",
                title: "PDF exportieren",
                desc: "Auswertung als PDF mit Ihrem Logo und Berater-Profil. Transparent und mandatsfähig — direkt an den Kunden weitergeben.",
                src: "/screenshots/screenshot-bestadvice.png",
                alt: "BestAdvice Rechner: Bestandsvertrag vs. Umschichtung",
                reverse: false,
              },
            ].map((item) => (
              <div key={item.step} className="grid grid-cols-1 md:grid-cols-2 gap-12 items-center">
                <div className={item.reverse ? "md:order-2" : ""}>
                  <span className="text-7xl font-black text-[#7091CC] block mb-1 leading-none">{item.step}</span>
                  <h3 className="text-xl font-bold text-slate-900 mb-3">{item.title}</h3>
                  <p className="text-slate-500 leading-relaxed">{item.desc}</p>
                </div>
                <div className={item.reverse ? "md:order-1" : ""}>
                  <BrowserFrame src={item.src} alt={item.alt} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Rechner-Module ───────────────────────────────────────── */}
      <section id="rechner" className="py-20 px-6 bg-slate-50">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-12">
            <p className="text-xs font-bold text-brand-cyan uppercase tracking-widest mb-3">Module</p>
            <h2 className="text-3xl font-bold text-slate-900 mb-3">Sechs Rechner für die Beratung</h2>
            <p className="text-sm text-slate-500">Von der Erstberatung bis zur Bestandsanalyse — alle Szenarien abgedeckt.</p>
            <p className="text-xs text-slate-400 mt-3">
              <span className="font-semibold text-green-700">Free</span> heißt: dauerhaft
              kostenlos, begrenzt auf {FREI_BERECHNUNGEN_PRO_MONAT} Berechnungen pro Monat und
              ohne PDF-Export. Alle übrigen Rechner sind Premium.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {RECHNER.map((item) => {
              const Symbol = RECHNER_SYMBOLE[item.name];
              return (
              <div
                key={item.name}
                className="bg-white rounded-xl border border-slate-100 p-5 flex items-start gap-4 hover:border-blue-100 hover:shadow-sm transition-all duration-200"
              >
                <div className="w-9 h-9 bg-blue-50 rounded-lg flex items-center justify-center shrink-0">
                  <Symbol className="w-4 h-4 text-brand-cyan" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <p className="text-sm font-semibold text-slate-900">{item.name}</p>
                    {item.free && (
                      <span className="text-[10px] bg-green-50 text-green-700 font-bold px-1.5 py-0.5 rounded-full border border-green-100">
                        Free
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">{item.desc}</p>
                  {/*
                    Der Weg zur Beispielrechnung. Bewusst ein Verweis im Text
                    und nicht die ganze Karte: Die beiden kostenlosen Rechner
                    liegen hinter der Anmeldung und haben für einen Gast kein
                    Ziel – anklickbare Karten, von denen zwei nirgendwohin
                    führen, wären schlechter als gar keine.
                  */}
                  {item.pfad && (
                    <Link
                      to={item.pfad}
                      className="inline-flex items-center gap-1 mt-2 text-xs font-semibold text-brand-cyan hover:text-brand-blue transition-colors"
                    >
                      Beispielrechnung ansehen
                      <ArrowRight className="w-3 h-3" />
                    </Link>
                  )}
                </div>
              </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Für wen ──────────────────────────────────────────────── */}
      <section className="py-20 px-6 bg-white">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-12">
            <p className="text-xs font-bold text-brand-cyan uppercase tracking-widest mb-3">Zielgruppe</p>
            <h2 className="text-3xl font-bold text-slate-900 mb-3">Für wen ist {MARKE}?</h2>
            <p className="text-sm text-slate-500">Ausschließlich für Finanz- und Versicherungsberater.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                icon: Users,
                title: "Makler",
                desc: "Standardisierte Vergleiche für Kundengespräche. Nachvollziehbar, exportierbar, mandatsfähig.",
              },
              {
                icon: BarChart3,
                title: "Vermittler",
                desc: "Schnelle Analysen für unterschiedliche Produktkonditionen — ohne Programmieraufwand.",
              },
              {
                icon: Shield,
                title: "Viel-Rechner",
                desc: "Unbegrenzte Berechnungen, eigene Voreinstellungen und das eigene Logo auf jeder Auswertung.",
              },
            ].map((item) => (
              <div key={item.title} className="p-6 rounded-2xl border border-slate-100 bg-slate-50">
                <div className="w-10 h-10 bg-white rounded-xl border border-slate-200 flex items-center justify-center mb-4 shadow-sm">
                  <item.icon className="w-5 h-5 text-brand-cyan" />
                </div>
                <h3 className="font-semibold text-slate-900 mb-2">{item.title}</h3>
                <p className="text-sm text-slate-500">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Compliance ───────────────────────────────────────────── */}
      <section className="py-20 px-6 bg-slate-900 text-white">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-12">
            <Shield className="w-8 h-8 text-brand-cyan mx-auto mb-4" />
            <h2 className="text-3xl font-bold mb-3">Datenschutz & Compliance</h2>
            <p className="text-slate-300 text-sm">DSGVO-konform konzipiert — für den Einsatz im professionellen Umfeld.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[
              "DSGVO-konform – keine Werbe-Tracker, keine Profilbildung",
              "AVV (Art. 28 DSGVO) ist Vertragsbestandteil",
              "Datenhaltung in der EU (Frankfurt, AWS eu-central-1)",
              "Kein Google Analytics, kein Facebook Pixel, keine Werbenetzwerke",
              "Reichweitenmessung cookielos und nur auf den öffentlichen Seiten – in der Anwendung wird nicht gemessen",
              "Technische und organisatorische Maßnahmen (TOM) dokumentiert",
              "Subprozessoren transparent gelistet (Supabase, Vercel, Stripe, Resend, Sentry)",
            ].map((item) => (
              <div key={item} className="flex items-start gap-3 bg-white/5 rounded-xl p-4 border border-white/10">
                <Check className="w-4 h-4 text-brand-cyan mt-0.5 shrink-0" />
                <span className="text-sm text-slate-300">{item}</span>
              </div>
            ))}
          </div>
          <div className="mt-8 text-center">
            <Link
              to={createPageUrl("Compliance")}
              className="inline-flex items-center gap-2 text-sm font-medium text-blue-300 hover:text-white transition-colors"
            >
              Compliance & TOM-Dokumentation ansehen <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* ── Pricing ──────────────────────────────────────────────── */}
      <section className="py-24 px-6 bg-white">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-14">
            <p className="text-xs font-bold text-brand-cyan uppercase tracking-widest mb-3">Preise</p>
            <h2 className="text-3xl font-bold text-slate-900 mb-3">Transparente Preise</h2>
            <p className="text-sm text-slate-500">
              Keine versteckten Kosten. Jederzeit kündbar.{" "}
              {/* Plain <a>, kein <Link>: statisch erzeugte Seite, keine Route.
                  Derselbe Satz steht in vorabInhalt.ts – die Regel dort
                  verlangt, dass der Vorab-Inhalt die Seite spiegelt. */}
              <a
                href="/was-kostet-beratungssoftware"
                className="text-blue-600 hover:underline"
              >
                Was im Preis steckt
              </a>
              .
            </p>
          </div>
          {/* Zwei gleichwertige Kacheln: Das Jahresabo stand vorher nur als
              Kleingedrucktes unter dem Monatspreis und war so kaum zu sehen. */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 max-w-2xl mx-auto items-start">
            {[
              {
                name: "Monatlich",
                betrag: eur(PREIS_MONAT),
                takt: "pro Monat",
                zusatz: "Monatlich kündbar",
                etikett: null as string | null,
                hervorgehoben: false,
              },
              {
                name: "Jährlich",
                betrag: eur(PREIS_JAHR),
                takt: "pro Jahr",
                zusatz: `entspricht ${eur(MONATSAEQUIVALENT_JAHR)} pro Monat`,
                etikett: ersparnisEtikett().toUpperCase(),
                hervorgehoben: true,
              },
            ].map((tarif) => (
              <div
                key={tarif.name}
                className={`rounded-2xl p-7 flex flex-col relative overflow-hidden ${
                  tarif.hervorgehoben
                    ? "bg-brand-blue shadow-xl"
                    : "bg-slate-50 border border-slate-200"
                }`}
              >
                {tarif.etikett && (
                  <div className="absolute top-0 right-0 bg-brand-cyan text-white text-[10px] font-bold px-3 py-1.5 rounded-bl-xl tracking-wider">
                    {tarif.etikett}
                  </div>
                )}
                <p
                  className={`text-xs font-bold uppercase tracking-widest mb-4 ${
                    tarif.hervorgehoben ? "text-blue-200" : "text-slate-400"
                  }`}
                >
                  Premium · {tarif.name}
                </p>
                <div
                  className={`text-3xl font-black mb-1 ${
                    tarif.hervorgehoben ? "text-white" : "text-slate-900"
                  }`}
                >
                  {tarif.betrag}
                </div>
                <p
                  className={`text-sm mb-1 ${
                    tarif.hervorgehoben ? "text-blue-100" : "text-slate-500"
                  }`}
                >
                  {tarif.takt} · Endpreis, keine USt.
                </p>
                <p
                  className={`text-xs mb-6 ${
                    tarif.hervorgehoben ? "text-blue-200" : "text-slate-400"
                  }`}
                >
                  {tarif.zusatz}
                </p>
                <ul
                  className={`space-y-2.5 text-sm flex-1 mb-8 ${
                    tarif.hervorgehoben ? "text-blue-100" : "text-slate-600"
                  }`}
                >
                  {[
                    "Alle 6 Simulationsrechner",
                    "Unbegrenzte Berechnungen",
                    "PDF-Export mit Branding",
                    "BestAdvice & Rentenlücke",
                    "Eigenes Logo auf PDFs",
                    "30 Tage kostenlos testen",
                  ].map((f) => (
                    <li key={f} className="flex items-center gap-2.5">
                      <Check
                        className={`w-4 h-4 shrink-0 ${
                          tarif.hervorgehoben ? "text-white" : "text-brand-cyan"
                        }`}
                      />{" "}
                      {f}
                    </li>
                  ))}
                </ul>
                <Link
                  to={createPageUrl("Pricing")}
                  className={`block text-center rounded-xl py-2.5 text-sm font-bold transition-colors ${
                    tarif.hervorgehoben
                      ? "bg-white text-brand-blue hover:bg-blue-50"
                      : "bg-brand-blue text-white hover:bg-brand-blue/90"
                  }`}
                >
                  30 Tage kostenlos testen
                </Link>
              </div>
            ))}
          </div>
          <p className="text-center mt-6 text-sm text-slate-500">
            Beide Tarife mit 30 Tagen kostenlosem Test, Kündigung jederzeit möglich.{" "}
            {KLEINUNTERNEHMER_HINWEIS}.
          </p>
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────────────── */}
      <section className="py-20 px-6 bg-slate-50">
        <div className="max-w-2xl mx-auto">
          <div className="text-center mb-12">
            <p className="text-xs font-bold text-brand-cyan uppercase tracking-widest mb-3">FAQ</p>
            <h2 className="text-3xl font-bold text-slate-900">Häufige Fragen</h2>
          </div>
          <div className="space-y-2">
            {faq.map((item, i) => (
              <div key={i} className="bg-white rounded-xl border border-slate-100 overflow-hidden">
                <button
                  className="w-full flex items-center justify-between px-5 py-4 text-left hover:bg-slate-50 transition-colors"
                  onClick={() => setOpenIndex(openIndex === i ? null : i)}
                >
                  <span className="text-sm font-semibold text-slate-900 pr-4">{item.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${openIndex === i ? "rotate-180" : ""}`}
                  />
                </button>
                {openIndex === i && (
                  <div className="px-5 pb-5 text-sm text-slate-600 leading-relaxed border-t border-slate-100 pt-4">
                    {item.a}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA Banner ───────────────────────────────────────────── */}
      <section className="py-20 px-6 bg-brand-blue">
        <div className="max-w-2xl mx-auto text-center">
          <h2 className="text-3xl font-bold text-white mb-4">Jetzt kostenlos starten</h2>
          <p className="text-blue-200 mb-8 text-sm">
            Keine Kreditkarte erforderlich. Free-Plan dauerhaft kostenlos mit{" "}
            {FREI_BERECHNUNGEN_PRO_MONAT} Berechnungen pro Monat.
          </p>
          <Link
            to="/login"
              onClick={() => ereignis("landing_cta")}
            className="inline-flex items-center gap-2 bg-white text-brand-blue hover:bg-blue-50 font-bold px-8 py-3.5 rounded-xl transition-colors"
          >
            Kostenlos starten <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>

      {/* ── Footer ───────────────────────────────────────────────── */}
      <footer className="bg-slate-950 text-slate-300 py-10 px-6">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          <BrandLogo className="opacity-60" markClassName="h-7 w-7" textClassName="text-lg text-white" />
          <div className="flex flex-wrap justify-center gap-x-6 gap-y-1 text-xs">
            {/* „Was ist das hier eigentlich?" - bewusst in der Fusszeile und
                nicht in der Kopfnavigation: Die hat auf der Landingpage schon
                vier Eintraege, ein fuenfter braeche auf mittleren Breiten um.
                Auf allen uebrigen Gastseiten steht der Verweis oben
                (GastRahmen), und die Fusszeile reicht, damit ein Crawler die
                Seite findet. */}
            <a href="/was-ist-vorsorgewaage" className="hover:text-white transition-colors">Überblick</a>
            <a href="/was-die-rechner-koennen" className="hover:text-white transition-colors">Was die Rechner können</a>
            <a href="/ratgeber/" className="hover:text-white transition-colors">Ratgeber</a>
            <Link to="/impressum" className="hover:text-white transition-colors">Impressum</Link>
            <Link to="/datenschutz" className="hover:text-white transition-colors">Datenschutz</Link>
            <Link to="/agb" className="hover:text-white transition-colors">AGB</Link>
            <Link to="/legal/avv" className="hover:text-white transition-colors">AVV</Link>
            <Link to="/compliance" className="hover:text-white transition-colors">Compliance</Link>
          </div>
          <p className="text-xs">© {new Date().getFullYear()} Luisa Brandt</p>
        </div>
      </footer>
    </div>
  );
}
