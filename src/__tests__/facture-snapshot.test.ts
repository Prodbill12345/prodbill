/**
 * IMMUABILITE-FACTURE (commit 1) : gel à l'émission.
 * Propriété clé : une pièce figée se rend avec EXACTEMENT les mêmes entrées
 * que sa version en direct au moment de l'émission ; ensuite, modifier le
 * devis ou le client ne la change plus. Les pièces non figées gardent le
 * rendu d'avant.
 */

import {
  buildFactureSnapshot,
  factureView,
  sirenFromSiret,
  exportClient,
  snapshotSectionsCreate,
  RECAP_SECTION_TITRE,
  SNAPSHOT_SOURCE,
} from "../lib/facture-snapshot";
import { buildRecapDevisList } from "../lib/facture-recap-view";

const client = { name: "ARTEFACT", address: "19 RUE RICHER", postalCode: "75009", city: "PARIS", siret: "41826770400066", tvaIntra: "FR12418267704", email: "compta@artefact.fr", id: "cl1" };
const devis = {
  numero: "26307",
  objet: "D26307 - ARTEFACT - TotalEnergies",
  totalHt: 1541.7,
  sections: [
    { id: "s1", titre: "Voix-Off", ordre: 0, lignes: [
      { id: "l1", libelle: "Comédien Alena B.", tag: "ARTISTE" as const, quantite: 1, prixUnit: 550, total: 550, tauxIndexation: 0, horsMarge: false, horsCS: false },
      { id: "l2", libelle: "Agent Voix Off (10%)", tag: "AGENT" as const, quantite: 1, prixUnit: 55, total: 55, tauxIndexation: 0, horsMarge: false, horsCS: false },
    ] },
    { id: "s2", titre: "Studio", ordre: 1, lignes: [
      { id: "l3", libelle: "Ingénieur Son / hors cs", tag: "TECHNICIEN_HCS" as const, quantite: 2, prixUnit: 45, total: 90, tauxIndexation: 0, horsMarge: true, horsCS: false },
    ] },
  ],
};
const recapLinks = [
  { devis: { id: "d1", numero: "26055", objet: "Séance 27/01", totalHt: 945, remise: 0 } },
  { devis: { id: "d2", numero: "26056", objet: "2 Spots", totalHt: 1352.85, remise: 55 } },
];
const NOT_FROZEN = {
  snapshotSource: null, snapshotDevisNumero: null, snapshotDevisObjet: null, snapshotDevisTotalHt: null,
  clientNom: null, clientAdresse: null, clientCodePostal: null, clientVille: null, clientSiret: null, clientTvaIntra: null, clientEmail: null,
  snapshotSections: [],
};

/** Simule le stockage Prisma du snapshot (ids générés), comme le lirait une route. */
function stored(snap: ReturnType<typeof buildFactureSnapshot>) {
  return {
    ...snap.scalars,
    snapshotSections: snap.sections.map((s, i) => ({ id: `fs${i}`, ordre: s.ordre, titre: s.titre,
      lignes: s.lignes.map((l, j) => ({ id: `fl${i}-${j}`, ...l })) })),
  };
}
const strip = (v: any) => JSON.parse(JSON.stringify(v, (k, x) => (k === "id" ? undefined : x)));

describe("sirenFromSiret", () => {
  test("9 premiers chiffres, espaces ignorés ; absent → null", () => {
    expect(sirenFromSiret("418 267 704 00066")).toBe("418267704");
    expect(sirenFromSiret(null)).toBeNull();
    expect(sirenFromSiret("1234")).toBeNull();
  });
});

describe("buildFactureSnapshot", () => {
  test("facture mono : vue devis brute + client + SIREN", () => {
    const at = new Date("2026-11-12T10:00:00Z");
    const s = buildFactureSnapshot({ client, devis, recap: null, at });
    expect(s.scalars).toMatchObject({
      snapshotSource: SNAPSHOT_SOURCE.EMISSION, snapshotAt: at,
      snapshotDevisNumero: "26307", snapshotDevisObjet: devis.objet, snapshotDevisTotalHt: 1541.7,
      clientNom: "ARTEFACT", clientAdresse: "19 RUE RICHER", clientSiret: "41826770400066", clientSiren: "418267704",
    });
    expect(s.sections.map((x) => [x.titre, x.lignes.length])).toEqual([["Voix-Off", 2], ["Studio", 1]]);
    expect(s.sections[1].lignes[0]).toMatchObject({ libelle: "Ingénieur Son / hors cs", prixUnit: 45, total: 90, horsMarge: true });
  });

  test("récap : une section « Devis regroupés », une ligne par devis au HT net", () => {
    const s = buildFactureSnapshot({ client, devis: null, recap: buildRecapDevisList(recapLinks), at: new Date() });
    expect(s.scalars.snapshotDevisNumero).toBeNull();
    expect(s.sections).toHaveLength(1);
    expect(s.sections[0].titre).toBe(RECAP_SECTION_TITRE);
    expect(s.sections[0].lignes.map((l) => [l.sourceDevisNumero, l.libelle, l.total])).toEqual([["26055", "Séance 27/01", 945], ["26056", "2 Spots", 1297.85]]);
  });

  test("création imbriquée : companyId sur chaque section et chaque ligne", () => {
    const s = buildFactureSnapshot({ client, devis, recap: null, at: new Date() });
    const data = snapshotSectionsCreate("co1", s.sections);
    expect(data.every((sec) => sec.companyId === "co1" && sec.lignes.create.every((l) => l.companyId === "co1"))).toBe(true);
  });
});

describe("factureView", () => {
  test("pièce NON figée : rendu d'avant, inchangé (mono)", () => {
    const v = factureView({ ...NOT_FROZEN, devisId: "dv", client, devis: { ...devis, numero: null as string | null }, devisLinks: [recapLinks[0]] });
    expect(v.frozen).toBe(false);
    expect(v.client).toBe(client);
    expect(v.devis).toEqual({ ...devis, numero: "" });
    expect(v.devisList).toBeNull();
  });

  test("pièce NON figée : récap en direct", () => {
    const v = factureView({ ...NOT_FROZEN, devisId: null, client, devis: null, devisLinks: recapLinks });
    expect(v.devisList).toEqual(buildRecapDevisList(recapLinks));
  });

  test("gel mono : mêmes entrées de rendu qu'en direct au moment de l'émission", () => {
    const live = factureView({ ...NOT_FROZEN, devisId: "dv", client, devis, devisLinks: [recapLinks[0]] });
    const snap = buildFactureSnapshot({ client, devis, recap: null, at: new Date() });
    const frozen = factureView({ ...stored(snap), devisId: "dv", client, devis, devisLinks: [recapLinks[0]] });
    expect(frozen.frozen).toBe(true);
    expect(strip(frozen.devis)).toEqual(strip(live.devis));
    expect(strip(frozen.client)).toEqual(strip(live.client));
  });

  test("gel mono : modifier ensuite le devis et le client ne change plus la pièce", () => {
    const snap = buildFactureSnapshot({ client, devis, recap: null, at: new Date() });
    const devisModifie = { ...devis, objet: "Objet changé", totalHt: 9999,
      sections: [{ ...devis.sections[1], ordre: 0 }, { ...devis.sections[0], ordre: 1, lignes: [{ ...devis.sections[0].lignes[0], libelle: "Autre", total: 1 }] }] };
    const clientModifie = { ...client, address: "1-3 rue de Caumartin", siret: "00000000000000", name: "CHANGE" };
    const v = factureView({ ...stored(snap), devisId: "dv", client: clientModifie, devis: devisModifie, devisLinks: [recapLinks[0]] });
    expect(v.devis!.objet).toBe(devis.objet);
    expect(v.devis!.totalHt).toBe(1541.7);
    expect(v.devis!.sections.map((s) => s.titre)).toEqual(["Voix-Off", "Studio"]);
    expect(v.devis!.sections[0].lignes[0]).toMatchObject({ libelle: "Comédien Alena B.", total: 550 });
    expect(v.client).toMatchObject({ name: "ARTEFACT", address: "19 RUE RICHER", siret: "41826770400066" });
  });

  test("gel récap : liste figée, insensible aux devis modifiés", () => {
    const snap = buildFactureSnapshot({ client, devis: null, recap: buildRecapDevisList(recapLinks), at: new Date() });
    const modifies = recapLinks.map((l) => ({ devis: { ...l.devis, totalHt: l.devis.totalHt + 100, objet: "changé" } }));
    const v = factureView({ ...stored(snap), devisId: null, client, devis: null, devisLinks: modifies });
    expect(v.devisList).toEqual(buildRecapDevisList(recapLinks));
  });

  test("champs du devis non imprimés (lien, BDC client) restent ceux du devis en direct", () => {
    const snap = buildFactureSnapshot({ client, devis, recap: null, at: new Date() });
    const live = { ...devis, id: "dv", bdcClientUrl: "https://blob/x.pdf" };
    const v = factureView({ ...stored(snap), devisId: "dv", client, devis: live, devisLinks: [recapLinks[0]] });
    expect(v.devis).toMatchObject({ id: "dv", bdcClientUrl: "https://blob/x.pdf", numero: "26307" });
  });

  test("avoir figé sans devis : pas de vue devis", () => {
    const snap = buildFactureSnapshot({ client, devis: null, recap: null, at: new Date() });
    const v = factureView({ ...stored(snap), devisId: null, client, devis: null, devisLinks: [] });
    expect(v.devis).toBeNull();
    expect(v.devisList).toBeNull();
  });
});

describe("exportClient", () => {
  test("pièce figée : nom et SIRET figés (compte 411 du FEC stable)", () => {
    expect(exportClient({ snapshotSource: "EMISSION", clientNom: "ARTEFACT", clientSiret: "418", client: { name: "NOUVEAU NOM", siret: "999" } })).toEqual({ name: "ARTEFACT", siret: "418" });
  });
  test("pièce non figée : client en direct (inchangé)", () => {
    const c = { name: "X", siret: "1" };
    expect(exportClient({ snapshotSource: null, clientNom: null, clientSiret: null, client: c })).toBe(c);
  });
});
