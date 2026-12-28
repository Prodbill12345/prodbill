/**
 * C-MENTIONS-LEGALES-EMETTEUR — identité légale de l'émetteur.
 *
 * Une société commerciale doit indiquer sur ses factures (et documents
 * commerciaux) sa raison sociale, sa forme juridique, son capital social et
 * son immatriculation RCS (ville + numéro) — art. R123-237 C. com. L'ancien
 * outil de Caleson les imprimait (« cale son SAS au capital de 8000 € / RCS
 * Paris B452 008 667 »), ProdBill non.
 *
 * Réglées dans les Paramètres (Company), imprimées en pied de page des PDF
 * devis et facture, figées sur la facture à l'émission (champs *Emetteur).
 * Une facture émise avant garde son pied de page d'origine.
 */

/** Clé de Luhn (SIREN, SIRET). */
export function luhnOk(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

const onlyDigits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

/** SIREN déduit du SIRET (9 premiers chiffres), ou "". */
export function sirenFromSiretDigits(siret: string | null | undefined): string {
  const d = onlyDigits(siret);
  return d.length === 14 ? d.slice(0, 9) : "";
}

/** Message d'erreur du SIREN saisi (vide autorisé), ou null. */
export function sirenError(siren: string | null | undefined, siret: string | null | undefined): string | null {
  const d = onlyDigits(siren);
  if (!d) return null;
  // La Poste (356000000) est la seule exception connue à la clé de Luhn.
  if (d.length !== 9 || (!luhnOk(d) && d !== "356000000")) {
    return "SIREN invalide : 9 chiffres attendus, clé de contrôle incorrecte.";
  }
  const fromSiret = sirenFromSiretDigits(siret);
  if (fromSiret && fromSiret !== d) {
    return `Le SIREN ne correspond pas au SIRET (attendu : ${fromSiret}).`;
  }
  return null;
}

/** Message d'erreur du n° RCS (doit reprendre le SIREN), ou null. */
export function rcsNumeroError(rcsNumero: string | null | undefined, siren: string | null | undefined): string | null {
  const d = onlyDigits(rcsNumero);
  if (!d) return null;
  const s = onlyDigits(siren);
  if (s && d !== s) return `Le n° RCS doit reprendre le SIREN (${s}).`;
  return null;
}

/*
 * C-CAPITAL-FORMAT — mise en forme À L'ENREGISTREMENT (Paramètres), jamais à
 * l'affichage : la valeur stockée est déjà propre, donc figée propre à
 * l'émission ; une valeur déjà figée n'est jamais reformatée (le document reçu
 * fait foi). Espaces ASCII : les polices des PDF n'ont pas U+202F (cf.
 * FacturePdf, euros()).
 */

export const CAPITAL_SOCIAL_ERROR = "Capital social : montant en euros attendu (ex : 8000).";

export type NormalizeResult = { ok: true; value: string | null } | { ok: false; error: string };

/** « 8000 », « 8 000 € », « 8.000 », « 8000 euros » → « 8 000 € » ; vide → null. */
export function normalizeCapitalSocial(raw: string | null | undefined): NormalizeResult {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return { ok: true, value: null };
  let s = trimmed.replace(/\s*(€|eur|euros?)\s*$/i, "").replace(/[\s  ]/g, "");
  // « 8.000 » / « 1.500.000,50 » : points = séparateurs de milliers.
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, "");
  const m = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(s);
  if (!m) return { ok: false, error: CAPITAL_SOCIAL_ERROR };
  const entier = m[1].replace(/^0+(?=\d)/, "");
  const decimales = m[2] && Number(m[2]) !== 0 ? "," + m[2].padEnd(2, "0") : "";
  if (Number(entier) === 0 && !decimales) return { ok: false, error: CAPITAL_SOCIAL_ERROR };
  return { ok: true, value: `${entier.replace(/\B(?=(\d{3})+(?!\d))/g, " ")}${decimales} €` };
}

/** Valeur stockée → contenu du champ de saisie (le « € » est affiché à côté). */
export function capitalSocialSaisie(stored: string | null | undefined): string {
  return (stored ?? "").replace(/\s*€\s*$/, "").trim();
}

/** « B452008667 » → « B 452 008 667 », « 990519571 » → « 990 519 571 » ; vide → null. */
export function normalizeRcsNumero(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  const m = /^([A-Z])?(\d{9})$/.exec(trimmed.replace(/[\s  .]/g, "").toUpperCase());
  if (!m) return trimmed; // forme inattendue : laissée telle quelle (contrôle SIREN à part)
  const d = m[2];
  return [m[1], d.slice(0, 3), d.slice(3, 6), d.slice(6)].filter(Boolean).join(" ");
}

export interface MentionsLegales {
  raisonSociale: string | null;
  formeJuridique: string | null;
  capitalSocial: string | null;
  rcs: string | null; // déjà formaté : « RCS Paris B 452 008 667 »
}

/** « RCS Paris B 452 008 667 » depuis la ville et le numéro, ou null. */
export function formatRcs(ville: string | null | undefined, numero: string | null | undefined): string | null {
  const v = (ville ?? "").trim();
  const n = (numero ?? "").trim();
  if (!v && !n) return null;
  return ["RCS", v, n].filter(Boolean).join(" ");
}

/**
 * Pied de page légal : « CALE SON SAS au capital de 8 000 € — RCS Paris
 * B 452 008 667 ». null si aucune raison sociale (pièce émise avant, ou
 * société pas encore renseignée) : l'appelant garde l'ancien pied de page.
 */
export function formatMentionsLegales(m: MentionsLegales): string | null {
  const raison = (m.raisonSociale ?? "").trim();
  if (!raison) return null;
  const forme = (m.formeJuridique ?? "").trim();
  const capital = (m.capitalSocial ?? "").trim();
  // « CALE SON SAS » + forme « SAS » → pas de « SAS SAS ».
  const formeDejaDansRaison =
    !!forme && raison.toUpperCase().split(/\s+/).includes(forme.toUpperCase());
  const parts = [
    [raison, formeDejaDansRaison ? "" : forme].filter(Boolean).join(" ") +
      (capital ? ` au capital de ${capital}` : ""),
    (m.rcs ?? "").trim(),
  ].filter(Boolean);
  return parts.join(" — ");
}

/** Valeurs à figer sur la facture à l'émission, depuis les Paramètres. */
export function mentionsEmetteurFromCompany(company: {
  raisonSociale: string | null;
  formeJuridique: string | null;
  capitalSocial: string | null;
  rcsVille: string | null;
  rcsNumero: string | null;
  siren: string | null;
  siret: string;
}) {
  const clean = (v: string | null) => (v ?? "").trim() || null;
  return {
    raisonSocialeEmetteur: clean(company.raisonSociale),
    formeJuridiqueEmetteur: clean(company.formeJuridique),
    capitalSocialEmetteur: clean(company.capitalSocial),
    rcsEmetteur: formatRcs(company.rcsVille, company.rcsNumero),
    sirenEmetteur: clean(company.siren) ?? (sirenFromSiretDigits(company.siret) || null),
  };
}

/** Mentions d'une facture : figées si émise, sinon Paramètres en direct (brouillon = aperçu fidèle). */
export function mentionsLegalesFacture(
  facture: {
    emiseAt: Date | string | null;
    raisonSocialeEmetteur: string | null;
    formeJuridiqueEmetteur: string | null;
    capitalSocialEmetteur: string | null;
    rcsEmetteur: string | null;
  },
  company: Parameters<typeof mentionsEmetteurFromCompany>[0] | null
): string | null {
  const src = facture.emiseAt || !company ? facture : mentionsEmetteurFromCompany(company);
  return formatMentionsLegales({
    raisonSociale: src.raisonSocialeEmetteur,
    formeJuridique: src.formeJuridiqueEmetteur,
    capitalSocial: src.capitalSocialEmetteur,
    rcs: src.rcsEmetteur,
  });
}
