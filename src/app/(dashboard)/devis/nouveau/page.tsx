import { prisma } from "@/lib/prisma";
import { scopedPrisma } from "@/lib/scoped-prisma";
import { getCurrentUser } from "@/lib/auth-context";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { redirect } from "next/navigation";
import { NouveauDevisClient } from "@/components/devis/NouveauDevisClient";

export default async function NouveauDevisPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  const company = await prisma.company.findUnique({
    where: { id: user.companyId },
  });
  if (!company) redirect("/sign-in");

  const db = scopedPrisma(user.companyId);
  const [clients, templates, agents, comediens, catalogue] = await Promise.all([
    db.client.findMany({
      orderBy: { name: "asc" },
    }),
    db.devisTemplate.findMany({
      where: { OR: [{ userId: user.id }, { isShared: true }] },
      include: { user: { select: { name: true } } },
      orderBy: [{ isShared: "desc" }, { createdAt: "desc" }],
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

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/devis"
          className="inline-flex items-center gap-1 text-sm text-brand-ink-muted hover:text-brand-ink mb-4"
        >
          <ChevronLeft className="w-4 h-4" />
          Devis
        </Link>
        <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-brand-ink">Nouveau devis</h1>
      </div>

      {clients.length === 0 ? (
        <div className="bg-status-partial-bg border border-status-partial-bg rounded-[var(--radius-card)] p-6">
          <p className="text-brand-ink font-medium">
            Aucun client trouvé.{" "}
            <Link href="/clients/nouveau" className="underline hover:no-underline">
              Créez d&apos;abord un client
            </Link>{" "}
            pour pouvoir établir un devis.
          </p>
        </div>
      ) : (
        <NouveauDevisClient
          clients={clients}
          agents={agents}
          comediens={comediens}
          catalogue={catalogue}
          defaultTaux={defaultTaux}
          templates={templates}
        />
      )}
    </div>
  );
}
