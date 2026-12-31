import { describe, expect, it, vi } from "vitest";
import { lireTable } from "../src/lib/conversion.js";
import {
  ALGERIE,
  communeDuPoint,
  contoursCommunes,
  croiser,
  distanceM,
  feuxParWilaya,
  IndexLieux,
  lieuxPrecis,
  lireSignalements,
  noter,
  POINTS_MAX_PAR_APPEL,
  regrouperDepots,
  resumerCarte,
  type Cadre,
  type SignalementTwiza,
} from "../src/lib/twiza.js";

// Tous les points de ce fichier sont inventés pour les tests.
const depot = (id: string, lng: number, lat: number, autres: Partial<SignalementTwiza> = {}): SignalementTwiza => ({
  id,
  lng,
  lat,
  clusterCount: 1,
  confirmationsCount: 0,
  capturedAt: "2026-12-01T10:00:00.000+00:00",
  cleanupStatus: "open",
  ...autres,
});
const carre = (o: number, s: number, e: number, n: number) => ({ type: "Polygon", coordinates: [[[o, s], [e, s], [e, n], [o, n], [o, s]]] });
const communes = contoursCommunes({
  lignes: [{ commune: "Essai", commune_ar: "تجربة", code_wilaya: "31", wilaya: "Oran", wilaya_ar: "وهران", population_2025: 1000, surface_km2: 100 }],
  geometries: [carre(0, 35, 1, 36)],
});
const vide = { ecoles: [], sante: [], plages: [], pointsChauds: [], communes, feux: new Map() };

describe("lecture de Twiza", () => {
  it("coupe un cadre trop plein en quatre et enlève les doublons", async () => {
    const lire = vi.fn(async ([o, , e]: Cadre) =>
      e - o > 15 ? Array.from({ length: POINTS_MAX_PAR_APPEL }, (_, i) => depot(`p${i}`, 3, 36)) : [depot("a", 3, 36), depot("b", 3.1, 36)]
    );
    const points = await lireSignalements(lire);
    expect(lire).toHaveBeenCalledTimes(5);
    expect(lire.mock.calls[0][0]).toEqual(ALGERIE);
    expect(points.map((p) => p.id)).toEqual(["a", "b"]);
  });

  it("ignore un regroupement et refuse une réponse inattendue", async () => {
    expect(await lireSignalements(async () => [{ ...depot("x", 3, 36), id: null, clusterCount: 12 }])).toEqual([]);
    await expect(lireSignalements(async () => ({ erreur: true }))).rejects.toThrow();
  });

  it("s'arrête au lieu d'appeler sans fin", async () => {
    const lire = vi.fn(async () => Array.from({ length: POINTS_MAX_PAR_APPEL }, (_, i) => depot(`p${i}`, 3, 36)));
    await expect(lireSignalements(lire)).rejects.toThrow("trop d'appels");
    expect(lire.mock.calls.length).toBeLessThanOrEqual(60);
  });
});

describe("proximité", () => {
  it("trouve les lieux proches, même dans la case voisine", () => {
    expect(distanceM(0, 36, 0, 36.001)).toBeCloseTo(111.2, 0);
    const index = new IndexLieux([
      { lon: 0.0201, lat: 35.5, nom: "loin", nom_ar: null },
      { lon: 0.0199, lat: 35.5, nom: "près", nom_ar: null },
    ]);
    expect(index.proches(0.0195, 35.5, 500).map((p) => p.lieu.nom)).toEqual(["près", "loin"]);
    expect(index.proches(0.5, 35.5, 500)).toEqual([]);
  });

  it("écarte les positions approximatives : la distance serait fausse", () => {
    const lieux = lieuxPrecis({ geometries: null, lignes: [
      { name_fr: "École A", lat: 35.5, lng: 0.5, geo_precision: "exact" },
      { name_fr: "Centre de la commune", lat: 35.5, lng: 0.5, geo_precision: "approximate" },
      { name: "Doublon", lat: 35.5, lng: 0.5, doublon_probable: "node/1" },
    ] });
    expect(lieux.map((l) => l.nom)).toEqual(["École A"]);
  });

  it("lit la position d'un GeoJSON, comme celui des plages", () => {
    const plages = lireTable(
      JSON.stringify({
        type: "FeatureCollection",
        features: [
          { type: "Feature", geometry: { type: "Point", coordinates: [0.5, 35.5] }, properties: { nom_affiche: "Plage A" } },
          { type: "Feature", geometry: { type: "Point", coordinates: [0.6, 35.5] }, properties: { nom_affiche: "Plage B" } },
        ],
      }),
      "geojson"
    );
    expect(lieuxPrecis(plages, (l) => l.nom_affiche === "Plage B")).toEqual([{ lon: 0.6, lat: 35.5, nom: "Plage B", nom_ar: null }]);
    const [point] = croiser([depot("a", 0.5, 35.501)], { ...vide, plages: lieuxPrecis(plages) });
    expect(point).toMatchObject({ plage: { nom: "Plage A", distance_m: 110 }, score: 10 });
  });
});

describe("feux", () => {
  it("fait une moyenne des années complètes, rapportée à la surface", () => {
    const brut = { latest_month: "2002-09", wilayas: [{ code: 31, months: { "2001-08": 100, "2002-08": 9999 } }, { code: 1, months: {} }] };
    const { feux, debut, fin } = feuxParWilaya(brut, new Map([["31", 200], ["01", 1000]]));
    expect([debut, fin]).toEqual([2001, 2001]);
    expect(feux.get("31")).toEqual({ niveau: "fort", ha_par_an: 100 });
    expect(feux.get("01")).toEqual({ niveau: "faible", ha_par_an: 0 });
  });
});

describe("priorité", () => {
  it("donne 100 au plus, et la priorité haute à un dépôt collé à une école dans une zone à feux", () => {
    expect(noter({ ecole_m: 50, sante_m: 100, plage_m: 100, feu: "fort", point_chaud: true })).toEqual({ score: 100, priorite: "haute" });
    expect(noter({ ecole_m: 80, sante_m: null, plage_m: null, feu: "fort", point_chaud: false }).priorite).toBe("haute");
    expect(noter({ ecole_m: null, sante_m: null, plage_m: null, feu: null, point_chaud: false })).toEqual({ score: 0, priorite: "normale" });
  });

  it("baisse avec la distance de l'école", () => {
    const note = (ecole_m: number | null) => noter({ ecole_m, sante_m: null, plage_m: null, feu: null, point_chaud: false }).score;
    expect(note(100)).toBeGreaterThan(note(101));
    expect(note(200)).toBeGreaterThan(note(201));
    expect(note(500)).toBeGreaterThan(note(501));
    expect(note(501)).toBe(note(null));
  });
});

describe("croisement", () => {
  it("regroupe les signalements d'un même dépôt et ignore ceux déjà nettoyés", () => {
    const depots = regrouperDepots([
      depot("a", 0.5, 35.5, { confirmationsCount: 1 }),
      depot("b", 0.50001, 35.5, { confirmationsCount: 2, capturedAt: "2026-12-05T10:00:00.000+00:00" }),
      depot("c", 0.51, 35.5),
      depot("d", 0.6, 35.5, { cleanupStatus: "cleaned" }),
    ]);
    expect(depots.map((d) => [d.principal.id, d.nombre, d.confirmations])).toEqual([["b", 2, 3], ["c", 1, 0]]);
  });

  it("explique la priorité, sans rien garder qui identifie un signalement ou son auteur", () => {
    const [premier, second] = croiser([depot("secret", 0.7, 35.5), depot("proche", 0.5, 35.5, { cleanupStatus: "scheduled" }), depot("ailleurs", 5, 35.5)], {
      ...vide,
      ecoles: [{ lon: 0.5005, lat: 35.5, nom: "École A", nom_ar: null }],
      feux: new Map([["31", { niveau: "moyen" as const, ha_par_an: 10 }]]),
    });
    expect(premier).toMatchObject({ priorite: "haute", action_prevue: true, signale_le: "2026-12-01", ecole: { nom: "École A", distance_m: 50, nombre_500m: 1 }, commune: { nom: "Essai" }, wilaya: { code: "31" } });
    expect(second).toMatchObject({ priorite: "normale", ecole: null });
    expect(JSON.stringify([premier, second])).not.toMatch(/secret|proche"/);
  });

  it("laisse de côté un point hors d'Algérie", () => {
    expect(communeDuPoint(communes, 5, 35.5)).toBeNull();
    expect(croiser([depot("ailleurs", 5, 35.5)], vide)).toEqual([]);
  });

  it("se passe de la « sévérité » de Twiza, que Twiza pense retirer", async () => {
    const [point] = await lireSignalements(async () => [{ ...depot("a", 3, 36), severity: 3 }]);
    expect(point).not.toHaveProperty("severity");
  });

  it("résume la carte en trois chiffres", () => {
    const points = croiser([depot("a", 0.5, 35.5), depot("b", 0.7, 35.5)], { ...vide, ecoles: [{ lon: 0.5005, lat: 35.5, nom: "École A", nom_ar: null }], feux: new Map([["31", { niveau: "fort" as const, ha_par_an: 10 }]]) });
    expect(resumerCarte({ lu_le: "2026-12-31T00:00:00.000Z", periode_feux: { debut: 2001, fin: 2025 }, points })).toEqual({ lu_le: "2026-12-31T00:00:00.000Z", depots: 2, priorite_haute: 1, wilayas: 1 });
  });
});
