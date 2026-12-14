// src/components/vorschau/VorschauHinweis.tsx
// Sagt, dass hier ein Beispiel steht – und wie man den Rechner selbst bekommt.
//
// Vorher stand an dieser Stelle eine Schlosskarte ohne eine einzige Zahl
// (`UpgradePrompt`). Wer den Rechner nicht kennt, konnte daran nicht erkennen,
// wofür er zahlen soll. Jetzt steht der Rechner da, mit einem festen
// Beispielfall – und dieser Kasten erklärt in zwei Sätzen, was er vor sich hat.
//
// Bewusst nüchtern: Die Anwendung formuliert Ergebnisse neutral und wirbt
// nicht. Ein Hinweis, der lauter ist als die Zahlen darunter, würde genau das
// Vertrauen kosten, auf das es in der Beratung ankommt.

import { Link } from "react-router-dom";
import { ArrowRight, Eye } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { createPageUrl } from "@/utils";
import { PREIS_MONAT, eur } from "@/utils/preise";

export default function VorschauHinweis({
  /** Name des Rechners, z. B. „Altersvorsorgedepot". */
  rechner,
  /**
   * Was der Beispielfall annimmt, in einem Halbsatz – etwa
   * „150 € im Monat, 30 Beitragsjahre". Die Zahlen stammen aus
   * `beispielfall.ts`, nicht aus dem Fließtext hier.
   */
  annahmen,
}: {
  rechner: string;
  annahmen: string;
}) {
  return (
    <Card className="border-0 shadow-lg bg-white" data-pdf-hide>
      <CardContent className="p-5 md:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 shrink-0 bg-slate-100 rounded-xl flex items-center justify-center">
              <Eye aria-hidden="true" className="w-5 h-5 text-slate-600" />
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-slate-900">
                Beispielrechnung – {rechner}
              </p>
              <p className="text-sm text-slate-600 mt-1">
                Der Rechner steht hier mit einem festen Beispielfall ({annahmen}).
                Gerechnet wird mit derselben Rechenlogik wie im Premium-Zugang;
                die Eingaben lassen sich in der Vorschau nicht ändern, und es
                wird nichts gespeichert.
              </p>
            </div>
          </div>
          <Link
            to={createPageUrl("Pricing")}
            className="shrink-0 inline-flex items-center justify-center gap-2 text-sm font-semibold bg-brand-cyan hover:bg-brand-blue text-white px-4 py-2 rounded-lg transition-colors"
          >
            Mit eigenen Zahlen rechnen
            <ArrowRight aria-hidden="true" className="w-4 h-4" />
          </Link>
        </div>
        <p className="text-xs text-slate-500 mt-3">
          Premium ab {eur(PREIS_MONAT)} im Monat, 30 Tage kostenlos testen.
        </p>
      </CardContent>
    </Card>
  );
}
