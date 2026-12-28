"use client";

import { useState } from "react";
import { isSaisieDateString, saisieDateMessage, saisieInputBounds, toDateInputValue } from "@/lib/date-saisie";
import type { FactureStatut } from "@prisma/client";

interface FactureDateEmissionFieldProps {
  factureId: string;
  initialValue: Date | string | null;
  statut: FactureStatut;
}


const POST_EMISSION_STATUTS: FactureStatut[] = [
  "EMISE",
  "PAYEE_PARTIEL",
  "PAYEE",
  "EN_RETARD",
  "ANNULEE",
];

function formatDateFr(ymd: string): string {
  if (!ymd) return "—";
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
}

/**
 * Date d'émission depuis la fiche facture : modifiable sur un brouillon
 * seulement. Après émission elle est figée (IMMUABILITE-FACTURE commit 2,
 * décision C-ECHEANCE : F26006 et F26101 avaient été redatées ainsi) ; la
 * route PUT refuse aussi. Les corrections de dates historiques passent par le
 * backfill (script tracé), pas par l'écran.
 */
export function FactureDateEmissionField({
  factureId,
  initialValue,
  statut,
}: FactureDateEmissionFieldProps) {
  const [value, setValue] = useState(toDateInputValue(initialValue));
  const [error, setError] = useState<string | null>(null);
  const isPostEmission = POST_EMISSION_STATUTS.includes(statut);

  async function handleSave(newValue: string) {
    if (newValue === toDateInputValue(initialValue)) return;
    // C-DATES-GARDE-FOU : année hors [année − 5 ; + 10] refusée (la saisie
    // clavier de <input type="date"> accepte « 72026 »).
    if (newValue && !isSaisieDateString(newValue)) {
      setError(saisieDateMessage());
      return;
    }
    setError(null);
    const res = await fetch(`/api/factures/${factureId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dateEmission: newValue || null }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      setError(err?.error ?? "Date non enregistrée.");
    }
  }

  if (isPostEmission) {
    return (
      <div className="mt-2 pt-2 border-t border-brand-rule flex items-center gap-2">
        <span className="text-xs font-medium text-brand-ink-muted shrink-0">Date d&apos;émission</span>
        <span className="text-sm text-brand-ink">{formatDateFr(value)}</span>
        <span className="text-[11px] text-brand-ink-muted">(figée à l&apos;émission)</span>
      </div>
    );
  }

  return (
    <div className="space-y-2 mt-2 pt-2 border-t border-brand-rule">
      <div className="flex items-center gap-2">
        <label className="text-xs font-medium text-brand-ink-muted shrink-0">
          Date d&apos;émission
        </label>
        <input
          type="date"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={(e) => handleSave(e.target.value)}
          {...saisieInputBounds()}
          className="px-2 py-1 text-sm border border-brand-rule rounded-md focus:outline-none focus:ring-1 focus:ring-brand-blue bg-brand-paper"
        />
      </div>
      {error && <p className="text-brand-coral-ink text-xs">{error}</p>}
    </div>
  );
}
