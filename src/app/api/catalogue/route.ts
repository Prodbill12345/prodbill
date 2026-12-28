/**
 * C-CATALOGUE-LIGNES — catalogue de lignes de la société.
 * GET : entrées actives (DevisBuilder) ; ?tous=1 : archives comprises (Paramètres).
 * POST : ajout d'une entrée (admin).
 */
import { requireAuth, handleAuthError } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { z } from "zod";
import { CatalogueEntreeSchema } from "@/lib/catalogue-schema";

export async function GET(req: Request) {
  try {
    const user = await requireAuth("devis:read");
    const tous = new URL(req.url).searchParams.get("tous") === "1";
    const data = await prisma.catalogueLigne.findMany({
      where: { companyId: user.companyId, ...(tous ? {} : { actif: true }) },
      orderBy: [{ categorie: "asc" }, { ordre: "asc" }, { libelle: "asc" }],
    });
    return Response.json({ data });
  } catch (err) {
    return handleAuthError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuth("parametres:edit");
    const input = CatalogueEntreeSchema.parse(await req.json());
    const dernier = await prisma.catalogueLigne.findFirst({
      where: { companyId: user.companyId, categorie: input.categorie },
      orderBy: { ordre: "desc" },
      select: { ordre: true },
    });
    const entree = await prisma.catalogueLigne.create({
      data: { ...input, companyId: user.companyId, ordre: input.ordre ?? (dernier ? dernier.ordre + 1 : 0), actif: true },
    });
    await logAudit({
      companyId: user.companyId,
      userId: user.id,
      userName: user.name,
      action: "CATALOGUE_AJOUT",
      entityType: "CatalogueLigne",
      entityId: entree.id,
      details: { categorie: entree.categorie, libelle: entree.libelle, prixDefaut: entree.prixDefaut, tag: entree.tag },
    });
    return Response.json({ data: entree }, { status: 201 });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json({ error: "Données invalides", details: err.issues }, { status: 400 });
    }
    return handleAuthError(err);
  }
}

export const dynamic = "force-dynamic";
