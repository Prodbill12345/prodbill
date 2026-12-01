"use client";

import { useState } from "react";
import { isSaisieDateString, saisieDateMessage, saisieInputBounds, toDateInputValue } from "@/lib/date-saisie";
import { AlertTriangle } from "lucide-react";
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

/**
 * Permet la modification de la date d'émission depuis la fiche facture.
 *
 * Affiche un warning visuel si la facture est post-émission
 * (statut ≠ BROUILLON), car modifier `dateEmission` après émission
 * peut violer l'immutabilité légale (art. 289 CGI). On laisse passer
 * pour permettre la correction de coquilles, mais l'API trace via
 * AuditLog `FACTURE_DATE_EMISSION_MODIFIED`.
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
    if (!res.ok) setError("Date non enregistrée.");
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
      {isPostEmission && (
        <div className="flex items-start gap-1.5 text-[11px] text-brand-ink bg-status-partial-bg border border-status-partial-bg rounded-md px-2 py-1.5">
          <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0 text-brand-ink" />
          <span>
            Cette facture est <strong>{statut.toLowerCase().replace("_", " ")}</strong>.
            Modifier la date d&apos;émission peut violer l&apos;immutabilité légale
            (art. 289 CGI). L&apos;action est tracée dans AuditLog.
          </span>
        </div>
      )}
    </div>
  );
}
