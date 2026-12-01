/**
 * C-DATES-GARDE-FOU — bornes des dates saisies sur les devis, factures et
 * paiements.
 *
 * Constat : <input type="date"> accepte une année à 5 ou 6 chiffres frappée
 * au clavier (D26018 : 42027-07-14 ; D26432 / D26433 : séance 72026-07-07).
 * Postgres la stocke, Prisma la relit en Invalid Date → RangeError sur
 * toISOString() : l'écran de modification du devis ne s'ouvrait plus.
 *
 * Deux défenses :
 *   - en entrée (formulaires + API) : isSaisieDateString refuse toute année
 *     hors [année en cours − 5 ; année en cours + 10] ;
 *   - en lecture : toDateInputValue ramène une date illisible à "" (champ
 *     vide, à ressaisir) au lieu de faire tomber la page.
 */

import { toValidPeriodeDate } from "./periode-exploitation";

export const SAISIE_YEARS_BEFORE = 5;
export const SAISIE_YEARS_AFTER = 10;

export function saisieYearBounds(now: Date = new Date()): { min: number; max: number } {
  const y = now.getFullYear();
  return { min: y - SAISIE_YEARS_BEFORE, max: y + SAISIE_YEARS_AFTER };
}

/** Attributs min / max d'un <input type="date"> (le navigateur bloque aussi). */
export function saisieInputBounds(now: Date = new Date()): { min: string; max: string } {
  const { min, max } = saisieYearBounds(now);
  return { min: `${min}-01-01`, max: `${max}-12-31` };
}

export function saisieDateMessage(now: Date = new Date()): string {
  const { min, max } = saisieYearBounds(now);
  return `Date invalide : l'année doit être comprise entre ${min} et ${max}.`;
}

/** "YYYY-MM-DD" d'une date réelle dont l'année est dans les bornes de saisie. */
export function isSaisieDateString(s: string, now: Date = new Date()): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const { min, max } = saisieYearBounds(now);
  if (y < min || y > max) return false;
  const date = new Date(Date.UTC(y, mo - 1, d));
  // Rejette les débordements (2026-02-30 → 2 mars).
  return date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/**
 * Valeur d'un <input type="date"> depuis la base : "" si absente ou
 * illisible (Invalid Date, année aberrante). Jamais d'exception.
 */
export function toDateInputValue(v: Date | string | null | undefined): string {
  return toValidPeriodeDate(v)?.toISOString().slice(0, 10) ?? "";
}
