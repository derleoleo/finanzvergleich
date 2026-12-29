# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev        # Start Vite dev server with HMR
npm run build      # TypeScript type check + Vite production build
npm run lint       # ESLint (flat config v9+)
npm run test       # Vitest (unit tests for the calculation engine)
npm run test:watch # Vitest in watch mode
npm run typecheck:api  # TypeScript check for the Vercel functions in api/
npm run test:e2e   # Playwright smoke tests (public pages, uses installed Chrome)
npm run preview    # Preview production build locally
npm run seo:kopfzeilen  # Title/Description/H1/alt/Dubletten im gebauten dist/ (braucht vorher `npm run build`; `--nur-lange` zeigt nur Mängel)
```

CI (`.github/workflows/ci.yml`) runs lint + unit tests + `npm run typecheck:api` (Vercel functions, `tsconfig.api.json`) + build + Playwright smoke tests (`npm run test:e2e`, folder `e2e/`, runs against `npm run preview`, no login required) on pushes to main and PRs.

## Architecture

React 19 SPA for comparing German life insurance (LV/Lebensversicherung) vs. direct fund investment (Depot) strategies. All calculations run client-side.

**Stack:** React 19 + TypeScript 5.9, Vite 7, Tailwind CSS 4, React Router 7, Recharts, Shadcn-style UI components, Lucide icons, Supabase (Auth + Postgres), Sentry, Stripe/Resend via Vercel functions in `api/`.

**Path alias:** `@/` maps to `src/`.

## Key Structural Patterns

**Routing** (`src/App.tsx`, `src/utils/index.ts`): Centralized `routes` object + `createPageUrl()` helper for type-safe navigation. Protected pages are wrapped in `PageShell` (`ProtectedRoute` → `ConsentGate` → `Layout`); paid features additionally in `PaidRoute`. A Sentry `ErrorBoundary` wraps the routes.

**Data layer** (`src/entities/`): Entities are thin static-class wrappers over the Supabase client (`src/lib/supabase.ts`) with `list(sort?)`, `get()`, `create()`, `update()`, `delete()`:
- `Calculation.ts` → table `calculations` (Fonds-Sparvertrag)
- `SinglePaymentCalculation.ts` → `single_payment_calculations` (Einmalanlage)
- `BestAdviceCalculation.ts` → `best_advice_calculations` (BestAdvice)
- `PensionGapCalculation.ts` → `pension_gap_calculations` (Rentenlücke)
- `AvdCalculation.ts` → `avd_calculations` (Altersvorsorgedepot; Eingaben als `form`, Kennzahlen als `results`)
- `NetPolicyCalculation.ts` → `net_policy_calculations` (Netto-/Bruttopolice, gleicher Aufbau)
- `WithdrawalPlanEntry.ts` → `withdrawal_plans` (Entnahmeplan, gleicher Aufbau)
- `UserProfile.ts`, `Consent.ts` → Supabase

localStorage is only used for drafts (`fv_*_draft_v1`), `UserDefaults.ts` (`fv_user_defaults_v1`) and the one-time migration flag (`src/utils/migrateLocalData.ts`).

**Calculator state** (`src/pages/Calculator.tsx`): Controlled form with `formData` state and a single `updateFormData(field, value)` handler. Auto-saves drafts with 250ms debounce. `?resume=1` URL param loads the last draft.

**Calculation engine** (`src/lib/finance/`): The single source of truth for the month-by-month simulation. Do NOT reimplement simulation loops in pages — use the engine:
- `simulation.ts`: `simulateLv()` / `simulateDepot()` (savings plan and single payment via `monthly_contribution` / `initial_capital`, optional `dynamik_percent` = yearly contribution increase without Nachzillmerung), `weightedFundCosts()` (multi-fund weighted TER/AA), `splitLvEffectiveCosts()`
- `series.ts`: `buildYearlySeries()` (chart data), `buildComparisonResults()` (persisted results shape; pass `riyInputs` to get `li_riy_percent`/`depot_riy_percent`), `buildGuaranteedSeries()` (BestAdvice interpolation)
- `riy.ts`: `effectiveAnnualReturn()` (IRR via bisection) and `reductionInYield()` — Effektivkosten in pp p.a. (PRIIPs-style)
- Chart extras (ResultsChart, SinglePaymentDetail): "Real" toggle deflates by `inflation_percent` from UserDefaults; "Szenarien" toggle draws ±2pp return bands (display-only, no engine change)
- `NetPolicyCalculator` (`/net-policy`, paid): Netto- vs. Bruttopolice for Honorarberatung; only visible when `honorarberatung_enabled` is set in UserDefaults; unsaved work stays in localStorage (`fv_netpolicy_draft_v1`), saving writes to `net_policy_calculations` and the calculator reloads it via `?id=`
- **Altersvorsorgedepot** (`src/lib/finance/avd/`, page `/altersvorsorgedepot`, paid): separate engine for the state-subsidised AVD (Altersvorsorgereformgesetz, BGBl. 2026 I Nr. 156; Förderregeln from Beitragsjahr 2027). `config.ts` = normfixed constants with their Norm (`GESETZ`), yearly Basiszins lookup, Ertragsanteil table, and `RechtsFlags` for the three points not yet settled by the BMF-Anwendungsschreiben. `tarif.ts` = ESt-Tarif 2026 (§ 32a). `zulagen.ts` = Zulagen + Günstigerprüfung + the old Riester rules (Sockelbetrag, anteilige Kürzung) for the switch comparison. `simulation.ts` = Ansparphase with gefördertes/ungefördertes capital kept **strictly separate** (otherwise the Auszahlbesteuerung cannot be modelled), delayed Zulagen-Zufluss, Auszahlphase, and the free-depot comparison **including Vorabpauschale** (the general engine deliberately omits it). Both sides of that comparison are after tax: `endkapitalNachSteuer` vs. `depot.endkapitalNetto`. Spec and all test targets live in `files/*.md` (not versioned)
- Key rules: LV acquisition costs zillmered over max 60 months (upfront deduction for single payments); in percent mode (`lv_cost_type: "percent"`) the effective costs are subtracted from the return (PRIIPs-style reduction in yield) and are **not** split into acquisition/admin — `costs.admin` then carries the whole contract load and `costs.acquisition` stays 0. Do not reintroduce a split in the UI: the input does not contain one (Audit C05)
- Tax helpers in `src/components/shared/TaxCalculations.ts`: LV gets the Halbeinkünfte rule (42.5% of gains × personal rate) if contract ≥ 12 years and payout age ≥ 62, otherwise 25% Abgeltungsteuer on 85% of gains (15% Teilfreistellung for fund-linked policies); Depot pays Abgeltungsteuer with configurable Teilfreistellung. SolZ (default on — always due on capital gains) and Kirchensteuer apply to both LV and Depot tax (`DepotTaxOptions`/`LifeInsuranceTaxOptions`, defaults from `UserDefaults` via `depotTaxOptionsFromDefaults()`/`lvTaxOptionsFromDefaults()`). Deliberate simplifications: no Vorabpauschale, no Sparerpauschbetrag (may already be used elsewhere by the client).
- Unit tests (`*.test.ts` next to the modules) include golden parity tests; run `npm test` after touching the engine or tax logic.

**Brand:** "Vorsorgewaage" (formerly RentenCheck), canonical domain `www.vorsorgewaage.de`; vorsorgewaage.app and rentencheck.app redirect there (Vercel domain settings). Logo/mark: `src/components/BrandLogo.tsx` (`MARKE`, `BrandMark`), mirrored in `public/favicon.svg` and `public/apple-touch-icon.svg`. Mail sender: `info@contact.vorsorgewaage.de` (Resend). Result comparisons (LV vs. Depot, AVD, Netto-/Bruttopolice, BestAdvice) use the **Vorsorgewaage** scale `src/components/results/Vorsorgewaage.tsx` (tilt + neutral sentence logic in `src/utils/waage.ts`) instead of verdicts like "X ist besser" — keep result wording neutral ("Auf Basis der gemachten Angaben wird mit X … mehr Endkapital erwartet").

**Reproducibility:** Saved calculations carry a stamp (`src/lib/finance/modell.ts`): `modell_version`, `bewertet_am`, `rechtsstand`, `alter_bei_auszahlung`, stored inside `results` next to `tax_settings`. **Any change that shifts results must bump `MODELL_VERSION` and add a line to `MODELL_HISTORIE`** — detail pages then show `ModellHinweis` ("older model") instead of silently mixing stored tiles with freshly drawn charts. Charts pass `alter_heute` so the age does not drift with the calendar year.

**Prices & billing:** The operator is a Kleinunternehmer (§ 19 UStG) — prices are end prices, no VAT is charged or shown. `src/utils/preise.ts` is the single source for displayed prices (Pricing + Landing); amounts must match the Stripe prices. `api/create-checkout-session.ts` only accepts the Premium price IDs (allowlist) and collects business name + billing address (invoice requirements § 14 Abs. 4 UStG). `api/stripe-webhook.ts` maps unknown price IDs to `free`, never to a paid plan. Changing legal texts that users must accept → bump `LEGAL_DOC_VERSION` in `src/utils/legalVersion.ts` (triggers re-consent).

**Function region:** `vercel.json` pins `"regions": ["fra1"]`. Without it Vercel runs Serverless Functions in `iad1` (Washington) while only the CDN edge sits in Frankfurt — the functions in `api/` process personal data (`delete-account`, `stripe-webhook`, `send-feedback`, `referral`), and `src/pages/Compliance.tsx` states "EU (Frankfurt)" for Vercel. Do not remove the key, and do not add a second region: the Supabase database sits in Frankfurt too. Verify after deploying with the second segment of the `x-vercel-id` response header.

**UI components** (`src/components/ui/`): Shadcn-style components (Button, Card, Input, Select, Table, etc.) — extend these rather than creating new primitives.

**Language:** Comments and UI strings are in German (domain-specific financial terminology).
