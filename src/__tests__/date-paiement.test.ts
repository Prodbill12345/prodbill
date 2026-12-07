/**
 * Tests C-DATE-PAIEMENT : date réelle du paiement, ni future ni antérieure
 * à l'émission.
 */

import { datePaiementError, parisYmd } from "../lib/date-paiement";

const NOW = new Date("2026-12-07T10:00:00.000Z");
const EMISSION = new Date("2026-11-03T15:20:00.000Z");

describe("parisYmd", () => {
  test("jour calendaire à Paris (23h30 UTC = lendemain à Paris)", () => {
    expect(parisYmd(new Date("2026-12-07T23:30:00.000Z"))).toBe("2026-12-08");
    expect(parisYmd(new Date("2026-07-01T00:00:00.000Z"))).toBe("2026-07-01");
  });
});

describe("datePaiementError", () => {
  test("aujourd'hui, jour d'émission, entre les deux → OK", () => {
    expect(datePaiementError("2026-12-07", EMISSION, NOW)).toBeNull();
    expect(datePaiementError("2026-11-03", EMISSION, NOW)).toBeNull();
    expect(datePaiementError("2026-11-20", EMISSION, NOW)).toBeNull();
  });
  test("futur → refusé", () => {
    expect(datePaiementError("2026-12-08", EMISSION, NOW)).toBe(
      "La date de paiement ne peut pas être dans le futur."
    );
  });
  test("avant l'émission → refusé, date d'émission dans le message", () => {
    expect(datePaiementError("2026-11-02", EMISSION, NOW)).toBe(
      "La date de paiement ne peut pas être antérieure à la date d'émission de la facture (03/11/2026)."
    );
  });
  test("date aberrante ou mal formée → message C-DATES-GARDE-FOU", () => {
    expect(datePaiementError("72026-07-07", EMISSION, NOW)).toMatch(/^Date invalide/);
    expect(datePaiementError("07/12/2026", EMISSION, NOW)).toMatch(/^Date invalide/);
  });
  test("sans date d'émission → seul le futur est contrôlé", () => {
    expect(datePaiementError("2025-01-10", null, NOW)).toBeNull();
  });
});
