"use client";

/**
 * C-CATALOGUE-LIGNES — « Catalogue des lignes » dans les Paramètres.
 * Ajouter, renommer, changer quantité / prix / TAG / cases, réordonner,
 * archiver (jamais supprimer). Modifier une entrée ne change pas les lignes
 * déjà saisies sur les devis.
 */

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import type { CategorieLigne, LigneTag } from "@prisma/client";
import { CATALOGUE_DEPART, CATEGORIES } from "@/lib/catalogue-lignes";

interface Entree {
  id: string;
  categorie: CategorieLigne;
  libelle: string;
  quantiteDefaut: number;
  prixDefaut: number | null;
  tag: LigneTag;
  horsMarge: boolean;
  horsCS: boolean;
  ordre: number;
  actif: boolean;
}

const TAG_LABELS: Record<LigneTag, string> = {
  ARTISTE: "Artiste",
  TECHNICIEN_HCS: "Technicien HCS",
  STUDIO: "Studio",
  MUSIQUE: "Musique",
  AGENT: "Agent",
};
const TAGS_SAISIE: LigneTag[] = ["ARTISTE", "TECHNICIEN_HCS", "STUDIO", "MUSIQUE"];

const input =
  "w-full px-2 py-1 border border-brand-rule rounded-[var(--radius-control)] text-sm bg-brand-paper focus:outline-none focus:ring-1 focus:ring-brand-blue disabled:bg-brand-surface disabled:text-brand-ink-muted";

async function api(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "Erreur lors de l'enregistrement");
  return json.data;
}

export function CatalogueSection({ canEdit }: { canEdit: boolean }) {
  const [entrees, setEntrees] = useState<Entree[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [voirArchives, setVoirArchives] = useState(false);
  const [occupe, setOccupe] = useState(false);

  async function charger() {
    try {
      setEntrees(await api("/api/catalogue?tous=1", "GET"));
    } catch (e) {
      setErreur((e as Error).message);
    }
  }
  useEffect(() => {
    charger();
  }, []);

  async function enregistrer(id: string, patch: Partial<Entree>) {
    setErreur(null);
    try {
      const maj: Entree = await api(`/api/catalogue/${id}`, "PUT", patch);
      setEntrees((l) => (l ?? []).map((e) => (e.id === id ? maj : e)));
    } catch (e) {
      setErreur((e as Error).message);
      charger();
    }
  }

  async function initialiser() {
    setOccupe(true);
    setErreur(null);
    try {
      await api("/api/catalogue/initialiser", "POST");
      await charger();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setOccupe(false);
    }
  }

  async function ajouter(categorie: CategorieLigne) {
    setErreur(null);
    try {
      const tag: LigneTag = categorie === "VOIX_OFF" ? "ARTISTE" : categorie === "MUSIQUE" ? "MUSIQUE" : "STUDIO";
      const e: Entree = await api("/api/catalogue", "POST", {
        categorie,
        libelle: "Nouvelle ligne",
        tag,
        prixDefaut: categorie === "STUDIO" ? 0 : null,
      });
      setEntrees((l) => [...(l ?? []), e]);
    } catch (e) {
      setErreur((e as Error).message);
    }
  }

  /** Échange l'ordre avec la voisine (dans la même catégorie). */
  async function deplacer(liste: Entree[], i: number, sens: -1 | 1) {
    const a = liste[i];
    const b = liste[i + sens];
    if (!a || !b) return;
    // Rangs réels échangés (les lignes archivées masquées gardent le leur).
    const [ra, rb] = a.ordre === b.ordre ? [i + sens, i] : [b.ordre, a.ordre];
    await enregistrer(a.id, { ordre: ra });
    await enregistrer(b.id, { ordre: rb });
  }

  // Patch local pendant la saisie, envoi au blur.
  const modifierLocal = (id: string, patch: Partial<Entree>) =>
    setEntrees((l) => (l ?? []).map((e) => (e.id === id ? { ...e, ...patch } : e)));

  return (
    <div className="bg-brand-paper rounded-[var(--radius-card)] border border-brand-rule p-6 space-y-4">
      <div>
        <h3 className="font-semibold text-brand-ink">Catalogue des lignes</h3>
        <p className="text-xs text-brand-ink-muted mt-1">
          Choisies dans le devis (catégorie puis sous-catégorie), elles pré-remplissent la ligne : libellé,
          quantité, prix, TAG et cases. Tout reste modifiable sur le devis. Changer une entrée ici ne modifie
          pas les devis déjà saisis.
        </p>
      </div>

      {erreur && <p className="text-brand-coral-ink text-sm">{erreur}</p>}

      {entrees === null ? (
        <p className="text-sm text-brand-ink-muted">Chargement…</p>
      ) : entrees.length === 0 ? (
        <div className="text-sm text-brand-ink space-y-2">
          <p>Le catalogue est vide.</p>
          {canEdit && (
            <button
              type="button"
              onClick={initialiser}
              disabled={occupe}
              className="px-3 py-2 rounded-[var(--radius-control)] bg-brand-blue text-white text-sm font-medium disabled:opacity-60"
            >
              {occupe ? "Chargement…" : `Charger le catalogue de départ (${CATALOGUE_DEPART.length} lignes)`}
            </button>
          )}
        </div>
      ) : (
        <>
          <label className="flex items-center gap-2 text-xs text-brand-ink-muted">
            <input type="checkbox" checked={voirArchives} onChange={(e) => setVoirArchives(e.target.checked)} />
            Afficher les lignes archivées
          </label>
          {CATEGORIES.filter((c) => c.key !== "AUTRE").map((c) => {
            const liste = entrees
              .filter((e) => e.categorie === c.key && (voirArchives || e.actif))
              .sort((a, b) => a.ordre - b.ordre || a.libelle.localeCompare(b.libelle, "fr"));
            return (
              <div key={c.key} className="space-y-1.5">
                <h4 className="text-sm font-semibold text-brand-ink">{c.label}</h4>
                <div className="grid grid-cols-[1fr_56px_80px_120px_auto_auto_auto] gap-x-2 gap-y-1 items-center text-xs text-brand-ink-muted">
                  <span>Libellé</span>
                  <span className="text-right">Qté</span>
                  <span className="text-right">Prix HT</span>
                  <span>TAG</span>
                  <span title="Hors marge et frais généraux">Hors marge</span>
                  <span title="Exonéré de charges sociales">Exo. CS</span>
                  <span />
                  {liste.map((e, i) => (
                    <div key={e.id} className={`contents ${e.actif ? "" : "opacity-50"}`}>
                      <input
                        className={input}
                        value={e.libelle}
                        disabled={!canEdit}
                        onChange={(ev) => modifierLocal(e.id, { libelle: ev.target.value })}
                        onBlur={(ev) => ev.target.value.trim() && enregistrer(e.id, { libelle: ev.target.value.trim() })}
                        aria-label="Libellé"
                      />
                      <input
                        className={input + " text-right"}
                        type="number"
                        min="0"
                        step="0.25"
                        value={e.quantiteDefaut}
                        disabled={!canEdit}
                        onChange={(ev) => modifierLocal(e.id, { quantiteDefaut: Number(ev.target.value) })}
                        onBlur={(ev) => Number(ev.target.value) > 0 && enregistrer(e.id, { quantiteDefaut: Number(ev.target.value) })}
                        aria-label="Quantité par défaut"
                      />
                      <input
                        className={input + " text-right"}
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="saisi"
                        title="Vide : prix saisi sur le devis"
                        value={e.prixDefaut ?? ""}
                        disabled={!canEdit}
                        onChange={(ev) =>
                          modifierLocal(e.id, { prixDefaut: ev.target.value === "" ? null : Number(ev.target.value) })
                        }
                        onBlur={(ev) =>
                          enregistrer(e.id, { prixDefaut: ev.target.value === "" ? null : Number(ev.target.value) })
                        }
                        aria-label="Prix par défaut"
                      />
                      <select
                        className={input}
                        value={e.tag}
                        disabled={!canEdit}
                        onChange={(ev) => enregistrer(e.id, { tag: ev.target.value as LigneTag })}
                        aria-label="TAG"
                      >
                        {TAGS_SAISIE.map((t) => (
                          <option key={t} value={t}>
                            {TAG_LABELS[t]}
                          </option>
                        ))}
                      </select>
                      <input
                        type="checkbox"
                        className="justify-self-center"
                        checked={e.horsMarge}
                        disabled={!canEdit}
                        onChange={(ev) => enregistrer(e.id, { horsMarge: ev.target.checked })}
                        aria-label="Hors marge"
                      />
                      <input
                        type="checkbox"
                        className="justify-self-center"
                        checked={e.horsCS}
                        disabled={!canEdit}
                        onChange={(ev) => enregistrer(e.id, { horsCS: ev.target.checked })}
                        aria-label="Exonéré de CS"
                      />
                      <div className="flex items-center gap-1">
                        {canEdit && (
                          <>
                            <button type="button" onClick={() => deplacer(liste, i, -1)} disabled={i === 0} aria-label="Monter" className="p-0.5 disabled:opacity-30">
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" onClick={() => deplacer(liste, i, 1)} disabled={i === liste.length - 1} aria-label="Descendre" className="p-0.5 disabled:opacity-30">
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => enregistrer(e.id, { actif: !e.actif })}
                              className="text-xs text-brand-blue hover:underline ml-1"
                            >
                              {e.actif ? "Archiver" : "Réactiver"}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => ajouter(c.key)}
                    className="inline-flex items-center gap-1 text-xs text-brand-blue hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" /> Ajouter une ligne {c.label.toLowerCase()}
                  </button>
                )}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
