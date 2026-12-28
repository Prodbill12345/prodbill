/**
 * C-CATALOGUE-LIGNES — catalogue de départ, pré-remplissage, catégorie
 * estimée, gel. La catégorie ne change jamais les calculs.
 */

import { calculerDevis } from "@/lib/calculations";
import {
  CATALOGUE_DEPART,
  catalogueDepartData,
  categorieAnalyse,
  categorieEstimee,
  ligneDepuisCatalogue,
  type CatalogueEntree,
} from "@/lib/catalogue-lignes";
import { buildFactureSnapshot } from "@/lib/facture-snapshot";

const par = (libelle: string) => {
  const e = CATALOGUE_DEPART.find((x) => x.libelle === libelle);
  if (!e) throw new Error(`absent : ${libelle}`);
  return e;
};

describe("catalogue de départ (Feuille 1, décisions du 28/12)", () => {
  it("2 VOIX-OFF, 15 STUDIO, 17 MUSIQUE, sans doublon", () => {
    const n = (c: string) => CATALOGUE_DEPART.filter((e) => e.categorie === c).length;
    expect([n("VOIX_OFF"), n("STUDIO"), n("MUSIQUE")]).toEqual([2, 15, 17]);
    const cles = CATALOGUE_DEPART.map((e) => `${e.categorie}|${e.libelle}`);
    expect(new Set(cles).size).toBe(cles.length);
  });

  it("STUDIO : quantité 1 et prix ; VOIX-OFF et MUSIQUE : pas de prix", () => {
    for (const e of CATALOGUE_DEPART) {
      if (e.categorie === "STUDIO") expect(e.prixDefaut).toBeGreaterThan(0);
      else expect(e.prixDefaut ?? null).toBeNull();
    }
    expect(par("Casting et booking voix-off").prixDefaut).toBe(80);
    expect(par("Gestion de production").prixDefaut).toBe(200);
    expect(par("Studio Mixage 5.1 | forfait heure").prixDefaut).toBe(300);
  });

  it("« (hors cs) » = TECHNICIEN_HCS, jamais la case Exonéré de CS", () => {
    for (const l of [
      "Ingénieur Son 5.1 | forfait heure (hors cs)",
      "Ingénieur Son | forfait heure (hors cs)",
      "Réalisation | hors cs",
      "Ingénieur Musique | hors cs",
    ]) {
      expect(par(l).tag).toBe("TECHNICIEN_HCS");
    }
    expect(CATALOGUE_DEPART.every((e) => !e.horsCS)).toBe(true);
  });

  it("décision 1 : pas de charges artiste sur les entrées musique ambiguës", () => {
    for (const l of [
      "Musiciens",
      "Chanteur(se) soliste - cachet",
      "Choristes | Prestation + droits en intitulé",
      "Chanteur | Droits en intitulé",
      "Programmateur Synthé",
      "Droits Signature Sonore",
    ]) {
      expect(par(l).tag).toBe("MUSIQUE");
    }
  });

  it("décision 2 : Droits Musique hors marge (et donc hors frais) par défaut, seule entrée cochée", () => {
    expect(CATALOGUE_DEPART.filter((e) => e.horsMarge).map((e) => e.libelle)).toEqual(["Droits Musique"]);
  });

  it("décision 5 : libellés corrigés", () => {
    expect(par("Supplément Session Link Pro").prixDefaut).toBe(100);
    expect(CATALOGUE_DEPART.some((e) => / I /.test(e.libelle) || /Sousion/.test(e.libelle))).toBe(false);
  });

  it("données à créer : ordre par catégorie, défauts posés", () => {
    const d = catalogueDepartData("co1");
    expect(d).toHaveLength(34);
    expect(d.filter((e) => e.categorie === "STUDIO").map((e) => e.ordre)).toEqual([...Array(15).keys()]);
    expect(d.every((e) => e.companyId === "co1" && e.quantiteDefaut === 1)).toBe(true);
  });
});

describe("pré-remplissage d'une ligne", () => {
  const entree = (e: Partial<CatalogueEntree>): CatalogueEntree => ({
    id: "cat1",
    categorie: "STUDIO",
    libelle: "Studio Mixage | forfait heure",
    quantiteDefaut: 1,
    prixDefaut: 135,
    tag: "STUDIO",
    horsMarge: false,
    horsCS: false,
    ...e,
  });

  it("STUDIO : libellé, quantité, prix, TAG, lien catalogue", () => {
    expect(ligneDepuisCatalogue(entree({}), 0)).toEqual({
      categorie: "STUDIO",
      sousCategorie: "Studio Mixage | forfait heure",
      catalogueLigneId: "cat1",
      libelle: "Studio Mixage | forfait heure",
      quantite: 1,
      prixUnit: 135,
      tag: "STUDIO",
      horsMarge: false,
      horsCS: false,
    });
  });

  it("sans prix par défaut : le prix déjà saisi est gardé", () => {
    const l = ligneDepuisCatalogue(entree({ categorie: "MUSIQUE", prixDefaut: null, tag: "MUSIQUE", horsMarge: true }), 1500);
    expect(l.prixUnit).toBe(1500);
    expect(l.horsMarge).toBe(true);
  });
});

describe("catégorie estimée (décision 4)", () => {
  it("d'après le TAG", () => {
    expect(categorieEstimee("ARTISTE")).toBe("VOIX_OFF");
    expect(categorieEstimee("AGENT")).toBe("VOIX_OFF");
    expect(categorieEstimee("STUDIO")).toBe("STUDIO");
    expect(categorieEstimee("TECHNICIEN_HCS")).toBe("STUDIO");
    expect(categorieEstimee("MUSIQUE")).toBe("MUSIQUE");
    expect(categorieEstimee(null)).toBe("AUTRE");
  });
  it("catégorie réelle prioritaire, l'estimée est signalée", () => {
    expect(categorieAnalyse({ categorie: "MUSIQUE", tag: "STUDIO" })).toEqual({ categorie: "MUSIQUE", estimee: false });
    expect(categorieAnalyse({ categorie: null, tag: "ARTISTE" })).toEqual({ categorie: "VOIX_OFF", estimee: true });
  });
});

describe("calculs inchangés", () => {
  const taux = { tauxCsComedien: 0.57, tauxCsTech: 0.65, tauxFg: 0.05, tauxMarge: 0.15 };
  const base = [
    { tag: "ARTISTE" as const, quantite: 1, prixUnit: 900 },
    { tag: "TECHNICIEN_HCS" as const, quantite: 1, prixUnit: 90 },
    { tag: "STUDIO" as const, quantite: 1, prixUnit: 2360 },
  ];
  it("cas de validation du CLAUDE.md : 4 603,20 € HT, avec ou sans catégorie", () => {
    const sans = calculerDevis(base, taux);
    const avec = calculerDevis(
      base.map((l, i) => ({ ...l, categorie: ["VOIX_OFF", "STUDIO", "MUSIQUE"][i], sousCategorie: "x", catalogueLigneId: "c" })),
      taux
    );
    expect(sans.totalHt).toBeCloseTo(4603.2, 2);
    expect(avec).toEqual(sans);
  });
});

describe("gel à l'émission", () => {
  it("la catégorie est copiée sur la ligne figée ; récap : aucune", () => {
    const client = { name: "C", address: "", postalCode: "", city: "", siret: null, tvaIntra: null, email: null };
    const snap = buildFactureSnapshot({
      client,
      devis: {
        numero: "D26001",
        objet: "o",
        totalHt: 100,
        sections: [
          {
            id: "s",
            titre: "S",
            ordre: 0,
            lignes: [
              {
                id: "l",
                libelle: "Droits Musique",
                tag: "MUSIQUE",
                quantite: 1,
                prixUnit: 100,
                total: 100,
                tauxIndexation: 0,
                horsMarge: true,
                categorie: "MUSIQUE",
                sousCategorie: "Droits Musique",
                catalogueLigneId: "cat9",
              },
            ],
          },
        ],
      },
      recap: null,
      at: new Date(),
    });
    expect(snap.sections[0].lignes[0]).toMatchObject({
      categorie: "MUSIQUE",
      sousCategorie: "Droits Musique",
      catalogueLigneId: "cat9",
    });
    const recap = buildFactureSnapshot({
      client,
      devis: null,
      recap: [{ id: "d", numero: "D1", objet: "o", montantHt: 10 }] as never,
      at: new Date(),
    });
    expect(recap.sections[0].lignes[0].categorie).toBeNull();
  });
});
