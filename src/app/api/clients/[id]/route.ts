import { requireAuth, handleAuthError } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { optionalEmailField, normalizeOptionalEmail } from "@/lib/optional-email";
import { logAudit } from "@/lib/audit";
import { clientAvantApres, FACTURES_CLIENT_EN_DIRECT } from "@/lib/client-audit";

const UpdateClientSchema = z.object({
  name: z.string().min(1).optional(),
  siret: z.string().optional(),
  tvaIntra: z.string().optional(),
  address: z.string().min(1).optional(),
  city: z.string().optional(),
  postalCode: z.string().optional(),
  email: optionalEmailField,
  phone: z.string().optional(),
  tauxFgOverride: z.number().min(0).max(1).nullable().optional(),
  tauxMargeOverride: z.number().min(0).max(1).nullable().optional(),
  notes: z.string().optional(),
});

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth("client:read");
    const { id } = await params;

    const client = await prisma.client.findFirst({
      where: { id, companyId: user.companyId },
      include: {
        devis: {
          include: { client: true },
          orderBy: { createdAt: "desc" },
          take: 10,
        },
        factures: {
          include: { paiements: true },
          orderBy: { createdAt: "desc" },
          take: 10,
        },
      },
    });

    if (!client) {
      return Response.json({ error: "Client introuvable" }, { status: 404 });
    }

    return Response.json({ data: client });
  } catch (err) {
    return handleAuthError(err);
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth("client:edit");
    const { id } = await params;

    const existing = await prisma.client.findFirst({
      where: { id, companyId: user.companyId },
    });

    if (!existing) {
      return Response.json({ error: "Client introuvable" }, { status: 404 });
    }

    const body = await req.json();
    const input = UpdateClientSchema.parse(body);

    const client = await prisma.client.update({
      where: { id },
      data: {
        ...input,
        // email fourni (même vide) → normalise "" en null. Absent → inchangé.
        ...(input.email !== undefined && {
          email: normalizeOptionalEmail(input.email),
        }),
      },
    });

    // IMMUABILITE-FACTURE commit 2 : AuditLog CLIENT_MODIFIE (avant / après).
    const champs = clientAvantApres(existing, client);
    if (Object.keys(champs).length > 0 || (input.notes !== undefined && input.notes !== existing.notes)) {
      const facturesEnDirect = await prisma.facture.count({
        where: { companyId: user.companyId, clientId: id, ...FACTURES_CLIENT_EN_DIRECT },
      });
      await logAudit({
        companyId: user.companyId,
        userId: user.id,
        userName: user.name,
        action: "CLIENT_MODIFIE",
        entityType: "Client",
        entityId: id,
        details: {
          nom: client.name,
          champs,
          ...(input.notes !== undefined && input.notes !== existing.notes && { notesModifiees: true }),
          facturesEmisesEnDirect: facturesEnDirect,
        },
      });
    }

    return Response.json({ data: client });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json({ error: "Données invalides", details: err.issues }, { status: 400 });
    }
    return handleAuthError(err);
  }
}
export const dynamic = 'force-dynamic';
