/**
 * src/lib/zod-helpers.ts
 *
 * Helpers Zod réutilisables côté API.
 */

import { z } from "zod";
import { isSaisieDateString, saisieDateMessage } from "@/lib/date-saisie";
import { hasRequiredTvaMention, TVA_MENTION_REQUISE } from "@/lib/tva-mention";

/**
 * FK optionnelle envoyée par un `<select>` HTML. Convertit la chaîne
 * vide "" (option par défaut non sélectionnée) ET `null` en `undefined`,
 * traité comme `null` au mapping `?? null` côté Prisma.
 *
 * Accepte donc en entrée : string non-vide, string vide, null, undefined.
 * Sort : string non-vide OU undefined. Le caller fait `?? null` pour Prisma.
 *
 * Évite la violation FK Prisma P2003 si la conversion UI a été oubliée.
 * Voir BUG #3 (commit 6ccfd4b) et sa régression sur les devis existants
 * où un caller envoyait `null` (rejeté par l'ancien schema).
 */
export const optionalFkId = z
  .string()
  .nullable()
  .optional()
  .transform((v) => (v === "" || v === null ? undefined : v));

/**
 * C-DATES-GARDE-FOU : date "YYYY-MM-DD" saisie sur un devis, une facture ou un
 * paiement. Vide autorisé ; sinon date réelle dont l'année est dans
 * [année en cours − 5 ; + 10]. Un « 72026-07-07 » frappé au clavier dans
 * <input type="date"> est refusé avec un message explicite.
 */
export const saisieDate = z
  .string()
  .superRefine((v, ctx) => {
    if (v.trim() !== "" && !isSaisieDateString(v.trim())) {
      ctx.addIssue({ code: "custom", message: saisieDateMessage() });
    }
  })
  .optional()
  .nullable();

/** Variante obligatoire (date d'un paiement). */
export const requiredSaisieDate = z.string().superRefine((v, ctx) => {
  if (!isSaisieDateString(v.trim())) {
    ctx.addIssue({ code: "custom", message: saisieDateMessage() });
  }
});

// BUG-FACTURE-PERIODE-FIN-INVALIDE puis C-DATES-GARDE-FOU : mêmes bornes que
// les autres dates de saisie.
const periodeDate = saisieDate;

/**
 * Champs Zod pour la période d'exploitation (ticket #69).
 * À étaler dans un schéma de devis (client ou API) :
 *   const Schema = z.object({ ...autres, ...periodeExploitationFields })
 *     .superRefine(validatePeriodeExploitation);
 *
 * Les dates sont reçues en string "YYYY-MM-DD" depuis `<input type="date">`
 * (même pattern que dateEmission/dateValidite/dateSeance), parsées en Date
 * côté API au moment du prisma.create/update.
 */
export const periodeExploitationFields = {
  periodeExploitationDebut: periodeDate,
  periodeExploitationFin: periodeDate,
  periodeExploitationLibelle: z
    .string()
    .max(255, "Libellé max 255 caractères")
    .optional()
    .nullable(),
};

/**
 * Règles métier de validation croisée :
 *   - Si Fin saisie, Début doit l'être aussi (et inversement) — pas de
 *     date orpheline.
 *   - Si les 2 dates sont saisies : Fin >= Début (égalité OK pour une
 *     exploitation d'une journée).
 *   - Libellé seul (sans dates) = autorisé (cas "à définir").
 *   - Tout vide = autorisé (pas de droits, ex: prestation tech seule).
 *
 * À passer à `.superRefine()` du schéma parent.
 */
export function validatePeriodeExploitation(
  data: {
    periodeExploitationDebut?: string | null;
    periodeExploitationFin?: string | null;
  },
  ctx: z.RefinementCtx
): void {
  const d = data.periodeExploitationDebut?.trim() || "";
  const f = data.periodeExploitationFin?.trim() || "";

  if (d && !f) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Date de fin manquante (saisir les deux dates ou aucune)",
      path: ["periodeExploitationFin"],
    });
  }
  if (f && !d) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Date de début manquante (saisir les deux dates ou aucune)",
      path: ["periodeExploitationDebut"],
    });
  }
  if (d && f) {
    // Comparaison sur la string "YYYY-MM-DD" — l'ordre lexico === l'ordre
    // chronologique pour ce format. Évite la création de Date qui peut
    // varier selon le fuseau.
    if (f < d) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "La date de fin doit être après la date de début",
        path: ["periodeExploitationFin"],
      });
    }
  }
}

/**
 * C-MENTION-TVA-0 : TVA à 0 % ⇒ motif obligatoire (plus de « Art. 293 B du
 * CGI » par défaut). Sans effet si `tauxTva` est absent (PUT partiel).
 * À appeler depuis le `.superRefine()` du schéma de devis.
 */
export function validateTvaMention(
  data: { tauxTva?: number | null; tvaMention?: string | null },
  ctx: z.RefinementCtx
): void {
  if (data.tauxTva == null) return;
  if (!hasRequiredTvaMention(Number(data.tauxTva), data.tvaMention)) {
    ctx.addIssue({ code: "custom", message: TVA_MENTION_REQUISE, path: ["tvaMention"] });
  }
}
