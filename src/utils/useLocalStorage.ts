import { useEffect, useState } from "react";

/**
 * Zustand, der im Browser liegen bleibt.
 *
 * @param speichern Ob überhaupt gelesen und geschrieben wird. `false` macht
 *   daraus gewöhnlichen Zustand im Arbeitsspeicher – gebraucht für die
 *   Vorschau der bezahlten Rechner: Dort steht ein fester Beispielfall, und
 *   der darf die angefangene Rechnung des Nutzers weder lesen noch
 *   überschreiben. Ohne diesen Schalter schriebe allein das Anschauen der
 *   Vorschau die Beispielwerte in den Speicher des Browsers.
 */
export function useLocalStorage<T>(key: string, defaultValue: T, speichern = true) {
  const [value, setValue] = useState<T>(() => {
    if (!speichern) return defaultValue;
    try {
      const stored = localStorage.getItem(key);
      return stored ? (JSON.parse(stored) as T) : defaultValue;
    } catch {
      return defaultValue;
    }
  });

  useEffect(() => {
    if (!speichern) return;
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // localStorage voll oder blockiert (z.B. Private Mode) – Wert bleibt nur im State
    }
  }, [key, value, speichern]);

  return [value, setValue] as const;
}
