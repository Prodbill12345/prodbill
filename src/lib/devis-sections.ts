/**
 * Sections du DevisBuilder (C-DEVIS-SECTIONS-REORDER) : logique pure,
 * testable, partagée par le builder et la route PUT /api/devis/[id].
 *
 * L'ordre des sections est persisté (DevisSection.ordre) : le payload de
 * sauvegarde numérote les sections dans l'ordre affiché, la route recrée les
 * sections avec cet ordre, et toutes les lectures (builder, fiche, PDF devis,
 * PDF facture) trient par `ordre`. Réordonner = réordonner le tableau.
 *
 * Verrou : réglé par le verrou métier (src/lib/devis-verrou.ts,
 * IMMUABILITE-FACTURE commit 2) — ordre verrouillé si une facture émise
 * non figée relit le devis, ou si les montants sont verrouillés.
 */

/** Message de refus : même formulation que pour le changement de client. */
export const SECTIONS_REORDER_BLOCKED_MESSAGE =
  "Ordre des sections verrouillé : une facture émise relit ce devis.";

/** Déplace l'élément d'index `from` vers `to` (copie, bornes ignorées). */
export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) {
    return items.slice();
  }
  const next = items.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/**
 * Le builder mémorise les sections dépliées par index : après un
 * déplacement, l'état déplié doit suivre la section, pas rester à l'index.
 */
export function moveIndexSet(
  indexes: Set<number>,
  length: number,
  from: number,
  to: number
): Set<number> {
  const flags = Array.from({ length }, (_, i) => indexes.has(i));
  const moved = moveItem(flags, from, to);
  return new Set(moved.flatMap((on, i) => (on ? [i] : [])));
}

interface SectionInput<L> {
  sourceId?: string;
  titre?: string;
  lignes: L[];
}

interface LigneInput {
  comedienId?: string | null;
  agentId?: string | null;
  quantite: unknown;
  prixUnit: unknown;
}

/**
 * Payload `sections` envoyé au POST / PUT : `ordre` = position affichée
 * (section et ligne), `sourceId` conservé pour la détection de
 * réordonnancement côté route.
 */
export function buildSectionsPayload<S extends SectionInput<LigneInput>>(sections: S[]) {
  return sections.map((s, si) => ({
    ...s,
    ordre: si,
    lignes: s.lignes.map((l: S["lignes"][number], li) => ({
      ...l,
      // `<select>` HTML envoie "" pour l'option par défaut. On convertit
      // toute valeur falsy ("", null, undefined) en `undefined` pour que
      // optionalFkId côté API la transforme proprement en undefined puis
      // en null Prisma au mapping `?? null`. Envoyer `null` direct est
      // rejeté par le schema Zod (z.string().optional() n'accepte que
      // string|undefined). Voir BUG #3 + régression devis existants.
      comedienId: l.comedienId || undefined,
      agentId: l.agentId || undefined,
      quantite: Number(l.quantite),
      prixUnit: Number(l.prixUnit),
      ordre: li,
    })),
  }));
}
