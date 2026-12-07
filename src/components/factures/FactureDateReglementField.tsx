"use client";

import { useState } from "react";
import { isSaisieDateString, saisieDateMessage, saisieInputBounds, toDateInputValue } from "@/lib/date-saisie";

interface FactureDateReglementFieldProps {
  factureId: string;
  initialValue: Date | string | null;
}


export function FactureDateReglementField({ factureId, initialValue }: FactureDateReglementFieldProps) {
  const [value, setValue] = useState(toDateInputValue(initialValue));
  const [error, setError] = useState<string | null>(null);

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
      body: JSON.stringify({ dateReglement: newValue || null }),
    });
    if (!res.ok) {
      // C-DATE-PAIEMENT : message du serveur (futur, avant l'émission…).
      const json = await res.json().catch(() => ({}));
      setError(json.error ?? "Date non enregistrée.");
    }
  }

  return (
    <div className="mt-2 pt-2 border-t border-brand-rule">
      <div className="flex items-center gap-2">
        <label className="text-xs font-medium text-brand-ink-muted shrink-0">Date de règlement</label>
        <input
          type="date"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={(e) => handleSave(e.target.value)}
          {...saisieInputBounds()}
          className="px-2 py-1 text-sm border border-brand-rule rounded-md focus:outline-none focus:ring-1 focus:ring-brand-blue bg-brand-paper"
        />
      </div>
      {error && <p className="text-brand-coral-ink text-xs mt-1">{error}</p>}
    </div>
  );
}
