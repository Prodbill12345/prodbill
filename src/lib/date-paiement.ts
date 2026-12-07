/**
 * C-DATE-PAIEMENT — date réelle du paiement d'une facture.
 *
 * « Marquer payée » posait la date du clic. Vanda saisit désormais la date
 * réelle du paiement (défaut : aujourd'hui). Elle est portée par
 * `dateReglement` (déjà lue par le tableau de bord, la liste, les filtres et
 * le PDF), recopiée dans `datePaiement` et dans la date du paiement
 * automatique (suivi des paiements). Pas une mention figée : modifiable après
 * coup, avec trace AuditLog.
 *
 * Règles : date réelle (bornes C-DATES-GARDE-FOU), pas dans le futur, pas
 * avant la date d'émission. Comparaisons en jours calendaires, heure de Paris.
 */

import { isSaisieDateString, saisieDateMessage } from "./date-saisie";

/** "YYYY-MM-DD" du jour calendaire à Paris. */
export function parisYmd(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function frDate(ymd: string): string {
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
}

/** Message d'erreur, ou null si la date de paiement est acceptable. */
export function datePaiementError(
  ymd: string,
  dateEmission: Date | null,
  now: Date = new Date()
): string | null {
  if (!isSaisieDateString(ymd, now)) return saisieDateMessage(now);
  if (ymd > parisYmd(now)) return "La date de paiement ne peut pas être dans le futur.";
  if (dateEmission && !Number.isNaN(dateEmission.getTime())) {
    const emission = parisYmd(dateEmission);
    if (ymd < emission) {
      return `La date de paiement ne peut pas être antérieure à la date d'émission de la facture (${frDate(emission)}).`;
    }
  }
  return null;
}
