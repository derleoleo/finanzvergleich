// src/components/vorschau/VorschauProvider.tsx
// Legt die Sperre um eine Rechnerseite. Erklärung: `VorschauKontext.ts`.

import type { ReactNode } from "react";
import { EingabenGesperrtKontext } from "@/components/vorschau/VorschauKontext";

export default function VorschauProvider({
  gesperrt,
  children,
}: {
  gesperrt: boolean;
  children: ReactNode;
}) {
  return (
    <EingabenGesperrtKontext.Provider value={gesperrt}>
      {children}
    </EingabenGesperrtKontext.Provider>
  );
}
