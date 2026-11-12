import { requireAuth, handleAuthError } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { toPdfAccentKey } from "@/lib/pdf-accent";
import { mentionsEmetteurFromCompany } from "@/lib/mentions-legales";
import { buildFactureSnapshot, isFrozen } from "@/lib/facture-snapshot";

/**
 * POST /api/factures/[id]/avoir
 * Génère un avoir (crédit note) depuis une facture émise.
 * L'avoir reprend les montants inversés (négatifs).
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth("facture:create");
    const { id } = await params;

    const facture = await prisma.facture.findFirst({
      where: { id, companyId: user.companyId },
      include: {
        client: true,
        devis: { select: { numero: true, objet: true, totalHt: true } },
      },
    });

    if (!facture) {
      return Response.json({ error: "Facture introuvable" }, { status: 404 });
    }

    if (facture.statut !== "EMISE" && facture.statut !== "PAYEE" && facture.statut !== "PAYEE_PARTIEL") {
      return Response.json(
        { error: "Un avoir ne peut être généré que depuis une facture émise" },
        { status: 400 }
      );
    }

    if (facture.type === "AVOIR") {
      return Response.json(
        { error: "Impossible de générer un avoir depuis un avoir" },
        { status: 400 }
      );
    }

    // La facture source est émise → elle a forcément un numéro. Garde-fou
    // défensif (numero nullable depuis #98).
    if (!facture.numero) {
      return Response.json(
        { error: "La facture source n'a pas de numéro (brouillon) — émission requise" },
        { status: 400 }
      );
    }

    // Vérifier qu'un avoir n'existe pas déjà pour cette facture
    // (on utilise le numero préfixé AV-). #98 : l'avoir dérive son numéro de
    // la facture source, il ne consomme pas le Counter FACTURE (un futur type
    // AVOIR aura son propre compteur + préfixe "A").
    const avoirNumero = `AV-${facture.numero}`;
    const existingAvoir = await prisma.facture.findFirst({
      where: { companyId: user.companyId, numero: avoirNumero },
    });
    if (existingAvoir) {
      return Response.json(
        { error: "Un avoir existe déjà pour cette facture" },
        { status: 409 }
      );
    }

    // L'avoir reprend les montants en négatif
    const totalHt = -Math.abs(facture.totalHt);
    const tva = -Math.abs(facture.tva);
    const totalTtc = -Math.abs(facture.totalTtc);

    const companyAccent = facture.pdfAccent
      ? null
      : await prisma.company.findUnique({
          where: { id: user.companyId },
          select: { pdfAccent: true },
        });

    const companyLegal = facture.raisonSocialeEmetteur
      ? null
      : await prisma.company.findUnique({
          where: { id: user.companyId },
          select: {
            raisonSociale: true,
            formeJuridique: true,
            capitalSocial: true,
            rcsVille: true,
            rcsNumero: true,
            siren: true,
            siret: true,
          },
        });
    // IMMUABILITE-FACTURE : l'avoir est émis dès sa création, il est figé
    // aussitôt. Il reprend le client et la référence devis de la facture
    // qu'il annule — version figée si elle l'est, sinon en direct. Rendu :
    // une ligne unique (pas de sections).
    const avoirSnapshot = buildFactureSnapshot({
      client: facture.client,
      devis: isFrozen(facture)
        ? facture.snapshotDevisNumero !== null || facture.snapshotDevisTotalHt !== null
          ? { numero: facture.snapshotDevisNumero, objet: facture.snapshotDevisObjet ?? "", totalHt: facture.snapshotDevisTotalHt ?? 0, sections: [] }
          : null
        : facture.devis
          ? { ...facture.devis, sections: [] }
          : null,
      recap: null,
      at: new Date(),
    });
    const avoirScalars = isFrozen(facture)
      ? {
          ...avoirSnapshot.scalars,
          clientNom: facture.clientNom ?? facture.client.name,
          clientAdresse: facture.clientAdresse ?? "",
          clientCodePostal: facture.clientCodePostal ?? "",
          clientVille: facture.clientVille ?? "",
          clientSiret: facture.clientSiret,
          clientSiren: facture.clientSiren,
          clientTvaIntra: facture.clientTvaIntra,
          clientEmail: facture.clientEmail,
        }
      : avoirSnapshot.scalars;

    const avoir = await prisma.facture.create({
      data: {
        companyId: user.companyId,
        clientId: facture.clientId,
        devisId: facture.devisId,
        // #99 : miroir FactureDevis (uniquement si la source pointe un devis).
        ...(facture.devisId
          ? { devisLinks: { create: { devisId: facture.devisId } } }
          : {}),
        numero: avoirNumero,
        type: "AVOIR",
        statut: "EMISE",
        totalHt,
        tva,
        totalTtc,
        // C-MENTION-TVA-0 : l'avoir reprend le taux et le motif de la facture
        // annulée (sinon défaut schéma 20 % : « TVA 20 % » imprimé sur l'avoir
        // d'une facture à 0 %).
        tauxTva: facture.tauxTva,
        tvaMention: facture.tvaMention,
        // C-MENTIONS-LEGALES-EMETTEUR : celles de la facture annulée si elle
        // les porte, sinon les Paramètres actuels (l'avoir est émis ce jour).
        ...(facture.raisonSocialeEmetteur
          ? {
              raisonSocialeEmetteur: facture.raisonSocialeEmetteur,
              formeJuridiqueEmetteur: facture.formeJuridiqueEmetteur,
              capitalSocialEmetteur: facture.capitalSocialEmetteur,
              rcsEmetteur: facture.rcsEmetteur,
              sirenEmetteur: facture.sirenEmetteur,
            }
          : companyLegal
            ? mentionsEmetteurFromCompany(companyLegal)
            : {}),
        dateEmission: new Date(),
        // Snapshot des mentions légales
        siretEmetteur: facture.siretEmetteur,
        tvaIntraEmetteur: facture.tvaIntraEmetteur,
        ibanEmetteur: facture.ibanEmetteur,
        bicEmetteur: facture.bicEmetteur,
        conditionsPaiement: facture.conditionsPaiement,
        nomEmetteur: facture.nomEmetteur,
        adresseEmetteur: facture.adresseEmetteur,
        emiseAt: new Date(),
        ...avoirScalars,
        // C-PDF-ACCENT-PAR-COMPANY : l'avoir reprend l'accent de la facture
        // qu'il annule (pièces appariées) ; à défaut, le réglage actuel.
        pdfAccent: toPdfAccentKey(facture.pdfAccent ?? companyAccent?.pdfAccent),
        createdById: user.id,
      },
      include: { client: true, devis: true },
    });

    // Annuler la facture source si elle n'est pas déjà payée
    if (facture.statut === "EMISE") {
      await prisma.facture.update({
        where: { id },
        data: { statut: "ANNULEE" },
      });
    }

    await logAudit({
      companyId: user.companyId,
      userId: user.id,
      userName: user.name,
      action: "AVOIR_CREE",
      entityType: "Facture",
      entityId: avoir.id,
      details: {
        numero: avoir.numero,
        factureSourceId: id,
        factureSourceNumero: facture.numero,
        totalHt: avoir.totalHt,
      },
      factureId: avoir.id,
    });

    return Response.json({ data: avoir }, { status: 201 });
  } catch (err) {
    return handleAuthError(err);
  }
}
export const dynamic = 'force-dynamic';
