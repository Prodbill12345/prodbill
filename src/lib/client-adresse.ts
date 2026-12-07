/**
 * Champs d'adresse client manquants — avertissement à l'émission.
 *
 * Constat (07/12/2026) : 56 clients sans adresse en base, dont GRINTA,
 * EVEREST, NONNA… ; leurs factures sortent avec le seul nom du client
 * (adresse = mention obligatoire). Le gel à l'émission (IMMUABILITE-FACTURE)
 * figerait cette adresse vide : on prévient avant d'émettre, sans bloquer.
 */

export function missingClientAddressFields(client: {
  address: string | null;
  postalCode: string | null;
  city: string | null;
}): string[] {
  const missing: string[] = [];
  if (!client.address?.trim()) missing.push("rue");
  if (!client.postalCode?.trim()) missing.push("code postal");
  if (!client.city?.trim()) missing.push("ville");
  return missing;
}
