// src/components/vorschau/VorschauKontext.ts
// Schaltet die Eingabefelder einer Rechnerseite auf „nur ansehen".
//
// Die bezahlten Rechner zeigen Nutzern ohne Premium einen fest vorgerechneten
// Beispielfall. Dabei sollen die Felder sichtbar und lesbar bleiben, aber
// nicht bedienbar sein.
//
// Warum ein Kontext und kein `<fieldset disabled>` um die ganze Seite: Ein
// gesperrtes Fieldset sperrt *jeden* Knopf darin — auch die, die nur die
// Ansicht umschalten (Abschnitte auf- und zuklappen, „Real" statt nominal).
// Genau die sollen in der Vorschau weiter funktionieren; sonst ist der
// Beispielfall ein Standbild. Der Kontext trennt sauber: Eingabefelder sperren
// sich selbst, reine Ansichtsknöpfe bleiben unberührt.
//
// Die Sperre ist nur die sichtbare Hälfte. Die andere steht in den Seiten
// selbst: Ohne Premium läuft kein Setter, es wird kein Entwurf geschrieben und
// nichts gespeichert (siehe `beispiel`-Schalter in den Rechnerseiten).
//
// Kontext und Haken liegen getrennt von `VorschauProvider.tsx`, damit die
// Bauteildatei nur Bauteile ausgibt (react-refresh).

import { createContext, useContext } from "react";

export const EingabenGesperrtKontext = createContext(false);

/**
 * Sind die Eingabefelder gesperrt?
 *
 * Lesen die gemeinsamen Eingabe-Bausteine selbst (`Input`, `Switch`,
 * `SegmentedToggle`). Seiten mit eigenen Auswahlfeldern fragen hier nach.
 */
export function useEingabenGesperrt(): boolean {
  return useContext(EingabenGesperrtKontext);
}
