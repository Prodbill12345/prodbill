import { requireAuth, handleAuthError } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import {
  normalizeCapitalSocial,
  normalizeRcsNumero,
  rcsNumeroError,
  sirenError,
} from "@/lib/mentions-legales";
import { PDF_ACCENT_KEYS } from "@/design/tokens";

const UpdateCompanySchema = z.object({
  name: z.string().min(1).optional(),
  siret: z.string().min(14).optional(),
  tvaIntra: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  postalCode: z.string().optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  iban: z.string().optional(),
  bic: z.string().optional(),
  nomBanque: z.string().optional(),
  logoUrl: z.string().url().nullable().optional(),
  primaryColor: z.string().optional(),
  // C-PDF-ACCENT-PAR-COMPANY : uniquement une clé de la palette curée.
  pdfAccent: z.enum(PDF_ACCENT_KEYS).optional(),
  conditionsPaiement: z.string().optional(),
  // C-MENTIONS-LEGALES-EMETTEUR (vide → null).
  raisonSociale: z.string().max(200).nullable().optional(),
  formeJuridique: z.string().max(50).nullable().optional(),
  capitalSocial: z.string().max(50).nullable().optional(),
  rcsVille: z.string().max(100).nullable().optional(),
  rcsNumero: z.string().max(50).nullable().optional(),
  siren: z.string().max(20).nullable().optional(),
  defaultTauxFg: z.number().min(0).max(1).optional(),
  defaultTauxMarge: z.number().min(0).max(1).optional(),
  defaultTauxCsComedien: z.number().min(0).max(1).optional(),
  defaultTauxCsTech: z.number().min(0).max(1).optional(),
});

export async function GET() {
  try {
    const user = await requireAuth();
    const company = await prisma.company.findUnique({
      where: { id: user.companyId },
    });
    return Response.json({ data: company });
  } catch (err) {
    return handleAuthError(err);
  }
}

export async function PUT(req: Request) {
  try {
    const user = await requireAuth("parametres:edit");
    const body = await req.json();
    const input = UpdateCompanySchema.parse(body);

    // C-MENTIONS-LEGALES-EMETTEUR : SIREN cohérent avec le SIRET (Luhn), n° RCS
    // = SIREN. Contrôlés sur les valeurs finales (PUT partiel).
    const legalKeys = ["raisonSociale", "formeJuridique", "capitalSocial", "rcsVille", "rcsNumero", "siren"] as const;
    for (const k of legalKeys) {
      if (input[k] !== undefined) input[k] = input[k]?.trim() || null;
    }
    // C-CAPITAL-FORMAT : mis en forme à l'enregistrement (« 8 000 € »,
    // « B 452 008 667 »), donc figé propre à l'émission.
    if (input.capitalSocial !== undefined) {
      const capital = normalizeCapitalSocial(input.capitalSocial);
      if (!capital.ok) return Response.json({ error: capital.error }, { status: 400 });
      input.capitalSocial = capital.value;
    }
    if (input.rcsNumero !== undefined) input.rcsNumero = normalizeRcsNumero(input.rcsNumero);
    if (input.siren !== undefined || input.rcsNumero !== undefined || input.siret !== undefined) {
      const current = await prisma.company.findUnique({
        where: { id: user.companyId },
        select: { siret: true, siren: true, rcsNumero: true },
      });
      const siret = input.siret ?? current?.siret ?? "";
      const siren = input.siren !== undefined ? input.siren : current?.siren ?? null;
      const rcsNumero = input.rcsNumero !== undefined ? input.rcsNumero : current?.rcsNumero ?? null;
      const legalError = sirenError(siren, siret) ?? rcsNumeroError(rcsNumero, siren);
      if (legalError) return Response.json({ error: legalError }, { status: 400 });
    }

    const company = await prisma.company.update({
      where: { id: user.companyId },
      data: input,
    });

    return Response.json({ data: company });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json({ error: "Données invalides", details: err.issues }, { status: 400 });
    }
    return handleAuthError(err);
  }
}
export const dynamic = 'force-dynamic';
