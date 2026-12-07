-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "capitalSocial" TEXT,
ADD COLUMN     "formeJuridique" TEXT,
ADD COLUMN     "raisonSociale" TEXT,
ADD COLUMN     "rcsNumero" TEXT,
ADD COLUMN     "rcsVille" TEXT,
ADD COLUMN     "siren" TEXT;

-- AlterTable
ALTER TABLE "Facture" ADD COLUMN     "capitalSocialEmetteur" TEXT,
ADD COLUMN     "formeJuridiqueEmetteur" TEXT,
ADD COLUMN     "raisonSocialeEmetteur" TEXT,
ADD COLUMN     "rcsEmetteur" TEXT,
ADD COLUMN     "sirenEmetteur" TEXT;

