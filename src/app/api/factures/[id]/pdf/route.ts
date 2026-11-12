export const runtime = "nodejs";

import { requireAuth, handleAuthError } from "@/lib/auth";
import { resolveFacturePdfAccent } from "@/lib/pdf-accent";
import { mentionsLegalesFacture } from "@/lib/mentions-legales";
import { prisma } from "@/lib/prisma";
import { renderToBuffer } from "@react-pdf/renderer";
import { FacturePdf } from "@/components/factures/FacturePdf";
import { facturePdfFilename, contentDisposition } from "@/lib/pdf-filename";
import { factureView, SNAPSHOT_SECTIONS_INCLUDE } from "@/lib/facture-snapshot";
import React from "react";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth("facture:read");
    const { id } = await params;

    const url = new URL(req.url);
    const docIds = url.searchParams.get("docs")?.split(",").filter(Boolean) ?? [];

    const [facture, company] = await Promise.all([
      prisma.facture.findFirst({
        where: { id, companyId: user.companyId },
        include: {
          client: true,
          devis: {
            select: {
              numero: true,
              objet: true,
              totalHt: true,
              sections: {
                orderBy: { ordre: "asc" },
                select: {
                  id: true,
                  titre: true,
                  ordre: true,
                  lignes: {
                    orderBy: { ordre: "asc" },
                    select: {
                      id: true,
                      libelle: true,
                      tag: true,
                      quantite: true,
                      prixUnit: true,
                      total: true,
                      tauxIndexation: true,
                      horsMarge: true,
                      horsCS: true,
                    },
                  },
                },
              },
            },
          },
          // #99 : devis sources d'une facture récapitulative multi-devis.
          devisLinks: {
            select: {
              devis: { select: { id: true, numero: true, objet: true, totalHt: true, remise: true } },
            },
          },
          // IMMUABILITE-FACTURE : sections / lignes figées à l'émission.
          snapshotSections: SNAPSHOT_SECTIONS_INCLUDE,
        },
      }),
      prisma.company.findUnique({
        where: { id: user.companyId },
        select: {
          logoUrl: true,
          pdfAccent: true,
          // C-MENTIONS-LEGALES-EMETTEUR : aperçu du brouillon = pièce émise.
          raisonSociale: true,
          formeJuridique: true,
          capitalSocial: true,
          rcsVille: true,
          rcsNumero: true,
          siren: true,
          siret: true,
        },
      }),
    ]);

    if (!facture) {
      return Response.json({ error: "Facture introuvable" }, { status: 404 });
    }

    // IMMUABILITE-FACTURE : vue figée si la pièce l'est, sinon en direct
    // (numéro de devis normalisé, récap = une ligne par devis au HT net) —
    // rendu identique à avant pour les pièces non figées.
    const view = factureView(facture);
    const factureWithLogo = {
      ...facture,
      client: view.client,
      devis: view.devis,
      devisList: view.devisList,
      logoUrl: company?.logoUrl ?? null,
    };

    const mainBuffer = await renderToBuffer(
      React.createElement(FacturePdf, {
        facture: factureWithLogo,
        // C-PDF-ACCENT-PAR-COMPANY : accent figé à l'émission, sinon réglage société.
        accent: resolveFacturePdfAccent(facture, company?.pdfAccent),
        mentionsLegales: mentionsLegalesFacture(facture, company),
      }) as never
    );

    // C-NOM-FICHIERS-PDF : « F26122 - Client - Titre.pdf » (avec ou sans BDC fusionné).
    const filename = facturePdfFilename({
      numero: facture.numero,
      objet: facture.objet,
      client: view.client,
      devis: view.devis ? { objet: view.devis.objet } : null,
    });

    if (docIds.length === 0) {
      return new Response(new Uint8Array(mainBuffer), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": contentDisposition(filename),
          "X-Filename": encodeURIComponent(filename),
          "Cache-Control": "no-store",
        },
      });
    }

    // Fusionner avec pdf-lib
    const { PDFDocument } = await import("pdf-lib");
    const merged = await PDFDocument.create();

    // 1. Pages de la facture
    const mainPdf = await PDFDocument.load(mainBuffer);
    const mainPages = await merged.copyPages(mainPdf, mainPdf.getPageIndices());
    mainPages.forEach((p) => merged.addPage(p));

    // 2. Documents joints (vérifier ownership)
    const docs = await prisma.document.findMany({
      where: { id: { in: docIds }, companyId: user.companyId },
    });

    for (const doc of docs) {
      const res = await fetch(doc.url);
      if (!res.ok) continue;
      const docBuf = await res.arrayBuffer();
      const docPdf = await PDFDocument.load(docBuf);
      const pages = await merged.copyPages(docPdf, docPdf.getPageIndices());
      pages.forEach((p) => merged.addPage(p));
    }

    const mergedBuf = await merged.save();

    return new Response(mergedBuf, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": contentDisposition(filename),
        "X-Filename": encodeURIComponent(filename),
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleAuthError(err);
  }
}

export const dynamic = "force-dynamic";
