-- IMMUABILITE-FACTURE, commit 1 (12/11/2026) : gel des factures à l'émission.
-- Additif uniquement : colonnes nullable sur Facture + 2 tables nouvelles.
-- AUCUNE écriture sur les données existantes (pas de backfill) : les pièces
-- déjà émises gardent snapshotSource = NULL et s'affichent comme avant.


-- AlterTable
ALTER TABLE "Facture" ADD COLUMN     "clientAdresse" TEXT,
ADD COLUMN     "clientCodePostal" TEXT,
ADD COLUMN     "clientEmail" TEXT,
ADD COLUMN     "clientNom" TEXT,
ADD COLUMN     "clientSiren" TEXT,
ADD COLUMN     "clientSiret" TEXT,
ADD COLUMN     "clientTvaIntra" TEXT,
ADD COLUMN     "clientVille" TEXT,
ADD COLUMN     "snapshotAt" TIMESTAMP(3),
ADD COLUMN     "snapshotDevisNumero" TEXT,
ADD COLUMN     "snapshotDevisObjet" TEXT,
ADD COLUMN     "snapshotDevisTotalHt" DOUBLE PRECISION,
ADD COLUMN     "snapshotSource" TEXT;

-- CreateTable
CREATE TABLE "FactureSection" (
    "id" TEXT NOT NULL,
    "factureId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "titre" TEXT NOT NULL,

    CONSTRAINT "FactureSection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FactureLigne" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "libelle" TEXT NOT NULL,
    "tag" "LigneTag",
    "quantite" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "prixUnit" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "total" DOUBLE PRECISION NOT NULL,
    "tauxIndexation" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "horsMarge" BOOLEAN NOT NULL DEFAULT false,
    "horsCS" BOOLEAN NOT NULL DEFAULT false,
    "sourceDevisId" TEXT,
    "sourceDevisNumero" TEXT,

    CONSTRAINT "FactureLigne_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FactureSection_factureId_idx" ON "FactureSection"("factureId");

-- CreateIndex
CREATE INDEX "FactureSection_companyId_idx" ON "FactureSection"("companyId");

-- CreateIndex
CREATE INDEX "FactureLigne_sectionId_idx" ON "FactureLigne"("sectionId");

-- CreateIndex
CREATE INDEX "FactureLigne_companyId_idx" ON "FactureLigne"("companyId");

-- AddForeignKey
ALTER TABLE "FactureSection" ADD CONSTRAINT "FactureSection_factureId_fkey" FOREIGN KEY ("factureId") REFERENCES "Facture"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FactureSection" ADD CONSTRAINT "FactureSection_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FactureLigne" ADD CONSTRAINT "FactureLigne_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "FactureSection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FactureLigne" ADD CONSTRAINT "FactureLigne_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

