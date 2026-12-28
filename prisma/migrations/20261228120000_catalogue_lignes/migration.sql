-- CreateEnum
CREATE TYPE "CategorieLigne" AS ENUM ('VOIX_OFF', 'STUDIO', 'MUSIQUE', 'AUTRE');

-- AlterTable
ALTER TABLE "DevisLigne" ADD COLUMN     "catalogueLigneId" TEXT,
ADD COLUMN     "categorie" "CategorieLigne",
ADD COLUMN     "sousCategorie" TEXT;

-- AlterTable
ALTER TABLE "FactureLigne" ADD COLUMN     "catalogueLigneId" TEXT,
ADD COLUMN     "categorie" "CategorieLigne",
ADD COLUMN     "sousCategorie" TEXT;

-- CreateTable
CREATE TABLE "CatalogueLigne" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "categorie" "CategorieLigne" NOT NULL,
    "libelle" TEXT NOT NULL,
    "quantiteDefaut" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "prixDefaut" DOUBLE PRECISION,
    "tag" "LigneTag" NOT NULL,
    "horsMarge" BOOLEAN NOT NULL DEFAULT false,
    "horsCS" BOOLEAN NOT NULL DEFAULT false,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CatalogueLigne_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CatalogueLigne_companyId_categorie_ordre_idx" ON "CatalogueLigne"("companyId", "categorie", "ordre");

-- AddForeignKey
ALTER TABLE "DevisLigne" ADD CONSTRAINT "DevisLigne_catalogueLigneId_fkey" FOREIGN KEY ("catalogueLigneId") REFERENCES "CatalogueLigne"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatalogueLigne" ADD CONSTRAINT "CatalogueLigne_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

