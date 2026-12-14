import { expect, test } from "@playwright/test";

/**
 * Die Vorschau der bezahlten Rechner – ohne Anmeldung.
 *
 * Der Befund, aus dem sie entstand: Wer kein Premium hatte, bekam auf diesen
 * fünf Adressen nichts zu sehen, was den Nutzen des Rechners belegt – ein
 * Gast landete sogar im Anmeldeformular, weil die Routen hinter
 * `ProtectedRoute` lagen. Genau das prüft dieser Test, und zwar ohne
 * Sitzung: Die Vorschau ist für den Zustand *vor* der Registrierung gebaut,
 * jede Prüfung mit Anmeldung ginge am Fall vorbei.
 */

const RECHNER = [
  { pfad: "/altersvorsorgedepot", ueberschrift: "Altersvorsorgedepot" },
  { pfad: "/net-policy", ueberschrift: "Netto- vs. Bruttopolice" },
  { pfad: "/withdrawal-plan", ueberschrift: "Entnahmeplan" },
  { pfad: "/pension-gap", ueberschrift: "Rentenlücke" },
  { pfad: "/best-advice", ueberschrift: "BestAdvice" },
];

test.describe("Vorschau der bezahlten Rechner", () => {
  for (const { pfad, ueberschrift } of RECHNER) {
    test(`${pfad} zeigt einem Gast den Rechner statt des Logins`, async ({ page }) => {
      await page.goto(pfad);

      // Der Kern: kein Umweg über die Anmeldung.
      await expect(page).not.toHaveURL(/\/login/);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(ueberschrift);

      // Und es steht dran, dass es ein Beispiel ist.
      await expect(
        page.getByText(`Beispielrechnung – ${ueberschrift}`),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: "Mit eigenen Zahlen rechnen" }),
      ).toHaveAttribute("href", "/pricing");
    });
  }

  test("die Eingaben sind gefüllt, aber nicht zu ändern", async ({ page }) => {
    await page.goto("/altersvorsorgedepot");

    const felder = page.locator("#pdf-content input[type=number]");
    await expect(felder.first()).toBeVisible();
    const anzahl = await felder.count();
    expect(anzahl, "die Vorschau zeigt gar keine Eingabefelder").toBeGreaterThan(5);

    // `readOnly` statt `disabled`: Das Feld bleibt im Tab-Ablauf und wird
    // vorgelesen – in einer Vorschau, die die Annahmen zeigen soll, ist das
    // der Unterschied zwischen lesbar und übersprungen.
    for (let i = 0; i < anzahl; i++) {
      const feld = felder.nth(i);
      expect(
        await feld.evaluate((el: HTMLInputElement) => el.readOnly || el.disabled),
        `Feld ${i} ist nicht gesperrt`,
      ).toBe(true);
    }

    // Auswahlfelder und Umschalter kennen kein `readOnly` – die sind gesperrt.
    for (const auswahl of await page.locator("#pdf-content select").all()) {
      await expect(auswahl).toBeDisabled();
    }
    for (const feld of await page.locator('#pdf-content [role="radio"]').all()) {
      await expect(feld).toBeDisabled();
    }

    // Tippen ändert nichts. Bewusst über die Tastatur statt mit `fill`:
    // `fill` wartet darauf, dass das Feld beschreibbar wird, und liefe in
    // einen Zeitüberlauf statt in eine klare Aussage.
    const beitrag = felder.first();
    const vorher = await beitrag.inputValue();
    expect(vorher, "das erste Feld ist leer – dann sagt der Test nichts").not.toBe("");
    await beitrag.focus();
    await page.keyboard.type("999");
    await expect(beitrag).toHaveValue(vorher);
  });

  test("die Zahlen kommen aus der Rechnung, nicht aus dem Text", async ({ page }) => {
    await page.goto("/altersvorsorgedepot");

    // Die Waage zeichnet beide Seiten mit echten Beträgen. Geprüft wird die
    // Form (ein Eurobetrag mit Tausenderpunkt), nicht der Betrag selbst: Den
    // bestimmt das Modell, und er darf sich mit ihm ändern.
    const waage = page.getByText("Auf Basis der gemachten Angaben").first();
    await expect(waage).toBeVisible();
    await expect(page.locator("#pdf-content")).toContainText(/\d{1,3}\.\d{3}\s?€/);
  });

  test("nichts wird gespeichert und nichts angeboten, was speichert", async ({ page }) => {
    await page.goto("/altersvorsorgedepot");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    // Weder „Speichern" noch „PDF" – ein Knopf, der nichts tun darf, ist ein
    // Versprechen, das die Seite nicht halten kann.
    await expect(page.getByRole("button", { name: "Speichern" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "PDF" })).toHaveCount(0);

    // Und der Entwurf des Nutzers bleibt unberührt: Das bloße Anschauen der
    // Vorschau darf nichts in den Browserspeicher schreiben.
    const abgelegt = await page.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith("fv_") || k.startsWith("wp_")),
    );
    expect(abgelegt, `Vorschau hat geschrieben: ${abgelegt.join(", ")}`).toEqual([]);
  });

  test("der Entnahmeplan legt beim Ansehen keine Werte im Browser ab", async ({ page }) => {
    // Eigener Fall, weil dieser Rechner seine Felder einzeln im Browser
    // ablegt (`wp_*`) statt als einen Entwurf. Ohne den Schalter in
    // `useLocalStorage` schriebe schon das Öffnen der Vorschau die
    // Beispielwerte über den Plan des Nutzers.
    await page.goto("/withdrawal-plan");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Entnahmeplan");
    const abgelegt = await page.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith("wp_")),
    );
    expect(abgelegt, `Vorschau hat geschrieben: ${abgelegt.join(", ")}`).toEqual([]);
  });
});
