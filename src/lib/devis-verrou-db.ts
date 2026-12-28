/**
 * Chargement du verrou d'un devis (côté serveur) : pièces mono ET récap
 * (FactureDevis), plus les avoirs qui les annulent (l'avoir d'une récap n'est
 * pas lié au devis : on le retrouve par son numéro « AV-<numéro> »).
 */

import type { Prisma, PrismaClient } from "@prisma/client";
import { devisVerrou, type DevisVerrou, type PieceVerrou } from "./devis-verrou";

type Db = PrismaClient | Prisma.TransactionClient;

export async function chargerDevisVerrou(db: Db, companyId: string, devisId: string): Promise<DevisVerrou> {
  const pieces: PieceVerrou[] = await db.facture.findMany({
    where: {
      companyId,
      OR: [{ devisId }, { devisLinks: { some: { devisId } } }],
    },
    select: { numero: true, type: true, statut: true, emiseAt: true, snapshotSource: true },
  });
  const numeros = pieces
    .filter((p) => p.type !== "AVOIR" && p.numero)
    .map((p) => `AV-${p.numero}`);
  const avoirs = numeros.length
    ? await db.facture.findMany({
        where: { companyId, type: "AVOIR", numero: { in: numeros } },
        select: { numero: true },
      })
    : [];
  return devisVerrou(
    pieces,
    avoirs.map((a) => a.numero).filter((n): n is string => !!n)
  );
}
