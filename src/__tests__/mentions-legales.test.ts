/**
 * Tests C-MENTIONS-LEGALES-EMETTEUR : pied de page légal (raison sociale,
 * forme, capital, RCS), contrôles SIREN / RCS, gel à l'émission.
 */

import {
  formatMentionsLegales,
  formatRcs,
  luhnOk,
  mentionsEmetteurFromCompany,
  mentionsLegalesFacture,
  rcsNumeroError,
  sirenError,
} from "../lib/mentions-legales";

const CALESON = {
  raisonSociale: "CALE SON",
  formeJuridique: "SAS",
  capitalSocial: "8 000 €",
  rcsVille: "Paris",
  rcsNumero: "B 452 008 667",
  siren: "452008667",
  siret: "45200866700027",
};

describe("formatMentionsLegales", () => {
  test("Caleson (valeurs de l'ancien outil)", () => {
    expect(
      formatMentionsLegales({ ...CALESON, rcs: formatRcs(CALESON.rcsVille, CALESON.rcsNumero) })
    ).toBe("CALE SON SAS au capital de 8 000 € — RCS Paris B 452 008 667");
  });
  test("raison sociale saisie avec la forme (« CALE SON SAS ») → pas de doublon", () => {
    expect(
      formatMentionsLegales({ raisonSociale: "CALE SON SAS", formeJuridique: "SAS", capitalSocial: "8 000 €", rcs: "RCS Paris B 452 008 667" })
    ).toBe("CALE SON SAS au capital de 8 000 € — RCS Paris B 452 008 667");
    expect(
      formatMentionsLegales({ raisonSociale: "NONNA SAS", formeJuridique: "SAS", capitalSocial: "2 000 €", rcs: "RCS Paris 990 519 571" })
    ).toBe("NONNA SAS au capital de 2 000 € — RCS Paris 990 519 571");
  });
  test("partiel : sans capital ni RCS", () => {
    expect(formatMentionsLegales({ raisonSociale: "NONNA", formeJuridique: "SAS", capitalSocial: "", rcs: null })).toBe("NONNA SAS");
  });
  test("sans raison sociale → null (ancien pied de page)", () => {
    expect(formatMentionsLegales({ raisonSociale: " ", formeJuridique: "SAS", capitalSocial: "8 000 €", rcs: "RCS Paris" })).toBeNull();
  });
});

describe("contrôles", () => {
  test("Luhn", () => {
    expect(luhnOk("452008667")).toBe(true);
    expect(luhnOk("990519571")).toBe(true);
    expect(luhnOk("452008668")).toBe(false);
  });
  test("SIREN : vide OK, faux refusé, incohérent avec le SIRET refusé", () => {
    expect(sirenError("", CALESON.siret)).toBeNull();
    expect(sirenError("452 008 667", CALESON.siret)).toBeNull();
    expect(sirenError("452008668", CALESON.siret)).toMatch(/SIREN invalide/);
    expect(sirenError("990519571", CALESON.siret)).toBe("Le SIREN ne correspond pas au SIRET (attendu : 452008667).");
  });
  test("RCS : doit reprendre le SIREN", () => {
    expect(rcsNumeroError("B 452 008 667", "452008667")).toBeNull();
    expect(rcsNumeroError("B 452 008 666", "452008667")).toBe("Le n° RCS doit reprendre le SIREN (452008667).");
    expect(rcsNumeroError("", "452008667")).toBeNull();
  });
});

describe("gel émetteur", () => {
  test("valeurs figées depuis les Paramètres (SIREN déduit du SIRET si vide)", () => {
    expect(mentionsEmetteurFromCompany({ ...CALESON, siren: null })).toEqual({
      raisonSocialeEmetteur: "CALE SON",
      formeJuridiqueEmetteur: "SAS",
      capitalSocialEmetteur: "8 000 €",
      rcsEmetteur: "RCS Paris B 452 008 667",
      sirenEmetteur: "452008667",
    });
  });
  const vide = { raisonSocialeEmetteur: null, formeJuridiqueEmetteur: null, capitalSocialEmetteur: null, rcsEmetteur: null };
  test("facture émise avant le ticket → null (pied de page d'origine), même si la société est renseignée", () => {
    expect(mentionsLegalesFacture({ emiseAt: new Date("2026-11-03"), ...vide }, CALESON)).toBeNull();
  });
  test("facture émise après → valeurs figées", () => {
    expect(
      mentionsLegalesFacture(
        { emiseAt: new Date(), ...mentionsEmetteurFromCompany(CALESON) },
        { ...CALESON, capitalSocial: "50 000 €" } // changement ultérieur sans effet
      )
    ).toBe("CALE SON SAS au capital de 8 000 € — RCS Paris B 452 008 667");
  });
  test("brouillon → Paramètres en direct", () => {
    expect(mentionsLegalesFacture({ emiseAt: null, ...vide }, CALESON)).toBe(
      "CALE SON SAS au capital de 8 000 € — RCS Paris B 452 008 667"
    );
  });
});
