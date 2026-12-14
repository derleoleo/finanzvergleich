import { describe, expect, it } from "vitest";
import { RECHNER } from "./rechner";
import { routes } from "./index";

/**
 * `rechner.ts` trägt die Adressen als Zeichenketten, weil die Datei auch beim
 * Bauen gelesen wird und ein Import von `routes` dort die halbe Anwendung
 * mitzöge. Der Preis dafür ist diese Prüfung: Eine umbenannte Route fiele
 * sonst erst auf, wenn ein Besucher auf der Landingpage im 404 landet.
 */
describe("Die Rechnerliste", () => {
  it("nennt nur Adressen, die es wirklich gibt", () => {
    const bekannt = Object.values(routes);
    for (const r of RECHNER) {
      if (r.pfad) expect(bekannt, `${r.name} → ${r.pfad}`).toContain(r.pfad);
    }
  });

  it("führt zu jedem bezahlten Rechner eine Adresse", () => {
    // Die Beispielrechnung ist der einzige Weg, auf dem ein Gast den Nutzen
    // eines bezahlten Rechners sieht. Ein neuer Eintrag ohne Adresse wäre
    // wieder eine Karte, die nirgendwohin führt.
    for (const r of RECHNER.filter((x) => !x.free)) {
      expect(r.pfad, `${r.name} hat keine Adresse`).toBeTruthy();
    }
  });

  it("lässt die kostenlosen Rechner ohne Adresse", () => {
    // Sie liegen hinter der Anmeldung und haben für einen Gast kein Ziel.
    // Was dort zu sehen ist, zeigt stattdessen /beispiel.
    for (const r of RECHNER.filter((x) => x.free)) {
      expect(r.pfad, `${r.name} verweist ins Leere`).toBeUndefined();
    }
  });
});
