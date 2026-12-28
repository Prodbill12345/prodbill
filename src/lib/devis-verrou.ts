/**
 * IMMUABILITE-FACTURE, commit 2 — verrou métier d'un devis.
 *
 * Plan : ~/Desktop/prodbill-commit2-verrou-plan.md (décisions de Rose, 28/12).
 *
 * Le niveau dépend des pièces liées au devis (factures mono ET récap via
 * FactureDevis, avoirs compris) :
 *
 *   HISTORIQUE  au moins une pièce émise NON figée (émise avant le gel, ou
 *               marquée A_REVOIR) : elle relit le devis en direct (sections,
 *               lignes × ratio, objet, numéro, total HT, remise). Tout ce
 *               qu'elle relit est verrouillé, ordre des sections compris,
 *               jusqu'au backfill — même si elle a été annulée par un avoir
 *               (message : dupliquer le devis).
 *   COMPLET     un solde émis, figé, non annulé : montants verrouillés (le
 *               devis doit rester égal à la somme de ses factures) ; textes
 *               et ordre des sections libres.
 *   ACOMPTE     seulement des acomptes émis, figés, non annulés : montants
 *               modifiables (bandeau : le solde absorbera la différence).
 *   LIBRE       aucune pièce émise active (rien, des brouillons, ou des
 *               pièces figées annulées par un avoir total).
 *
 * VARIANTE « avertir » (Rose, 28/12, en attente de la décision de Vanda) :
 * HISTORIQUE et COMPLET n'interdisent plus rien ; le formulaire affiche un
 * avertissement qui liste les factures émises concernées, et la route trace
 * dans DEVIS_UPDATED les champs sensibles modifiés.
 *
 * Client du devis : modifiable seulement si aucune pièce n'existe, brouillon
 * compris (décision 2) — hors pièces figées annulées et leurs avoirs
 * (décision 3 : refacturation possible). Reste bloquant.
 */

import type { FactureStatut, FactureType } from "@prisma/client";
import { SNAPSHOT_SOURCE } from "./facture-snapshot";

export type DevisVerrouNiveau = "LIBRE" | "ACOMPTE" | "COMPLET" | "HISTORIQUE";

export interface PieceVerrou {
  numero: string | null;
  type: FactureType;
  statut: FactureStatut;
  emiseAt: Date | string | null;
  snapshotSource: string | null;
}

export interface DevisVerrou {
  niveau: DevisVerrouNiveau;
  /** Numéros des pièces qui fixent le niveau (pour les messages). */
  pieces: string[];
  /** HISTORIQUE : toutes les factures en cause sont annulées par un avoir. */
  historiqueAnnulee: boolean;
  clientModifiable: boolean;
  /** Variante « avertir » : rien d'autre que le client n'est bloqué. */
  montantsVerrouilles: false;
  objetVerrouille: false;
  ordreSectionsVerrouille: false;
  /** Champs dont la modification est signalée (HISTORIQUE, COMPLET). */
  signale: { montants: boolean; objet: boolean; ordreSections: boolean };
}

const isEmise = (p: PieceVerrou) => p.statut !== "BROUILLON" || !!p.emiseAt;

/** Figée au sens du verrou : lignes réellement figées (A_REVOIR ne l'est pas). */
const isFigee = (p: PieceVerrou) =>
  p.snapshotSource === SNAPSHOT_SOURCE.EMISSION || p.snapshotSource === SNAPSHOT_SOURCE.BACKFILL;

/**
 * @param avoirNumeros numéros des avoirs de la société qui annulent une
 *   facture (« AV-F26122 ») : l'avoir d'une récap n'est pas lié au devis.
 */
export function devisVerrou(pieces: PieceVerrou[], avoirNumeros: Iterable<string> = []): DevisVerrou {
  const avoirs = new Set(avoirNumeros);
  const isAnnulee = (p: PieceVerrou) =>
    p.type !== "AVOIR" &&
    (p.statut === "ANNULEE" || (!!p.numero && avoirs.has(`AV-${p.numero}`)));
  const num = (p: PieceVerrou) => p.numero ?? "brouillon";

  const emises = pieces.filter(isEmise);
  const historiques = emises.filter((p) => !isFigee(p));
  const actives = emises.filter((p) => isFigee(p) && p.type !== "AVOIR" && !isAnnulee(p));
  // Pièces qui bloquent le changement de client : tout sauf les pièces
  // figées annulées et les avoirs figés.
  const bloquantClient = pieces.filter(
    (p) => !isEmise(p) || !isFigee(p) || (p.type !== "AVOIR" && !isAnnulee(p))
  );

  let niveau: DevisVerrouNiveau = "LIBRE";
  let enCause: PieceVerrou[] = [];
  if (historiques.length > 0) {
    niveau = "HISTORIQUE";
    enCause = historiques;
  } else if (actives.some((p) => p.type === "SOLDE")) {
    niveau = "COMPLET";
    enCause = actives.filter((p) => p.type === "SOLDE");
  } else if (actives.some((p) => p.type === "ACOMPTE")) {
    niveau = "ACOMPTE";
    enCause = actives.filter((p) => p.type === "ACOMPTE");
  }

  const factures = historiques.filter((p) => p.type !== "AVOIR");
  return {
    niveau,
    pieces: [...new Set(enCause.map(num))],
    historiqueAnnulee:
      niveau === "HISTORIQUE" && factures.length > 0 && factures.every(isAnnulee),
    clientModifiable: bloquantClient.length === 0,
    montantsVerrouilles: false,
    objetVerrouille: false,
    ordreSectionsVerrouille: false,
    signale: {
      montants: niveau === "COMPLET" || niveau === "HISTORIQUE",
      objet: niveau === "HISTORIQUE",
      ordreSections: niveau === "HISTORIQUE",
    },
  };
}

const liste = (v: DevisVerrou) => v.pieces.join(", ");

/** Explication affichée en tête du formulaire (null si rien à dire). */
export function devisVerrouBandeau(v: DevisVerrou): string | null {
  const plusieurs = v.pieces.length > 1;
  switch (v.niveau) {
    case "HISTORIQUE":
      // Pièces émises avant le gel : elles relisent le devis en direct.
      return plusieurs
        ? `Cette modification changera aussi le PDF de ${liste(v)}, déjà envoyées au client.`
        : `Cette modification changera aussi le PDF de ${liste(v)}, déjà envoyée au client.`;
    case "COMPLET":
      // Pièce figée : son PDF ne bouge pas, mais le devis ne lui correspondra plus.
      return plusieurs
        ? `Factures ${liste(v)} déjà émises : leur PDF ne changera pas, mais ce devis ne correspondra plus à ce qui a été facturé.`
        : `Facture ${liste(v)} déjà émise : son PDF ne changera pas, mais ce devis ne correspondra plus à ce qui a été facturé.`;
    case "ACOMPTE":
      return `Acompte ${liste(v)} émis : le client est verrouillé. ` +
        "Les montants restent modifiables ; la facture de solde absorbera la différence.";
    default:
      return null;
  }
}

// ─── Contrôle d'une modification (route PUT) ────────────────────────────────

export interface LigneComparable {
  libelle: string;
  tag: string | null;
  quantite: number;
  prixUnit: number;
  tauxIndexation: number | null;
  horsMarge: boolean;
  horsCS: boolean;
}

export interface SectionExistante {
  id: string;
  titre: string;
  lignes: LigneComparable[]; // triées par ordre
}

export interface SectionEntrante {
  sourceId?: string | null;
  titre: string;
  ordre: number;
  lignes: (LigneComparable & { ordre: number })[];
}

export interface DevisComparable {
  objet: string;
  tauxCsComedien: number;
  tauxCsTech: number;
  tauxFg: number;
  tauxMarge: number;
  tauxTva: number;
  remise: number;
  sections: SectionExistante[]; // triées par ordre
}

export interface DevisModification {
  objet?: string;
  tauxCsComedien?: number;
  tauxCsTech?: number;
  tauxFg?: number;
  tauxMarge?: number;
  tauxTva?: number;
  remise?: number;
  sections?: SectionEntrante[];
}

const EPS = 1e-9;
const sameNum = (a: number | null | undefined, b: number | null | undefined) =>
  Math.abs((a ?? 0) - (b ?? 0)) < EPS;

const sameTaux = (a: number, b: number) => Math.round(a * 10000) === Math.round(b * 10000);

const sameLigne = (a: LigneComparable, b: LigneComparable) =>
  a.libelle === b.libelle &&
  (a.tag ?? null) === (b.tag ?? null) &&
  sameNum(a.quantite, b.quantite) &&
  sameNum(a.prixUnit, b.prixUnit) &&
  sameNum(a.tauxIndexation, b.tauxIndexation) &&
  !!a.horsMarge === !!b.horsMarge &&
  !!a.horsCS === !!b.horsCS;

/** Contenu des sections modifié (ajout, retrait, titre, lignes) — ordre des sections ignoré. */
export function sectionsContenuModifie(existantes: SectionExistante[], entrantes: SectionEntrante[]): boolean {
  if (existantes.length !== entrantes.length) return true;
  const parId = new Map(existantes.map((s) => [s.id, s]));
  const vus = new Set<string>();
  for (const s of entrantes) {
    const e = s.sourceId ? parId.get(s.sourceId) : undefined;
    if (!e || vus.has(e.id)) return true;
    vus.add(e.id);
    if (e.titre !== s.titre) return true;
    const lignes = [...s.lignes].sort((a, b) => a.ordre - b.ordre);
    if (lignes.length !== e.lignes.length) return true;
    if (lignes.some((l, i) => !sameLigne(l, e.lignes[i]))) return true;
  }
  return false;
}

/** Ordre des sections modifié (sections conservées seulement). */
export function ordreSectionsModifie(existantes: SectionExistante[], entrantes: SectionEntrante[]): boolean {
  const known = new Set(existantes.map((s) => s.id));
  const kept = [...entrantes]
    .sort((a, b) => a.ordre - b.ordre)
    .map((s) => s.sourceId)
    .filter((id): id is string => !!id && known.has(id));
  const keptSet = new Set(kept);
  const expected = existantes.map((s) => s.id).filter((id) => keptSet.has(id));
  return kept.some((id, i) => id !== expected[i]);
}

/**
 * Champs sensibles effectivement modifiés (contenu différent de la base, pas
 * « champ présent » : l'éditeur renvoie tout). Variante « avertir » : rien
 * n'est refusé, la route les trace dans DEVIS_UPDATED. [] = rien à signaler.
 * Le client est contrôlé à part (DevisVerrou.clientModifiable).
 */
export function modificationsSignalees(v: DevisVerrou, avant: DevisComparable, m: DevisModification): string[] {
  const champs: string[] = [];
  if (v.signale.objet && m.objet !== undefined && m.objet !== avant.objet) champs.push("objet");
  if (!v.signale.montants) return champs;

  const taux: (keyof DevisModification & keyof DevisComparable)[] = [
    "tauxCsComedien", "tauxCsTech", "tauxFg", "tauxMarge", "tauxTva", "remise",
  ];
  for (const k of taux) {
    const nv = m[k];
    // Taux : l'éditeur les arrondit à 4 décimales (parse-pct) ; un devis
    // importé à 0,049987 renvoyé à 0,05 n'est pas une modification.
    const same = k === "remise" || k === "tauxTva" ? sameNum : sameTaux;
    if (nv !== undefined && !same(nv as number, avant[k] as number)) champs.push(k);
  }
  // Motif de TVA : non signalé. Il est copié sur la facture à l'émission
  // (jamais relu en direct).
  if (m.sections) {
    if (sectionsContenuModifie(avant.sections, m.sections)) champs.push("sections");
    if (v.signale.ordreSections && ordreSectionsModifie(avant.sections, m.sections)) {
      champs.push("ordreSections");
    }
  }
  return champs;
}
