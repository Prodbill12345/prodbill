/**
 * C-CATALOGUE-LIGNES — « Charger le catalogue de départ » (Paramètres).
 * Crée la liste de la Feuille 1 de Vanda, seulement si la société n'a encore
 * aucune entrée (pas de doublon, pas d'écrasement). Déclenché par Vanda.
 */
import { requireAuth, handleAuthError } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { catalogueDepartData } from "@/lib/catalogue-lignes";

export async function POST() {
  try {
    const user = await requireAuth("parametres:edit");
    const data = catalogueDepartData(user.companyId);
    const created = await prisma.$transaction(async (tx) => {
      const n = await tx.catalogueLigne.count({ where: { companyId: user.companyId } });
      if (n > 0) return null;
      await tx.catalogueLigne.createMany({ data });
      return data.length;
    });
    if (created === null) {
      return Response.json({ error: "Le catalogue contient déjà des entrées." }, { status: 409 });
    }
    await logAudit({
      companyId: user.companyId,
      userId: user.id,
      userName: user.name,
      action: "CATALOGUE_INITIALISE",
      entityType: "CatalogueLigne",
      entityId: user.companyId,
      details: { entrees: created },
    });
    return Response.json({ data: { entrees: created } }, { status: 201 });
  } catch (err) {
    return handleAuthError(err);
  }
}

export const dynamic = "force-dynamic";
