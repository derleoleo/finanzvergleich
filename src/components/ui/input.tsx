import React from "react";
import { useEingabenGesperrt } from "@/components/vorschau/VorschauKontext";

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  /*
   * In der Vorschau eines bezahlten Rechners steht hier ein Beispielwert, der
   * sich nicht ändern lässt.
   *
   * `readOnly` und nicht `disabled`: Ein gesperrtes Feld bleibt so im
   * Tab-Ablauf, Screenreader lesen seinen Wert vor und nennen es
   * „schreibgeschützt", und der Text behält vollen Kontrast. Ein `disabled`
   * Feld wird dagegen übersprungen — in einer Vorschau, deren ganzer Zweck das
   * Vorlesen der Annahmen ist, wäre das verkehrt. Wo `readOnly` nichts
   * bewirkt (Schalter, Umschalter, Auswahlfelder), wird `disabled` gesetzt;
   * siehe `VorschauKontext`.
   *
   * Eine ausdrückliche Angabe an der Aufrufstelle hat Vorrang — die Rechner
   * sperren einzelne Felder auch aus fachlichen Gründen.
   */
  const gesperrt = useEingabenGesperrt();
  const readOnly = props.readOnly ?? (gesperrt || undefined);

  return (
    <input
      {...props}
      readOnly={readOnly}
      // `min-w-0` trotz `w-full`: Ein Eingabefeld bringt eine eigene
      // Wunschbreite mit (rund 170 px), und die gilt als Mindestbreite seines
      // Raster- oder Flex-Feldes. In einem zweispaltigen Raster auf 320 px
      // reichte das, um die ganze Karte aufzudrücken.
      // Die graue Fuellung nur, wenn die Vorschau sperrt: `:read-only` trifft
      // in CSS auch jedes Feld, das aus fachlichen Gruenden gesperrt ist, und
      // das soll aussehen wie bisher.
      className={`border rounded-md px-3 py-2 text-sm w-full min-w-0 ${
        gesperrt && props.readOnly === undefined && !props.disabled
          ? "bg-slate-100 cursor-default"
          : ""
      } ${props.className ?? ""}`}
    />
  );
}
