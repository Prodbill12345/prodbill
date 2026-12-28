/**
 * C-DEVIS-SECTIONS-REORDER : réordonnancement des sections du DevisBuilder.
 * Ordre persisté via `ordre` (= position affichée). Le verrou est testé
 * dans devis-verrou.test.ts.
 */

import {
  moveItem,
  moveIndexSet,
  buildSectionsPayload,
} from "../lib/devis-sections";


describe("moveItem / moveIndexSet", () => {
  test("déplace vers le bas et vers le haut", () => {
    expect(moveItem(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
  });

  test("hors bornes ou identique → copie inchangée", () => {
    const src = ["a", "b"];
    const out = moveItem(src, 0, 5);
    expect(out).toEqual(src);
    expect(out).not.toBe(src);
  });

  test("l'état déplié suit la section déplacée", () => {
    // Section 0 dépliée, déplacée en position 2.
    expect([...moveIndexSet(new Set([0]), 3, 0, 2)]).toEqual([2]);
    // Sections 0 et 2 dépliées, la 2 remonte en tête.
    expect([...moveIndexSet(new Set([0, 2]), 3, 2, 0)].sort()).toEqual([0, 1]);
  });
});

describe("buildSectionsPayload", () => {
  const sections = [
    {
      sourceId: "sec-voix",
      titre: "Voix-Off",
      lignes: [
        { libelle: "Comédien", quantite: "1", prixUnit: "550", comedienId: "", agentId: "ag1" },
        { libelle: "Agent", quantite: 1, prixUnit: 55, comedienId: null, agentId: undefined },
      ],
    },
    {
      sourceId: "sec-studio",
      titre: "Studio",
      lignes: [{ libelle: "Mixage", quantite: 2, prixUnit: 135, comedienId: undefined, agentId: "" }],
    },
  ];

  test("ordre = position affichée, après déplacement", () => {
    const payload = buildSectionsPayload(moveItem(sections, 1, 0));
    expect(payload.map((s) => [s.titre, s.ordre, s.sourceId])).toEqual([
      ["Studio", 0, "sec-studio"],
      ["Voix-Off", 1, "sec-voix"],
    ]);
    // Les lignes gardent leur ordre interne et leur numérotation.
    expect(payload[1].lignes.map((l) => [l.libelle, l.ordre])).toEqual([
      ["Comédien", 0],
      ["Agent", 1],
    ]);
  });

  test("conversions inchangées : nombres, FK vides → undefined", () => {
    const [voix] = buildSectionsPayload(sections);
    expect(voix.lignes[0]).toMatchObject({ quantite: 1, prixUnit: 550, comedienId: undefined, agentId: "ag1" });
    expect(voix.lignes[1]).toMatchObject({ comedienId: undefined, agentId: undefined });
  });
});
