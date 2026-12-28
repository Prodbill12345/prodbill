/**
 * IMMUABILITE-FACTURE (commit 1) — gel d'une facture à l'émission.
 * Plan : docs/PLAN-IMMUABILITE-FACTURE.md.
 *
 * À l'émission (et à la création d'un avoir), on fige ce que la pièce
 * imprime et qui était jusqu'ici relu en direct :
 *   - la « vue devis » : numéro, objet, total HT (base du prorata) et les
 *     sections / lignes du devis telles quelles — ou, pour une récap, une
 *     ligne par devis regroupé (HT net) ;
 *   - le client destinataire (champs imprimés + SIREN).
 * Les montants, l'émetteur, l'objet propre, la période et l'accent étaient
 * déjà figés.
 *
 * Choix : on fige les ENTRÉES du rendu (valeurs du devis + total HT servant
 * au prorata), pas les montants recalculés. Le rendu (PDF, page détail,
 * Factur-X) applique la même formule qu'aujourd'hui sur des entrées qui ne
 * bougent plus : une pièce émise s'affiche exactement comme son brouillon.
 *
 * Lecture : `factureView` renvoie la vue figée si la pièce en a une, sinon la
 * vue en direct EXACTEMENT comme avant ce commit (pièces émises avant, non
 * encore reprises par le backfill ; brouillons).
 */

import type { LigneTag, CategorieLigne } from "@prisma/client";
import {
  buildRecapDevisList,
  isRecapFacture,
  type RecapDevisLink,
  type RecapDevisLine,
} from "./facture-recap-view";

export const SNAPSHOT_SOURCE = {
  EMISSION: "EMISSION",
  BACKFILL: "BACKFILL",
  A_REVOIR: "A_REVOIR",
} as const;

/** Titre de la section unique d'une récap figée. */
export const RECAP_SECTION_TITRE = "Devis regroupés";

/** Select Prisma de la « vue devis » imprimée (mêmes champs que le rendu). */
export const DEVIS_VIEW_SELECT = {
  numero: true,
  objet: true,
  totalHt: true,
  sections: {
    orderBy: { ordre: "asc" as const },
    select: {
      id: true,
      titre: true,
      ordre: true,
      lignes: {
        orderBy: { ordre: "asc" as const },
        select: {
          id: true, libelle: true, tag: true, quantite: true, prixUnit: true,
          total: true, tauxIndexation: true, horsMarge: true, horsCS: true,
          // C-CATALOGUE-LIGNES : copiés au gel (analyses).
          categorie: true, sousCategorie: true, catalogueLigneId: true,
        },
      },
    },
  },
};

/** Select Prisma des devis d'une récap (cf. buildRecapDevisList). */
export const RECAP_LINKS_SELECT = {
  select: { devis: { select: { id: true, numero: true, objet: true, totalHt: true, remise: true } } },
};

/** Include Prisma des sections / lignes figées (ordre d'affichage). */
export const SNAPSHOT_SECTIONS_INCLUDE = {
  orderBy: { ordre: "asc" as const },
  include: { lignes: { orderBy: { ordre: "asc" as const } } },
};

export interface LiveClient {
  name: string;
  address: string;
  postalCode: string;
  city: string;
  siret: string | null;
  tvaIntra: string | null;
  email: string | null;
}

export interface DevisViewLigne {
  id: string;
  libelle: string;
  tag: LigneTag;
  quantite: number;
  prixUnit: number;
  total: number;
  tauxIndexation: number;
  horsMarge?: boolean;
  horsCS?: boolean;
  // C-CATALOGUE-LIGNES (analyses, jamais imprimés).
  categorie?: CategorieLigne | null;
  sousCategorie?: string | null;
  catalogueLigneId?: string | null;
}

export interface DevisViewSection {
  id: string;
  titre: string;
  ordre: number;
  lignes: DevisViewLigne[];
}

/** SIREN = 9 premiers chiffres du SIRET (mention de la réforme 2027). */
export function sirenFromSiret(siret: string | null | undefined): string | null {
  const digits = (siret ?? "").replace(/\D/g, "");
  return digits.length >= 9 ? digits.slice(0, 9) : null;
}

export interface SnapshotLigneData {
  ordre: number;
  libelle: string;
  tag: LigneTag | null;
  quantite: number;
  prixUnit: number;
  total: number;
  tauxIndexation: number;
  horsMarge: boolean;
  horsCS: boolean;
  sourceDevisId: string | null;
  sourceDevisNumero: string | null;
  categorie: CategorieLigne | null;
  sousCategorie: string | null;
  catalogueLigneId: string | null;
}

export interface SnapshotData {
  scalars: {
    snapshotSource: string;
    snapshotAt: Date;
    snapshotDevisNumero: string | null;
    snapshotDevisObjet: string | null;
    snapshotDevisTotalHt: number | null;
    clientNom: string;
    clientAdresse: string;
    clientCodePostal: string;
    clientVille: string;
    clientSiret: string | null;
    clientSiren: string | null;
    clientTvaIntra: string | null;
    clientEmail: string | null;
  };
  sections: { ordre: number; titre: string; lignes: SnapshotLigneData[] }[];
}

export function snapshotClientScalars(client: LiveClient) {
  return {
    clientNom: client.name,
    clientAdresse: client.address,
    clientCodePostal: client.postalCode,
    clientVille: client.city,
    clientSiret: client.siret,
    clientSiren: sirenFromSiret(client.siret),
    clientTvaIntra: client.tvaIntra,
    clientEmail: client.email,
  };
}

/**
 * Données à figer à l'émission. `devis` = devis mono (sections brutes),
 * `recap` = devis regroupés (récap), sinon aucun des deux (facture sans devis).
 */
export function buildFactureSnapshot(params: {
  client: LiveClient;
  devis: { numero: string | null; objet: string; totalHt: number; sections: DevisViewSection[] } | null;
  recap: RecapDevisLine[] | null;
  at: Date;
  source?: string;
}): SnapshotData {
  const { client, devis, recap, at } = params;
  const sections: SnapshotData["sections"] = recap
    ? [
        {
          ordre: 0,
          titre: RECAP_SECTION_TITRE,
          lignes: recap.map((d, i) => ({
            ordre: i,
            libelle: d.objet,
            tag: null,
            quantite: 1,
            prixUnit: d.montantHt,
            total: d.montantHt,
            tauxIndexation: 0,
            horsMarge: false,
            horsCS: false,
            sourceDevisId: d.id,
            sourceDevisNumero: d.numero,
            categorie: null,
            sousCategorie: null,
            catalogueLigneId: null,
          })),
        },
      ]
    : (devis?.sections ?? []).map((s, si) => ({
        ordre: si,
        titre: s.titre,
        lignes: s.lignes.map((l, li) => ({
          ordre: li,
          libelle: l.libelle,
          tag: l.tag,
          quantite: l.quantite,
          prixUnit: l.prixUnit,
          total: l.total,
          tauxIndexation: l.tauxIndexation ?? 0,
          horsMarge: l.horsMarge ?? false,
          horsCS: l.horsCS ?? false,
          sourceDevisId: null,
          sourceDevisNumero: null,
          categorie: l.categorie ?? null,
          sousCategorie: l.sousCategorie ?? null,
          catalogueLigneId: l.catalogueLigneId ?? null,
        })),
      }));
  return {
    scalars: {
      snapshotSource: params.source ?? SNAPSHOT_SOURCE.EMISSION,
      snapshotAt: at,
      snapshotDevisNumero: recap ? null : devis?.numero ?? null,
      snapshotDevisObjet: recap ? null : devis?.objet ?? null,
      snapshotDevisTotalHt: recap ? null : devis?.totalHt ?? null,
      ...snapshotClientScalars(client),
    },
    sections,
  };
}

/** Création imbriquée Prisma des sections figées (companyId sur chaque row). */
export function snapshotSectionsCreate(companyId: string, sections: SnapshotData["sections"]) {
  return sections.map((s) => ({
    companyId,
    ordre: s.ordre,
    titre: s.titre,
    lignes: { create: s.lignes.map((l) => ({ companyId, ...l })) },
  }));
}

interface SnapshotFields {
  snapshotSource: string | null;
  snapshotDevisNumero: string | null;
  snapshotDevisObjet: string | null;
  snapshotDevisTotalHt: number | null;
  clientNom: string | null;
  clientAdresse: string | null;
  clientCodePostal: string | null;
  clientVille: string | null;
  clientSiret: string | null;
  clientTvaIntra: string | null;
  clientEmail: string | null;
  snapshotSections?: {
    id: string;
    ordre: number;
    titre: string;
    lignes: {
      id: string;
      libelle: string;
      tag: LigneTag | null;
      quantite: number;
      prixUnit: number;
      total: number;
      tauxIndexation: number;
      horsMarge: boolean;
      horsCS: boolean;
      sourceDevisId: string | null;
      sourceDevisNumero: string | null;
    }[];
  }[];
}

/** La pièce a-t-elle été figée (émission ou backfill) ? */
export function isFrozen(f: { snapshotSource: string | null }): boolean {
  return !!f.snapshotSource;
}

/**
 * Vue à rendre : figée si la pièce l'est, sinon en direct (comportement
 * antérieur, inchangé). Les champs du devis non imprimés (id, BDC client…)
 * restent ceux du devis en direct.
 */
export function factureView<
  C extends LiveClient,
  D extends { numero: string | null; objet: string; totalHt: number; sections: DevisViewSection[] },
>(
  f: SnapshotFields & { devisId: string | null; client: C; devis: D | null; devisLinks: RecapDevisLink[] }
): {
  frozen: boolean;
  client: C;
  devis: (Omit<D, "numero"> & { numero: string }) | null;
  devisList: RecapDevisLine[] | null;
} {
  const isRecap = isRecapFacture(f.devisId, f.devisLinks.length);

  if (!isFrozen(f)) {
    return {
      frozen: false,
      client: f.client,
      devis: f.devis ? { ...f.devis, numero: f.devis.numero ?? "" } : null,
      devisList: isRecap ? buildRecapDevisList(f.devisLinks) : null,
    };
  }

  const client = {
    ...f.client,
    name: f.clientNom ?? f.client.name,
    address: f.clientAdresse ?? "",
    postalCode: f.clientCodePostal ?? "",
    city: f.clientVille ?? "",
    siret: f.clientSiret,
    tvaIntra: f.clientTvaIntra,
    email: f.clientEmail,
  };
  const sections = f.snapshotSections ?? [];

  if (isRecap) {
    const lignes = sections.flatMap((s) => s.lignes);
    return {
      frozen: true,
      client,
      devis: null,
      devisList: lignes.map((l) => ({
        id: l.sourceDevisId ?? l.id,
        numero: l.sourceDevisNumero ?? "",
        objet: l.libelle,
        montantHt: l.total,
      })),
    };
  }

  if (f.snapshotDevisNumero === null && f.snapshotDevisTotalHt === null) {
    // Facture sans devis : rien à figer côté devis.
    return { frozen: true, client, devis: null, devisList: null };
  }

  const frozenSections: DevisViewSection[] = sections.map((s) => ({
    id: s.id,
    titre: s.titre,
    ordre: s.ordre,
    lignes: s.lignes.map((l) => ({
      id: l.id,
      libelle: l.libelle,
      tag: (l.tag ?? "STUDIO") as LigneTag,
      quantite: l.quantite,
      prixUnit: l.prixUnit,
      total: l.total,
      tauxIndexation: l.tauxIndexation,
      horsMarge: l.horsMarge,
      horsCS: l.horsCS,
    })),
  }));
  const base = (f.devis ?? {}) as D;
  return {
    frozen: true,
    client,
    devis: {
      ...base,
      numero: f.snapshotDevisNumero ?? "",
      objet: f.snapshotDevisObjet ?? "",
      totalHt: f.snapshotDevisTotalHt ?? 0,
      sections: frozenSections,
    } as Omit<D, "numero"> & { numero: string },
    devisList: null,
  };
}

/** Nom et SIRET client pour les exports : figés si la pièce l'est. */
export function exportClient(f: {
  snapshotSource: string | null;
  clientNom: string | null;
  clientSiret: string | null;
  client: { name: string; siret: string | null };
}): { name: string; siret: string | null } {
  return isFrozen(f) ? { name: f.clientNom ?? f.client.name, siret: f.clientSiret } : f.client;
}
