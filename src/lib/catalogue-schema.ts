import { z } from "zod";

/** C-CATALOGUE-LIGNES : champs modifiables d'une entrée du catalogue. */
export const CatalogueEntreeSchema = z.object({
  categorie: z.enum(["VOIX_OFF", "STUDIO", "MUSIQUE", "AUTRE"]),
  libelle: z.string().trim().min(1, "Libellé requis").max(200),
  quantiteDefaut: z.number().positive().max(100000).default(1),
  prixDefaut: z.number().min(0).max(10_000_000).nullable().default(null),
  tag: z.enum(["ARTISTE", "TECHNICIEN_HCS", "STUDIO", "MUSIQUE", "AGENT"]),
  horsMarge: z.boolean().default(false),
  horsCS: z.boolean().default(false),
  ordre: z.number().int().min(0).optional(),
  actif: z.boolean().optional(),
});
