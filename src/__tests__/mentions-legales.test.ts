/**
 * Tests C-MENTIONS-LEGALES-EMETTEUR : pied de page légal (raison sociale,
 * forme, capital, RCS), contrôles SIREN / RCS, gel à l'émission.
 */

import {
  CAPITAL_SOCIAL_ERROR,
  capitalSocialSaisie,
  normalizeCapitalSocial,
  normalizeRcsNumero,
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

describe("C-CAPITAL-FORMAT — normalizeCapitalSocial", () => {
  const ok = (raw: string) => {
    const r = normalizeCapitalSocial(raw);
    if (!r.ok) throw new Error(r.error);
    return r.value;
  };
  it("met en forme les saisies de Vanda", () => {
    expect(ok("8000")).toBe("8 000 €");
    expect(ok("8000 €")).toBe("8 000 €");
    expect(ok("2000 €")).toBe("2 000 €");
    expect(ok("8 000 €")).toBe("8 000 €"); // déjà propre : inchangé
  });
  it("accepte espaces insécables, points de milliers, euros, décimales", () => {
    expect(ok("8 000 €")).toBe("8 000 €");
    expect(ok("1.500.000")).toBe("1 500 000 €");
    expect(ok("10000 euros")).toBe("10 000 €");
    expect(ok("1000 EUR")).toBe("1 000 €");
    expect(ok("1000,5")).toBe("1 000,50 €");
    expect(ok("1000.00")).toBe("1 000 €");
    expect(ok("500")).toBe("500 €");
    expect(ok("007500")).toBe("7 500 €");
  });
  it("vide → null", () => {
    expect(normalizeCapitalSocial("")).toEqual({ ok: true, value: null });
    expect(normalizeCapitalSocial("  ")).toEqual({ ok: true, value: null });
    expect(normalizeCapitalSocial(null)).toEqual({ ok: true, value: null });
  });
  it("refuse ce qui n'est pas un montant en euros", () => {
    for (const bad of ["huit mille", "8000 $", "0", "-8000", "8000 € 50", "8,000,000"]) {
      expect(normalizeCapitalSocial(bad)).toEqual({ ok: false, error: CAPITAL_SOCIAL_ERROR });
    }
  });
  it("champ de saisie : sans le « € »", () => {
    expect(capitalSocialSaisie("8 000 €")).toBe("8 000");
    expect(capitalSocialSaisie("8000 €")).toBe("8000");
    expect(capitalSocialSaisie(null)).toBe("");
  });
});

describe("C-CAPITAL-FORMAT — normalizeRcsNumero", () => {
  it("espace le numéro", () => {
    expect(normalizeRcsNumero("B452008667")).toBe("B 452 008 667");
    expect(normalizeRcsNumero("b 452008667")).toBe("B 452 008 667");
    expect(normalizeRcsNumero("990519571")).toBe("990 519 571");
    expect(normalizeRcsNumero("B 452 008 667")).toBe("B 452 008 667");
    expect(normalizeRcsNumero("452.008.667")).toBe("452 008 667");
  });
  it("vide → null ; forme inattendue laissée telle quelle", () => {
    expect(normalizeRcsNumero("")).toBeNull();
    expect(normalizeRcsNumero(" 12345 ")).toBe("12345");
  });
  it("pied de page Caleson / NONNA après réenregistrement", () => {
    const pied = (raison: string, capital: string, rcs: string) =>
      formatMentionsLegales({
        raisonSociale: raison,
        formeJuridique: "SAS",
        capitalSocial: ok2(capital),
        rcs: formatRcs("PARIS", normalizeRcsNumero(rcs)),
      });
    const ok2 = (v: string) => {
      const r = normalizeCapitalSocial(v);
      return r.ok ? r.value : null;
    };
    expect(pied("CALE SON SAS", "8000 €", "B452008667")).toBe(
      "CALE SON SAS au capital de 8 000 € — RCS PARIS B 452 008 667"
    );
    expect(pied("NONNA", "2000 €", "990519571")).toBe(
      "NONNA SAS au capital de 2 000 € — RCS PARIS 990 519 571"
    );
  });
  it("une valeur figée n'est jamais reformatée", () => {
    expect(
      formatMentionsLegales({
        raisonSociale: "CALE SON SAS",
        formeJuridique: "SAS",
        capitalSocial: "8000 €",
        rcs: "RCS PARIS B452008667",
      })
    ).toBe("CALE SON SAS au capital de 8000 € — RCS PARIS B452008667");
  });
});
