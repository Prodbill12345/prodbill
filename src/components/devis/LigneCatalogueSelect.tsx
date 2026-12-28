"use client";

/**
 * C-CATALOGUE-LIGNES — choix de la catégorie puis de la sous-catégorie d'une
 * ligne de devis. La sous-catégorie pré-remplit la ligne (libellé, quantité,
 * prix pour STUDIO, TAG, cases) ; tout reste modifiable ensuite.
 * Sans catégorie (lignes existantes), la catégorie estimée d'après le TAG est
 * affichée en indication, marquée « estimée ».
 */

import type { CategorieLigne, LigneTag } from "@prisma/client";
import { CATEGORIES, CATEGORIE_LABEL, categorieEstimee, type CatalogueEntree } from "@/lib/catalogue-lignes";

const selectClass =
  "px-2 py-1 border border-brand-rule rounded-[var(--radius-control)] text-xs bg-brand-paper text-brand-ink focus:outline-none focus:ring-1 focus:ring-brand-blue max-w-full";

export function LigneCatalogueSelect({
  catalogue,
  categorie,
  catalogueLigneId,
  tag,
  onCategorie,
  onSousCategorie,
}: {
  catalogue: CatalogueEntree[];
  categorie: CategorieLigne | null | undefined;
  catalogueLigneId: string | null | undefined;
  tag: LigneTag;
  onCategorie: (c: CategorieLigne | null) => void;
  onSousCategorie: (e: CatalogueEntree) => void;
}) {
  const entrees = categorie ? catalogue.filter((e) => e.categorie === categorie) : [];
  // Entrée archivée ou absente du catalogue actif : on garde le choix visible.
  const connue = !!catalogueLigneId && entrees.some((e) => e.id === catalogueLigneId);

  return (
    <div className="col-span-full flex flex-wrap items-center gap-1.5">
      <select
        value={categorie ?? ""}
        onChange={(e) => onCategorie((e.target.value || null) as CategorieLigne | null)}
        aria-label="Catégorie de la ligne"
        className={selectClass}
      >
        <option value="">
          {`Catégorie… (estimée : ${CATEGORIE_LABEL[categorieEstimee(tag)]})`}
        </option>
        {CATEGORIES.map((c) => (
          <option key={c.key} value={c.key}>
            {c.label}
          </option>
        ))}
      </select>
      {categorie && categorie !== "AUTRE" && (
        <select
          value={connue ? catalogueLigneId! : ""}
          onChange={(e) => {
            const entree = entrees.find((x) => x.id === e.target.value);
            if (entree) onSousCategorie(entree);
          }}
          aria-label="Sous-catégorie de la ligne"
          className={selectClass}
          disabled={entrees.length === 0}
          title={entrees.length === 0 ? "Aucune sous-catégorie : ajoutez-les dans Paramètres → Catalogue des lignes" : undefined}
        >
          <option value="">
            {entrees.length === 0 ? "Catalogue vide (Paramètres)" : "Sous-catégorie…"}
          </option>
          {entrees.map((e) => (
            <option key={e.id} value={e.id}>
              {e.libelle}
              {e.prixDefaut != null ? ` — ${e.quantiteDefaut} × ${e.prixDefaut} €` : ""}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
