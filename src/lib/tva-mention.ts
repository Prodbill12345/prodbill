/**
 * C-MENTION-TVA-0 — motif obligatoire quand la TVA est à 0 %.
 *
 * Avant : champ libre, et à défaut le PDF imprimait « Art. 293 B du CGI »
 * (franchise en base), faux pour une société assujettie (F26091 LACTALIS).
 * Désormais, TVA à 0 % ⇒ motif choisi dans une liste, ou « Autre » avec un
 * texte libre. Le texte retenu est stocké tel quel dans `tvaMention` (devis
 * puis facture) : pas de migration.
 *
 * Les factures émises avant ce ticket gardent leur rendu (fallback
 * DEFAULT_TVA_MENTION de FacturePdf / facturx-tax, document reçu = foi) ;
 * aucune nouvelle pièce ne peut plus être émise sans motif.
 */

export const TVA_MOTIFS = [
  {
    key: "AUTOLIQUIDATION_UE",
    label: "Client UE (hors France) : autoliquidation",
    mention: "Autoliquidation – art. 283-2 du CGI",
  },
  {
    key: "HORS_UE",
    label: "Client hors UE : TVA non applicable",
    mention: "TVA non applicable – art. 259-1 du CGI",
  },
] as const;

export const TVA_MOTIF_AUTRE = "AUTRE";

export type TvaMotifKey = (typeof TVA_MOTIFS)[number]["key"] | typeof TVA_MOTIF_AUTRE;

export const TVA_MENTION_REQUISE =
  "TVA à 0 % : choisissez le motif d'exonération (mention obligatoire sur la facture).";

/** Motif à présélectionner pour une mention stockée ("" si aucune). */
export function motifFromMention(mention: string | null | undefined): TvaMotifKey | "" {
  const m = (mention ?? "").trim();
  if (!m) return "";
  return TVA_MOTIFS.find((x) => x.mention === m)?.key ?? TVA_MOTIF_AUTRE;
}

/** Texte à stocker pour un motif (Autre → texte libre nettoyé). */
export function mentionFromMotif(motif: TvaMotifKey | "", autre: string): string {
  if (motif === TVA_MOTIF_AUTRE) return autre.trim();
  return TVA_MOTIFS.find((x) => x.key === motif)?.mention ?? "";
}

/** Vrai si la pièce porte bien un motif quand la TVA est à 0 %. */
export function hasRequiredTvaMention(tauxTva: number, mention: string | null | undefined): boolean {
  return tauxTva !== 0 || (mention ?? "").trim() !== "";
}
