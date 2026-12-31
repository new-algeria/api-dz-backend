import { describe, expect, it, vi } from "vitest";
import { champs, erreursListe, lignesSatellites, rapportSatellites } from "../scripts/satellites/contenu.js";
import { SATELLITES } from "../scripts/satellites/satellites.js";
import { decrireOrbite, lireOrbite, lireSatnogs, SUIVIS } from "../src/lib/satellites.js";

/** Orbite réelle d'Alsat-2A, le 31 décembre 2026. */
const ALSAT_2A = {
  tle0: "0 ALSAT 2A",
  tle1: "1 36798U 10035D   26365.27437030  .00000276  00000-0  48530-4 0  9999",
  tle2: "2 36798  97.7728 359.8223 0001232  62.2692 297.8642 14.74700846882807",
};
const orbite = lireOrbite([ALSAT_2A], 36798)!;

describe("les satellites algériens", () => {
  it("liste complète, et chaque satellite en activité a une position", () => {
    expect(erreursListe()).toEqual([]);
    expect(SATELLITES).toHaveLength(8);
    expect(erreursListe(SATELLITES.slice(0, -1))).toEqual(["67646 : orbite sans fiche"]);
    expect(erreursListe([...SATELLITES, { ...SATELLITES[1], norad: 1, nom: "Essai" }])).toEqual(["Essai : sans orbite dans src/lib/satellites.ts"]);
  });

  it("lit une orbite, et refuse une ligne abîmée ou celle d'un autre satellite", () => {
    expect(orbite).toMatchObject({ norad: 36798, nom: "ALSAT 2A", longitude_fixe: null });
    expect(orbite.relevee_le?.slice(0, 16)).toBe("2026-12-31T06:35");
    expect(lireOrbite([], 36798)).toBeNull();
    expect(lireOrbite([ALSAT_2A], 41785)).toBeNull();
    expect(lireOrbite([{ ...ALSAT_2A, tle2: ALSAT_2A.tle2.replace("97.7728", "97.7729") }], 36798)).toBeNull();
  });

  it("décrit une orbite basse et une orbite géostationnaire", () => {
    expect(decrireOrbite(orbite)).toEqual({ altitude_km: 646, altitude_min_km: 645, altitude_max_km: 647, periode_minutes: 97.6, tours_par_jour: 14.75, vitesse_km_h: 27100, inclinaison_deg: 97.8 });
    expect(decrireOrbite({ tle: null })).toMatchObject({ altitude_km: 35786, vitesse_km_h: 11100, inclinaison_deg: 0 });
  });

  it("une requête par satellite ; un refus n'est jamais pris pour une réponse", async () => {
    const appeler = vi.fn(async (url: string | URL | Request) => Response.json(String(url).endsWith("36798") ? [ALSAT_2A] : []));
    const lues = await lireSatnogs(appeler);
    expect(lues.map((o) => o.norad)).toEqual([36798, 43039]);
    expect(lues[1]).toMatchObject({ tle: null, longitude_fixe: -24.8 });
    expect(appeler).toHaveBeenCalledTimes(SUIVIS.length);
    await expect(lireSatnogs(async () => new Response("", { status: 429 }))).rejects.toThrow("429");
    await expect(lireSatnogs(async () => Response.json([]))).rejects.toThrow("aucune orbite");
  });

  it("fichier et textes de la fiche", () => {
    const lignes = lignesSatellites([orbite]);
    const r = rapportSatellites(lignes, "2026-12-31");
    expect(r).toMatchObject({ nb_satellites: 8, nb_suivis: 1, nb_a_suivre: 7 });
    expect(lignes.find((l) => l.nom === "Alsat-1")).toMatchObject({ statut: "Mission terminée", fin_mission: "2010-08", altitude_km: null, orbite_relevee_le: null });
    expect(lignes.find((l) => l.nom === "Alsat-2A")).toMatchObject({ altitude_km: 646, orbite_relevee_le: "2026-12-31" });
    for (const langue of ["fr", "en", "ar"] as const) expect(champs(r).description[langue]).toContain("8");
  });
});
