import { requireAuth, handleAuthError } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { calculerDevis } from "@/lib/calculations";
import {
  optionalFkId,
  periodeExploitationFields,
  saisieDate,
  validatePeriodeExploitation,
  validateTvaMention,
} from "@/lib/zod-helpers";
import { del } from "@vercel/blob";
import { chargerDevisVerrou } from "@/lib/devis-verrou-db";
import { modificationsSignalees } from "@/lib/devis-verrou";
import { logAudit } from "@/lib/audit";
import { refreshBrouillonFacturesForDevis } from "@/lib/facture-recompute";
import { z } from "zod";
import { catalogueIdsValides, categorieLigneData } from "@/lib/catalogue-lignes-db";

const LigneSchema = z.object({
  id: z.string().optional(),
  libelle: z.string().min(1),
  tag: z.enum(["ARTISTE", "TECHNICIEN_HCS", "STUDIO", "MUSIQUE", "AGENT"]),
  quantite: z.number().positive(),
  prixUnit: z.number().min(0),
  tauxIndexation: z.number().min(0).max(100).default(0),
  comedienId: optionalFkId,
  agentId: optionalFkId,
  horsMarge: z.boolean().optional().default(false),
  // FEAT-LIGNE-HORS-CS : exclut la ligne de la base des charges sociales.
  horsCS: z.boolean().optional().default(false),
  // C-CATALOGUE-LIGNES : étiquettes d'analyse (sans effet sur les calculs).
  categorie: z.enum(["VOIX_OFF", "STUDIO", "MUSIQUE", "AUTRE"]).nullable().optional(),
  sousCategorie: z.string().trim().max(200).nullable().optional(),
  catalogueLigneId: optionalFkId,
  ordre: z.number().int(),
});

const SectionSchema = z.object({
  id: z.string().optional(),
  // Id de la DevisSection d'origine (builder en édition) : détection d'un
  // réordonnancement (C-DEVIS-SECTIONS-REORDER).
  sourceId: z.string().optional(),
  titre: z.string().min(1),
  ordre: z.number().int(),
  lignes: z.array(LigneSchema),
});

const UpdateDevisSchema = z.object({
  // Changement de client en édition (BUG-DEVIS-EDIT-CLIENT). Absent du schéma
  // auparavant → zod le strippait silencieusement, l'update ne le voyait jamais.
  clientId: z.string().min(1).optional(),
  objet: z.string().min(1).optional(),
  description: z.string().optional(),
  nomProjet: z.string().optional(),
  refDevis: z.string().optional(),
  annee: z.number().int().min(2000).max(2100).nullable().optional(),
  tauxCsComedien: z.number().min(0).max(1).optional(),
  tauxCsTech: z.number().min(0).max(1).optional(),
  tauxFg: z.number().min(0).max(1).optional(),
  tauxMarge: z.number().min(0).max(1).optional(),
  // TVA personnalisable (FIX 2). Pourcentage entier 0..100.
  tauxTva: z.number().min(0).max(100).optional(),
  // Mention légale TVA (utile uniquement si tauxTva=0)
  tvaMention: z.string().nullable().optional(),
  // <input type="date"> envoie "YYYY-MM-DD", pas un ISO datetime complet
  dateEmission: saisieDate,
  dateValidite: saisieDate,
  dateSeance: saisieDate,
  ...periodeExploitationFields,
  notes: z.string().optional(),
  remise: z.number().min(0).optional(),
  sections: z.array(SectionSchema).optional(),
}).superRefine((data, ctx) => {
  validatePeriodeExploitation(data, ctx);
  validateTvaMention(data, ctx);
});

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth("devis:read");
    const { id } = await params;

    const devis = await prisma.devis.findFirst({
      where: { id, companyId: user.companyId },
      include: {
        client: true,
        sections: {
          include: { lignes: { orderBy: { ordre: "asc" } } },
          orderBy: { ordre: "asc" },
        },
        bdc: true,
        factures: { include: { paiements: true } },
      },
    });

    if (!devis) {
      return Response.json({ error: "Devis introuvable" }, { status: 404 });
    }

    return Response.json({ data: devis });
  } catch (err) {
    return handleAuthError(err);
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth("devis:edit");
    const { id } = await params;

    // Vérifier que le devis appartient à cette société et est éditable
    const existing = await prisma.devis.findFirst({
      where: { id, companyId: user.companyId },
      // #99 : on compte aussi les liens FactureDevis (factures récap multi-devis
      // où devisId n'est pas renseigné) en plus des factures mono.
      include: {
        // IMMUABILITE-FACTURE commit 2 : contenu des sections pour comparer
        // avec la modification reçue (verrou métier).
        sections: {
          orderBy: { ordre: "asc" },
          select: {
            id: true,
            titre: true,
            lignes: {
              orderBy: { ordre: "asc" },
              select: {
                libelle: true,
                tag: true,
                quantite: true,
                prixUnit: true,
                tauxIndexation: true,
                horsMarge: true,
                horsCS: true,
              },
            },
          },
        },
      },
    });

    if (!existing) {
      return Response.json({ error: "Devis introuvable" }, { status: 404 });
    }

    const body = await req.json();
    const input = UpdateDevisSchema.parse(body);
    // C-CATALOGUE-LIGNES : liens catalogue limités à la société.
    const catalogueIds = await catalogueIdsValides(prisma, user.companyId, input.sections);

    // IMMUABILITE-FACTURE commit 2 — verrou métier (src/lib/devis-verrou.ts) :
    // calculé sur les pièces mono ET récap, avoirs compris.
    const verrou = await chargerDevisVerrou(prisma, user.companyId, id);
    const refuser = async (champ: string, message: string) => {
      await logAudit({
        companyId: user.companyId,
        userId: user.id,
        userName: user.name,
        action: "DEVIS_VERROU_REFUS",
        entityType: "Devis",
        entityId: id,
        devisId: id,
        details: { numero: existing.numero, niveau: verrou.niveau, champ, pieces: verrou.pieces },
      });
      return Response.json({ error: message }, { status: 400 });
    };

    // Changement de client (BUG-DEVIS-EDIT-CLIENT) : refusé dès qu'une pièce
    // existe, brouillon compris (décision 2), sauf pièces figées annulées.
    const clientChange = input.clientId !== undefined && input.clientId !== existing.clientId;
    if (clientChange) {
      if (!verrou.clientModifiable) {
        return refuser(
          "clientId",
          "Impossible de changer le client : une facture a déjà été créée depuis ce devis."
        );
      }
      // Le nouveau client doit appartenir à la même société (miroir du POST).
      const client = await prisma.client.findFirst({
        where: { id: input.clientId, companyId: user.companyId },
        select: { id: true },
      });
      if (!client) {
        return Response.json({ error: "Client introuvable" }, { status: 404 });
      }
    }

    // Variante « avertir » : montants, sections (contenu, et ordre en
    // HISTORIQUE), objet ne sont plus refusés ; comparés au contenu en base
    // (l'éditeur renvoie tout) et tracés dans DEVIS_UPDATED.
    const champsSignales = modificationsSignalees(
      verrou,
      {
        objet: existing.objet,
        tauxCsComedien: existing.tauxCsComedien,
        tauxCsTech: existing.tauxCsTech,
        tauxFg: existing.tauxFg,
        tauxMarge: existing.tauxMarge,
        tauxTva: existing.tauxTva,
        remise: existing.remise,
        sections: existing.sections,
      },
      input
    );

    // Recalculer si les sections sont mises à jour
    let totaux = {};
    if (input.sections) {
      const allLignes = input.sections.flatMap((s) => s.lignes);
      const taux = {
        tauxCsComedien: input.tauxCsComedien ?? existing.tauxCsComedien,
        tauxCsTech: input.tauxCsTech ?? existing.tauxCsTech,
        tauxFg: input.tauxFg ?? existing.tauxFg,
        tauxMarge: input.tauxMarge ?? existing.tauxMarge,
      };
      const remise = input.remise ?? existing.remise;
      const tauxTva = input.tauxTva ?? existing.tauxTva;
      const { indexationsArtiste: _ia, indexationsMusique: _im, ...totauxPrisma } = calculerDevis(
        allLignes,
        taux,
        remise,
        tauxTva
      );
      totaux = totauxPrisma;
    }

    // Mettre à jour le devis avec remplacement des sections
    const devis = await prisma.$transaction(async (tx) => {
      if (input.sections) {
        // Supprimer les anciennes sections (cascade supprime les lignes)
        await tx.devisSection.deleteMany({ where: { devisId: id } });
      }

      const updated = await tx.devis.update({
        where: { id },
        data: {
          ...(clientChange && { clientId: input.clientId }),
          ...(input.objet && { objet: input.objet }),
          ...(input.description !== undefined && { description: input.description }),
          ...(input.nomProjet !== undefined && { nomProjet: input.nomProjet }),
          ...(input.refDevis !== undefined && { refDevis: input.refDevis }),
          ...(input.annee !== undefined && { annee: input.annee }),
          ...(input.tauxCsComedien !== undefined && { tauxCsComedien: input.tauxCsComedien }),
          ...(input.tauxCsTech !== undefined && { tauxCsTech: input.tauxCsTech }),
          ...(input.tauxFg !== undefined && { tauxFg: input.tauxFg }),
          ...(input.tauxMarge !== undefined && { tauxMarge: input.tauxMarge }),
          ...(input.tauxTva !== undefined && { tauxTva: input.tauxTva }),
          // tvaMention : forcé à null si TVA != 0 (cleanup automatique
          // quand l'utilisateur quitte le mode "TVA non applicable")
          ...(input.tauxTva !== undefined && {
            tvaMention: input.tauxTva === 0 ? input.tvaMention?.trim() || null : null,
          }),
          ...(input.dateEmission !== undefined && {
            dateEmission: input.dateEmission ? new Date(input.dateEmission) : null,
          }),
          ...(input.dateValidite !== undefined && {
            dateValidite: input.dateValidite ? new Date(input.dateValidite) : null,
          }),
          ...(input.dateSeance !== undefined && {
            dateSeance: input.dateSeance ? new Date(input.dateSeance) : null,
          }),
          ...(input.periodeExploitationDebut !== undefined && {
            periodeExploitationDebut: input.periodeExploitationDebut
              ? new Date(input.periodeExploitationDebut)
              : null,
          }),
          ...(input.periodeExploitationFin !== undefined && {
            periodeExploitationFin: input.periodeExploitationFin
              ? new Date(input.periodeExploitationFin)
              : null,
          }),
          ...(input.periodeExploitationLibelle !== undefined && {
            periodeExploitationLibelle:
              input.periodeExploitationLibelle?.trim() || null,
          }),
          ...(input.notes !== undefined && { notes: input.notes }),
          ...(input.remise !== undefined && { remise: input.remise }),
          ...totaux,
          ...(input.sections && {
            sections: {
              // Phase 1 multi-tenant : companyId injecté sur les nested
              create: input.sections.map((section) => ({
                companyId: user.companyId,
                titre: section.titre,
                ordre: section.ordre,
                lignes: {
                  create: section.lignes.map((ligne) => ({
                    companyId: user.companyId,
                    libelle: ligne.libelle,
                    tag: ligne.tag,
                    quantite: ligne.quantite,
                    prixUnit: ligne.prixUnit,
                    total: ligne.quantite * ligne.prixUnit,
                    tauxIndexation: ligne.tauxIndexation ?? 0,
                    comedienId: ligne.comedienId ?? null,
                    agentId: ligne.agentId ?? null,
                    horsMarge: ligne.horsMarge ?? false,
                    horsCS: ligne.horsCS ?? false,
                    ...categorieLigneData(ligne, catalogueIds),
                    ordre: ligne.ordre,
                  })),
                },
              })),
            },
          }),
        },
        include: {
          client: true,
          sections: {
            include: { lignes: { orderBy: { ordre: "asc" } } },
            orderBy: { ordre: "asc" },
          },
        },
      });

      // #99 (BUG-RECAP-BROUILLON-STALE) : rafraîchir les totaux des factures
      // BROUILLON liées à ce devis (mono ou récap) pour qu'elles reflètent
      // l'édition. Les factures émises ne sont jamais touchées (figées).
      await refreshBrouillonFacturesForDevis(tx, user.companyId, id);

      return updated;
    });

    // AuditLog DEVIS_UPDATED : champs modifiés, avant / après.
    const avantApres: Record<string, { avant: unknown; apres: unknown }> = {};
    const suivis = [
      "clientId", "objet", "nomProjet", "refDevis", "annee", "tauxCsComedien", "tauxCsTech",
      "tauxFg", "tauxMarge", "tauxTva", "tvaMention", "remise", "totalHt", "totalTtc",
      "dateEmission", "dateValidite", "dateSeance", "periodeExploitationDebut",
      "periodeExploitationFin", "periodeExploitationLibelle",
    ] as const;
    const norm = (v: unknown) => (v instanceof Date ? v.toISOString() : v ?? null);
    for (const k of suivis) {
      const avant = norm((existing as Record<string, unknown>)[k]);
      const apres = norm((devis as Record<string, unknown>)[k]);
      if (JSON.stringify(avant) !== JSON.stringify(apres)) avantApres[k] = { avant, apres };
    }
    const nbLignes = (secs: { lignes: unknown[] }[]) => secs.reduce((n, s) => n + s.lignes.length, 0);
    await logAudit({
      companyId: user.companyId,
      userId: user.id,
      userName: user.name,
      action: "DEVIS_UPDATED",
      entityType: "Devis",
      entityId: id,
      devisId: id,
      details: {
        numero: devis.numero,
        niveauVerrou: verrou.niveau,
        ...(champsSignales.length > 0 && {
          modificationSurFacturesEmises: { pieces: verrou.pieces, champs: champsSignales },
        }),
        champs: avantApres,
        ...(input.description !== undefined && input.description !== existing.description && { descriptionModifiee: true }),
        ...(input.notes !== undefined && input.notes !== existing.notes && { notesModifiees: true }),
        ...(input.sections && {
          sections: {
            avant: { sections: existing.sections.length, lignes: nbLignes(existing.sections) },
            apres: { sections: devis.sections.length, lignes: nbLignes(devis.sections) },
          },
        }),
      },
    });

    return Response.json({ data: devis });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json({ error: "Données invalides", details: err.issues }, { status: 400 });
    }
    return handleAuthError(err);
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth("devis:delete");
    const { id } = await params;

    const existing = await prisma.devis.findFirst({
      where: { id, companyId: user.companyId },
    });

    if (!existing) {
      return Response.json({ error: "Devis introuvable" }, { status: 404 });
    }

    if (existing.statut !== "BROUILLON") {
      return Response.json(
        { error: "Seuls les brouillons peuvent être supprimés" },
        { status: 403 }
      );
    }

    // Cleanup blob BDC client si présent — tolérant pour ne pas
    // bloquer la suppression du devis (le blob peut déjà avoir
    // disparu côté Vercel).
    if (existing.bdcClientUrl) {
      try {
        await del(existing.bdcClientUrl, {
          token: process.env.BLOB_READ_WRITE_TOKEN,
        });
      } catch (err) {
        console.warn(
          `[DELETE devis ${id}] del() bdcClient blob échoué: ${String(err)}`
        );
      }
    }

    await prisma.devis.delete({ where: { id } });
    // AuditLog sans devisId : ON DELETE SET NULL l'effacerait aussitôt ;
    // l'id du devis vit dans entityId.
    await logAudit({
      companyId: user.companyId,
      userId: user.id,
      userName: user.name,
      action: "DEVIS_SUPPRIME",
      entityType: "Devis",
      entityId: id,
      details: {
        numero: existing.numero,
        clientId: existing.clientId,
        objet: existing.objet,
        totalHt: existing.totalHt,
        statut: existing.statut,
      },
    });
    return Response.json({ success: true });
  } catch (err) {
    return handleAuthError(err);
  }
}
export const dynamic = 'force-dynamic';
