/**
 * IMMUABILITE-FACTURE commit 2 — verrou métier d'un devis
 * (plan ~/Desktop/prodbill-commit2-verrou-plan.md, décisions du 28/12).
 */

import {
  devisVerrou,
  devisVerrouBandeau,
  ordreSectionsModifie,
  modificationsSignalees,
  sectionsContenuModifie,
  type DevisComparable,
  type PieceVerrou,
  type SectionEntrante,
} from "@/lib/devis-verrou";
import { clientAvantApres, clientBandeauFactures } from "@/lib/client-audit";

const piece = (p: Partial<PieceVerrou>): PieceVerrou => ({
  numero: "F26200",
  type: "SOLDE",
  statut: "EMISE",
  emiseAt: new Date("2026-12-28"),
  snapshotSource: "EMISSION",
  ...p,
});
const brouillon = piece({ numero: null, statut: "BROUILLON", emiseAt: null, snapshotSource: null });

describe("devisVerrou — niveaux", () => {
  it("LIBRE sans aucune pièce : tout est modifiable", () => {
    const v = devisVerrou([]);
    expect(v).toMatchObject({
      niveau: "LIBRE",
      clientModifiable: true,
      montantsVerrouilles: false,
      objetVerrouille: false,
      ordreSectionsVerrouille: false,
    });
    expect(devisVerrouBandeau(v)).toBeNull();
  });

  it("brouillon seul : montants libres, client refusé (décision 2)", () => {
    const v = devisVerrou([brouillon]);
    expect(v.niveau).toBe("LIBRE");
    expect(v.montantsVerrouilles).toBe(false);
    expect(v.clientModifiable).toBe(false);
  });

  it("acompte figé : montants modifiables avec bandeau, client verrouillé", () => {
    const v = devisVerrou([piece({ numero: "F26201", type: "ACOMPTE" })]);
    expect(v.niveau).toBe("ACOMPTE");
    expect(v.montantsVerrouilles).toBe(false);
    expect(v.clientModifiable).toBe(false);
    expect(devisVerrouBandeau(v)).toContain("F26201");
    expect(devisVerrouBandeau(v)).toContain("solde absorbera");
  });

  it("solde figé : COMPLET (montants), objet et ordre libres", () => {
    const v = devisVerrou([piece({ type: "ACOMPTE", numero: "F26201" }), piece({ numero: "F26202" })]);
    expect(v.niveau).toBe("COMPLET");
    expect(v.pieces).toEqual(["F26202"]);
    expect(v.signale).toEqual({ montants: true, objet: false, ordreSections: false });
    expect(v.montantsVerrouilles).toBe(false); // variante « avertir »
    expect(devisVerrouBandeau(v)).toBe(
      "Facture F26202 déjà émise : son PDF ne changera pas, mais ce devis ne correspondra plus à ce qui a été facturé."
    );
  });

  it("facture émise non figée : HISTORIQUE (tout ce qu'elle relit)", () => {
    const v = devisVerrou([piece({ numero: "F26122", snapshotSource: null })]);
    expect(v.niveau).toBe("HISTORIQUE");
    expect(v.signale).toEqual({ montants: true, objet: true, ordreSections: true });
    expect(v).toMatchObject({ montantsVerrouilles: false, objetVerrouille: false, ordreSectionsVerrouille: false });
    expect(devisVerrouBandeau(v)).toBe(
      "Cette modification changera aussi le PDF de F26122, déjà envoyée au client."
    );
  });

  it("A_REVOIR compte comme non figée", () => {
    expect(devisVerrou([piece({ snapshotSource: "A_REVOIR" })]).niveau).toBe("HISTORIQUE");
  });

  it("une pièce non figée l'emporte sur une pièce figée", () => {
    const v = devisVerrou([piece({ numero: "F26300" }), piece({ numero: "F26100", type: "ACOMPTE", snapshotSource: null })]);
    expect(v.niveau).toBe("HISTORIQUE");
    expect(v.pieces).toEqual(["F26100"]);
  });

  it("plusieurs factures non figées : toutes listées, au pluriel", () => {
    const v = devisVerrou([piece({ numero: "F26101", snapshotSource: null }), piece({ numero: "F26102", snapshotSource: null })]);
    expect(devisVerrouBandeau(v)).toBe(
      "Cette modification changera aussi le PDF de F26101, F26102, déjà envoyées au client."
    );
  });

  it("BACKFILL vaut figée", () => {
    expect(devisVerrou([piece({ snapshotSource: "BACKFILL" })]).niveau).toBe("COMPLET");
  });
});

describe("devisVerrou — avoirs (décision 3)", () => {
  it("facture figée annulée par un avoir total : devis déverrouillé, client compris", () => {
    const v = devisVerrou(
      [piece({ numero: "F26300", statut: "ANNULEE" }), piece({ numero: "AV-F26300", type: "AVOIR" })],
      ["AV-F26300"]
    );
    expect(v.niveau).toBe("LIBRE");
    expect(v.clientModifiable).toBe(true);
  });

  it("facture figée payée puis avoir (statut PAYEE) : annulée grâce au numéro de l'avoir", () => {
    const v = devisVerrou([piece({ numero: "F26300", statut: "PAYEE" })], ["AV-F26300"]);
    expect(v.niveau).toBe("LIBRE");
  });

  it("facture HISTORIQUE annulée : avertissement (son PDF relit encore le devis), client bloqué", () => {
    const v = devisVerrou(
      [
        piece({ numero: "F26122", statut: "ANNULEE", snapshotSource: null }),
        piece({ numero: "AV-F26122", type: "AVOIR", snapshotSource: null }),
      ],
      ["AV-F26122"]
    );
    expect(v.niveau).toBe("HISTORIQUE");
    expect(v.historiqueAnnulee).toBe(true);
    expect(v.clientModifiable).toBe(false);
    expect(devisVerrouBandeau(v)).toBe(
      "Cette modification changera aussi le PDF de F26122, AV-F26122, déjà envoyées au client."
    );
  });

  it("annulée figée + nouveau brouillon de refacturation : client refusé", () => {
    const v = devisVerrou([piece({ numero: "F26300", statut: "ANNULEE" }), brouillon], ["AV-F26300"]);
    expect(v.niveau).toBe("LIBRE");
    expect(v.clientModifiable).toBe(false);
  });
});

// ─── Contrôle d'une modification ────────────────────────────────────────────

const ligne = (libelle: string, prixUnit = 100) => ({
  libelle,
  tag: "STUDIO",
  quantite: 1,
  prixUnit,
  tauxIndexation: 0,
  horsMarge: false,
  horsCS: false,
});
const avant: DevisComparable = {
  objet: "Spot radio",
  tauxCsComedien: 0.57,
  tauxCsTech: 0.65,
  tauxFg: 0.05,
  tauxMarge: 0.15,
  tauxTva: 20,
  remise: 0,
  sections: [
    { id: "s1", titre: "Studio", lignes: [ligne("Mix"), ligne("SD", 50)] },
    { id: "s2", titre: "Musique", lignes: [ligne("Droits", 300)] },
  ],
};
/** Ce que renvoie l'éditeur sans rien toucher. */
const renvoi = (): SectionEntrante[] =>
  avant.sections.map((s, i) => ({
    sourceId: s.id,
    titre: s.titre,
    ordre: i,
    lignes: s.lignes.map((l, j) => ({ ...l, ordre: j })),
  }));
const tout = { ...avant, sections: renvoi() };

describe("modificationsSignalees (variante « avertir »)", () => {
  const historique = devisVerrou([piece({ snapshotSource: null })]);
  const complet = devisVerrou([piece({})]);
  const acompte = devisVerrou([piece({ type: "ACOMPTE" })]);

  it("même contenu renvoyé : rien à signaler", () => {
    for (const v of [historique, complet, acompte]) expect(modificationsSignalees(v, avant, tout)).toEqual([]);
  });

  it("une ligne modifiée : signalée en COMPLET et HISTORIQUE, pas en ACOMPTE", () => {
    const sections = renvoi();
    sections[0].lignes[1].prixUnit = 60;
    expect(modificationsSignalees(complet, avant, { sections })).toEqual(["sections"]);
    expect(modificationsSignalees(historique, avant, { sections })).toEqual(["sections"]);
    expect(modificationsSignalees(acompte, avant, { sections })).toEqual([]);
  });

  it("ajout d'une section, titre changé : signalés", () => {
    expect(modificationsSignalees(complet, avant, { sections: [...renvoi(), { titre: "Bonus", ordre: 2, lignes: [] }] })).toEqual(["sections"]);
    const s = renvoi();
    s[1].titre = "Droits musicaux";
    expect(modificationsSignalees(complet, avant, { sections: s })).toEqual(["sections"]);
  });

  it("taux et remise : signalés ; même valeur arrondie par l'éditeur : non", () => {
    expect(modificationsSignalees(complet, avant, { tauxMarge: 0.13, remise: 10, tauxTva: 0 })).toEqual([
      "tauxMarge", "tauxTva", "remise",
    ]);
    expect(modificationsSignalees(complet, avant, { tauxFg: 0.05 + 1e-12 })).toEqual([]);
    expect(modificationsSignalees(complet, { ...avant, tauxFg: 0.049987 }, { tauxFg: 0.05 })).toEqual([]);
  });

  it("ordre des sections : signalé en HISTORIQUE seulement", () => {
    const inverse = renvoi().reverse().map((s, i) => ({ ...s, ordre: i }));
    expect(modificationsSignalees(complet, avant, { sections: inverse })).toEqual([]);
    expect(modificationsSignalees(historique, avant, { sections: inverse })).toEqual(["ordreSections"]);
  });

  it("objet : signalé en HISTORIQUE seulement", () => {
    expect(modificationsSignalees(historique, avant, { objet: "Autre" })).toEqual(["objet"]);
    expect(modificationsSignalees(complet, avant, { objet: "Autre" })).toEqual([]);
  });
});

describe("comparaison des sections", () => {
  it("ordre des lignes dans une section : contenu modifié", () => {
    const s = renvoi();
    s[0].lignes = s[0].lignes.map((l, j) => ({ ...l, ordre: 1 - j }));
    expect(sectionsContenuModifie(avant.sections, s)).toBe(true);
  });
  it("section ajoutée en fin : pas un réordonnancement", () => {
    expect(ordreSectionsModifie(avant.sections, [...renvoi(), { titre: "X", ordre: 9, lignes: [] }])).toBe(false);
  });
});

describe("fiche client", () => {
  it("avant / après : seuls les champs changés", () => {
    expect(
      clientAvantApres(
        { name: "GRINTA", address: "", city: "", siret: null, email: "a@b.fr" },
        { name: "GRINTA", address: "12 rue X", city: "CLICHY", siret: "97986218200016", email: "a@b.fr" }
      )
    ).toEqual({
      address: { avant: "", apres: "12 rue X" },
      city: { avant: "", apres: "CLICHY" },
      siret: { avant: null, apres: "97986218200016" },
    });
  });
  it("bandeau en clair pour Vanda", () => {
    expect(clientBandeauFactures(0)).toBeNull();
    expect(clientBandeauFactures(1)).toBe(
      "1 facture déjà émise affiche ces coordonnées : les modifier modifiera aussi son PDF."
    );
    expect(clientBandeauFactures(12)).toBe(
      "12 factures déjà émises affichent ces coordonnées : les modifier modifiera aussi leur PDF."
    );
  });
});
