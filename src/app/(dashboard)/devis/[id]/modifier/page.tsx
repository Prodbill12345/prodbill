import { prisma } from "@/lib/prisma";
import { scopedPrisma } from "@/lib/scoped-prisma";
import { getCurrentUser } from "@/lib/auth-context";
import { isHistoricalImport } from "@/lib/historical-import";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { DevisBuilder } from "@/components/devis/DevisBuilder";
import { toDateInputValue } from "@/lib/date-saisie";
import { chargerDevisVerrou } from "@/lib/devis-verrou-db";
import { devisVerrouBandeau } from "@/lib/devis-verrou";

export default async function ModifierDevisPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  const company = await prisma.company.findUnique({
    where: { id: user.companyId },
  });
  if (!company) redirect("/sign-in");

  const db = scopedPrisma(user.companyId);
  const devis = await db.devis.findFirst({
    where: { id },
    include: {
      sections: {
        include: { lignes: { orderBy: { ordre: "asc" } } },
        orderBy: { ordre: "asc" },
      },
    },
  });

  if (!devis) notFound();

  // IMMUABILITE-FACTURE commit 2 : verrou métier (même calcul que la route PUT).
  const verrou = await chargerDevisVerrou(prisma, user.companyId, id);

  const [clients, agents, comediens, catalogue] = await Promise.all([
    db.client.findMany({
      orderBy: { name: "asc" },
    }),
    db.agent.findMany({
      select: { id: true, nom: true, prenom: true, agence: true },
      orderBy: [{ agence: "asc" }, { nom: "asc" }],
    }),
    db.comedien.findMany({
      // agentId : auto-sélection de l'agent depuis le comédien (DevisBuilder).
      select: { id: true, prenom: true, nom: true, agentId: true },
      orderBy: [{ nom: "asc" }, { prenom: "asc" }],
    }),
    db.catalogueLigne.findMany({
      // C-CATALOGUE-LIGNES : entrées actives, pour le DevisBuilder.
      where: { actif: true },
      select: { id: true, categorie: true, libelle: true, quantiteDefaut: true, prixDefaut: true, tag: true, horsMarge: true, horsCS: true },
      orderBy: [{ categorie: "asc" }, { ordre: "asc" }, { libelle: "asc" }],
    }),
  ]);

  const defaultTaux = {
    tauxCsComedien: company.defaultTauxCsComedien,
    tauxCsTech: company.defaultTauxCsTech,
    tauxFg: company.defaultTauxFg,
    tauxMarge: company.defaultTauxMarge,
  };

  const initialData = {
    clientId: devis.clientId,
    objet: devis.objet,
    description: devis.description,
    annee: devis.annee,
    tauxCsComedien: devis.tauxCsComedien,
    tauxCsTech: devis.tauxCsTech,
    tauxFg: devis.tauxFg,
    tauxMarge: devis.tauxMarge,
    tauxTva: devis.tauxTva,
    tvaMention: devis.tvaMention,
    // Date illisible en base (ex. séance 72026-07-07 sur D26432 / D26433,
    // fin de période 42027 sur D26018) → champ vide à ressaisir, au lieu d'un
    // RangeError sur toISOString() qui faisait tomber la page
    // (C-DATES-GARDE-FOU, BUG-FACTURE-PERIODE-FIN-INVALIDE).
    dateEmission: toDateInputValue(devis.dateEmission) || null,
    dateValidite: toDateInputValue(devis.dateValidite) || null,
    dateSeance: toDateInputValue(devis.dateSeance) || null,
    periodeExploitationDebut: toDateInputValue(devis.periodeExploitationDebut) || null,
    periodeExploitationFin: toDateInputValue(devis.periodeExploitationFin) || null,
    periodeExploitationLibelle: devis.periodeExploitationLibelle,
    notes: devis.notes,
    remise: devis.remise ?? 0,
    bdcClientUrl: devis.bdcClientUrl,
    bdcClientFilename: devis.bdcClientFilename,
    bdcClientUploadedAt:
      devis.bdcClientUploadedAt && !Number.isNaN(devis.bdcClientUploadedAt.getTime())
        ? devis.bdcClientUploadedAt.toISOString()
        : null,
    sections: devis.sections.map((s) => ({
      sourceId: s.id,
      titre: s.titre,
      lignes: s.lignes.map((l) => ({
        libelle: l.libelle,
        tag: l.tag as "ARTISTE" | "TECHNICIEN_HCS" | "STUDIO" | "MUSIQUE" | "AGENT",
        quantite: l.quantite,
        prixUnit: l.prixUnit,
        comedienId: l.comedienId,
        agentId: l.agentId,
        tauxIndexation: l.tauxIndexation ?? 0,
        horsMarge: l.horsMarge,
        horsCS: l.horsCS,
        categorie: l.categorie,
        sousCategorie: l.sousCategorie,
        catalogueLigneId: l.catalogueLigneId,
      })),
    })),
  };

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/devis/${id}`}
          className="inline-flex items-center gap-1 text-sm text-brand-ink-muted hover:text-brand-ink mb-4"
        >
          <ChevronLeft className="w-4 h-4" />
          {devis.numero ?? "Brouillon"}
        </Link>
        <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-brand-ink">
          Modifier le devis{devis.numero ? ` ${devis.numero}` : ""}
        </h1>
      </div>

      <DevisBuilder
        clients={clients}
        agents={agents}
        comediens={comediens}
        defaultTaux={defaultTaux}
        devisId={id}
        initialData={initialData}
        catalogue={catalogue}
        verrou={{
          niveau: verrou.niveau,
          bandeau: devisVerrouBandeau(verrou),
          clientVerrouille: !verrou.clientModifiable,
          montantsVerrouilles: verrou.montantsVerrouilles,
          objetVerrouille: verrou.objetVerrouille,
          ordreSectionsVerrouille: verrou.ordreSectionsVerrouille,
        }}
        historicalImportWarning={isHistoricalImport(
          { createdAt: devis.createdAt, updatedAt: devis.updatedAt },
          { name: company.name }
        )}
      />
    </div>
  );
}
