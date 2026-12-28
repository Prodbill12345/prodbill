import { scopedPrisma } from "@/lib/scoped-prisma";
import { getCurrentUser } from "@/lib/auth-context";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, ChevronLeft } from "lucide-react";
import { clientBandeauFactures, FACTURES_CLIENT_EN_DIRECT } from "@/lib/client-audit";
import { ClientForm } from "@/components/clients/ClientForm";

export default async function ModifierClientPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");

  const db = scopedPrisma(user.companyId);
  const client = await db.client.findFirst({ where: { id } });
  if (!client) notFound();

  // IMMUABILITE-FACTURE commit 2 : factures émises avant le gel, qui relisent
  // encore cette fiche en direct.
  const bandeau = clientBandeauFactures(
    await db.facture.count({ where: { clientId: id, ...FACTURES_CLIENT_EN_DIRECT } })
  );

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/clients/${id}`}
          className="inline-flex items-center gap-1 text-sm text-brand-ink-muted hover:text-brand-ink mb-4"
        >
          <ChevronLeft className="w-4 h-4" />
          {client.name}
        </Link>
        <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-brand-ink">
          Modifier le client
        </h1>
      </div>
      {bandeau && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-[var(--radius-card)] border border-status-partial-bg bg-status-partial-bg px-5 py-4 text-sm text-brand-ink"
        >
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" strokeWidth={2} />
          <p>{bandeau}</p>
        </div>
      )}
      <ClientForm
        initialData={{
          id: client.id,
          name: client.name,
          siret: client.siret,
          tvaIntra: client.tvaIntra,
          address: client.address,
          city: client.city,
          postalCode: client.postalCode,
          email: client.email,
          phone: client.phone,
          notes: client.notes,
        }}
      />
    </div>
  );
}
