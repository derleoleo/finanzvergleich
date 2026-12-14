import type { ReactNode } from "react";
import { useSubscription } from "@/contexts/SubscriptionContext";
import UpgradePrompt from "@/components/UpgradePrompt";

type Props = {
  featureName: string;
  children: ReactNode;
  /**
   * Was ein Nutzer ohne Premium stattdessen sieht.
   *
   * Ohne Angabe bleibt es bei der Schranke (`UpgradePrompt`) – richtig für
   * Seiten, die ohne eigene Daten nichts zeigen können: die Auswertungsseiten
   * zu einer gespeicherten Berechnung und die Voreinstellungen.
   *
   * Die Rechner selbst übergeben hier ihre Vorschau: denselben Rechner mit
   * einem fest vorgerechneten Beispielfall. Eine leere Schranke verschenkt den
   * einzigen Moment, in dem ein Interessent den Rechner von sich aus ansieht.
   */
  vorschau?: ReactNode;
};

export default function PaidRoute({ featureName, children, vorschau }: Props) {
  const { isPaid, subscriptionLoading } = useSubscription();

  if (subscriptionLoading) {
    return (
      <div className="flex items-center justify-center py-32">
        <div className="w-8 h-8 border-2 border-slate-300 border-t-slate-700 rounded-full animate-spin" />
      </div>
    );
  }

  if (!isPaid) {
    if (vorschau) return <>{vorschau}</>;
    return (
      <UpgradePrompt
        title={`${featureName} – Premium-Funktion`}
        description={`${featureName} ist im Premium-Plan verfügbar. Testen Sie jetzt 30 Tage kostenlos.`}
      />
    );
  }

  return <>{children}</>;
}
