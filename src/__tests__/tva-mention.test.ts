/**
 * Tests C-MENTION-TVA-0 : motif obligatoire si TVA à 0 %, plus de
 * « Art. 293 B du CGI » par défaut (F26091 LACTALIS l'avait imprimé).
 */

import { z } from "zod";
import {
  TVA_MOTIFS,
  TVA_MOTIF_AUTRE,
  TVA_MENTION_REQUISE,
  hasRequiredTvaMention,
  mentionFromMotif,
  motifFromMention,
} from "../lib/tva-mention";
import { validateTvaMention } from "../lib/zod-helpers";
import { buildFacturxTaxBlock } from "../lib/facturx-tax";

describe("motifs", () => {
  test("mentions imprimées", () => {
    expect(TVA_MOTIFS.map((m) => m.mention)).toEqual([
      "Autoliquidation – art. 283-2 du CGI",
      "TVA non applicable – art. 259-1 du CGI",
    ]);
  });
  test("aller-retour motif ↔ mention", () => {
    for (const m of TVA_MOTIFS) {
      expect(motifFromMention(mentionFromMotif(m.key, ""))).toBe(m.key);
    }
  });
  test("mention existante hors liste → Autre (texte conservé)", () => {
    expect(motifFromMention("TVA non applicable ")).toBe(TVA_MOTIF_AUTRE);
    expect(mentionFromMotif(TVA_MOTIF_AUTRE, "  TVA non applicable ")).toBe("TVA non applicable");
  });
  test("aucune mention → aucun motif", () => {
    expect(motifFromMention(null)).toBe("");
    expect(motifFromMention("  ")).toBe("");
    expect(mentionFromMotif("", "ignoré")).toBe("");
  });
});

describe("hasRequiredTvaMention", () => {
  test("TVA > 0 : rien d'exigé", () => {
    expect(hasRequiredTvaMention(20, null)).toBe(true);
  });
  test("TVA 0 : motif exigé", () => {
    expect(hasRequiredTvaMention(0, null)).toBe(false);
    expect(hasRequiredTvaMention(0, "")).toBe(false); // cas F26091
    expect(hasRequiredTvaMention(0, "   ")).toBe(false);
    expect(hasRequiredTvaMention(0, "TVA non applicable – art. 259-1 du CGI")).toBe(true);
  });
});

describe("schéma devis (validateTvaMention)", () => {
  const Schema = z
    .object({ tauxTva: z.number().optional(), tvaMention: z.string().nullable().optional() })
    .superRefine(validateTvaMention);

  test("TVA 0 sans motif → refusé, message sur tvaMention", () => {
    const r = Schema.safeParse({ tauxTva: 0, tvaMention: "" });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0].path).toEqual(["tvaMention"]);
      expect(r.error.issues[0].message).toBe(TVA_MENTION_REQUISE);
    }
  });
  test("TVA 0 avec motif → accepté", () => {
    expect(Schema.safeParse({ tauxTva: 0, tvaMention: TVA_MOTIFS[1].mention }).success).toBe(true);
  });
  test("TVA 20 sans motif → accepté ; PUT sans taux → non contrôlé", () => {
    expect(Schema.safeParse({ tauxTva: 20 }).success).toBe(true);
    expect(Schema.safeParse({}).success).toBe(true);
  });
});

describe("Factur-X : motif repris tel quel", () => {
  test("motif saisi → ExemptionReason", () => {
    const xml = buildFacturxTaxBlock({ tauxTva: 0, tva: 0, totalHt: 251.1, tvaMention: TVA_MOTIFS[1].mention });
    expect(xml).toContain("<ram:ExemptionReason>TVA non applicable – art. 259-1 du CGI</ram:ExemptionReason>");
  });
});
