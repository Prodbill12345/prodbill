/**
 * IMMUABILITE-FACTURE commit 2 — trace des modifications de fiche client.
 *
 * Une facture émise avant le gel relit le client en direct : l'avant / après
 * des champs imprimés sert à savoir quelle valeur une pièce portait (backfill).
 * L'email est noté mais anodin (décision n° 3 du plan).
 */

import type { Prisma } from "@prisma/client";
import { SNAPSHOT_SOURCE } from "./facture-snapshot";

export const CLIENT_CHAMPS_SUIVIS = [
  "name",
  "address",
  "postalCode",
  "city",
  "siret",
  "tvaIntra",
  "email",
  "phone",
  "tauxFgOverride",
  "tauxMargeOverride",
] as const;

type Valeurs = Partial<Record<(typeof CLIENT_CHAMPS_SUIVIS)[number], unknown>>;

/** Champs suivis qui changent réellement, avec avant / après. */
export function clientAvantApres(avant: Valeurs, apres: Valeurs) {
  const diff: Record<string, { avant: unknown; apres: unknown }> = {};
  for (const k of CLIENT_CHAMPS_SUIVIS) {
    const a = avant[k] ?? null;
    const b = apres[k] ?? null;
    if (a !== b) diff[k] = { avant: a, apres: b };
  }
  return diff;
}

/** Filtre Prisma : factures émises qui relisent encore le client en direct. */
export const FACTURES_CLIENT_EN_DIRECT: Prisma.FactureWhereInput = {
  emiseAt: { not: null },
  OR: [
    { snapshotSource: null },
    { snapshotSource: { notIn: [SNAPSHOT_SOURCE.EMISSION, SNAPSHOT_SOURCE.BACKFILL] } },
  ],
};

/** Bandeau de la fiche client (null si aucune facture concernée). */
export function clientBandeauFactures(n: number): string | null {
  if (n <= 0) return null;
  return n === 1
    ? "1 facture déjà émise affiche ces coordonnées : les modifier modifiera aussi son PDF."
    : `${n} factures déjà émises affichent ces coordonnées : les modifier modifiera aussi leur PDF.`;
}
