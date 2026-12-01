/**
 * Tests C-DATES-GARDE-FOU.
 *
 * Cas réels : D26432 / D26433 (Caleson), séance stockée « 72026-07-07 » →
 * relue en Invalid Date → RangeError à l'ouverture de « Modifier le devis ».
 */

import { z } from "zod";
import {
  isSaisieDateString,
  saisieDateMessage,
  saisieInputBounds,
  saisieYearBounds,
  toDateInputValue,
} from "../lib/date-saisie";
import { requiredSaisieDate, saisieDate } from "../lib/zod-helpers";

const NOW = new Date("2026-12-01T10:00:00.000Z");

describe("bornes de saisie", () => {
  test("année en cours − 5 ; + 10", () => {
    expect(saisieYearBounds(NOW)).toEqual({ min: 2021, max: 2036 });
    expect(saisieInputBounds(NOW)).toEqual({ min: "2021-01-01", max: "2036-12-31" });
    expect(saisieDateMessage(NOW)).toBe(
      "Date invalide : l'année doit être comprise entre 2021 et 2036."
    );
  });
});

describe("isSaisieDateString", () => {
  test.each(["2026-07-07", "2021-01-01", "2036-12-31", "2028-02-29"])("%s → valide", (s) =>
    expect(isSaisieDateString(s, NOW)).toBe(true)
  );
  test.each([
    "72026-07-07", // D26432 / D26433
    "42027-07-14", // D26018
    "+072026-07-07",
    "2020-12-31",
    "2037-01-01",
    "2026-02-30",
    "2027-02-29",
    "2026-13-01",
    "07/07/2026",
    "",
  ])("%s → invalide", (s) => expect(isSaisieDateString(s, NOW)).toBe(false));
});

describe("toDateInputValue (lecture tolérante)", () => {
  test("date valide → YYYY-MM-DD", () => {
    expect(toDateInputValue(new Date("2026-07-07T00:00:00.000Z"))).toBe("2026-07-07");
  });
  test("Invalid Date (année 72026 relue par Prisma) → vide, sans exception", () => {
    expect(toDateInputValue(new Date("72026-07-07T00:00:00Z"))).toBe("");
    expect(toDateInputValue(new Date("Invalid Date"))).toBe("");
  });
  test("absente → vide", () => {
    expect(toDateInputValue(null)).toBe("");
    expect(toDateInputValue(undefined)).toBe("");
  });
});

describe("schémas zod (devis, factures, paiements)", () => {
  // Les schémas lisent l'horloge réelle : bornes de l'année en cours.
  const { min, max } = saisieYearBounds();

  const Schema = z.object({ dateSeance: saisieDate });

  test("séance 72026-07-07 → refusée avec message lisible", () => {
    const r = Schema.safeParse({ dateSeance: "72026-07-07" });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0].path).toEqual(["dateSeance"]);
      expect(r.error.issues[0].message).toBe(saisieDateMessage());
    }
  });
  test("vide, null, absent → acceptés (date optionnelle)", () => {
    expect(Schema.safeParse({ dateSeance: "" }).success).toBe(true);
    expect(Schema.safeParse({ dateSeance: null }).success).toBe(true);
    expect(Schema.safeParse({}).success).toBe(true);
  });
  test("date dans les bornes → acceptée", () => {
    expect(Schema.safeParse({ dateSeance: `${min}-07-07` }).success).toBe(true);
    expect(Schema.safeParse({ dateSeance: `${max}-07-07` }).success).toBe(true);
    expect(Schema.safeParse({ dateSeance: `${max + 1}-07-07` }).success).toBe(false);
  });
  test("date de paiement obligatoire : vide ou hors bornes → refusée", () => {
    expect(requiredSaisieDate.safeParse("").success).toBe(false);
    expect(requiredSaisieDate.safeParse(`${min - 1}-05-02`).success).toBe(false);
    expect(requiredSaisieDate.safeParse(`${min}-05-02`).success).toBe(true);
  });
});
