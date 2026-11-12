import { scopedPrisma } from "@/lib/scoped-prisma";
import { getCurrentUser } from "@/lib/auth-context";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { ChevronLeft, Mail, AlertTriangle, FileText, ExternalLink } from "lucide-react";
import { formatEuros, formatPct, formatQuantite } from "@/lib/calculations";
import { formatDate } from "@/lib/utils";
import { formatPeriodeExploitation } from "@/lib/periode-exploitation";
import { FACTURE_STATUT_LABELS, FACTURE_TYPE_LABELS } from "@/types";
import { StatusBadge } from "@/components/brand/StatusBadge";
import { FACTURE_STATUT_TONE } from "@/design/status";
import { formatFactureNumero } from "@/lib/facture-numero";
import { BoldText } from "@/components/shared/BoldText";
import { isRecapFacture } from "@/lib/facture-recap-view";
import { factureView, SNAPSHOT_SECTIONS_INCLUDE } from "@/lib/facture-snapshot";
import { FactureActions } from "@/components/factures/FactureActions";
import { missingClientAddressFields } from "@/lib/client-adresse";
import { FactureBdcField } from "@/components/factures/FactureBdcField";
import { FactureDateReglementField } from "@/components/factures/FactureDateReglementField";
import { FactureDateEmissionField } from "@/components/factures/FactureDateEmissionField";

const RELANCE_LABELS: Record<string, string> = {
  ENVOI: "Envoi facture",
  RELANCE_1: "1ère relance",
  RELANCE_2: "2ème relance",
  MISE_EN_DEMEURE: "Mise en demeure",
};

const RELANCE_COLORS: Record<string, string> = {
  ENVOI: "bg-status-info-bg text-brand-blue",
  RELANCE_1: "bg-status-partial-bg text-brand-ink",
  RELANCE_2: "bg-status-partial-bg text-brand-ink",
  MISE_EN_DEMEURE: "bg-status-danger-bg text-brand-coral-ink",
};

export default async function FactureDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");

  const db = scopedPrisma(user.companyId);
  const facture = await db.facture.findFirst({
    where: { id },
    include: {
      client: true,
      devis: {
        select: {
          id: true,
          numero: true,
          objet: true,
          totalHt: true,
          bdcClientUrl: true,
          bdcClientFilename: true,
          bdcClientUploadedAt: true,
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
      paiements: { orderBy: { date: "desc" } },
      relances: { orderBy: { sentAt: "desc" } },
    },
  });

  if (!facture) notFound();

  // #99 : récap = devisId non renseigné + ≥ 2 devis liés. Une ligne par devis
  // (HT NET = totalHt - remise), sans décomposition CS/FG/marge.
  const isRecap = isRecapFacture(facture.devisId, facture.devisLinks.length);
  // IMMUABILITE-FACTURE : vue figée si la pièce l'est, sinon en direct
  // (rendu inchangé). Lien devis et BDC client restent ceux du devis en direct.
  const view = factureView(facture);
  const devisView = view.devis;
  const clientView = view.client;
  const recapDevis = isRecap ? view.devisList ?? [] : [];

  const totalPaye = facture.paiements.reduce((s, p) => s + p.montant, 0);
  const resteAPayer = facture.totalTtc - totalPaye;
  const isAvoir = facture.type === "AVOIR";
  // TOTAL HT affiche = base TVA = totalHt - remise (parite avec DevisPdf
  // et le fix du commit 335b713 cote Devis). Sur facture sans remise,
  // totalHtNet === totalHt → aucune regression.
  const totalHtNet = facture.totalHt - facture.remise;
  const isRetard =
    facture.statut === "EN_RETARD" ||
    (["EMISE", "PAYEE_PARTIEL"].includes(facture.statut) &&
      facture.dateEcheance != null &&
      new Date(facture.dateEcheance) < new Date());

  const relancesHorsEnvoi = facture.relances.filter((r) => r.type !== "ENVOI");

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <Link
          href="/factures"
          className="inline-flex items-center gap-1 text-sm text-brand-ink-muted hover:text-brand-ink mb-4"
        >
          <ChevronLeft className="w-4 h-4" />
          Factures
        </Link>
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-brand-ink">
                {formatFactureNumero(facture)}
              </h1>
              <StatusBadge tone={FACTURE_STATUT_TONE[facture.statut]} label={FACTURE_STATUT_LABELS[facture.statut]} />
              <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-brand-surface text-brand-ink-muted">
                {FACTURE_TYPE_LABELS[facture.type]}
              </span>
              {isRetard && (
                <span className="flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-status-danger-bg text-brand-coral-ink">
                  <AlertTriangle className="w-3 h-3" />
                  En retard
                </span>
              )}
            </div>
            {devisView && !isRecap && (
              <p className="text-brand-ink-muted mt-1">
                Réf. devis :{" "}
                <Link
                  href={`/devis/${devisView.id}`}
                  className="text-brand-blue hover:text-brand-blue"
                >
                  {devisView.numero}
                </Link>
                {/* Objet live du devis seulement si la facture n'a pas son
                    propre objet (pièces antérieures à la feature : rendu
                    inchangé) — sinon affiché ci-dessous, sans doublon. */}
                {!facture.objet && <> — {devisView.objet}</>}
              </p>
            )}
            {isRecap && (
              <p className="text-brand-ink-muted mt-1">
                Facture récapitulative —{" "}
                {recapDevis.map((d, i) => (
                  <span key={d.id}>
                    {i > 0 && ", "}
                    <Link
                      href={`/devis/${d.id}`}
                      className="text-brand-blue hover:text-brand-blue"
                    >
                      {d.numero ? `D${d.numero}` : "(brouillon)"}
                    </Link>
                  </span>
                ))}
              </p>
            )}
            {/* FEAT-FACTURE-OBJET-DESCRIPTION — snapshot, rien si vide */}
            {facture.objet && (
              <p className="text-brand-ink-muted mt-1">{facture.objet}</p>
            )}
            {facture.descriptionProjet && (
              <p className="text-sm text-brand-ink-muted italic mt-1 whitespace-pre-line">
                <BoldText text={facture.descriptionProjet} boldClassName="font-semibold not-italic text-brand-ink" />
              </p>
            )}
          </div>
          <FactureActions
            facture={facture}
            hasRelances={relancesHorsEnvoi.length > 0}
            clientAdresseManquante={missingClientAddressFields(facture.client)}
          />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-6">
        {/* Contenu principal */}
        <div className="col-span-2 space-y-5">
          {/* Infos client */}
          <div className="bg-brand-paper rounded-[var(--radius-card)] border border-brand-rule p-5">
            <h3 className="font-semibold text-brand-ink mb-3">Client</h3>
            <div className="flex items-start justify-between">
              <div>
                <p className="font-medium text-brand-ink">
                  {clientView.name}
                </p>
                <p className="text-sm text-brand-ink-muted mt-0.5">
                  {clientView.email}
                </p>
                {clientView.siret && (
                  <p className="text-xs text-brand-ink-muted font-mono mt-1">
                    SIRET {clientView.siret}
                  </p>
                )}
              </div>
              <div className="text-right text-sm text-brand-ink-muted">
                {facture.dateEmission && (
                  <p>Émise le {formatDate(facture.dateEmission)}</p>
                )}
                {facture.dateEcheance && (
                  <p className={isRetard ? "text-brand-coral-ink font-medium" : ""}>
                    Échéance : {formatDate(facture.dateEcheance)}
                    {isRetard && <AlertTriangle className="inline w-3.5 h-3.5 ml-1 -mt-0.5" />}
                  </p>
                )}
              </div>
            </div>
            <FactureBdcField
              factureId={facture.id}
              initialValue={facture.numeroBdc}
              isLocked={!!facture.emiseAt}
            />
            {/* BDC client reçu — fichier uploadé sur le devis source.
                Lecture seule ici : la modif passe par /devis/[id]/modifier.
                Ticket #79. */}
            {devisView?.bdcClientUrl && (
              <div className="mt-3 flex items-center gap-2 px-3 py-2 border border-brand-rule rounded-[var(--radius-control)] bg-brand-surface">
                <FileText className="w-4 h-4 text-brand-ink-muted shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-brand-ink-muted leading-tight">BDC client (fichier)</p>
                  <p
                    className="text-sm text-brand-ink truncate"
                    title={devisView.bdcClientFilename ?? ""}
                  >
                    {devisView.bdcClientFilename}
                    {devisView.bdcClientUploadedAt && (
                      <span className="ml-2 text-xs text-brand-ink-muted">
                        · uploadé le {formatDate(devisView.bdcClientUploadedAt)}
                      </span>
                    )}
                  </p>
                </div>
                <a
                  href={devisView.bdcClientUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-brand-blue hover:bg-status-info-bg rounded transition-colors"
                  title="Ouvrir le BDC dans un nouvel onglet"
                >
                  <ExternalLink className="w-3 h-3" />
                  Voir
                </a>
              </div>
            )}
            <FactureDateEmissionField
              factureId={facture.id}
              initialValue={facture.dateEmission}
              statut={facture.statut}
            />
            <FactureDateReglementField
              factureId={facture.id}
              initialValue={facture.dateReglement}
            />
            {/* Ticket #92 — affichage "Payée le DD/MM/YYYY" quand la
                facture a été marquée payée via le bouton 1 clic.
                C-DATE-PAIEMENT : date réelle du paiement = dateReglement
                (saisie à « Marquer payée », modifiable) ; datePaiement en
                secours pour les factures payées avant. */}
            {facture.statut === "PAYEE" && (facture.dateReglement ?? facture.datePaiement) && (
              <div className="mt-3 flex items-center gap-2 px-3 py-2 border border-status-success-bg rounded-[var(--radius-control)] bg-status-success-bg">
                <span className="text-xs font-semibold text-brand-pistachio-ink">
                  ✓ Payée
                </span>
                <span className="text-sm text-brand-pistachio-ink">
                  le {formatDate(facture.dateReglement ?? facture.datePaiement)}
                </span>
              </div>
            )}
            {/* Période d'exploitation — snapshot du devis source à
                l'émission. Lecture seule (immuabilité légale comme le
                reste de la facture). Ticket #69. */}
            {formatPeriodeExploitation(facture) && (
              <div className="mt-3 px-3 py-2 border border-brand-rule rounded-[var(--radius-control)] bg-brand-surface">
                <p className="text-xs text-brand-ink-muted leading-tight">
                  Période d&apos;exploitation
                </p>
                <p className="text-sm text-brand-ink mt-0.5">
                  {formatPeriodeExploitation(facture)}
                </p>
              </div>
            )}
          </div>

          {/* Détail — sections/lignes lues depuis le devis lié,
              valeurs ramenées au prorata (ratio = facture.totalHt / devis.totalHt).
              Fallback single-line pour les factures sans devis (NONNA/SACEM). */}
          {isRecap ? (
            <div className="bg-brand-paper rounded-[var(--radius-card)] border border-brand-rule overflow-hidden">
              <div className="px-5 py-3.5 border-b border-brand-rule bg-brand-surface/50">
                <h4 className="font-semibold text-brand-ink">
                  Devis regroupés ({recapDevis.length})
                </h4>
              </div>
              <table className="w-full">
                <thead>
                  <tr>
                    <th className="text-left px-5 py-2.5 text-xs text-brand-ink-muted font-medium w-28">
                      Devis
                    </th>
                    <th className="text-left px-5 py-2.5 text-xs text-brand-ink-muted font-medium">
                      Objet
                    </th>
                    <th className="text-right px-5 py-2.5 text-xs text-brand-ink-muted font-medium w-32">
                      Total HT
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-rule">
                  {recapDevis.map((d) => (
                    <tr key={d.id}>
                      <td className="px-5 py-3 text-sm">
                        <Link
                          href={`/devis/${d.id}`}
                          className="text-brand-blue hover:text-brand-blue font-medium"
                        >
                          {d.numero ? `D${d.numero}` : "(brouillon)"}
                        </Link>
                      </td>
                      <td className="px-5 py-3 text-sm text-brand-ink">{d.objet}</td>
                      <td className="px-5 py-3 text-sm text-right tabular-nums font-medium text-brand-ink">
                        {formatEuros(d.montantHt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : devisView && devisView.sections.length > 0 ? (
            (() => {
              const ratio =
                devisView!.totalHt > 0
                  ? facture.totalHt / devisView!.totalHt
                  : 1;
              return (
                <>
                  <div className="bg-brand-paper rounded-[var(--radius-card)] border border-brand-rule overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-brand-rule bg-brand-surface/50 flex items-center justify-between">
                      <h4 className="font-semibold text-brand-ink">
                        {facture.type === "ACOMPTE"
                          ? `Acompte ${Math.round(ratio * 100)}% sur devis n° ${devisView!.numero}`
                          : `Solde sur devis n° ${devisView!.numero}`}
                      </h4>
                      {devisView!.objet && (
                        <span className="text-sm text-brand-ink-muted">
                          {devisView!.objet}
                        </span>
                      )}
                    </div>
                    {devisView!.sections.map((section) => (
                      <div key={section.id} className="border-t border-brand-rule">
                        <div className="px-5 py-2.5 bg-brand-surface/40 text-xs font-semibold text-brand-ink-muted uppercase tracking-wider">
                          {section.titre}
                        </div>
                        <table className="w-full">
                          <thead>
                            <tr>
                              <th className="text-left px-5 py-2 text-xs text-brand-ink-muted font-medium">
                                Libellé
                              </th>
                              <th className="text-right px-5 py-2 text-xs text-brand-ink-muted font-medium w-20">
                                Qté
                              </th>
                              <th className="text-right px-5 py-2 text-xs text-brand-ink-muted font-medium w-32">
                                P.U. HT
                              </th>
                              <th className="text-right px-5 py-2 text-xs text-brand-ink-muted font-medium w-32">
                                Total HT
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {section.lignes.map((ligne) => {
                              const pu = Math.round(ligne.prixUnit * ratio * 100) / 100;
                              const tot = Math.round(ligne.total * ratio * 100) / 100;
                              return (
                                <tr key={ligne.id} className="border-t border-brand-rule">
                                  <td className="px-5 py-3 text-sm text-brand-ink">
                                    {ligne.libelle}
                                  </td>
                                  <td className="px-5 py-3 text-sm text-right tabular-nums text-brand-ink-muted">
                                    {formatQuantite(ligne.quantite)}
                                  </td>
                                  <td className="px-5 py-3 text-sm text-right tabular-nums text-brand-ink-muted">
                                    {formatEuros(pu)}
                                  </td>
                                  <td className="px-5 py-3 text-sm text-right tabular-nums font-medium text-brand-ink">
                                    {formatEuros(tot)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ))}
                  </div>
                </>
              );
            })()
          ) : (
            <div className="bg-brand-paper rounded-[var(--radius-card)] border border-brand-rule overflow-hidden">
              <div className="px-5 py-3.5 border-b border-brand-rule bg-brand-surface/50">
                <h4 className="font-semibold text-brand-ink">Détail</h4>
              </div>
              <table className="w-full">
                <thead>
                  <tr>
                    <th className="text-left px-5 py-2.5 text-xs text-brand-ink-muted font-medium">
                      Description
                    </th>
                    <th className="text-right px-5 py-2.5 text-xs text-brand-ink-muted font-medium">
                      Montant HT
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-brand-rule">
                    <td className="px-5 py-4 text-sm text-brand-ink">
                      {isAvoir && devisView
                        ? `Avoir sur devis n° ${devisView.numero}`
                        : FACTURE_TYPE_LABELS[facture.type]}
                    </td>
                    <td className="px-5 py-4 text-sm text-right tabular-nums font-medium text-brand-ink">
                      {isAvoir
                        ? `- ${formatEuros(Math.abs(totalHtNet))}`
                        : formatEuros(totalHtNet)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {/* Paiements */}
          {facture.paiements.length > 0 && (
            <div className="bg-brand-paper rounded-[var(--radius-card)] border border-brand-rule overflow-hidden">
              <div className="px-5 py-3.5 border-b border-brand-rule bg-brand-surface/50">
                <h4 className="font-semibold text-brand-ink">Paiements reçus</h4>
              </div>
              <table className="w-full">
                <thead>
                  <tr>
                    <th className="text-left px-5 py-2.5 text-xs text-brand-ink-muted font-medium">Date</th>
                    <th className="text-left px-5 py-2.5 text-xs text-brand-ink-muted font-medium">Référence</th>
                    <th className="text-left px-5 py-2.5 text-xs text-brand-ink-muted font-medium">Mode</th>
                    <th className="text-right px-5 py-2.5 text-xs text-brand-ink-muted font-medium">Montant TTC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-rule">
                  {facture.paiements.map((p) => (
                    <tr key={p.id}>
                      <td className="px-5 py-3 text-sm text-brand-ink-muted">{formatDate(p.date)}</td>
                      <td className="px-5 py-3 text-sm text-brand-ink-muted font-mono">{p.reference ?? "—"}</td>
                      <td className="px-5 py-3 text-sm text-brand-ink-muted capitalize">{p.mode ?? "—"}</td>
                      <td className="px-5 py-3 text-sm text-right tabular-nums font-medium text-brand-pistachio-ink">
                        {formatEuros(p.montant)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Historique des relances */}
          {facture.relances.length > 0 && (
            <div className="bg-brand-paper rounded-[var(--radius-card)] border border-brand-rule overflow-hidden">
              <div className="flex items-center gap-2 px-5 py-3.5 border-b border-brand-rule bg-brand-surface/50">
                <Mail className="w-4 h-4 text-brand-ink-muted" />
                <h4 className="font-semibold text-brand-ink">
                  Historique des emails ({facture.relances.length})
                </h4>
              </div>
              <div className="divide-y divide-brand-rule">
                {facture.relances.map((r) => (
                  <div key={r.id} className="flex items-center gap-4 px-5 py-3.5">
                    <span
                      className={`shrink-0 text-xs font-medium px-2.5 py-1 rounded-full ${
                        RELANCE_COLORS[r.type] ?? "bg-brand-surface text-brand-ink-muted"
                      }`}
                    >
                      {RELANCE_LABELS[r.type] ?? r.type}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-brand-ink truncate">{r.subject}</p>
                      <p className="text-xs text-brand-ink-muted mt-0.5">
                        Envoyé à <span className="font-medium">{r.sentTo}</span>
                      </p>
                    </div>
                    <span className="shrink-0 text-xs text-brand-ink-muted">
                      {formatDate(r.sentAt)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Panneau totaux */}
        <div className="space-y-4">
          <div className="bg-brand-paper rounded-[var(--radius-card)] border border-brand-rule p-5">
            <h3 className="font-semibold text-brand-ink mb-4">Récapitulatif</h3>
            <div className="space-y-2 text-sm">
              {/* Sous-total + CS/FG/Marge : affichés seulement si on a un
                  breakdown valide. Lignes à 0 € masquées (cf. devis). */}
              {/* #99 : pas de décomposition CS/FG/marge sur une récap (les
                  lignes par devis totalisent déjà le HT tout compris). */}
              {!isAvoir && !isRecap && facture.sousTotal > 0 && (
                <>
                  {(
                    [
                      { label: "Sous-total HT", value: facture.sousTotal, alwaysShow: true },
                      { label: `CS Comédiens (${formatPct(facture.tauxCsComedien)})`, value: facture.csComedien },
                      { label: `CS Techniciens (${formatPct(facture.tauxCsTech)})`, value: facture.csTechniciens },
                      { label: `FG (${formatPct(facture.tauxFg)})`, value: facture.fraisGeneraux },
                      { label: `Marge (${formatPct(facture.tauxMarge)})`, value: facture.marge },
                      { label: "Co-production", value: -facture.coproduction },
                      { label: "Remise exceptionnelle", value: -facture.remise },
                    ] as { label: string; value: number; alwaysShow?: boolean }[]
                  )
                    .filter((r) => r.alwaysShow || r.value !== 0)
                    .map((r) => (
                      <div key={r.label} className="flex justify-between">
                        <span className="text-brand-ink-muted">{r.label}</span>
                        <span className="tabular-nums text-brand-ink">
                          {formatEuros(r.value)}
                        </span>
                      </div>
                    ))}
                  <div className="border-t border-brand-rule pt-2 mt-2" />
                </>
              )}
              <div className="flex justify-between font-semibold">
                <span>{isAvoir ? "Avoir HT" : "Total HT"}</span>
                <span className="tabular-nums">
                  {isAvoir
                    ? `- ${formatEuros(Math.abs(totalHtNet))}`
                    : formatEuros(totalHtNet)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-brand-ink-muted">
                  TVA {(facture.tauxTva % 1 === 0 ? facture.tauxTva.toFixed(0) : String(facture.tauxTva).replace(".", ","))}%
                </span>
                <span className="tabular-nums text-brand-ink">
                  {isAvoir
                    ? `- ${formatEuros(Math.abs(facture.tva))}`
                    : formatEuros(facture.tva)}
                </span>
              </div>
              <div className="border-t border-brand-rule pt-2 mt-2">
                <div className="flex justify-between font-bold text-base">
                  <span>{isAvoir ? "Montant avoir TTC" : "Total TTC"}</span>
                  <span className={isAvoir ? "text-brand-coral-ink" : "text-brand-blue"}>
                    {isAvoir
                      ? `- ${formatEuros(Math.abs(facture.totalTtc))}`
                      : formatEuros(facture.totalTtc)}
                  </span>
                </div>
              </div>

              {!isAvoir && totalPaye > 0 && (
                <div className="border-t border-brand-rule pt-2 mt-1 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-brand-ink-muted">Déjà réglé</span>
                    <span className="tabular-nums text-brand-pistachio-ink font-medium">
                      {formatEuros(totalPaye)}
                    </span>
                  </div>
                  <div className="flex justify-between font-semibold">
                    <span>Reste à payer</span>
                    <span className="tabular-nums text-brand-ink">
                      {formatEuros(resteAPayer)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Coordonnées bancaires */}
          <div className="bg-brand-paper rounded-[var(--radius-card)] border border-brand-rule p-5 text-xs text-brand-ink-muted space-y-1">
            <p className="font-semibold text-brand-ink-muted mb-2">Coordonnées bancaires</p>
            <p><span className="font-medium text-brand-ink">IBAN</span> {facture.ibanEmetteur || "—"}</p>
            <p><span className="font-medium text-brand-ink">BIC</span> {facture.bicEmetteur || "—"}</p>
            <p className="pt-1"><span className="font-medium text-brand-ink">SIRET</span> {facture.siretEmetteur || "—"}</p>
            <p><span className="font-medium text-brand-ink">N° TVA</span> {facture.tvaIntraEmetteur || "—"}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
