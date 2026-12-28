/**
 * C-CATALOGUE-LIGNES — côté serveur : une ligne ne peut pointer qu'une entrée
 * du catalogue de SA société (sinon le lien est retiré, la catégorie gardée).
 */
import type { CategorieLigne, Prisma, PrismaClient } from "@prisma/client";

type Db = PrismaClient | Prisma.TransactionClient;

export async function catalogueIdsValides(
  db: Db,
  companyId: string,
  sections: { lignes: { catalogueLigneId?: string | null }[] }[] | undefined
): Promise<Set<string>> {
  const ids = [
    ...new Set(
      (sections ?? []).flatMap((s) => s.lignes.map((l) => l.catalogueLigneId)).filter((v): v is string => !!v)
    ),
  ];
  if (ids.length === 0) return new Set();
  const ok = await db.catalogueLigne.findMany({ where: { companyId, id: { in: ids } }, select: { id: true } });
  return new Set(ok.map((e) => e.id));
}

export function categorieLigneData(
  l: { categorie?: CategorieLigne | null; sousCategorie?: string | null; catalogueLigneId?: string | null },
  valides: Set<string>
) {
  return {
    categorie: l.categorie ?? null,
    sousCategorie: l.sousCategorie?.trim() || null,
    catalogueLigneId: l.catalogueLigneId && valides.has(l.catalogueLigneId) ? l.catalogueLigneId : null,
  };
}
