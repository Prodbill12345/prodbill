/**
 * C-CATALOGUE-LIGNES — modification d'une entrée (renommer, prix, TAG, cases,
 * ordre, archivage). Jamais de suppression : les lignes passées gardent leur
 * sous-catégorie. Les lignes déjà saisies ne sont pas modifiées.
 */
import { requireAuth, handleAuthError } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { z } from "zod";
import { CatalogueEntreeSchema } from "@/lib/catalogue-schema";

const UpdateSchema = CatalogueEntreeSchema.partial();

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth("parametres:edit");
    const { id } = await params;
    const existing = await prisma.catalogueLigne.findFirst({ where: { id, companyId: user.companyId } });
    if (!existing) return Response.json({ error: "Entrée introuvable" }, { status: 404 });

    // .partial() garde les défauts de zod : on ne retient que les clés envoyées.
    const body = await req.json();
    const parsed = UpdateSchema.parse(body);
    const input = Object.fromEntries(
      Object.entries(parsed).filter(([k]) => k in body)
    ) as typeof parsed;

    const entree = await prisma.catalogueLigne.update({ where: { id }, data: input });

    const champs: Record<string, { avant: unknown; apres: unknown }> = {};
    for (const k of Object.keys(input) as (keyof typeof input)[]) {
      const avant = existing[k as keyof typeof existing] ?? null;
      const apres = entree[k as keyof typeof entree] ?? null;
      if (avant !== apres) champs[k] = { avant, apres };
    }
    if (Object.keys(champs).length > 0) {
      await logAudit({
        companyId: user.companyId,
        userId: user.id,
        userName: user.name,
        action: "CATALOGUE_MODIFIE",
        entityType: "CatalogueLigne",
        entityId: id,
        details: { libelle: entree.libelle, champs },
      });
    }
    return Response.json({ data: entree });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json({ error: "Données invalides", details: err.issues }, { status: 400 });
    }
    return handleAuthError(err);
  }
}

export const dynamic = "force-dynamic";
