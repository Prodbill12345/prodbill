/**
 * C-CATALOGUE-LIGNES — catalogue de lignes pré-remplies (par société).
 *
 * Plan : ~/Desktop/prodbill-catalogue-lignes-plan.md (décisions du 28/12).
 *
 * La catégorie et la sous-catégorie sont des étiquettes d'ANALYSE. Les calculs
 * ne lisent que le TAG, horsMarge, horsCS, la quantité et le prix
 * (src/lib/calculations.ts, inchangé). Chaque entrée porte un TAG et des
 * cases par défaut, que Vanda peut changer ligne par ligne.
 *
 * Pièges (cf. plan § 1) :
 *  - « (hors cs) » dans un libellé = prix avant charges → TAG TECHNICIEN_HCS
 *    (+65 % de CS), PAS la case « Exonéré de CS ».
 *  - « Musique hors marge » = TAG MUSIQUE + case horsMarge (qui retire la ligne
 *    de la base des frais généraux ET de la marge).
 */

import type { CategorieLigne, LigneTag } from "@prisma/client";

export const CATEGORIES: { key: CategorieLigne; label: string }[] = [
  { key: "VOIX_OFF", label: "Voix-off" },
  { key: "STUDIO", label: "Studio" },
  { key: "MUSIQUE", label: "Musique" },
  { key: "AUTRE", label: "Autre" },
];

export const CATEGORIE_LABEL: Record<CategorieLigne, string> = {
  VOIX_OFF: "Voix-off",
  STUDIO: "Studio",
  MUSIQUE: "Musique",
  AUTRE: "Autre",
};

export const isCategorieLigne = (v: unknown): v is CategorieLigne =>
  typeof v === "string" && v in CATEGORIE_LABEL;

/** Entrée du catalogue telle que l'utilise le DevisBuilder. */
export interface CatalogueEntree {
  id: string;
  categorie: CategorieLigne;
  libelle: string;
  quantiteDefaut: number;
  prixDefaut: number | null;
  tag: LigneTag;
  horsMarge: boolean;
  horsCS: boolean;
}

export interface CatalogueDepartEntree {
  categorie: CategorieLigne;
  libelle: string;
  quantiteDefaut?: number;
  prixDefaut?: number | null;
  tag: LigneTag;
  horsMarge?: boolean;
  horsCS?: boolean;
}

/**
 * Catalogue de départ de Caleson (Feuille 1 de « Les Retours.xlsx »),
 * raccordements validés par Rose et Vanda le 28/12. Chargé par Vanda depuis
 * les Paramètres (aucune écriture par script).
 */
export const CATALOGUE_DEPART: CatalogueDepartEntree[] = [
  // VOIX-OFF : libellé pré-rempli, prix saisi par Vanda. La ligne agent 10 %
  // reste la ligne automatique existante (TAG AGENT).
  { categorie: "VOIX_OFF", libelle: "Comédien.ne | Droits en intitulé", tag: "ARTISTE" },
  { categorie: "VOIX_OFF", libelle: "Comédien.ne | Prestation", tag: "ARTISTE" },

  // STUDIO : libellé, quantité et prix pré-remplis.
  { categorie: "STUDIO", libelle: "Casting et booking voix-off", prixDefaut: 80, tag: "STUDIO" },
  { categorie: "STUDIO", libelle: "Fourniture, sauvegarde et booking comédien", prixDefaut: 100, tag: "STUDIO" },
  { categorie: "STUDIO", libelle: "Gestion de production", prixDefaut: 200, tag: "STUDIO" },
  { categorie: "STUDIO", libelle: "Ingénieur Son 5.1 | forfait heure (hors cs)", prixDefaut: 45, tag: "TECHNICIEN_HCS" },
  { categorie: "STUDIO", libelle: "Ingénieur Son | forfait heure (hors cs)", prixDefaut: 45, tag: "TECHNICIEN_HCS" },
  { categorie: "STUDIO", libelle: "Réalisation | hors cs", prixDefaut: 100, tag: "TECHNICIEN_HCS" },
  { categorie: "STUDIO", libelle: "Sound design | forfait", prixDefaut: 300, tag: "STUDIO" },
  { categorie: "STUDIO", libelle: "Studio Clean | forfait heure", prixDefaut: 135, tag: "STUDIO" },
  { categorie: "STUDIO", libelle: "Studio Enregistrement | forfait heure", prixDefaut: 135, tag: "STUDIO" },
  { categorie: "STUDIO", libelle: "Studio Enregistrement | Source Connect", prixDefaut: 135, tag: "STUDIO" },
  { categorie: "STUDIO", libelle: "Studio Mixage | forfait heure", prixDefaut: 135, tag: "STUDIO" },
  { categorie: "STUDIO", libelle: "Studio Mixage 5.1 | forfait heure", prixDefaut: 300, tag: "STUDIO" },
  { categorie: "STUDIO", libelle: "Studio Mixage & Export | forfait heure", prixDefaut: 135, tag: "STUDIO" },
  { categorie: "STUDIO", libelle: "Studio Montage | forfait heure", prixDefaut: 135, tag: "STUDIO" },
  { categorie: "STUDIO", libelle: "Supplément Session Link Pro", prixDefaut: 100, tag: "STUDIO" },

  // MUSIQUE : libellé pré-rempli, prix saisi par Vanda. Pas de charges
  // artiste pour l'instant (décision 1 : TAG MUSIQUE, modifiable).
  { categorie: "MUSIQUE", libelle: "Chanteur | Droits en intitulé", tag: "MUSIQUE" },
  { categorie: "MUSIQUE", libelle: "Chanteur(se) soliste - cachet", tag: "MUSIQUE" },
  { categorie: "MUSIQUE", libelle: "Choristes | Prestation + droits en intitulé", tag: "MUSIQUE" },
  { categorie: "MUSIQUE", libelle: "Composition Musique Originale", tag: "MUSIQUE" },
  // Décision 2 : hors marge (et donc hors frais généraux) par défaut.
  { categorie: "MUSIQUE", libelle: "Droits Musique", tag: "MUSIQUE", horsMarge: true },
  { categorie: "MUSIQUE", libelle: "Droits Signature Sonore", tag: "MUSIQUE" },
  { categorie: "MUSIQUE", libelle: "Finalisation Musique", tag: "MUSIQUE" },
  { categorie: "MUSIQUE", libelle: "Ingénieur Musique | hors cs", tag: "TECHNICIEN_HCS" },
  { categorie: "MUSIQUE", libelle: "Mixage Musique", tag: "MUSIQUE" },
  { categorie: "MUSIQUE", libelle: "Musiciens", tag: "MUSIQUE" },
  { categorie: "MUSIQUE", libelle: "Musique de librairie Caleson | droits en intitulé", tag: "MUSIQUE" },
  { categorie: "MUSIQUE", libelle: "Nappes sonores | forfait pour 3 nappes", tag: "MUSIQUE" },
  { categorie: "MUSIQUE", libelle: "Prime de composition Générique et Librairie", tag: "MUSIQUE" },
  { categorie: "MUSIQUE", libelle: "Programmateur Synthé", tag: "MUSIQUE" },
  { categorie: "MUSIQUE", libelle: "Recherche Musicale | forfait", tag: "MUSIQUE" },
  { categorie: "MUSIQUE", libelle: "Studio Arrangement Musique | journée", tag: "STUDIO" },
  { categorie: "MUSIQUE", libelle: "Studio Musique", tag: "STUDIO" },
];

/** Lignes à créer en base pour le catalogue de départ (ordre = rang dans sa catégorie). */
export function catalogueDepartData(companyId: string) {
  const rang: Partial<Record<CategorieLigne, number>> = {};
  return CATALOGUE_DEPART.map((e) => {
    const ordre = rang[e.categorie] ?? 0;
    rang[e.categorie] = ordre + 1;
    return {
      companyId,
      categorie: e.categorie,
      libelle: e.libelle,
      quantiteDefaut: e.quantiteDefaut ?? 1,
      prixDefaut: e.prixDefaut ?? null,
      tag: e.tag,
      horsMarge: e.horsMarge ?? false,
      horsCS: e.horsCS ?? false,
      ordre,
    };
  });
}

/**
 * Valeurs à poser sur la ligne quand Vanda choisit une sous-catégorie.
 * Sans prix par défaut (VOIX-OFF, MUSIQUE) : le prix déjà saisi est gardé.
 */
export function ligneDepuisCatalogue(e: CatalogueEntree, prixActuel: number) {
  return {
    categorie: e.categorie,
    sousCategorie: e.libelle,
    catalogueLigneId: e.id,
    libelle: e.libelle,
    quantite: e.quantiteDefaut,
    prixUnit: e.prixDefaut ?? prixActuel,
    tag: e.tag,
    horsMarge: e.horsMarge,
    horsCS: e.horsCS,
  };
}

/**
 * Décision 4 : catégorie estimée à partir du TAG pour les lignes sans
 * catégorie (lignes existantes), à l'affichage seulement, signalée « estimée ».
 */
export function categorieEstimee(tag: LigneTag | null | undefined): CategorieLigne {
  switch (tag) {
    case "ARTISTE":
    case "AGENT":
      return "VOIX_OFF";
    case "STUDIO":
    case "TECHNICIEN_HCS":
      return "STUDIO";
    case "MUSIQUE":
      return "MUSIQUE";
    default:
      return "AUTRE";
  }
}

/** Catégorie d'une ligne pour les analyses : réelle, sinon estimée. */
export function categorieAnalyse(l: { categorie: CategorieLigne | null; tag: LigneTag | null }) {
  return l.categorie
    ? { categorie: l.categorie, estimee: false }
    : { categorie: categorieEstimee(l.tag), estimee: true };
}
