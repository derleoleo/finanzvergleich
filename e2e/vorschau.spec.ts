import { expect, test, type Page } from "@playwright/test";

/**
 * Die Vorschau der bezahlten Rechner – ohne Anmeldung.
 *
 * Der Befund, aus dem sie entstand: Wer kein Premium hatte, bekam auf diesen
 * fünf Adressen nichts zu sehen, was den Nutzen des Rechners belegt – ein
 * Gast landete sogar im Anmeldeformular, weil die Routen hinter
 * `ProtectedRoute` lagen. Genau das prüft dieser Test, und zwar ohne
 * Sitzung: Die Vorschau ist für den Zustand *vor* der Registrierung gebaut,
 * jede Prüfung mit Anmeldung ginge am Fall vorbei.
 *
 * Die Prüfungen laufen über alle fünf Rechner, nicht nur über einen. Die
 * Sperre sitzt zwar in gemeinsamen Bausteinen, aber jede Seite entscheidet
 * selbst, was sie anbietet – und ein vergessener Knopf fällt nur dort auf,
 * wo er steht.
 */

const RECHNER = [
  { pfad: "/altersvorsorgedepot", ueberschrift: "Altersvorsorgedepot" },
  { pfad: "/net-policy", ueberschrift: "Netto- vs. Bruttopolice" },
  { pfad: "/withdrawal-plan", ueberschrift: "Entnahmeplan" },
  { pfad: "/pension-gap", ueberschrift: "Rentenlücke" },
  { pfad: "/best-advice", ueberschrift: "BestAdvice" },
];

/** Was die Vorschau im Browser abgelegt hat. Erwartet wird: nichts. */
function abgelegteSchluessel(page: Page) {
  return page.evaluate(() =>
    Object.keys(localStorage).filter((k) => k.startsWith("fv_") || k.startsWith("wp_")),
  );
}

test.describe("Vorschau der bezahlten Rechner", () => {
  for (const { pfad, ueberschrift } of RECHNER) {
    test(`${pfad} zeigt einem Gast den Rechner statt des Logins`, async ({ page }) => {
      await page.goto(pfad);

      // Der Kern: kein Umweg über die Anmeldung.
      await expect(page).not.toHaveURL(/\/login/);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(ueberschrift);

      // Und es steht dran, dass es ein Beispiel ist.
      await expect(page.getByText(`Beispielrechnung – ${ueberschrift}`)).toBeVisible();
      await expect(
        page.getByRole("link", { name: "Mit eigenen Zahlen rechnen" }),
      ).toHaveAttribute("href", "/pricing");
    });

    test(`${pfad} zeigt gefüllte Felder, die sich nicht ändern lassen`, async ({ page }) => {
      await page.goto(pfad);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

      const felder = page.locator("input[type=number]");
      const anzahl = await felder.count();
      expect(anzahl, "die Vorschau zeigt gar keine Zahlenfelder").toBeGreaterThan(2);

      // `readOnly` statt `disabled`: Das Feld bleibt im Tab-Ablauf und wird
      // vorgelesen – in einer Vorschau, die die Annahmen zeigen soll, ist das
      // der Unterschied zwischen lesbar und übersprungen. Wo `readOnly` nichts
      // bewirkt (Auswahlfelder, Schalter, Umschalter), gilt `disabled`.
      for (let i = 0; i < anzahl; i++) {
        expect(
          await felder.nth(i).evaluate((el: HTMLInputElement) => el.readOnly || el.disabled),
          `Zahlenfeld ${i} auf ${pfad} ist nicht gesperrt`,
        ).toBe(true);
      }
      for (const text of await page.locator("input[type=text]").all()) {
        expect(
          await text.evaluate((el: HTMLInputElement) => el.readOnly || el.disabled),
          `Textfeld auf ${pfad} ist nicht gesperrt`,
        ).toBe(true);
      }
      for (const auswahl of await page.locator("select").all()) {
        await expect(auswahl).toBeDisabled();
      }
      for (const schalter of await page.locator('input[type=checkbox]').all()) {
        await expect(schalter).toBeDisabled();
      }
      for (const feld of await page.locator('[role="radio"]').all()) {
        await expect(feld).toBeDisabled();
      }

      // Tippen ändert nichts. Bewusst über die Tastatur statt mit `fill`:
      // `fill` wartet darauf, dass das Feld beschreibbar wird, und liefe in
      // einen Zeitüberlauf statt in eine klare Aussage.
      const erstes = felder.first();
      const vorher = await erstes.inputValue();
      expect(vorher, `das erste Feld auf ${pfad} ist leer – dann sagt der Test nichts`).not.toBe("");
      await erstes.focus();
      await page.keyboard.type("999");
      await expect(erstes).toHaveValue(vorher);
    });

    test(`${pfad} speichert nichts und bietet nichts an, was speichert`, async ({ page }) => {
      await page.goto(pfad);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

      // Weder „Speichern" noch „PDF" noch „berechnen" – ein Knopf, der nichts
      // tun darf, ist ein Versprechen, das die Seite nicht halten kann.
      await expect(page.getByRole("button", { name: /Speichern|Aktualisieren/ })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /PDF/ })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /berechnen/i })).toHaveCount(0);

      // Und der Entwurf des Nutzers bleibt unberührt: Das bloße Anschauen der
      // Vorschau darf nichts in den Browserspeicher schreiben. Beim
      // Entnahmeplan zählt das doppelt – er legt seine Felder einzeln ab
      // (`wp_*`) statt als einen Entwurf.
      const abgelegt = await abgelegteSchluessel(page);
      expect(abgelegt, `${pfad} hat geschrieben: ${abgelegt.join(", ")}`).toEqual([]);
    });
  }

  test("die Zahlen kommen aus der Rechnung, nicht aus dem Text", async ({ page }) => {
    await page.goto("/altersvorsorgedepot");

    // Die Waage zeichnet beide Seiten mit echten Beträgen und formuliert
    // neutral. Geprüft wird die Form (ein Eurobetrag mit Tausenderpunkt),
    // nicht der Betrag selbst: Den bestimmt das Modell, und er darf sich mit
    // ihm ändern.
    await expect(page.getByText("Auf Basis der gemachten Angaben").first()).toBeVisible();
    await expect(page.locator("#pdf-content")).toContainText(/\d{1,3}\.\d{3}\s?€/);
  });

  test("die Landingpage führt zu jeder Beispielrechnung", async ({ page }) => {
    // Ohne diese Verweise wäre die Vorschau nur über eine getippte Adresse
    // erreichbar gewesen – gebaut, aber für niemanden auffindbar.
    // Ohne die Nettopolice: Sie steht nicht auf der Landingpage, weil dort
    // von „sechs Rechnern" die Rede ist und sie der siebte wäre. Ihr Weg
    // führt über die Funktionsseite (nächster Fall).
    for (const { pfad, ueberschrift } of RECHNER.filter((r) => r.pfad !== "/net-policy")) {
      await page.goto("/");
      const karte = page.locator("#rechner").getByText(ueberschrift, { exact: true }).first();
      await karte.scrollIntoViewIfNeeded();
      await karte
        .locator("xpath=ancestor::div[contains(@class,'rounded-xl')][1]")
        .getByRole("link", { name: "Beispielrechnung ansehen" })
        .click();
      await expect(page).toHaveURL(new RegExp(`${pfad}$`));
      await expect(page.getByText(`Beispielrechnung – ${ueberschrift}`)).toBeVisible();
    }
  });

  test("die Funktionsseite führt zu allen fünf, auch zur Nettopolice", async ({ page }) => {
    // Statische Seite neben der Anwendung: echte `<a href>`, kein Router-Link.
    // Und der einzige Weg zur Nettopolice, die in der Anwendung erst nach dem
    // Einschalten der Honorarberatung erscheint – was Premium voraussetzt.
    for (const pfad of [
      "/best-advice",
      "/pension-gap",
      "/altersvorsorgedepot",
      "/withdrawal-plan",
      "/net-policy",
    ]) {
      await page.goto("/was-die-rechner-koennen");
      await page.locator(`a[href="${pfad}"]`).first().click();
      await expect(page).toHaveURL(new RegExp(`${pfad}$`));
      await expect(page.getByText(/^Beispielrechnung – /)).toBeVisible();
    }
  });

  test("die Ansicht lässt sich weiter bedienen, obwohl die Eingaben stehen", async ({ page }) => {
    // Gesperrt sind die Eingaben, nicht die Seite. Ein Abschnitt, der sich
    // nicht mehr aufklappen lässt, machte aus der Vorschau ein Standbild –
    // deshalb sperrt ein Kontext die Eingabefelder und kein Fieldset die
    // ganze Seite.
    await page.goto("/altersvorsorgedepot");
    const abschnitt = page.getByRole("button", { name: /Auszahlphase/ }).first();
    await expect(abschnitt).toBeEnabled();
    const vorher = await abschnitt.getAttribute("aria-expanded");
    await abschnitt.click();
    await expect(abschnitt).not.toHaveAttribute("aria-expanded", vorher ?? "");
  });
});
